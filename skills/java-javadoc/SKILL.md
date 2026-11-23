---
name: java-javadoc
description: Javadoc 与 Swagger/OpenAPI 注释规范：类/方法/字段首句格式、业务前缀、@param/@return/@throws、泛型 {@code} 包裹、get/set 行注释、局部变量与关键逻辑注释、注解版本对应、过时注释清理。编写或评审 Java 注释时使用；不涉及命名、SQL 与分层。
---

# 注释规范

## 目标

注释是接口契约的组成部分：类注释说明职责，方法注释说明业务目的与契约，模型类和字段补充中文说明；标签使用标准 Javadoc 小写，格式统一、不引入新依赖，并随代码演进同步清理。

## 原则

1. **模型类说明**：Entity、DTO、VO 的类和字段补充中文说明。
2. **清理旧注释**：修改代码时同步检查过时、错误和复制粘贴形成的注释。
3. **注释即契约**：Service 接口的方法注释必须明确说明方法功能和返回类型。
4. **注解宜复用**：使用项目已有 Swagger/OpenAPI 注解描述字段，不为注释引入新依赖。
5. **分层差异化**：Controller 写包含统一响应包装的返回类型；Service、Mapper 写实际业务返回类型。
6. **行注释克制**：方法内部存在关键业务规则、特殊分支或不易理解的处理逻辑时添加行注释；不为显而易见的代码逐行复述。
7. **实现必注释**：ServiceImpl 中所有方法都必须补充方法注释；重写接口的方法简要说明具体实现逻辑，非重写方法和私有辅助方法说明自身职责。
8. **注释分层次**：首句只定性核心目的；可选第二句概括处理边界；具体约束（参数非空、取值范围、异常条件）写入 `@param` 与 `@throws`，不挤进首句。
9. **首句表意图**：方法注释首句概括业务目的与职责，禁止「查询并计算并写入…」「先做 A 然后做 B」等复述底层动作的流水账；实现方式变化时注释不应失效。

## 业务前缀

注释概要由「业务名称 + 半角连字符 `-` + 功能说明」组成；前缀表示业务归属，不使用 Controller、Service 等技术分层名称。分隔符两侧不加空格，已有正确前缀不重复添加。

前缀不是固定分类表：用户指定时用指定值；未指定时依据业务归属、项目规范与同类代码确定；归属不明、存在多种口径或需要新增分类时先确认，不自行创造前缀。不得照抄「业务前缀」「功能说明」等模板文字，也不使用花括号占位符。

| 业务归属 | 前缀示例 | 概要示例 |
| --- | --- | --- |
| 用户管理 | `用户管理-` | `用户管理-查询用户详情` |
| 巡检管理 | `巡检管理-` | `巡检管理-分页查询巡检记录` |

### 选择与实际使用

- 用户指定 `用户管理-` 时，概要写作 `用户管理-查询用户详情`，再次处理不重复添加前缀。
- 同一业务链路的 Controller、Service、ServiceImpl、Mapper、Entity、DTO、VO 保持前缀一致。
- 共享组件按自身业务归属确定前缀，不因被某个业务调用而改用调用方前缀。
- 字段及 get/set 继续使用字段含义（如 `用户姓名`），`@param id` 使用 `用户标识`。

### 适用范围

| 内容 | 前缀规则 |
| --- | --- |
| 类注释首句 | 必须添加，覆盖业务类、接口及模型类 |
| 方法注释首句 | 必须添加，覆盖重写方法及私有辅助方法；get/set 使用字段规则 |
| Swagger/OpenAPI 概要 | 分组名称、接口概要及模型说明必须添加 |
| 字段及 get/set 注释 | 不加业务前缀，保留字段含义 |
| 局部变量与逻辑行注释 | 不加业务前缀，保留业务含义与处理意图 |
| Javadoc 契约标签 | `@param`、`@return`、`@throws` 不加业务前缀 |

只调整任务涉及的类、方法及其直接关联说明，不为统一前缀批量改动无关业务。

## 标签与格式

- 块标签使用标准小写：`@author`、`@since`、`@version`、`@param`、`@return`、`@throws`；日期值统一 `yyyy/MM/DD`。
- 类注释必须包含 `@author`、`@since` 与 `@version`；新增或修改的业务方法（含接口方法、重写方法、私有辅助方法，不含普通 getter/setter）必须包含 `@author`、`@since`，并按实际签名补全 `@param`、`@return`、`@throws`。
- `@return` 写实际完整类型，泛型用 `{@code ...}` 包裹。
- `@Override` 且返回 `void` 的方法不写 `@return`。
- 说明文本末尾不加句号；方法说明不使用「@description」等描述标签，首行直接写业务前缀与功能。
- 方法概要禁用绑定实现的动词（「写入」「入库」「保存到」），改用「记录」「留痕」「处理」等抽象动词。
- 修改既有文件时，同步将本次触及的类与方法上的旧大写或非标准标签（如 `@Author`、`@Date`、`@Return`、`@Description`）规范为标准小写 Javadoc，不扩散改动无关文件。

## Swagger/OpenAPI 一致性

复用项目已有注解，不新增插件或依赖，不混用 Swagger 2 与 OpenAPI 3。先确认目标工程使用的版本：

| 文档内容 | Swagger 2 | OpenAPI 3 |
| --- | --- | --- |
| 分组名称 | `@Api(tags = "业务前缀-分组说明")` | `@Tag(name = "业务前缀-分组说明")` |
| 接口概要 | `@ApiOperation(value = "业务前缀-功能说明")` | `@Operation(summary = "业务前缀-功能说明")` |
| 模型说明 | `@ApiModel(value = "业务前缀-模型说明", description = "业务前缀-模型说明")` | 类级 `@Schema(name = "业务前缀-模型说明", description = "业务前缀-模型说明")` |
| 字段说明 | `@ApiModelProperty(value = "字段说明")` | 字段级 `@Schema(description = "字段说明")` |

- 接口概要与对应方法 Javadoc 首句一致；模型说明与对应模型类 Javadoc 首句一致。
- 模型标识必须填写：`@ApiModel.value` 与 `@Schema.name` 和 `description` 使用同一文案（业务前缀-模型说明），两者保持一致；不得留空或改写成类名，否则会导致 Apifox 等工具导入时识别不到模型定义。
- 同一类的分组名称与类职责概要一致；已有多个业务分组时逐项按归属处理，不合并分组。
- 详细说明（`notes`、`description`）用于边界和契约，不机械重复前缀或概要。
- 不修改已有且正确的 `@ApiModel.value`、`@Schema.name`、`operationId`、参数名、字段名或接口路径等标识；`value` 缺失时按同一模型说明补齐。

## 模板

类注释：

```java
/**
 * 用户管理-用户信息管理
 * @author lihongwei
 * @since 2026/09/06
 * @version 1.0
 */
```

方法注释（无参数）：

```java
/**
 * 用户管理-分页查询用户
 * @author lihongwei
 * @since 2026/09/06
 * @return {@code ResponseMessage<IPage<ResultVO>>}
 */
```

方法注释（带参数与异常契约）：

```java
/**
 * 用户管理-分页查询用户
 * @author lihongwei
 * @since 2026/09/06
 * @param queryDTO 查询条件，分页边界由 Controller 校验
 * @return {@code ResponseMessage<IPage<ResultVO>>}
 * @throws ServiceException 查询条件不合法时抛出
 */
```

get/set 行注释（未使用 Lombok 时）：

```java
/** 用户姓名 */
private String userName;

/** 用户姓名 */
public String getUserName() {
    return userName;
}

/** 用户姓名 */
public void setUserName(String userName) {
    this.userName = userName;
}
```

## 示例

### ServiceImpl 重写方法

重写接口的方法要说明具体实现逻辑，不能只复制接口注释或省略注释。

```java
/**
 * 巡检管理-分页查询巡检记录
 * <p>按设备分组并过滤已删除数据
 * @author lihongwei
 * @since 2026/09/06
 * @return {@code IPage<InspectionVO>}
 */
@Override
public IPage<InspectionVO> pageInspection(InspectionQueryDTO queryDTO) { ... }
```

```java
// 不推荐：未补充实现边界；泛型未用 {@code} 包裹
/**
 * 巡检管理-分页查询巡检记录
 * @return IPage<InspectionVO>
 */
```

### Controller 与 Service 返回类型差异

```java
// Controller
/**
 * 巡检管理-分页查询巡检记录
 * @return {@code ResponseMessage<IPage<InspectionVO>>}
 */
@GetMapping("/inspection/page")
public ResponseMessage<IPage<InspectionVO>> pageInspection(InspectionQueryDTO queryDTO) { ... }

// Service 接口
/**
 * 巡检管理-分页查询巡检记录
 * @return {@code IPage<InspectionVO>}
 */
IPage<InspectionVO> pageInspection(InspectionQueryDTO queryDTO);
```

### 意图优先

```java
/**
 * 配置管理-记录配置的变更流水
 * <p>解析配置项新旧状态及变更摘要，触发留痕
 * @param before 变更前配置快照
 * @param after 变更后配置快照
 * @param currentUser 当前操作人上下文
 * @throws ServiceException 缺少变更前快照时抛出
 */
@Override
public void recordChange(BizConfig before, BizConfig after, UserVO currentUser) { ... }
```

```java
// 不推荐：过程式流水账，「写入」绑定直写实现；大写自定义标签；void 冗余 @return
/**
 * 配置管理-根据配置变更生成并写入变更记录
 * @Author lihongwei
 * @Return {@code void}
 */
```

### 局部变量与关键逻辑

```java
// 推荐：写业务含义与意图
// 上月封账日期，超过后不允许补录
LocalDate cutoffDate = configService.getCutoffDate();

// 已删除数据保留原始编码参与统计，不中断分页
if (Objects.equals(record.getDelFlag(), DELETED)) {
    continue;
}
```

```java
// 不推荐：只复述字段名或显而易见的代码
// 封账日期
LocalDate cutoffDate = configService.getCutoffDate();
// 判断 delFlag 是否等于 DELETED
if (Objects.equals(record.getDelFlag(), DELETED)) { ... }
```

### Javadoc 与 Swagger 概要一致

```java
/**
 * 用户管理-用户信息管理
 * @author lihongwei
 * @since 2026/10/02
 * @version 1.0
 */
@Api(tags = "用户管理-用户信息管理")

/**
 * 用户管理-查询用户详情
 * @param id 用户标识
 * @return {@code ResponseMessage<UserVO>}
 */
@ApiOperation(value = "用户管理-查询用户详情")

/**
 * 用户管理-用户详情
 * @version 1.0
 */
@ApiModel(value = "用户管理-用户详情", description = "用户管理-用户详情")

/** 用户姓名 */
@ApiModelProperty(value = "用户姓名")
private String userName;
```

项目已使用 OpenAPI 3 时，对应写作：

```java
@Tag(name = "用户管理-用户信息管理")
@Operation(summary = "用户管理-查询用户详情")
@Schema(name = "用户管理-用户详情", description = "用户管理-用户详情")
@Schema(description = "用户姓名")
```
