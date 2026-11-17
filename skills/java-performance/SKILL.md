---
name: java-performance
description: Java 代码性能与缺陷修复：循环内查询改批量、避免重复取数、复用既有工具与缓存、字典未匹配保留原值、在共同根因处修复而非调用点打补丁。排查慢查询、N+1、重复实现或修复共性 Bug 时使用；不涉及命名、注释、SQL 投影与表设计。
---

# 代码与性能

## 目标

代码优先复用既有设施、以批量方式访问数据、在形式与可读性之间选择可读性；修复缺陷时回到共同根因，而不是在调用点打补丁。

## 原则

1. **删中转变量**：删除仅用于中转且不提升可读性的局部变量。
2. **循环可保留**：普通 `for` 循环可以保留，不为形式改成 Stream。
3. **复用不重造**：优先复用项目已有工具、缓存、框架方法和依赖，不重复实现。
4. **根因处修复**：修复 Bug 时检查共享函数和全部调用方，在共同根因处一次修复。
5. **字典留原值**：未匹配到字典或映射值时保留原始代码，除非接口契约明确要求报错。
6. **先测后优**：没有证据不做微优化；先定位真实瓶颈（SQL、N+1、重复调用），再改结构。

## 约束

- 禁止在循环中逐条执行可批量获取的数据查询；先取 Map 或批量结果，再做 O(1) 查找。
- 禁止在循环里重复调用同一个无副作用且结果稳定的方法；提到循环外。
- 禁止为「看起来快」而牺牲可读性的复杂位运算或手工缓存。
- 缓存必须说明失效条件与容量边界，不引入无界本地缓存。
- 修复公共方法前先搜索全部调用方，确认改动不会破坏其他场景。

## 示例

### 循环内查询改批量

```java
List<Long> deviceIds = records.stream().map(Record::getDeviceId).distinct().toList();
Map<Long, DeviceVO> deviceById = deviceMapper.selectDeviceMap(deviceIds);
for (InspectionRecord record : records) {
    DeviceVO device = deviceById.get(record.getDeviceId());
    ...
}
```

```java
// 不推荐：N 条记录触发 N 次 SQL
for (InspectionRecord record : records) {
    DeviceVO device = deviceMapper.selectById(record.getDeviceId());
    ...
}
```

### 字典未匹配保留原始值

```java
DictItem dict = dictCache.get(record.getStatus());
// 未匹配保留原始编码，不中断接口
resultVO.setStatusName(dict == null ? record.getStatus() : dict.getName());
```

```java
// 不推荐：接口契约未要求报错，却因字典缺失让整页查询失败
DictItem dict = dictCache.get(record.getStatus());
if (dict == null) {
    throw new BusinessException("未知状态编码");
}
```

### 根因修复

```java
// 推荐：在共享的转换入口统一处理空值与编码，所有调用方同时修复
public DeviceVO toVO(Device device) {
    if (device == null) {
        return null;
    }
    ...
}
```

```java
// 不推荐：只在报错的那个调用方补判空，其他调用方继续踩同一个坑
DeviceVO vo = device == null ? null : converter.toVO(device);
```
