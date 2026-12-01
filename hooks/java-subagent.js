'use strict';

/**
 * @file SubagentStart / PreToolUse(Task) 钩子
 * @description 向子代理注入同一份主技能规则，保证委托出去的实现与评审遵循相同约束。
 * 关闭状态或非 Java 工程时保持静默。
 */

const cfg = require('./java-config');
const { isCodex, isQoder, readStdin, writeHookOutput } = require('./java-runtime');

readStdin((data) => {
  const stateDir = cfg.getStateDir({ isCodex, isQoder });

  // 用户已关闭规范时不向子代理注入
  if ((cfg.readMode(stateDir) || 'on') === 'off') {
    return;
  }

  // 子代理继承父会话的工程目录或已激活状态，避免关键词触发场景下子代理丢失规范
  const projectDir = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
  const rawSessionId = data.session_id || process.env.QODER_SESSION_ID;
  const sessionKey = cfg.sessionKey(rawSessionId, projectDir);
  const inJavaProject = Boolean(cfg.findJavaProject(projectDir));
  const parentActive = Boolean(rawSessionId && cfg.wasInjected(stateDir, sessionKey));
  if (!inJavaProject && !parentActive) {
    return;
  }

  writeHookOutput('SubagentStart', cfg.readCore());
});
