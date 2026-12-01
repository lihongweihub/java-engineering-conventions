'use strict';

/**
 * @file 钩子与配置单元测试
 * @description 覆盖开关命令、关键词判定、工程识别、注入策略与技能清单结构。
 * 通过子进程模拟 Codex 调用 UserPromptSubmit 钩子，校验实际 stdout 的 JSON 输出。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HOOKS = path.join(__dirname, '..', 'hooks');
const cfg = require(path.join(HOOKS, 'java-config.js'));

/**
 * 创建独立的临时目录，避免测试之间互相影响。
 * @returns {string} 临时目录绝对路径
 */
function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'java-conv-'));
}

/**
 * 以 Codex 环境执行一次指定钩子并解析输出。
 * @param {string} script 钩子脚本文件名
 * @param {Object} options 执行参数
 * @param {string} options.project 子进程工作目录，用于工程识别
 * @param {string} options.stateDir 插件状态目录，模拟 PLUGIN_DATA
 * @param {Object} options.payload 传给钩子的 stdin JSON
 * @returns {Object} 钩子输出的 JSON 对象
 */
function runHook(script, { project, stateDir, payload }) {
  const result = spawnSync(process.execPath, [path.join(HOOKS, script)], {
    cwd: project,
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, PLUGIN_DATA: stateDir, QODER_SESSION_ID: '' },
    timeout: 10000,
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() || '{}');
}

/**
 * 以 Codex 环境执行一次 UserPromptSubmit 钩子并解析输出。
 * @param {Object} options 执行参数
 * @param {string} options.project 子进程工作目录，用于工程识别
 * @param {string} options.stateDir 插件状态目录，模拟 PLUGIN_DATA
 * @param {Object} options.payload 传给钩子的 stdin JSON
 * @returns {Object} 钩子输出的 JSON 对象
 */
function runPrompt(options) {
  return runHook('java-prompt.js', options);
}

test('parseCommand 识别开关与别名', () => {
  assert.equal(cfg.parseCommand('/java off'), 'off');
  assert.equal(cfg.parseCommand('/java on'), 'on');
  assert.equal(cfg.parseCommand('/ida50'), 'status');
  assert.equal(cfg.parseCommand('/java'), 'status');
  assert.equal(cfg.parseCommand('优化这段代码'), null);
});

test('hasJavaKeyword 准确命中 Java/后端词且不误伤无关英文词', () => {
  assert.equal(cfg.hasJavaKeyword('优化这段 Java 代码'), true);
  assert.equal(cfg.hasJavaKeyword('升级到 Java8 兼容写法'), true);
  assert.equal(cfg.hasJavaKeyword('升级 JDK17'), true);
  assert.equal(cfg.hasJavaKeyword('检查 Foo.java'), true);
  assert.equal(cfg.hasJavaKeyword('改一下 mapper'), true);
  assert.equal(cfg.hasJavaKeyword('排查这段 SQL 性能'), true);
  assert.equal(cfg.hasJavaKeyword('核对 VO 字段和 @author 注释'), true);
  assert.equal(cfg.hasJavaKeyword('检查 UserMapper.xml'), true);
  assert.equal(cfg.hasJavaKeyword('优化 javascript 脚本'), false);
  assert.equal(cfg.hasJavaKeyword('JavaScript2'), false);
  assert.equal(cfg.hasJavaKeyword('检查 foo.javascript'), false);
  assert.equal(cfg.hasJavaKeyword('检查 jdk17config'), false);
  assert.equal(cfg.hasJavaKeyword('please avoid invoice issues'), false);
  assert.equal(cfg.hasJavaKeyword('帮我写个周报'), false);
});

test('findJavaProject 支持向上与嵌套子目录探测并跳过噪声目录', () => {
  const root = tempDir();
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project/>');
  const nested = path.join(root, 'src', 'main', 'java', 'demo');
  fs.mkdirSync(nested, { recursive: true });
  assert.equal(cfg.findJavaProject(nested), root);

  // 聚合工作区外壳：cwd -> code -> repo -> pom.xml（下层 2 级）
  const workspace = tempDir();
  const repoDir = path.join(workspace, 'code', 'demo-service');
  fs.mkdirSync(repoDir, { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'pom.xml'), '<project/>');
  assert.equal(cfg.findJavaProject(workspace), repoDir);

  // 噪声目录中的 pom.xml 不应触发误识别
  const noiseWorkspace = tempDir();
  const ignoredDir = path.join(noiseWorkspace, 'node_modules', 'fake-pkg');
  fs.mkdirSync(ignoredDir, { recursive: true });
  fs.writeFileSync(path.join(ignoredDir, 'pom.xml'), '<project/>');
  assert.equal(cfg.findJavaProject(noiseWorkspace), null);

  assert.equal(cfg.findJavaProject(tempDir()), null);
});

test('非 Java 工程且无关键词时不注入', () => {
  const project = tempDir();
  const output = runPrompt({
    project,
    stateDir: tempDir(),
    payload: { session_id: 's1', prompt: '帮我写个周报' },
  });
  assert.deepEqual(output, {});
});

test('非 Java 工程经关键词激活后，同一会话短确认轮延续提醒且跨会话隔离', () => {
  const project = tempDir();
  const stateDir = tempDir();

  const first = runPrompt({
    project,
    stateDir,
    payload: { session_id: 's-active', prompt: '优化一下这段 Mapper SQL' },
  });
  assert.match(first.hookSpecificOutput.additionalContext, /# Java 工程规范/);

  const followUp = runPrompt({
    project,
    stateDir,
    payload: { session_id: 's-active', prompt: '确认修改' },
  });
  assert.match(followUp.hookSpecificOutput.additionalContext, /本轮按规范执行/);

  // 其他会话不受影响
  const otherSession = runPrompt({
    project,
    stateDir,
    payload: { session_id: 's-other', prompt: '确认修改' },
  });
  assert.deepEqual(otherSession, {});

  // /java off 立即生效，已激活会话也不再注入
  runPrompt({ project, stateDir, payload: { session_id: 's-active', prompt: '/java off' } });
  const afterOff = runPrompt({
    project,
    stateDir,
    payload: { session_id: 's-active', prompt: '继续调整' },
  });
  assert.deepEqual(afterOff, {});
});

test('SessionStart 与 SubagentStart 覆盖嵌套工程及已激活会话重注与继承', () => {
  // 1. 嵌套 Java 工程：SessionStart 与 SubagentStart 直接注入完整规则
  const workspace = tempDir();
  const repoDir = path.join(workspace, 'code', 'app');
  fs.mkdirSync(repoDir, { recursive: true });
  fs.writeFileSync(path.join(repoDir, 'pom.xml'), '<project/>');
  const stateDir1 = tempDir();

  const startOut = runHook('java-activate.js', {
    project: workspace,
    stateDir: stateDir1,
    payload: { session_id: 'nested-1', source: 'startup' },
  });
  assert.match(startOut.hookSpecificOutput.additionalContext, /# Java 工程规范/);
  assert.equal(cfg.readMode(stateDir1), null);

  const subOut1 = runHook('java-subagent.js', {
    project: workspace,
    stateDir: stateDir1,
    payload: { session_id: 'nested-1' },
  });
  assert.match(subOut1.hookSpecificOutput.additionalContext, /# Java 工程规范/);

  // 2. 非 Java 工程通过关键词激活后，compact 重注完整规则且子代理继承
  const plainDir = tempDir();
  const stateDir2 = tempDir();
  runPrompt({
    project: plainDir,
    stateDir: stateDir2,
    payload: { session_id: 'kw-1', prompt: '帮我看下这段 Java 代码' },
  });

  const compactOut = runHook('java-activate.js', {
    project: plainDir,
    stateDir: stateDir2,
    payload: { session_id: 'kw-1', source: 'compact' },
  });
  assert.match(compactOut.hookSpecificOutput.additionalContext, /# Java 工程规范/);

  const subOut2 = runHook('java-subagent.js', {
    project: plainDir,
    stateDir: stateDir2,
    payload: { session_id: 'kw-1' },
  });
  assert.match(subOut2.hookSpecificOutput.additionalContext, /# Java 工程规范/);
});

test('Java 工程首次注入完整规则，后续注入提醒', () => {
  const project = tempDir();
  fs.writeFileSync(path.join(project, 'pom.xml'), '<project/>');
  const stateDir = tempDir();

  const first = runPrompt({ project, stateDir, payload: { session_id: 's1', prompt: '加一个查询接口' } });
  assert.match(first.hookSpecificOutput.additionalContext, /# Java 工程规范/);
  assert.doesNotMatch(first.hookSpecificOutput.additionalContext, /^---/);

  const second = runPrompt({ project, stateDir, payload: { session_id: 's1', prompt: '再加一个字段' } });
  assert.match(second.hookSpecificOutput.additionalContext, /本轮按规范执行/);
  assert.doesNotMatch(second.hookSpecificOutput.additionalContext, /## 强制规则/);
});

test('/java off 后不再注入，/java on 恢复', () => {
  const project = tempDir();
  fs.writeFileSync(path.join(project, 'pom.xml'), '<project/>');
  const stateDir = tempDir();

  const off = runPrompt({ project, stateDir, payload: { session_id: 's2', prompt: '/java off' } });
  assert.match(off.hookSpecificOutput.additionalContext, /已关闭/);

  const silent = runPrompt({ project, stateDir, payload: { session_id: 's2', prompt: '加一个接口' } });
  assert.deepEqual(silent, {});

  const on = runPrompt({ project, stateDir, payload: { session_id: 's2', prompt: '/java on' } });
  assert.match(on.hookSpecificOutput.additionalContext, /已开启/);
});

test('开关写入失败时报告失败', () => {
  const project = tempDir();
  const stateDir = tempDir();
  fs.mkdirSync(path.join(stateDir, '.java-conventions-mode'));
  for (const command of ['/java off', '/java on']) {
    const output = runPrompt({ project, stateDir, payload: { prompt: command } });
    assert.match(output.hookSpecificOutput.additionalContext, /开关写入失败/);
  }
});

test('宿主未提供 session_id 时按项目维度只注入一次完整规则', () => {
  const project = tempDir();
  fs.writeFileSync(path.join(project, 'pom.xml'), '<project/>');
  const stateDir = tempDir();

  const first = runPrompt({ project, stateDir, payload: { prompt: '加一个查询接口' } });
  assert.match(first.hookSpecificOutput.additionalContext, /## 强制规则/);

  const second = runPrompt({ project, stateDir, payload: { prompt: '再加一个字段' } });
  assert.match(second.hookSpecificOutput.additionalContext, /本轮按规范执行/);
});

test('/java status 报告开关与工程识别结果', () => {
  const project = tempDir();
  fs.writeFileSync(path.join(project, 'build.gradle'), '');
  const output = runPrompt({
    project,
    stateDir: tempDir(),
    payload: { session_id: 's3', prompt: '/java status' },
  });
  const context = output.hookSpecificOutput.additionalContext;
  assert.match(context, /已启用/);
  assert.match(context, /Java 工程/);
});

test('插件清单中的技能目录与 frontmatter 名称一致', () => {
  const skillsDir = path.join(__dirname, '..', 'skills');
  const entries = fs.readdirSync(skillsDir, { withFileTypes: true }).filter((e) => e.isDirectory());
  assert.equal(entries.length, 10);
  const names = [];
  for (const entry of entries) {
    const body = fs.readFileSync(path.join(skillsDir, entry.name, 'SKILL.md'), 'utf8');
    const name = (body.match(/^name:\s*(.+)$/m) || [])[1];
    assert.equal(name, entry.name);
    assert.match(body, /^description:\s*\S+/m);
    names.push(name);
  }
  assert.ok(names.includes('java-engineering-conventions'));
});
