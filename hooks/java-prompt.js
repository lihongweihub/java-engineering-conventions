'use strict';

/**
 * @file UserPromptSubmit 钩子
 * @description 处理开关命令，并在 Java 工程或命中关键词时注入规则：
 * 每个会话首次注入完整主技能，之后每轮只注入简短提醒，控制上下文开销。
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
  const prompt = data.prompt || '';
  const command = cfg.parseCommandFromPayload(data);
  const projectDir = cfg.resolveProjectDir(data, hostFlags);
  const javaProject = cfg.findJavaProject(projectDir);
  const rawSessionId = cfg.resolveSessionId(data, hostFlags);
  const sessionId = cfg.sessionKey(rawSessionId, projectDir);

  if (command === 'conflict') {
    writeHookOutput(
      'UserPromptSubmit',
      '同时选中了多个 Java 工程规范开关技能，未执行状态变更；请每次只选择一个开关技能（java-on、java-off 或 java-status）。',
    );
    return;
  }

  if (command === 'on' || command === 'off') {
    if (!cfg.writeMode(stateDir, command)) {
      writeHookOutput('UserPromptSubmit', 'JAVA 工程规范开关写入失败，请检查插件状态目录是否可写。');
      return;
    }

    if (command === 'off') {
      writeHookOutput('UserPromptSubmit', 'JAVA 工程规范已关闭，本轮起不再注入；/java on 重新开启。');
      return;
    }

    cfg.markInjected(stateDir, sessionId);
    writeHookOutput('UserPromptSubmit', 'JAVA 工程规范已开启。\n\n' + cfg.readCore());
    return;
  }

  // /java status：报告开关状态与当前目录的工程识别结果
  if (command === 'status') {
    const mode = cfg.readMode(stateDir) || 'on';
    const isOff = mode === 'off';
    const scope = javaProject
      ? `当前目录属于 Java 工程（${javaProject}），${isOff ? '已暂停自动注入' : '每轮自动注入'}`
      : `当前目录不是 Java 工程，${isOff ? '已暂停关键词触发' : '按关键词触发'}`;
    writeHookOutput(
      'UserPromptSubmit',
      `JAVA 工程规范：${isOff ? '已关闭' : '已启用'}；${scope}。`,
    );
    return;
  }

  if ((cfg.readMode(stateDir) || 'on') === 'off') {
    return;
  }

  const alreadyInjected = cfg.wasInjected(stateDir, sessionId);
  // 同一会话一旦激活即延续提醒，避免“确认修改”等短指令断档；无 session_id 时不跨对话延续
  const continueSession = Boolean(rawSessionId && alreadyInjected);

  // 已激活会话、目录命中 Java 工程或输入命中 Java 关键词时注入，避免无关会话被规则污染
  const relevant = continueSession || Boolean(javaProject) || cfg.hasJavaKeyword(prompt);
  if (!relevant) {
    return;
  }

  if (!alreadyInjected) {
    cfg.markInjected(stateDir, sessionId);
    writeHookOutput('UserPromptSubmit', cfg.readCore());
    return;
  }

  writeHookOutput('UserPromptSubmit', cfg.readReminder());
});
