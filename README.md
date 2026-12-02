# Java 工程规范插件

面向 Codex、Qoder、CodeBuddy 与 WorkBuddy 的 Java/Spring Boot 工程规范插件：会话开始时静默注入执行流程与强制规则，并按任务方向提供 9 个主题技能。

## 特性

- **自动识别**：当前目录向上最多 4 层或向下最多 2 层存在 Maven/Gradle/`src/main/java` 标记、当前会话已激活规范，或用户输入命中 Java 关键词时启用
- **静默注入**：首次注入主技能完整规则，之后每轮只注入简短提醒，避免上下文膨胀
- **主题路由**：按任务方向加载命名、分层、DTO 校验、MyBatis SQL、Javadoc、库表设计、性能等主题技能
- **子代理覆盖**：子代理启动时注入同一套规则
- **失败开放**：钩子任何异常静默退出 0，不阻塞会话

## 目录结构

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

## 技能清单

| 技能 | 说明 |
| --- | --- |
| `java-engineering-conventions` | 总入口：执行流程、强制规则与主题路由 |
| `java-language-basics` | 语言级写法：不可变字段、Optional、Stream、异常与日志、泛型、空值边界、测试 |
| `java-code-style` | 代码组织与坏味道治理：成员顺序、方法长度、提前返回、异常可见性、魔法数字 |
| `java-naming` | 标识符命名与跨层一致性、超长名压缩、重命名残留检查 |
| `java-layering` | Controller-Service-ServiceImpl-Mapper-XML 链路与 DTO/VO/Entity 分工 |
| `java-dto-validation` | 请求 DTO 设计与参数校验分工、局部更新字段白名单 |
| `java-mapper-sql` | MyBatis Mapper 接口与 XML SQL：按需投影、禁止 SELECT *、占位符一致性 |
| `java-javadoc` | Javadoc 与 Swagger/OpenAPI 注释规范 |
| `java-database-design` | 表结构设计与 DDL：字段选型、主键与业务编号、索引与约束 |
| `java-performance` | 批量查询、N+1 排查、共性缺陷在根因处修复 |

## 安装

### 给 AI 一句话安装（推荐）

直接把下面这段话发给你的 Codex / Qoder / CodeBuddy / WorkBuddy，让 AI 识别当前宿主并执行对应安装：

```text
请帮我安装 Java 工程规范插件（仓库：https://github.com/lihongweihub/java-engineering-conventions）。先判断你当前所在的 Agent 环境（Codex / Qoder / CodeBuddy / WorkBuddy），按仓库 README.md 中对应宿主的一键安装方式执行安装；如果当前环境无法直接调用宿主插件 CLI，请直接告诉我针对当前客户端的最简安装步骤，安装完成后提醒我运行 /java status 验证。
```

### 各 Agent 一键命令速查

> 下列单行命令适用于 PowerShell 7 与 Bash；若使用 Windows PowerShell 5.1，请将 `&&` 拆分为逐行执行。

#### Codex

一键安装（从 GitHub 克隆市场快照与插件副本，不依赖本地源码目录）：

```powershell
codex plugin marketplace add lihongweihub/java-engineering-conventions --ref main && codex plugin add java-engineering-conventions@java-engineering-conventions
```

一键更新（刷新快照与插件缓存）：

```powershell
codex plugin marketplace upgrade java-engineering-conventions && codex plugin remove java-engineering-conventions@java-engineering-conventions && codex plugin add java-engineering-conventions@java-engineering-conventions
```

首次加载时 Codex 会要求信任插件钩子，信任后才执行注入。

#### Qoder

远程一键安装（加载 `.qoder-plugin/marketplace.json` 与 `.qoder-plugin/plugin.json`）：

```powershell
qoder plugins marketplace add lihongweihub/java-engineering-conventions && qoder plugins install java-engineering-conventions
```

更新市场目录：

```powershell
qoder plugins marketplace update java-engineering-conventions
```

本地目录安装（离线或开发调试）：

```powershell
qoder plugins install "<本仓库绝对路径>"
```

#### CodeBuddy CLI

终端一键安装（加载 `.codebuddy-plugin/marketplace.json` 与 `.codebuddy-plugin/plugin.json`）：

```powershell
codebuddy plugin marketplace add lihongweihub/java-engineering-conventions && codebuddy plugin install java-engineering-conventions@java-engineering-conventions
```

会话内斜杠命令安装：

```text
/plugin marketplace add lihongweihub/java-engineering-conventions
/plugin install java-engineering-conventions@java-engineering-conventions
```

本地调试可直接指定本目录加载：

```powershell
codebuddy --plugin-dir .
```

#### WorkBuddy 桌面端

- **方式一（推荐）**：直接发送上方“给 AI 一句话安装”指令，或在会话内依次执行：
  ```text
  /plugin marketplace add lihongweihub/java-engineering-conventions
  /plugin install java-engineering-conventions@java-engineering-conventions
  ```
- **方式二（界面操作）**：在左侧栏或设置中打开 **插件市场 / 专家·技能·连接器**，添加自定义市场仓库 `lihongweihub/java-engineering-conventions` 并安装 `java-engineering-conventions`。
- 请勿手动修改底层插件 JSON 配置；若安装后未立即生效，完全退出并重启客户端即可。

> Windows 环境下 CodeBuddy / WorkBuddy 钩子依赖 Git Bash 与 Node.js。

### 安装后验收

进入任意 Java 工程，发送 `/java status` 确认状态为 **已启用** 且识别到工程即完成安装。

## 开关

通用命令（经 `UserPromptSubmit` 钩子拦截，已通过单测验证）：

```text
/java on       开启
/java off      关闭
/java status   查看开关与工程识别结果
```

兼容旧命令 `/ida50`，以及仓库内置的 3 个开关技能 `java-on`、`java-off`、`java-status`（已声明 `disable-model-invocation: true`）。钩子同时兼容 `$java-*`、`/java-*`、带本插件命名空间前缀、指向本插件 `SKILL.md` 的链接以及 `selected_skills` 载荷。

> 实机验收建议在目标客户端按顺序验证：**安装 → 点选关闭 → 查状态 → 普通 Java 提示保持静默 → 重新开启 → 子代理收到规则且原本需要审批的调用仍正常弹出审批**；其中 Qoder 钩子是否透传 `selected_skills` 需以实机载荷为准。

## 开发与测试

```powershell
node --test tests/hooks.test.js
```

## 许可

[MIT](LICENSE)
