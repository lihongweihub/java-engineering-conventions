'use strict';

/**
 * @file 共享配置解析
 * @description 负责状态目录、模式开关、Java 工程判定、关键词触发、会话标记与注入内容读取。
 * 所有路径均按宿主插件数据目录解析；任何读写失败都不得阻塞钩子执行。
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

/** 模式开关文件名，内容为 on 或 off */
const STATE_FILE = '.java-conventions-mode';

/** 会话注入标记目录名，按会话或项目维度记录是否已注入完整规则 */
const SESSION_DIR = 'java-conventions-sessions';

/** 主技能路径，注入内容直接取自主技能正文 */
const MAIN_SKILL = path.join(__dirname, '..', 'skills', 'java-engineering-conventions', 'SKILL.md');

/** 每轮提醒路径，首次注入后替代完整规则 */
const REMINDER = path.join(__dirname, '..', 'core', 'reminder.md');

/** 识别 Maven / Gradle 工程的标记文件 */
const JAVA_PROJECT_MARKERS = [
  'pom.xml',
  'build.gradle',
  'build.gradle.kts',
  'settings.gradle',
  'settings.gradle.kts',
  'mvnw',
  'mvnw.cmd',
  'gradlew',
  'gradlew.bat',
];

/** 向下探测时跳过的非工程目录，避免遍历大目录拖慢钩子 */
const SKIP_SCAN_DIRS = new Set([
  'node_modules',
  'target',
  'build',
  'dist',
  'out',
  'logs',
  'vendor',
  'coverage',
  'ai-workspace',
  '__pycache__',
  'venv',
]);

// 需词边界保护的英文/缩写关键词：既支持中英混排（如「查VO字段」），又避免误命中 avoid/invoice 等普通英文词
const WORD_KEYWORDS = [
  'javac',
  'jvm',
  'spring',
  'springboot',
  'mybatis',
  'maven',
  'gradle',
  'javadoc',
  'controller',
  'serviceimpl',
  'mapper',
  'entity',
  'dto',
  'vo',
  'pojo',
  'sql',
  'ddl',
  'swagger',
  'openapi',
  'lombok',
  'npe',
];

// JDK 支持紧跟版本号的写法，例如 JDK17
const WORD_KEYWORD_RE = new RegExp(`(?<![a-z0-9_])(?:${WORD_KEYWORDS.join('|')}|jdk[0-9]*)(?![a-z0-9_])`);

// 含符号或中文短语的关键词，直接做子串匹配
const PHRASE_KEYWORDS = [
  'mapper.xml',
  'mybatis-plus',
  'spring boot',
  '@restcontroller',
  '@requestmapping',
  '@service',
  '@mapper',
  '@transactional',
  '@override',
  '@author',
  '@param',
  '建表',
  '表结构',
  '库表',
  '字段设计',
  '索引设计',
  '代码规范',
  '命名规范',
  '分层',
  '空指针',
  '实体类',
  '映射文件',
];

/**
 * 解析 Claude 配置目录。
 * @returns {string} 配置目录绝对路径
 */
function getClaudeDir() {
  return process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
}

/**
 * 解析 Qoder 配置目录。
 * @returns {string} 配置目录绝对路径
 */
function getQoderDir() {
  return process.env.QODER_CONFIG_DIR || path.join(os.homedir(), '.qoder');
}

/**
 * 解析 CodeBuddy 配置目录。
 * @returns {string} 配置目录绝对路径
 */
function getCodeBuddyDir() {
  return process.env.CODEBUDDY_CONFIG_DIR || path.join(os.homedir(), '.codebuddy');
}

/**
 * 解析 WorkBuddy 配置目录。
 * @returns {string} 配置目录绝对路径
 */
function getWorkBuddyDir() {
  return process.env.WORKBUDDY_CONFIG_DIR || path.join(os.homedir(), '.workbuddy');
}

/**
 * 解析插件状态目录：按宿主严格隔离，避免继承其他宿主环境变量导致状态串写。
 * WorkBuddy 内置引擎可能提供 CODEBUDDY_PLUGIN_DATA，优先使用引擎插件数据目录。
 * @param {Object} [host] 宿主标识
 * @param {boolean} [host.isCodex] 是否为 Codex
 * @param {boolean} [host.isQoder] 是否为 Qoder
 * @param {boolean} [host.isCodeBuddy] 是否为 CodeBuddy
 * @param {boolean} [host.isWorkBuddy] 是否为 WorkBuddy
 * @returns {string} 状态目录绝对路径
 */
function getStateDir({ isCodex, isQoder, isCodeBuddy, isWorkBuddy } = {}) {
  if (isCodex) {
    return process.env.PLUGIN_DATA || getClaudeDir();
  }
  if (isQoder) {
    return getQoderDir();
  }
  if (isWorkBuddy) {
    return process.env.WORKBUDDY_PLUGIN_DATA || process.env.CODEBUDDY_PLUGIN_DATA || getWorkBuddyDir();
  }
  if (isCodeBuddy) {
    return process.env.CODEBUDDY_PLUGIN_DATA || getCodeBuddyDir();
  }
  return getClaudeDir();
}

/**
 * 按当前宿主隔离解析项目目录，避免跨宿主环境变量污染工程识别。
 * @param {Object} [data] 钩子 stdin 载荷
 * @param {Object} [host] 宿主标识
 * @param {boolean} [host.isCodex] 是否为 Codex
 * @param {boolean} [host.isQoder] 是否为 Qoder
 * @param {boolean} [host.isCodeBuddy] 是否为 CodeBuddy
 * @param {boolean} [host.isWorkBuddy] 是否为 WorkBuddy
 * @returns {string} 项目目录路径
 */
function resolveProjectDir(data, { isCodex, isQoder, isCodeBuddy, isWorkBuddy } = {}) {
  const cwd = (data && data.cwd) || process.cwd();
  if (isCodex || isQoder) {
    return cwd;
  }
  if (isWorkBuddy) {
    return process.env.WORKBUDDY_PROJECT_DIR || process.env.CODEBUDDY_PROJECT_DIR || cwd;
  }
  if (isCodeBuddy) {
    return process.env.CODEBUDDY_PROJECT_DIR || cwd;
  }
  return process.env.CLAUDE_PROJECT_DIR || cwd;
}

/**
 * 按当前宿主隔离解析原始会话标识。
 * @param {Object} [data] 钩子 stdin 载荷
 * @param {Object} [host] 宿主标识
 * @param {boolean} [host.isCodex] 是否为 Codex
 * @param {boolean} [host.isQoder] 是否为 Qoder
 * @param {boolean} [host.isCodeBuddy] 是否为 CodeBuddy
 * @param {boolean} [host.isWorkBuddy] 是否为 WorkBuddy
 * @returns {string} 会话标识，无则返回空串
 */
function resolveSessionId(data, { isCodex, isQoder, isCodeBuddy, isWorkBuddy } = {}) {
  if (data && data.session_id) {
    return String(data.session_id);
  }
  if (isCodex) {
    return '';
  }
  if (isQoder) {
    return process.env.QODER_SESSION_ID || '';
  }
  if (isWorkBuddy) {
    return process.env.WORKBUDDY_SESSION_ID || process.env.CODEBUDDY_SESSION_ID || '';
  }
  if (isCodeBuddy) {
    return process.env.CODEBUDDY_SESSION_ID || '';
  }
  return '';
}

/**
 * 拼接模式开关文件路径。
 * @param {string} stateDir 状态目录
 * @returns {string} 开关文件绝对路径
 */
function modePath(stateDir) {
  return path.join(stateDir, STATE_FILE);
}

/**
 * 读取当前模式，缺失或读取失败时返回 null。
 * @param {string} stateDir 状态目录
 * @returns {string|null} on、off 或 null
 */
function readMode(stateDir) {
  try {
    return fs.readFileSync(modePath(stateDir), 'utf8').trim() || null;
  } catch (e) {
    return null;
  }
}

/**
 * 保存当前开关状态，供后续钩子读取。
 * @param {string} stateDir 状态目录
 * @param {string} mode on 或 off
 * @returns {boolean} 是否写入成功
 */
function writeMode(stateDir, mode) {
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(modePath(stateDir), mode);
  } catch (e) {
    return false;
  }
  return true;
}

/**
 * 判断单个目录本身是否包含 Java 工程标记。
 * @param {string} dir 待检测目录
 * @returns {boolean} 命中返回 true
 */
function hasJavaProjectMarker(dir) {
  for (const marker of JAVA_PROJECT_MARKERS) {
    if (fs.existsSync(path.join(dir, marker))) {
      return true;
    }
  }
  return fs.existsSync(path.join(dir, 'src', 'main', 'java'));
}

/**
 * 从起始目录先向上、再有限向下查找 Java 工程标记。
 * 向上覆盖子模块内启动的场景；向下最多 2 层覆盖工作区聚合外壳目录（如 code/<repo>/pom.xml）。
 * @param {string} [startDir] 起始目录，默认当前工作目录
 * @param {number} [maxDepth=4] 最大向上查找层数
 * @param {number} [downDepth=2] 最大向下查找层数
 * @returns {string|null} 命中的工程根目录，未命中返回 null
 */
function findJavaProject(startDir, maxDepth = 4, downDepth = 2) {
  const origin = path.resolve(startDir || process.cwd());
  let dir = origin;
  const visited = new Set();
  for (let i = 0; i <= maxDepth; i += 1) {
    if (visited.has(dir)) {
      break;
    }
    visited.add(dir);
    if (hasJavaProjectMarker(dir)) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }

  if (downDepth <= 0) {
    return null;
  }

  // 向下广度优先探测，跳过隐藏目录与已知构建/依赖目录，限制目录数避免拖慢钩子
  const MAX_SCAN_DIRS = 60;
  let scanned = 0;
  const queue = [{ dir: origin, depth: 0 }];
  while (queue.length > 0 && scanned < MAX_SCAN_DIRS) {
    const current = queue.shift();
    if (current.depth >= downDepth) {
      continue;
    }
    let entries;
    try {
      entries = fs.readdirSync(current.dir, { withFileTypes: true });
    } catch (e) {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      if (entry.name.startsWith('.') || SKIP_SCAN_DIRS.has(entry.name.toLowerCase())) {
        continue;
      }
      scanned += 1;
      if (scanned > MAX_SCAN_DIRS) {
        break;
      }
      const child = path.join(current.dir, entry.name);
      if (hasJavaProjectMarker(child)) {
        return child;
      }
      if (current.depth + 1 < downDepth) {
        queue.push({ dir: child, depth: current.depth + 1 });
      }
    }
  }
  return null;
}

/**
 * 判断用户输入是否命中 Java 关键词。
 * 支持 Java17、.java 文件与中英混排，并用词边界区分 JavaScript 等英文词。
 * @param {string} prompt 用户输入
 * @returns {boolean} 是否命中
 */
function hasJavaKeyword(prompt) {
  const text = String(prompt || '').toLowerCase();
  if (!text) {
    return false;
  }
  if (/(?<![a-z])java(?![a-z])/.test(text)) {
    return true;
  }
  if (WORD_KEYWORD_RE.test(text)) {
    return true;
  }
  return PHRASE_KEYWORDS.some((kw) => text.includes(kw));
}

/**
 * 解析开关命令，支持：
 * 1. 补全选中的扁平技能命令：$java-on / /java-off / /java-engineering-conventions:java-status（含 Markdown 链接包装）
 * 2. 传统空格参数命令：/java on|off|status 与旧命令 /ida50
 * 裸命令与无法识别的参数一律按 status 处理。
 * @param {string} prompt 用户输入
 * @returns {'on'|'off'|'status'|null} 命令动作，非命令返回 null
 */
/**
 * 校验 Markdown 技能链接目标是否指向本插件对应的开关技能文件，拒绝外链与无关路径。
 * @param {string} target 链接目标路径
 * @param {'on'|'off'|'status'} action 显示名对应的开关动作
 * @returns {boolean} 合法返回 true
 */
function isPluginSkillLinkTarget(target, action) {
  const raw = String(target || '').trim();
  if (!raw || /^(?:https?|mailto|javascript):/i.test(raw)) {
    return false;
  }
  const normalized = raw.replace(/^file:\/\//i, '').replace(/\\/g, '/').toLowerCase();
  return normalized === `skills/java-${action}/skill.md` || normalized.endsWith(`/skills/java-${action}/skill.md`);
}

function parseCommand(prompt) {
  const text = String(prompt || '').trim().toLowerCase();
  const plainMatch = text.match(/^[/@$](?:java-engineering-conventions:)?(?:java|ida50)-(on|off|status)$/);
  if (plainMatch) {
    return plainMatch[1];
  }
  const linkMatch = text.match(
    /^\[[/@$](?:java-engineering-conventions:)?(?:java|ida50)-(on|off|status)\]\(([^)\s]+)\)$/,
  );
  if (linkMatch) {
    return isPluginSkillLinkTarget(linkMatch[2], linkMatch[1]) ? linkMatch[1] : null;
  }
  const match = text.match(/^[/@$](java|ida50)(?:\s+(\S+))?\s*$/);
  if (!match) {
    return null;
  }
  const arg = match[2] || 'status';
  if (arg === 'on' || arg === 'off' || arg === 'status') {
    return arg;
  }
  return 'status';
}

/**
 * 从结构化技能选择项中提取本插件专属开关动作，要求携带本插件命名空间，避免同名本地技能误触。
 * @param {string|Object} item selected_skills 中的单项
 * @returns {'on'|'off'|'status'|null} 动作名或 null
 */
function parseQualifiedSelectedSkill(item) {
  let raw = '';
  let namespace = '';
  if (typeof item === 'string') {
    raw = item;
  } else if (item && typeof item === 'object') {
    raw = item.name || item.id || item.skill || '';
    namespace = item.plugin || item.namespace || '';
  }
  const text = String(raw).trim().toLowerCase();
  if (!text) {
    return null;
  }
  const qualified = text.match(/^java-engineering-conventions:(?:java|ida50)-(on|off|status)$/);
  if (qualified) {
    return qualified[1];
  }
  if (String(namespace).trim().toLowerCase() === 'java-engineering-conventions') {
    const bare = text.match(/^(?:java|ida50)-(on|off|status)$/);
    return bare ? bare[1] : null;
  }
  return null;
}

/**
 * 从钩子完整载荷中解析开关命令：合并 prompt 与 selected_skills 两种输入来源并去重，
 * 同时命中多个不同开关动作时返回 conflict，由调用方提示且不修改状态。
 * @param {Object} [data] 钩子 stdin 载荷
 * @returns {'on'|'off'|'status'|'conflict'|null} 命令动作，非命令返回 null
 */
function parseCommandFromPayload(data) {
  if (!data || typeof data !== 'object') {
    return null;
  }
  const actions = new Set();
  const fromPrompt = parseCommand(data.prompt);
  if (fromPrompt) {
    actions.add(fromPrompt);
  }
  const selected = Array.isArray(data.selected_skills) ? data.selected_skills : [];
  for (const item of selected) {
    const action = parseQualifiedSelectedSkill(item);
    if (action) {
      actions.add(action);
    }
  }
  if (actions.size === 0) {
    return null;
  }
  if (actions.size > 1) {
    return 'conflict';
  }
  return actions.values().next().value;
}

/**
 * 生成会话标记文件路径。
 * @param {string} stateDir 状态目录
 * @param {string} sessionId 会话标识
 * @returns {string|null} 标记文件绝对路径，会话标识为空时返回 null
 */
function sessionMarker(stateDir, sessionId) {
  if (!sessionId) {
    return null;
  }
  const { createHash } = require('crypto');
  const key = createHash('sha1').update(String(sessionId)).digest('hex');
  return path.join(stateDir, SESSION_DIR, key);
}

/**
 * 生成会话键：优先使用宿主下发的 session_id，缺失时退回项目目录，避免每轮重复注入完整规则。
 * @param {string} [sessionId] 宿主下发的会话标识
 * @param {string} [projectDir] 项目目录
 * @returns {string} 会话键
 */
function sessionKey(sessionId, projectDir) {
  if (sessionId) {
    return String(sessionId);
  }
  return 'cwd:' + path.resolve(projectDir || process.cwd()).toLowerCase();
}

/**
 * 判断当前会话是否已注入过完整规则。
 * @param {string} stateDir 状态目录
 * @param {string} sessionId 会话键
 * @returns {boolean} 已注入返回 true
 */
function wasInjected(stateDir, sessionId) {
  const file = sessionMarker(stateDir, sessionId);
  return Boolean(file && fs.existsSync(file));
}

/**
 * 记录当前会话已注入完整规则，失败时静默忽略。
 * @param {string} stateDir 状态目录
 * @param {string} sessionId 会话键
 * @returns {void}
 */
function markInjected(stateDir, sessionId) {
  const file = sessionMarker(stateDir, sessionId);
  if (!file) {
    return;
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '1');
  } catch (e) {
    // 标记失败只会导致多注入一次，可接受
  }
}

/**
 * 移除 Markdown 文件头部的 YAML frontmatter。
 * 与 ponytail 一致：注入内容直接取自主技能正文，避免规则出现两份。
 * @param {string} text Markdown 原文
 * @returns {string} 去除 frontmatter 后的正文
 */
function stripFrontmatter(text) {
  return text.replace(/^---[\s\S]*?---\s*/, '').trim();
}

/**
 * 读取主技能正文，用于会话启动、首次提问与子代理注入。
 * @returns {string} 规则正文
 */
function readCore() {
  return stripFrontmatter(fs.readFileSync(MAIN_SKILL, 'utf8'));
}

/**
 * 读取每轮提醒正文。
 * @returns {string} 提醒正文
 */
function readReminder() {
  return stripFrontmatter(fs.readFileSync(REMINDER, 'utf8'));
}

module.exports = {
  findJavaProject,
  getStateDir,
  hasJavaKeyword,
  markInjected,
  parseCommand,
  parseCommandFromPayload,
  readCore,
  readMode,
  readReminder,
  resolveProjectDir,
  resolveSessionId,
  sessionKey,
  wasInjected,
  writeMode,
};
