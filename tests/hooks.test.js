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
 * 以 Codex 环境执行一次 UserPromptSubmit 钩子并解析输出。
 * @param {Object} options 执行参数
 * @param {string} options.project 子进程工作目录，用于工程识别
 * @param {string} options.stateDir 插件状态目录，模拟 PLUGIN_DATA
 * @param {Object} options.payload 传给钩子的 stdin JSON
 * @returns {Object} 钩子输出的 JSON 对象
 */
function runPrompt({ project, stateDir, payload }) {
  const result = spawnSync(process.execPath, [path.join(HOOKS, 'java-prompt.js')], {
    cwd: project,
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, PLUGIN_DATA: stateDir, QODER_SESSION_ID: '' },
    timeout: 10000,
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() || '{}');
}

test('parseCommand 识别开关与别名', () => {
  assert.equal(cfg.parseCommand('/java off'), 'off');
  assert.equal(cfg.parseCommand('/java on'), 'on');
  assert.equal(cfg.parseCommand('/ida50'), 'status');
  assert.equal(cfg.parseCommand('/java'), 'status');
  assert.equal(cfg.parseCommand('优化这段代码'), null);
});

test('hasJavaKeyword 只命中 Java 相关输入', () => {
  assert.equal(cfg.hasJavaKeyword('优化这段 Java 代码'), true);
  assert.equal(cfg.hasJavaKeyword('改一下 mapper'), true);
  assert.equal(cfg.hasJavaKeyword('帮我写个周报'), false);
});

test('findJavaProject 向上识别 Maven 工程', () => {
  const root = tempDir();
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project/>');
  const nested = path.join(root, 'src', 'main', 'java', 'demo');
  fs.mkdirSync(nested, { recursive: true });
  assert.equal(cfg.findJavaProject(nested), root);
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
