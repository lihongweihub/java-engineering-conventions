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

/** 清空可能从父进程继承的宿主环境变量，保证单测判定稳定 */
const CLEAN_HOST_ENV = {
  JAVA_CONVENTIONS_HOST: '',
  COPILOT_PLUGIN_DATA: '',
  PLUGIN_DATA: '',
  QODER_SESSION_ID: '',
  QODER_CONFIG_DIR: '',
  CODEBUDDY_PLUGIN_ROOT: '',
  CODEBUDDY_PLUGIN_DATA: '',
  CODEBUDDY_CONFIG_DIR: '',
  CODEBUDDY_PROJECT_DIR: '',
  CODEBUDDY_SESSION_ID: '',
  WORKBUDDY_PLUGIN_ROOT: '',
  WORKBUDDY_PLUGIN_DATA: '',
  WORKBUDDY_CONFIG_DIR: '',
  WORKBUDDY_PROJECT_DIR: '',
  WORKBUDDY_SESSION_ID: '',
  CLAUDE_PROJECT_DIR: '',
  CURSOR_VERSION: '',
};

/**
 * 以指定宿主环境变量执行一次钩子并解析输出。
 * @param {string} script 钩子脚本文件名
 * @param {Object} options 执行参数
 * @param {string} options.project 子进程工作目录
 * @param {Object} [options.env] 额外注入的宿主环境变量
 * @param {string[]} [options.args] 额外命令行参数（如 ['--host', 'qoder']）
 * @param {Object} options.payload 传给钩子的 stdin JSON
 * @returns {Object} 钩子输出的 JSON 对象
 */
function runHostHook(script, { project, env = {}, args = [], payload }) {
  const result = spawnSync(process.execPath, [path.join(HOOKS, script), ...args], {
    cwd: project,
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, ...CLEAN_HOST_ENV, ...env },
    timeout: 10000,
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout.trim() || '{}');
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
  return runHostHook(script, {
    project,
    env: { PLUGIN_DATA: stateDir },
    payload,
  });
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

test('parseCommand 识别开关、补全技能名与别名', () => {
  assert.equal(cfg.parseCommand('/java off'), 'off');
  assert.equal(cfg.parseCommand('/java on'), 'on');
  assert.equal(cfg.parseCommand('/ida50'), 'status');
  assert.equal(cfg.parseCommand('/java'), 'status');
  assert.equal(cfg.parseCommand('$java-on'), 'on');
  assert.equal(cfg.parseCommand('$java-off'), 'off');
  assert.equal(cfg.parseCommand('/java-status'), 'status');
  assert.equal(cfg.parseCommand('/java-engineering-conventions:java-off'), 'off');
  assert.equal(cfg.parseCommand('$java-engineering-conventions:java-on'), 'on');
  assert.equal(cfg.parseCommand('[$java-off](skills/java-off/SKILL.md)'), 'off');
  assert.equal(cfg.parseCommand('[$java-off](https://example.invalid/help)'), null);
  assert.equal(cfg.parseCommand('[$java-off](skills/java-on/SKILL.md)'), null);
  assert.equal(cfg.parseCommand('[$java-off'), null);
  assert.equal(cfg.parseCommand('$java-off](whatever)'), null);
  assert.equal(cfg.parseCommand('[$java-off]()'), null);
  assert.equal(cfg.parseCommand('[$java-off](a b)'), null);
  assert.equal(cfg.parseCommand('请检查 java-off 配置'), null);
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

test('多宿主补全与 selected_skills 载荷走完关闭→查状态→普通提问静默→重开→下一轮提醒闭环', () => {
  const cases = [
    {
      name: 'Codex $java-* 补全',
      envFor: (stateDir) => ({ PLUGIN_DATA: stateDir }),
      offPayload: { session_id: 's-codex', prompt: '$java-off' },
      statusPayload: { session_id: 's-codex', prompt: '$java-status' },
      onPayload: { session_id: 's-codex', prompt: '$java-on' },
      sessionId: 's-codex',
    },
    {
      name: 'CodeBuddy 命名空间命令补全',
      envFor: (stateDir, project) => ({
        CODEBUDDY_PLUGIN_ROOT: path.join(__dirname, '..'),
        CODEBUDDY_CONFIG_DIR: stateDir,
        CODEBUDDY_PROJECT_DIR: project,
        CODEBUDDY_SESSION_ID: 's-cb',
      }),
      offPayload: { prompt: '/java-engineering-conventions:java-off' },
      statusPayload: { prompt: '/java-engineering-conventions:java-status' },
      onPayload: { prompt: '/java-engineering-conventions:java-on' },
      sessionId: 's-cb',
    },
    {
      name: 'Qoder selected_skills 独立载荷',
      envFor: (stateDir) => ({
        QODER_CONFIG_DIR: stateDir,
        QODER_SESSION_ID: 's-qoder',
      }),
      offPayload: { prompt: '', selected_skills: ['java-engineering-conventions:java-off'] },
      statusPayload: {
        prompt: '查看当前状态',
        selected_skills: [{ plugin: 'java-engineering-conventions', name: 'java-status' }],
      },
      onPayload: { prompt: '', selected_skills: ['java-engineering-conventions:java-on'] },
      sessionId: 's-qoder',
    },
  ];

  for (const item of cases) {
    const project = tempDir();
    fs.writeFileSync(path.join(project, 'pom.xml'), '<project/>');
    const stateDir = tempDir();
    const env = item.envFor(stateDir, project);

    // 1. 关闭并校验状态文件落盘
    const off = runHostHook('java-prompt.js', { project, env, payload: item.offPayload });
    assert.match(off.hookSpecificOutput.additionalContext, /已关闭/, item.name);
    assert.equal(cfg.readMode(stateDir), 'off', item.name);

    // 2. 查状态反映已关闭，且不再误报每轮自动注入
    const status = runHostHook('java-prompt.js', { project, env, payload: item.statusPayload });
    assert.match(status.hookSpecificOutput.additionalContext, /已关闭/, item.name);
    assert.match(status.hookSpecificOutput.additionalContext, /已暂停自动注入/, item.name);
    assert.doesNotMatch(status.hookSpecificOutput.additionalContext, /每轮自动注入/, item.name);

    // 3. 发送普通 Java 提示保持静默
    const silent = runHostHook('java-prompt.js', {
      project,
      env,
      payload: { session_id: item.sessionId, prompt: '新增一个查询接口' },
    });
    assert.deepEqual(silent, {}, item.name);

    // 4. 重新开启并校验状态文件与完整规则注入
    const on = runHostHook('java-prompt.js', { project, env, payload: item.onPayload });
    assert.match(on.hookSpecificOutput.additionalContext, /已开启/, item.name);
    assert.match(on.hookSpecificOutput.additionalContext, /# Java 工程规范/, item.name);
    assert.equal(cfg.readMode(stateDir), 'on', item.name);

    // 5. 下一轮普通 Java 提示注入简短提醒
    const nextTurn = runHostHook('java-prompt.js', {
      project,
      env,
      payload: { session_id: item.sessionId, prompt: '再加一个字段' },
    });
    assert.match(nextTurn.hookSpecificOutput.additionalContext, /本轮按规范执行/, item.name);
  }
});

test('残缺链接、同名本地裸技能与多选冲突不会误改开关状态', () => {
  const project = tempDir();
  const stateDir = tempDir();
  const qoderEnv = { QODER_CONFIG_DIR: stateDir, QODER_SESSION_ID: 's-guard' };

  // 1. 残缺链接与外链输入不触发开关且不写状态（仅按普通文本处理）
  for (const broken of [
    '[$java-off',
    '$java-off](whatever)',
    '[$java-off](https://example.invalid/help)',
    '[$java-off](skills/java-on/SKILL.md)',
  ]) {
    const out = runPrompt({ project, stateDir, payload: { session_id: 's-broken', prompt: broken } });
    assert.doesNotMatch(
      (out.hookSpecificOutput && out.hookSpecificOutput.additionalContext) || '',
      /已关闭/,
    );
    assert.equal(cfg.readMode(stateDir), null);
  }

  // 2. 同名本地裸技能不误关本插件
  const bareOut = runHostHook('java-prompt.js', {
    project,
    env: qoderEnv,
    payload: { prompt: '', selected_skills: ['java-off'] },
  });
  assert.deepEqual(bareOut, {});
  assert.equal(cfg.readMode(stateDir), null);

  // 3. 同时选中多个开关技能，或文本命令与 selected_skills 冲突时均提示且不改状态
  const multiA = runHostHook('java-prompt.js', {
    project,
    env: qoderEnv,
    payload: {
      prompt: '',
      selected_skills: ['java-engineering-conventions:java-status', 'java-engineering-conventions:java-off'],
    },
  });
  const multiB = runHostHook('java-prompt.js', {
    project,
    env: qoderEnv,
    payload: {
      prompt: '',
      selected_skills: ['java-engineering-conventions:java-off', 'java-engineering-conventions:java-status'],
    },
  });
  const mixedConflict = runHostHook('java-prompt.js', {
    project,
    env: qoderEnv,
    payload: {
      prompt: '/java off',
      selected_skills: ['java-engineering-conventions:java-on'],
    },
  });
  assert.match(multiA.hookSpecificOutput.additionalContext, /多个.*未执行状态变更/);
  assert.match(multiB.hookSpecificOutput.additionalContext, /多个.*未执行状态变更/);
  assert.match(mixedConflict.hookSpecificOutput.additionalContext, /多个.*未执行状态变更/);
  assert.equal(cfg.readMode(stateDir), null);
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
  assert.equal(entries.length, 13);
  const names = [];
  for (const entry of entries) {
    const body = fs.readFileSync(path.join(skillsDir, entry.name, 'SKILL.md'), 'utf8');
    const name = (body.match(/^name:\s*(.+)$/m) || [])[1];
    assert.equal(name, entry.name);
    assert.match(body, /^description:\s*\S+/m);
    names.push(name);
  }
  assert.ok(names.includes('java-engineering-conventions'));
  for (const switchSkill of ['java-on', 'java-off', 'java-status']) {
    assert.ok(names.includes(switchSkill));
    const body = fs.readFileSync(path.join(skillsDir, switchSkill, 'SKILL.md'), 'utf8');
    assert.match(body, /^disable-model-invocation:\s*true\s*$/m, `${switchSkill} 缺少显式调用限制`);
  }
});

test('CodeBuddy 宿主按 CODEBUDDY_PROJECT_DIR 识别工程、PreToolUse 透传子代理规则并隔离开关', () => {
  const project = tempDir();
  fs.writeFileSync(path.join(project, 'pom.xml'), '<project/>');
  const unrelatedCwd = tempDir();
  const codebuddyConfig = tempDir();
  const env = {
    CODEBUDDY_PLUGIN_ROOT: path.join(__dirname, '..'),
    CODEBUDDY_CONFIG_DIR: codebuddyConfig,
    CODEBUDDY_PROJECT_DIR: project,
    CODEBUDDY_SESSION_ID: 'cb-session-1',
  };

  const startOut = runHostHook('java-activate.js', {
    project: unrelatedCwd,
    args: ['--host', 'codebuddy'],
    env,
    payload: { source: 'startup' },
  });
  assert.equal(startOut.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(startOut.hookSpecificOutput.additionalContext, /# Java 工程规范/);

  const secondTurn = runHostHook('java-prompt.js', {
    project: unrelatedCwd,
    args: ['--host', 'codebuddy'],
    env,
    payload: { prompt: '再加一个字段' },
  });
  assert.equal(secondTurn.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(secondTurn.hookSpecificOutput.additionalContext, /本轮按规范执行/);

  // PreToolUse(Task/Agent) 仅通过 updatedInput 改写子代理 prompt，不返回 permissionDecision
  const subOut = runHostHook('java-subagent.js', {
    project: unrelatedCwd,
    args: ['--host', 'codebuddy'],
    env,
    payload: {
      hook_event_name: 'PreToolUse',
      tool_name: 'Task',
      tool_input: { description: '评审代码', prompt: '请评审 UserService 的分层与 SQL' },
    },
  });
  assert.equal(subOut.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(subOut.hookSpecificOutput.permissionDecision, undefined);
  assert.match(subOut.hookSpecificOutput.updatedInput.prompt, /# Java 工程规范/);
  assert.match(subOut.hookSpecificOutput.updatedInput.prompt, /请评审 UserService 的分层与 SQL/);
  assert.equal(subOut.hookSpecificOutput.updatedInput.description, '评审代码');

  // 非子代理工具（如 TaskCreate 或 MCP 工具）必须静默忽略，不得改写或授权
  for (const ignoredTool of ['TaskCreate', 'mcp__demo__agent_run']) {
    const ignoredOut = runHostHook('java-subagent.js', {
      project: unrelatedCwd,
      args: ['--host', 'codebuddy'],
      env,
      payload: {
        hook_event_name: 'PreToolUse',
        tool_name: ignoredTool,
        tool_input: { prompt: 'do something' },
      },
    });
    assert.deepEqual(ignoredOut, {}, ignoredTool);
  }

  // 已含规范正文时不重复拼接
  const subAgain = runHostHook('java-subagent.js', {
    project: unrelatedCwd,
    args: ['--host', 'codebuddy'],
    env,
    payload: {
      hook_event_name: 'PreToolUse',
      tool_name: 'Task',
      tool_input: { prompt: subOut.hookSpecificOutput.updatedInput.prompt },
    },
  });
  assert.equal(subAgain.hookSpecificOutput.updatedInput.prompt, subOut.hookSpecificOutput.updatedInput.prompt);

  runHostHook('java-prompt.js', {
    project: unrelatedCwd,
    args: ['--host', 'codebuddy'],
    env,
    payload: { prompt: '/java off' },
  });
  assert.equal(cfg.readMode(codebuddyConfig), 'off');
});

test('跨宿主环境变量污染时不串工程、不串状态，WorkBuddy 优先使用引擎插件数据目录', () => {
  const javaProject = tempDir();
  fs.writeFileSync(path.join(javaProject, 'pom.xml'), '<project/>');
  const plainProject = tempDir();
  const qoderConfig = tempDir();
  const codebuddyConfig = tempDir();

  // 1. Qoder 继承了 CODEBUDDY_PROJECT_DIR 时，不应误把非 Java 目录识别为 Java 工程
  const qoderOut = runHostHook('java-prompt.js', {
    project: plainProject,
    args: ['--host', 'qoder'],
    env: {
      QODER_CONFIG_DIR: qoderConfig,
      QODER_SESSION_ID: 'q-iso-1',
      CODEBUDDY_PROJECT_DIR: javaProject,
    },
    payload: { prompt: '帮我写个周报' },
  });
  assert.deepEqual(qoderOut, {});

  // 2. CodeBuddy 继承了 QODER_SESSION_ID 时，开关写入 CodeBuddy 状态目录而不污染 Qoder
  runHostHook('java-prompt.js', {
    project: javaProject,
    args: ['--host', 'codebuddy'],
    env: {
      CODEBUDDY_PLUGIN_ROOT: path.join(__dirname, '..'),
      CODEBUDDY_CONFIG_DIR: codebuddyConfig,
      CODEBUDDY_PROJECT_DIR: javaProject,
      QODER_CONFIG_DIR: qoderConfig,
      QODER_SESSION_ID: 'q-inherited',
    },
    payload: { prompt: '/java off' },
  });
  assert.equal(cfg.readMode(codebuddyConfig), 'off');
  assert.equal(cfg.readMode(qoderConfig), null);

  // 3. WorkBuddy 内置引擎提供 CODEBUDDY_PLUGIN_DATA 时，优先使用该插件数据目录
  const wbRoot = tempDir();
  const wbPluginData = path.join(wbRoot, '.workbuddy', 'plugins', 'data', 'java-conv');
  const wbFallbackConfig = tempDir();
  runHostHook('java-prompt.js', {
    project: javaProject,
    args: ['--host', 'codebuddy'],
    env: {
      CODEBUDDY_PLUGIN_ROOT: path.join(__dirname, '..'),
      CODEBUDDY_PLUGIN_DATA: wbPluginData,
      WORKBUDDY_CONFIG_DIR: wbFallbackConfig,
      CODEBUDDY_PROJECT_DIR: javaProject,
    },
    payload: { prompt: '/java off' },
  });
  assert.equal(cfg.readMode(wbPluginData), 'off');
  assert.equal(cfg.readMode(wbFallbackConfig), null);
});

test('CodeBuddy 与 WorkBuddy 插件清单、市场清单和钩子映射合法且路径存在', () => {
  const root = path.join(__dirname, '..');
  const pluginManifest = JSON.parse(
    fs.readFileSync(path.join(root, '.codebuddy-plugin', 'plugin.json'), 'utf8'),
  );
  const marketplace = JSON.parse(
    fs.readFileSync(path.join(root, '.codebuddy-plugin', 'marketplace.json'), 'utf8'),
  );
  const hooksConfig = JSON.parse(
    fs.readFileSync(path.join(root, pluginManifest.hooks), 'utf8'),
  );

  assert.equal(pluginManifest.name, 'java-engineering-conventions');
  assert.ok(fs.existsSync(path.join(root, pluginManifest.skills)));
  assert.ok(fs.existsSync(path.join(root, pluginManifest.hooks)));
  assert.equal(marketplace.plugins[0].name, pluginManifest.name);

  for (const eventName of ['SessionStart', 'PreToolUse', 'UserPromptSubmit']) {
    const groups = hooksConfig.hooks[eventName];
    assert.ok(Array.isArray(groups) && groups.length > 0, `缺少事件 ${eventName}`);
    const command = groups[0].hooks[0].command;
    const match = command.match(/\$\{CODEBUDDY_PLUGIN_ROOT\}\/([^"\s]+)/);
    assert.ok(match, `命令缺少 CODEBUDDY_PLUGIN_ROOT 路径：${command}`);
    assert.ok(command.includes('--host codebuddy'), `命令缺少显式宿主参数：${command}`);
    assert.ok(fs.existsSync(path.join(root, match[1])), `钩子脚本不存在：${match[1]}`);
  }

  // PreToolUse 匹配器必须精确锚定子代理工具，不能命中 TaskCreate 或 MCP 工具
  const preToolMatcher = new RegExp(hooksConfig.hooks.PreToolUse[0].matcher);
  assert.equal(preToolMatcher.test('Task'), true);
  assert.equal(preToolMatcher.test('Agent'), true);
  assert.equal(preToolMatcher.test('TaskCreate'), false);
  assert.equal(preToolMatcher.test('mcp__demo__agent_run'), false);
});

test('Qoder 插件清单、市场清单和钩子映射合法且路径存在', () => {
  const root = path.join(__dirname, '..');
  const pluginManifest = JSON.parse(
    fs.readFileSync(path.join(root, '.qoder-plugin', 'plugin.json'), 'utf8'),
  );
  const marketplace = JSON.parse(
    fs.readFileSync(path.join(root, '.qoder-plugin', 'marketplace.json'), 'utf8'),
  );
  const hooksConfig = JSON.parse(
    fs.readFileSync(path.join(root, pluginManifest.hooks), 'utf8'),
  );

  assert.equal(pluginManifest.name, 'java-engineering-conventions');
  assert.ok(fs.existsSync(path.join(root, pluginManifest.skills)));
  assert.ok(fs.existsSync(path.join(root, pluginManifest.hooks)));
  assert.equal(marketplace.plugins[0].name, pluginManifest.name);

  for (const eventName of ['UserPromptSubmit', 'PreToolUse']) {
    const groups = hooksConfig.hooks[eventName];
    assert.ok(Array.isArray(groups) && groups.length > 0, `缺少事件 ${eventName}`);
    const command = groups[0].hooks[0].command;
    const match = command.match(/\$\{QODER_PLUGIN_ROOT\}\/([^"\s]+)/);
    assert.ok(match, `命令缺少 QODER_PLUGIN_ROOT 路径：${command}`);
    assert.ok(command.includes('--host qoder'), `命令缺少显式宿主参数：${command}`);
    assert.ok(fs.existsSync(path.join(root, match[1])), `钩子脚本不存在：${match[1]}`);
  }

  const preToolMatcher = new RegExp(hooksConfig.hooks.PreToolUse[0].matcher);
  assert.equal(preToolMatcher.test('Task'), true);
  assert.equal(preToolMatcher.test('task'), true);
  assert.equal(preToolMatcher.test('TaskCreate'), false);
});

test('所有插件与市场清单版本号保持一致', () => {
  const root = path.join(__dirname, '..');
  const codexPlugin = JSON.parse(fs.readFileSync(path.join(root, '.codex-plugin', 'plugin.json'), 'utf8'));
  const qoderPlugin = JSON.parse(fs.readFileSync(path.join(root, '.qoder-plugin', 'plugin.json'), 'utf8'));
  const qoderMarket = JSON.parse(fs.readFileSync(path.join(root, '.qoder-plugin', 'marketplace.json'), 'utf8'));
  const cbPlugin = JSON.parse(fs.readFileSync(path.join(root, '.codebuddy-plugin', 'plugin.json'), 'utf8'));
  const cbMarket = JSON.parse(fs.readFileSync(path.join(root, '.codebuddy-plugin', 'marketplace.json'), 'utf8'));

  const versions = [
    codexPlugin.version,
    qoderPlugin.version,
    qoderMarket.plugins[0].version,
    cbPlugin.version,
    cbMarket.plugins[0].version,
  ];
  assert.match(codexPlugin.version, /^\d+\.\d+\.\d+$/);
  assert.ok(versions.every((v) => v === codexPlugin.version), `版本号不一致：${versions.join(', ')}`);
});
