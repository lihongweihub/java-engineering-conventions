'use strict';

/**
 * @file UserPromptSubmit 钩子
 * @description 处理开关命令，并在 Java 工程或命中关键词时注入规则：
 * 每个会话首次注入完整主技能，之后每轮只注入简短提醒，控制上下文开销。
 */

const cfg = require('./java-config');
const { isCodex, isQoder, readStdin, writeHookOutput } = require('./java-runtime');

readStdin((data) => {
  const stateDir = cfg.getStateDir({ isCodex, isQoder });
  const prompt = data.prompt || '';
  const command = cfg.parseCommand(prompt);
  const projectDir = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
  const javaProject = cfg.findJavaProject(projectDir);
  const rawSessionId = data.session_id || process.env.QODER_SESSION_ID;
  const sessionId = cfg.sessionKey(rawSessionId, projectDir);

  // /java off：关闭注入，后续轮次直接静默返回
  if (command === 'off') {
    cfg.writeMode(stateDir, 'off');
    writeHookOutput('UserPromptSubmit', 'JAVA 工程规范已关闭，本轮起不再注入；/java on 重新开启。');
    return;
  }

  // /java on：重新开启并立即注入完整规则，同时标记本会话已注入
  if (command === 'on') {
    cfg.writeMode(stateDir, 'on');
    cfg.markInjected(stateDir, sessionId);
    writeHookOutput('UserPromptSubmit', 'JAVA 工程规范已开启。\n\n' + cfg.readCore());
    return;
  }

  // /java status：报告开关状态与当前目录的工程识别结果
  if (command === 'status') {
    const mode = cfg.readMode(stateDir) || 'on';
    const scope = javaProject
      ? `当前目录属于 Java 工程（${javaProject}），每轮自动注入`
      : '当前目录不是 Java 工程，按关键词触发';
    writeHookOutput(
      'UserPromptSubmit',
      `JAVA 工程规范：${mode === 'off' ? '已关闭' : '已启用'}；${scope}。`,
    );
    return;
  }

  if ((cfg.readMode(stateDir) || 'on') === 'off') return;

  const alreadyInjected = cfg.wasInjected(stateDir, sessionId);
  // 同一会话一旦激活即延续提醒，避免“确认修改”等短指令断档；无 session_id 时不跨对话延续
  const continueSession = Boolean(rawSessionId && alreadyInjected);

  // 已激活会话、目录命中 Java 工程或输入命中 Java 关键词时注入，避免无关会话被规则污染
  const relevant = continueSession || Boolean(javaProject) || cfg.hasJavaKeyword(prompt);
  if (!relevant) return;

  if (!alreadyInjected) {
    cfg.markInjected(stateDir, sessionId);
    writeHookOutput('UserPromptSubmit', cfg.readCore());
    return;
  }

  writeHookOutput('UserPromptSubmit', cfg.readReminder());
});
