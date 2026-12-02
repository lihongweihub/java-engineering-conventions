'use strict';

/**
 * @file 宿主识别与钩子输出适配
 * @description 优先按钩子清单显式传入的宿主标识判定运行环境，未显式传入时退回环境变量探测，
 * 并按各宿主要求的 JSON 结构统一写出上下文。
 */

const fs = require('fs');

/**
 * 从命令行参数 --host 或环境变量 JAVA_CONVENTIONS_HOST 读取显式宿主标识。
 * @returns {string} 规范化后的宿主名，未指定时返回空串
 */
function readExplicitHost() {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--host' && argv[i + 1]) {
      return String(argv[i + 1]).trim().toLowerCase();
    }
    if (argv[i].startsWith('--host=')) {
      return argv[i].slice('--host='.length).trim().toLowerCase();
    }
  }
  return String(process.env.JAVA_CONVENTIONS_HOST || '').trim().toLowerCase();
}

/**
 * 判断当前 CodeBuddy 系列进程是否运行在 WorkBuddy 内置引擎中。
 * @returns {boolean} 命中 WorkBuddy 特征时返回 true
 */
function hasWorkBuddySignal() {
  if (
    process.env.WORKBUDDY_PLUGIN_ROOT ||
    process.env.WORKBUDDY_PLUGIN_DATA ||
    process.env.WORKBUDDY_CONFIG_DIR ||
    process.env.WORKBUDDY_PROJECT_DIR ||
    process.env.WORKBUDDY_SESSION_ID
  ) {
    return true;
  }
  const paths = [
    process.env.CODEBUDDY_PLUGIN_DATA,
    process.env.CODEBUDDY_PLUGIN_ROOT,
    process.env.CODEBUDDY_CONFIG_DIR,
  ];
  return paths.some((value) => /workbuddy/i.test(String(value || '')));
}

/**
 * 解析当前宿主类型：优先显式声明，避免终端继承其他宿主环境变量导致串宿主。
 * @returns {'codex'|'qoder'|'workbuddy'|'codebuddy'|'copilot'|'cursor'|'claude'} 宿主标识
 */
function detectHost() {
  const explicit = readExplicitHost();
  if (explicit === 'codex' || explicit === 'qoder' || explicit === 'workbuddy' || explicit === 'copilot' || explicit === 'cursor' || explicit === 'claude') {
    return explicit;
  }
  if (explicit === 'codebuddy') {
    return hasWorkBuddySignal() ? 'workbuddy' : 'codebuddy';
  }
  if (process.env.COPILOT_PLUGIN_DATA) {
    return 'copilot';
  }
  if (process.env.PLUGIN_DATA) {
    return 'codex';
  }
  if (process.env.QODER_SESSION_ID) {
    return 'qoder';
  }
  if (hasWorkBuddySignal()) {
    return 'workbuddy';
  }
  if (
    process.env.CODEBUDDY_PLUGIN_ROOT ||
    process.env.CODEBUDDY_PLUGIN_DATA ||
    process.env.CODEBUDDY_CONFIG_DIR ||
    process.env.CODEBUDDY_PROJECT_DIR ||
    process.env.CODEBUDDY_SESSION_ID
  ) {
    return 'codebuddy';
  }
  if (process.env.CURSOR_VERSION) {
    return 'cursor';
  }
  return 'claude';
}

const host = detectHost();
const isCopilot = host === 'copilot';
const isCodex = host === 'codex';
const isQoder = host === 'qoder';
const isWorkBuddy = host === 'workbuddy';
const isCodeBuddy = host === 'codebuddy';
const isCursor = host === 'cursor';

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
 * @param {'SessionStart'|'UserPromptSubmit'|'SubagentStart'|'PreToolUse'} event 钩子事件名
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
  if (isCodex || isQoder || isCodeBuddy || isWorkBuddy) {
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
  // 原生 Claude：SessionStart / UserPromptSubmit 接受裸文本，SubagentStart / PreToolUse 需要 JSON
  if (event === 'SubagentStart' || event === 'PreToolUse') {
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
 * 输出 PreToolUse 结构的入参改写结果，用于 CodeBuddy / WorkBuddy 向子代理透传规范。
 * 不返回 permissionDecision，完整保留宿主自身的审批与权限决策流程。
 * @param {Object} options 输出参数
 * @param {Object} options.updatedInput 改写后的工具入参
 * @returns {void}
 */
function writePreToolUseOutput({ updatedInput } = {}) {
  if (!updatedInput) {
    writeOut('{}');
    return;
  }
  writeOut(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        updatedInput,
      },
    }),
  );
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
  host,
  isCodeBuddy,
  isCodex,
  isCopilot,
  isCursor,
  isQoder,
  isWorkBuddy,
  readStdin,
  writeHookOutput,
  writePreToolUseOutput,
};
