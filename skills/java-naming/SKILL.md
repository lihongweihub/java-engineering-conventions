---
name: java-naming
description: Java 标识符命名：类/方法/变量/常量/参数、跨 Controller-Service-Mapper-XML 一致、超长名压缩、重命名残留检查、API 路径风格。为新增标识符命名或执行重命名时使用；不涉及方法内部结构、SQL 写法与注释文案。
---

# 命名规范

## 目标

名称短而明确、表达业务含义，并在 Controller、Service、Mapper、XML 各层保持一致，让代码无需注释即可读出用途。

## 风格

- 类、接口、record、枚举：PascalCase。
- 方法、字段、参数、局部变量：camelCase。
- 常量：UPPER_SNAKE_CASE。
- 包名全小写，使用单数业务词，不出现下划线与大写。
- 不使用 `I` 前缀、匈牙利命名或类型后缀。

## 规则

1. **简短且达意**：使用短而明确的业务名称；删除类或上下文已表达的重复词。
2. **路径全小写**：API 路径使用全小写与短横线或项目既有风格；沿用项目已有分页与请求方式，不自行切换风格。
3. **动作加对象**：方法使用「动作 + 业务对象」，并在 Controller、Service、Mapper、XML `id` 中保持一致。
4. **查询对象名**：查询 DTO 使用 `QueryDTO`；分页语义由返回类型与参数表达，不堆 `PageQueryDTO`。
5. **变量表业务**：变量表达业务含义；类型已表明 `Map`、`List` 时不加对应后缀。
6. **名称忌冗长**：方法、变量、常量、参数、字段避免堆砌名词或整串照抄类型名；可压缩领域词，依赖类与方法的上下文不再进名称。

## 约束

- 只使用公认缩写（`config`、`calc`、`id`、`url`、`dto`、`vo`），不自造缩写。
- 标识符默认不超过 18 个字符；项目有明确长度约定时从其约定。
- 禁止 `list`、`detail`、`data`、`obj`、`temp`、`str` 等缺乏含义的孤立名称。
- 名称与业务含义不符时优先改名，不用注释补丁解释错误名称。
- 重命名时检查文件名、导入、调用方、XML、测试与文档中的旧名称残留。

## 示例

### 跨层一致

```java
// Controller / Service / ServiceImpl / Mapper 同名同参数
IPage<InspectionVO> selectInspectionPage(InspectionQueryDTO queryDTO);
```

```xml
<select id="selectInspectionPage" resultType="com.xxx.vo.InspectionVO">
    ...
</select>
```

```java
// 不推荐：孤立名称、各层不一致、冗余分页后缀
ResponseMessage<Object> getData(PageQueryDTO pageQueryDTO);
List<InspectionVO> queryList(InspectionQueryDTO queryDTO);
```

### 变量不重复类型

```java
// 推荐
Map<Long, DeviceVO> deviceById = deviceMapper.selectDeviceMap(deviceIds);
List<InspectionRecord> pendingRecords = recordMapper.selectPending();

// 不推荐
List<InspectionRecord> recordList = ...;
Map<Long, DeviceVO> dataMap = ...;
Object obj = ...;
```

### 超长名压缩

压缩手段按优先级：公认缩写 → 删除噪声词（`detail`、`info`、`data`）→ 限定条件移交参数 → 删除类内已表达的唯一概念 → 职责过多时拆分方法。

```java
// 推荐：configuration → config，删除 detail，17 个字符
public List<UserConfig> getUserConfigList(Long userId) { ... }

// 不推荐：30 个字符，超过默认上限
public List<UserConfig> getUserConfigurationDetailList(Long userId) { ... }
```

```java
// 推荐：类上下文已表达 User，查询条件交给参数
public UserInfo getUser(Long userId, String userName) { ... }
private SysUserInfoMapper userInfoMapper;

// 不推荐：方法名重复类上下文，字段名整串照抄类型名
public UserInfo getUserInfoByUserIdAndUserName(Long userId, String userName) { ... }
private SysUserInfoMapper sysUserInfoMapper;
```
