---
name: java-code-style
description: Java 代码组织与坏味道治理：文件与成员顺序、方法长度、提前返回、异常可见性、静态状态、魔法数字、长参数列表。编写或重构业务方法、评审可读性时使用；不涉及标识符具体命名、分层链路、SQL 与注释文本。
---

# 编码风格

## 目标

结构一致、职责清晰、状态可控，异常不被静默忽略。

## 组织与格式

- 每个文件只保留一个公共顶级类型。
- 成员顺序固定：常量 → 字段 → 构造函数 → 公共方法 → 受保护方法 → 私有方法。
- 沿用目标模块既有缩进与格式化规则，不在同一文件混用 2 与 4 个空格。
- 成员按职责分组时可加空行分隔，不为每个字段写分隔注释。

## 方法设计

- 方法保持短小、单一职责；只在确实提升可读性时提取私有方法。
- 参数超过 3～4 个或需要组合校验时，改为入参 DTO。
- 提前返回消除嵌套：先处理非法与前置于条件，正常路径保持平直。

```java
public DeviceVO getDevice(Long deviceId) {
    if (deviceId == null) {
        throw new BusinessException("设备 ID 不能为空");
    }
    try {
        return deviceMapper.selectDevice(deviceId);
    } catch (DataAccessException ex) {
        log.error("查询设备失败，deviceId={}", deviceId, ex);
        throw new BusinessException("查询设备失败", ex);
    }
}
```

```java
// 不推荐：非法条件藏在嵌套里，异常被吞，调用方拿到 null 无法区分原因
public DeviceVO getDevice(Long deviceId) {
    try {
        if (deviceId != null) {
            return deviceMapper.selectDevice(deviceId);
        }
    } catch (Exception ex) {
        // 忽略异常
    }
    return null;
}
```

## 状态与类型安全

- 禁止静态可变状态；协作对象通过依赖注入管理。
- 不使用原始类型；集合、返回值与可复用工具方法明确声明泛型参数。
- 字段无需变更时声明 `final`。

## 异常与日志

- 禁止静默捕获异常；不得以空结果伪装非法请求或处理失败。
- 领域失败使用具名业务异常；包装技术异常时保留原始异常与业务上下文。
- 日志使用参数化占位符，记录必要上下文；不记录密码、令牌等敏感信息。

## 需要避免的坏味道

- 魔法数字：提取为表达业务语义的具名常量。
- 深度嵌套：优先提前返回。
- 静默捕获块：记录并处理，或带上下文重抛。
- 静态可变状态：改为依赖注入。
- 长参数列表：使用 DTO；字段多或构建复杂时复用项目既有构建器。
- 超长方法：按「校验 / 取数 / 组装 / 落库」拆分，不按行数机械切割。
- 复制粘贴分支：合并为参数化调用，避免同一逻辑改多处。
