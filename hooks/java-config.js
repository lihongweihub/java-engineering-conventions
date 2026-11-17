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

// 只在明确涉及 Java/后端契约时触发，避免把普通对话卷进规则注入
const KEYWORDS = [
  'javac',
  'jvm',
  'jdk',
  'spring',
  'mybatis',
  'mybatis-plus',
  'maven',
  'gradle',
  'javadoc',
  'springboot',
  'spring boot',
  'controller',
  'serviceimpl',
  'mapper',
  '@restcontroller',
  '@requestmapping',
  'ddl',
  '建表',
  '表结构',
  '库表',
  '字段设计',
  '索引设计',
  '代码规范',
  '命名规范',
  '分层',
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
 * 解析插件状态目录：Codex 用 PLUGIN_DATA，Qoder 用配置目录，其余宿主用 Claude 配置目录。
 * @param {Object} [host] 宿主标识
 * @param {boolean} [host.isCodex] 是否为 Codex
 * @param {boolean} [host.isQoder] 是否为 Qoder
 * @returns {string} 状态目录绝对路径
 */
function getStateDir({ isCodex, isQoder } = {}) {
  if (isCodex && process.env.PLUGIN_DATA) return process.env.PLUGIN_DATA;
  if (isQoder) return getQoderDir();
  return getClaudeDir();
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
 * 写入当前模式，失败时静默忽略。
 * @param {string} stateDir 状态目录
 * @param {string} mode on 或 off
 * @returns {void}
 */
function writeMode(stateDir, mode) {
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(modePath(stateDir), mode);
  } catch (e) {
    // 状态文件尽力而为，失败不阻塞钩子
  }
}

/**
 * 从起始目录向上查找 Java 工程标记。
 * @param {string} [startDir] 起始目录，默认当前工作目录
 * @param {number} [maxDepth=4] 最大向上查找层数
 * @returns {string|null} 命中的工程根目录，未命中返回 null
 */
function findJavaProject(startDir, maxDepth = 4) {
  let dir = path.resolve(startDir || process.cwd());
  const visited = new Set();
  for (let i = 0; i <= maxDepth; i += 1) {
    if (visited.has(dir)) break;
    visited.add(dir);
    for (const marker of JAVA_PROJECT_MARKERS) {
      if (fs.existsSync(path.join(dir, marker))) return dir;
    }
    if (fs.existsSync(path.join(dir, 'src', 'main', 'java'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * 判断用户输入是否命中 Java 关键词。
 * 使用词边界匹配 java，避免误命中 javascript；同时允许「Java代码」这类中英混排。
 * @param {string} prompt 用户输入
 * @returns {boolean} 是否命中
 */
function hasJavaKeyword(prompt) {
  const text = String(prompt || '').toLowerCase();
  if (!text) return false;
  // 词边界排除 javascript，同时允许「Java代码」这类中英混排
  if (/\bjava\b/.test(text)) return true;
  return KEYWORDS.some((kw) => text.includes(kw));
}

/**
 * 解析开关命令，支持 /java on|off|status 与旧命令 /ida50。
 * 裸命令与无法识别的参数一律按 status 处理。
 * @param {string} prompt 用户输入
 * @returns {'on'|'off'|'status'|null} 命令动作，非命令返回 null
 */
function parseCommand(prompt) {
  const text = String(prompt || '').trim().toLowerCase();
  const match = text.match(/^[/@$](java|ida50)(?:\s+(\S+))?\s*$/);
  if (!match) return null;
  const arg = match[2] || 'status';
  if (arg === 'on' || arg === 'off' || arg === 'status') return arg;
  return 'status';
}

/**
 * 生成会话标记文件路径。
 * @param {string} stateDir 状态目录
 * @param {string} sessionId 会话标识
 * @returns {string|null} 标记文件绝对路径，会话标识为空时返回 null
 */
function sessionMarker(stateDir, sessionId) {
  if (!sessionId) return null;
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
  if (sessionId) return String(sessionId);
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
  if (!file) return;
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
  readCore,
  readMode,
  readReminder,
  sessionKey,
  wasInjected,
  writeMode,
};
