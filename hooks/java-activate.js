'use strict';

/**
 * @file SessionStart 钩子
 * @description 会话启动、恢复、清空或压缩后，在 Java 工程内静默注入主技能规则。
 * 关闭状态、非 Java 工程或读取失败时保持静默，不输出任何上下文。
 */

const cfg = require('./java-config');
const { isCodex, isQoder, readStdin, writeHookOutput } = require('./java-runtime');

readStdin((data) => {
  const stateDir = cfg.getStateDir({ isCodex, isQoder });

  // 用户已通过 /java off 关闭时不注入，也不改写状态
  if ((cfg.readMode(stateDir) || 'on') === 'off') return;

  // 工程命中或已激活会话在 compact/clear/resume 重建上下文时重新注入完整规则
  const projectDir = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
  const rawSessionId = data.session_id || process.env.QODER_SESSION_ID;
  const sessionKey = cfg.sessionKey(rawSessionId, projectDir);
  const inJavaProject = Boolean(cfg.findJavaProject(projectDir));
  const wasActive = Boolean(rawSessionId && cfg.wasInjected(stateDir, sessionKey));
  if (!inJavaProject && !wasActive) return;

  // 记录默认开启状态，并标记本会话已注入完整规则，供后续轮次判断
  cfg.writeMode(stateDir, 'on');
  cfg.markInjected(stateDir, sessionKey);
  writeHookOutput('SessionStart', cfg.readCore());
});
