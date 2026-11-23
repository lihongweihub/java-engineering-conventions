# Java 工程规范插件

## 结构

```text
.agents/plugins/marketplace.json  本地市场清单，本目录即市场根
.codex-plugin/plugin.json         Codex 插件清单
.qoder-plugin/plugin.json         Qoder 插件清单
core/reminder.md                  后续每轮的简短提醒
assets/                           插件图标（logo 512、composer 128）
hooks/                            生命周期钩子
skills/                           主技能 + 9 个主题技能
tests/                            钩子与配置单测
```

## 注入契约

- 注入内容直接读取主技能 `skills/java-engineering-conventions/SKILL.md` 正文（去 frontmatter），与 ponytail 一致，规则只有一份。
- Codex：`SessionStart`（startup/resume/clear/compact）注入主技能规则，`UserPromptSubmit` 首次注入完整规则、之后注入 `core/reminder.md`，`SubagentStart` 注入完整规则。
- Qoder：无 `SessionStart`，由 `UserPromptSubmit` 首次注入完整规则、之后注入提醒；`PreToolUse` 的 `task|Task` 注入子代理规则。
- 触发条件：当前目录向上最多 4 层或向下最多 2 层存在 Maven/Gradle/`src/main/java` 标记、当前会话已激活规范，或用户输入命中 Java 关键词。
- 开关：`/java on|off|status`，兼容旧命令 `/ida50`。状态写入宿主插件数据目录。

## 约束

- 钩子必须失败开放：任何异常静默退出 0，不阻塞会话；stdin 1 秒兜底。
- 输出统一走 `hooks/java-runtime.js`，不直接 `console.log`。
- 新增规则时先判断是否属于常驻级；示例与模板放进对应主题技能，避免每轮注入膨胀。
- 修改 `skills/java-engineering-conventions/SKILL.md` 后同步检查 `core/reminder.md` 是否仍覆盖最关键的禁止项与自查点。

## 验证

```powershell
node --test tests/hooks.test.js
```

通过 GitHub 仓库安装（Codex 克隆市场快照与插件副本）：

```powershell
codex plugin marketplace add lihongweihub/java-engineering-conventions --ref main
codex plugin add java-engineering-conventions@java-engineering-conventions
```

推送新版本后刷新快照与插件缓存：

```powershell
codex plugin marketplace upgrade java-engineering-conventions
codex plugin remove java-engineering-conventions@java-engineering-conventions
codex plugin add java-engineering-conventions@java-engineering-conventions
```

首次加载时 Codex 会要求信任插件钩子，信任后才执行注入。
