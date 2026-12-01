'use strict';

/**
 * @file 宿主识别与钩子输出适配
 * @description 识别 Codex、Qoder、Copilot、Cursor 与原生 Claude，并按各宿主要求的 JSON 结构输出上下文。
 */

const fs = require('fs');

/** 是否运行在 VS Code Copilot 宿主 */
const isCopilot = Boolean(process.env.COPILOT_PLUGIN_DATA);

/** 是否运行在 Codex 宿主，Codex 会注入 PLUGIN_DATA */
const isCodex = !isCopilot && Boolean(process.env.PLUGIN_DATA);

/** 是否运行在 Qoder 宿主，Qoder 会注入 QODER_SESSION_ID */
const isQoder = !isCopilot && !isCodex && Boolean(process.env.QODER_SESSION_ID);

/** 是否运行在 Cursor 宿主 */
const isCursor = !isCopilot && !isCodex && !isQoder && Boolean(process.env.CURSOR_VERSION);

/**
 * 同步写出到标准输出。
 * 钩子随后立即 process.exit，异步管道写会在退出时丢内容。
 * @param {string} text 待输出文本
 * @returns {void}
 */
function writeOut(text) {
  fs.writeSync(1, text);
}

/**
 * 按宿主约定的结构输出钩子上下文。
 * @param {'SessionStart'|'UserPromptSubmit'|'SubagentStart'} event 钩子事件名
 * @param {string} [context] 注入上下文，为空时输出空对象
 * @returns {void}
 */
function writeHookOutput(event, context) {
  if (!context) {
    if (isCursor) {
      return;
    }
    writeOut('{}');
    return;
  }
  if (isCodex || isQoder) {
    writeOut(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: event,
          additionalContext: context,
        },
      }),
    );
    return;
  }
  if (isCopilot) {
    writeOut(JSON.stringify(event === 'SessionStart' ? { additionalContext: context } : {}));
    return;
  }
  if (isCursor) {
    const output = { additional_context: context };
    if (event === 'UserPromptSubmit') {
      output.continue = true;
    }
    writeOut(JSON.stringify(output));
    return;
  }
  // 原生 Claude：SessionStart / UserPromptSubmit 接受裸文本，SubagentStart 需要 JSON
  if (event === 'SubagentStart') {
    writeOut(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: event, additionalContext: context },
      }),
    );
    return;
  }
  writeOut(context);
}

/**
 * 读取 stdin 中的钩子载荷并处理。
 * 容忍 UTF-8 BOM；1 秒内没有 EOF 也继续执行，避免钩子挂住会话；处理完统一退出 0。
 * @param {function(Object): void} onDone 载荷解析完成后的回调
 * @returns {void}
 */
function readStdin(onDone) {
  let input = '';
  let done = false;
  const finish = () => {
    if (done) {
      return;
    }
    done = true;
    let data = {};
    try {
      data = JSON.parse(input.replace(/^\uFEFF/, '')) || {};
    } catch (e) {
      data = {};
    }
    try {
      onDone(data);
    } catch (e) {
      // 静默失败：钩子异常不能影响会话
    }
    process.exit(0);
  };
  process.stdin.on('data', (chunk) => {
    input += chunk;
  });
  process.stdin.on('end', finish);
  process.stdin.on('error', finish);
  setTimeout(finish, 1000);
}

module.exports = {
  isCodex,
  isCursor,
  isQoder,
  readStdin,
  writeHookOutput,
};
