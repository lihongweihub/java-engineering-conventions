'use strict';

/**
 * @file SessionStart 钩子
 * @description 会话启动、恢复、清空或压缩后，在 Java 工程内静默注入主技能规则。
 * 关闭状态、非 Java 工程或读取失败时保持静默，不输出任何上下文。
 */

const cfg = require('./java-config');
const {
  isCodeBuddy,
  isCodex,
  isQoder,
  isWorkBuddy,
  readStdin,
  writeHookOutput,
} = require('./java-runtime');

readStdin((data) => {
  const hostFlags = { isCodex, isQoder, isCodeBuddy, isWorkBuddy };
  const stateDir = cfg.getStateDir(hostFlags);

  if ((cfg.readMode(stateDir) || 'on') === 'off') {
    return;
  }

  // 工程命中或已激活会话在 compact/clear/resume 重建上下文时重新注入完整规则
  const projectDir = cfg.resolveProjectDir(data, hostFlags);
  const rawSessionId = cfg.resolveSessionId(data, hostFlags);
  const sessionKey = cfg.sessionKey(rawSessionId, projectDir);
  const inJavaProject = Boolean(cfg.findJavaProject(projectDir));
  const wasActive = Boolean(rawSessionId && cfg.wasInjected(stateDir, sessionKey));
  if (!inJavaProject && !wasActive) {
    return;
  }

  // 开关只由显式命令写入，避免并发启动覆盖用户选择
  cfg.markInjected(stateDir, sessionKey);
  writeHookOutput('SessionStart', cfg.readCore());
});
