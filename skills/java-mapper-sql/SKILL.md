---
name: java-mapper-sql
description: MyBatis Mapper 接口与 XML SQL 规范：按需投影、禁止 SELECT *、别名对齐驼峰、动态条件位置、方法名/参数名/id/占位符/返回类型一致、分页与方言沿用既有方案。编写或调整 Mapper 方法与 XML 时使用；不涉及表结构设计、DTO 校验与注释文案。
---

# Mapper 与 SQL

## 目标

SQL 只为接口契约服务：只查返回字段、别名对齐驼峰、动态条件集中在 XML，方法各要素严格一致，分页与方言沿用项目既有方案。

## 原则

1. **分页用既有**：使用项目现有分页方案（如 `IPage` + 分页插件），不自行引入分页依赖。
2. **方言兼容**：遵循实际数据库方言，同时考虑项目 SQL 解析器兼容性；不写依赖特定版本才支持的语法。
3. **别名对驼峰**：字段别名与 Java 驼峰属性一致；动态条件集中放在 Mapper XML。
4. **字段按需查**：SQL 只查询接口实际返回的字段；`WHERE` 使用的筛选字段不必出现在 `SELECT` 中。
5. **参数安全**：一律使用 `#{}` 占位符；`${}` 仅用于无法参数化的标识符，且必须来自白名单。
6. **标签必注释**：Mapper XML 中每个顶层 SQL 标签（`<select>`、`<insert>`、`<update>`、`<delete>`）和 `<sql>` 复用片段上方都写简明中文业务用途注释。

## 约束

- 禁止 `SELECT *` 和过宽的公共字段片段。
- Mapper 方法、参数名、XML `id`、占位符、返回类型必须一致。
- 新增或修改的 Mapper XML 顶层语句与 `<sql>` 片段必须补充 `<!-- 中文业务用途 -->` 注释，说明查询或变更意图，末尾不加句号。
- 多表查询要显式写 `JOIN` 条件与筛选条件，不依赖笛卡尔积后再过滤。
- 排序字段来自前端时必须白名单映射，不能直接拼接。
- 批量写入使用项目既有批量方案，不在循环内逐条 `insert`。

## 示例

### 按需投影

```xml
<!-- 设备管理-按组织分页查询设备摘要 -->
<select id="selectDevicePage" resultType="com.xxx.vo.DeviceVO">
    SELECT d.id AS deviceId, d.name AS deviceName, d.status
    FROM dev_device d
    WHERE d.org_id = #{orgId}
</select>
```

```xml
<!-- 不推荐：SELECT * 带回大量接口不需要的字段，表结构变更即影响契约，且缺少业务用途注释 -->
<select id="selectDevicePage" resultType="com.xxx.vo.DeviceVO">
    SELECT * FROM dev_device WHERE org_id = #{orgId}
</select>
```

### 方法与 XML 一致

```java
IPage<DeviceVO> selectDevicePage(@Param("orgId") Long orgId, Page<?> page);
```

```xml
<!-- 设备管理-按组织分页查询设备 -->
<select id="selectDevicePage" resultType="com.xxx.vo.DeviceVO">
    SELECT d.id AS deviceId, d.name AS deviceName
    FROM dev_device d
    WHERE d.org_id = #{orgId}
</select>
```

```java
// 不推荐：方法名与 XML id 不一致；参数名 orgID 与占位符 #{orgId} 大小写不一致
List<DeviceVO> selectDevicePage(@Param("orgID") Long orgId);
```

### 动态条件

```xml
<!-- 设备管理-按组织与状态筛选设备列表 -->
<select id="selectDevicePage" resultType="com.xxx.vo.DeviceVO">
    SELECT d.id AS deviceId, d.name AS deviceName, d.status
    FROM dev_device d
    <where>
        d.org_id = #{orgId}
        <if test="status != null and status != ''">
            AND d.status = #{status}
        </if>
        <if test="deviceName != null and deviceName != ''">
            AND d.name LIKE CONCAT('%', #{deviceName}, '%')
        </if>
    </where>
</select>
```
