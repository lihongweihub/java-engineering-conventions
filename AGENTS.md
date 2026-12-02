# Java 工程规范插件

## 结构

```text
.agents/plugins/marketplace.json      Codex 本地市场清单，本目录即市场根
.codex-plugin/plugin.json             Codex 插件清单
.qoder-plugin/plugin.json             Qoder 插件清单
.qoder-plugin/marketplace.json        Qoder 市场清单
.codebuddy-plugin/plugin.json         CodeBuddy / WorkBuddy 插件清单
.codebuddy-plugin/marketplace.json    CodeBuddy / WorkBuddy 市场清单
core/reminder.md                      后续每轮的简短提醒
assets/                               插件图标（logo 512、composer 128）
hooks/                                生命周期钩子
skills/                               主技能 + 9 个主题技能 + 3 个开关技能
tests/                                钩子与配置单测
```

## 注入契约

- 注入内容直接读取主技能 `skills/java-engineering-conventions/SKILL.md` 正文（去 frontmatter），规则只有一份。
- Codex：`SessionStart`（startup/resume/clear/compact）注入主技能规则，`UserPromptSubmit` 首次注入完整规则、之后注入 `core/reminder.md`，`SubagentStart` 注入完整规则。
- CodeBuddy / WorkBuddy：`SessionStart` 与 `UserPromptSubmit` 同上；子代理走 `PreToolUse`（`Task|Agent|task|agent`）通过 `updatedInput` 改写子代理 `prompt` 并附带 `additionalContext`（引擎会丢弃 `SubagentStart` 返回值）。
- Qoder：无 `SessionStart`，由 `UserPromptSubmit` 首次注入完整规则、之后注入提醒；`PreToolUse` 的 `task|Task` 注入子代理规则。
- 宿主隔离：各钩子清单显式传入宿主标识（`codex` / `qoder` / `codebuddy`），状态、工程目录与会话 ID 严格按该宿主解析，避免跨宿主环境变量污染；WorkBuddy 优先使用引擎注入的插件数据目录。
- 触发条件：当前目录向上最多 4 层或向下最多 2 层存在 Maven/Gradle/`src/main/java` 标记、当前会话已激活规范，或用户输入命中 Java 关键词。
- 开关：提供 `java-on`、`java-off`、`java-status` 三个 `disable-model-invocation: true` 开关技能，兼容 `/java on|off|status` 与旧命令 `/ida50`。状态按宿主隔离写入各自插件数据或配置目录。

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
