---
name: java-dto-validation
description: 请求 DTO 设计与参数校验：Controller/Service 校验分工、DTO 复用与拆分时机、可空字段包装类型、局部更新字段白名单、启停接口幂等。实现新增/修改/启停/查询接口或排查「未提交字段被覆盖」时使用；不涉及分层目录规划、SQL 与注释文案。
---

# DTO、校验与更新

## 目标

请求校验按层分工：Controller 拦格式，Service 拦业务；DTO 保持签名稳定、按需拆分；更新只写允许修改的字段，启停保持幂等。

## 原则

1. **可空用包装**：接收可空值时优先使用包装类型，避免基本类型默认值被误更新。
2. **复用保稳定**：查询条件即使暂时较少，也可使用 DTO 保持方法签名稳定；优先复用语义一致的现有 DTO。
3. **共用慎拆分**：简单的新增、修改、启停可共用 DTO，但按操作分别校验字段；当字段、权限或校验规则明显分化时再拆 DTO。
4. **校验分两层**：Controller 校验外部请求的格式、必填项与分页边界；Service 校验业务规则、状态流转与操作场景所需字段。
5. **注解优先**：格式校验用 Bean Validation（`@NotNull`、`@NotBlank`、`@Size`、`@Min`），不手写重复判断；业务校验写显式判断并抛出业务异常。

## 约束

- 禁止把非法请求伪装成成功的空结果。
- 禁止无白名单地把整个 DTO 复制到 Entity。
- 启停接口必须传目标状态保证幂等，不依赖旧状态直接取反。
- 局部更新时显式构造 Entity，只设置主键和允许修改的字段。
- 分页参数在 Controller 校验上下限，Service 不再重复解析。

## 示例

### 局部更新白名单

```java
SysUser entity = new SysUser();
entity.setId(queryDTO.getId());
entity.setRemark(queryDTO.getRemark());
entity.setUpdateTime(LocalDateTime.now());
userMapper.updateById(entity);
```

```java
// 不推荐：整 DTO 无白名单复制，状态、密码等未提交字段可能被覆盖
SysUser entity = new SysUser();
BeanUtils.copyProperties(queryDTO, entity);
userMapper.updateById(entity);
```

### 启停幂等

```java
public void changeStatus(StatusChangeDTO changeDTO) {
    deviceMapper.updateStatus(changeDTO.getId(), changeDTO.getTargetStatus());
}
```

```java
// 不推荐：依赖旧状态取反，并发或重复请求会来回翻转
Device device = deviceMapper.selectById(changeDTO.getId());
device.setStatus(STATUS_ENABLED.equals(device.getStatus()) ? STATUS_DISABLED : STATUS_ENABLED);
deviceMapper.updateById(device);
```

### 校验分工

```java
// Controller：只拦格式与边界
@PostMapping("/device/page")
public ResponseMessage<IPage<DeviceVO>> pageDevice(@Valid @RequestBody DeviceQueryDTO queryDTO) { ... }

// Service：拦业务规则
public IPage<DeviceVO> pageDevice(DeviceQueryDTO queryDTO) {
    if (queryDTO.getOrgId() == null) {
        throw new BusinessException("组织不能为空");
    }
    ...
}
```
