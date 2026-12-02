'use strict';

/**
 * @file SubagentStart / PreToolUse(Task|Agent) 钩子
 * @description 向子代理注入同一份主技能规则，保证委托出去的实现与评审遵循相同约束。
 * CodeBuddy / WorkBuddy 在 PreToolUse 中通过 updatedInput 改写子代理 prompt 并附带 additionalContext，
 * 避免引擎丢弃 SubagentStart 返回值导致子代理收不到规则；关闭状态或非 Java 工程时保持静默。
 */

const cfg = require('./java-config');
const {
  isCodeBuddy,
  isCodex,
  isQoder,
  isWorkBuddy,
  readStdin,
  writeHookOutput,
  writePreToolUseOutput,
} = require('./java-runtime');

readStdin((data) => {
  const hostFlags = { isCodex, isQoder, isCodeBuddy, isWorkBuddy };
  const stateDir = cfg.getStateDir(hostFlags);

  // 用户已关闭规范时不向子代理注入
  if ((cfg.readMode(stateDir) || 'on') === 'off') {
    return;
  }

  // 子代理继承父会话的工程目录或已激活状态，避免关键词触发场景下子代理丢失规范
  const projectDir = cfg.resolveProjectDir(data, hostFlags);
  const rawSessionId = cfg.resolveSessionId(data, hostFlags);
  const sessionKey = cfg.sessionKey(rawSessionId, projectDir);
  const inJavaProject = Boolean(cfg.findJavaProject(projectDir));
  const parentActive = Boolean(rawSessionId && cfg.wasInjected(stateDir, sessionKey));
  if (!inJavaProject && !parentActive) {
    return;
  }

  const core = cfg.readCore();
  const isPreToolUse =
    (data && data.hook_event_name === 'PreToolUse') ||
    Boolean(data && data.tool_input && typeof data.tool_input === 'object');

  if (isPreToolUse && data && data.tool_name) {
    if (!/^(?:task|agent)$/i.test(String(data.tool_name).trim())) {
      return;
    }
  }

  if ((isCodeBuddy || isWorkBuddy) && isPreToolUse) {
    const toolInput = data && data.tool_input && typeof data.tool_input === 'object' ? data.tool_input : null;
    if (toolInput && typeof toolInput.prompt === 'string') {
      const prompt = toolInput.prompt.includes('# Java 工程规范')
        ? toolInput.prompt
        : `${core}\n\n---\n\n${toolInput.prompt}`;
      writePreToolUseOutput({
        updatedInput: { ...toolInput, prompt },
      });
    }
    return;
  }

  writeHookOutput('SubagentStart', core);
});
