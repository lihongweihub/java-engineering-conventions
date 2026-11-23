---
name: java-layering
description: Java/Spring 后端链路分层与对象职责：Controller-Service-ServiceImpl-Mapper-XML 链路、DTO/VO/Entity 分工、多表查询返回 VO、Mapper 拆分时机、禁止重复 DAO 层。搭建新接口、规划包结构或判断对象该放哪一层时使用；不涉及字段校验规则、SQL 细节与表结构。
---

# 分层与对象职责

## 目标

沿用项目现有技术分层，不为单页或小功能复制多套目录；请求沿统一链路完成，对象职责单一、返回契约清晰。

## 标准链路

```text
Controller -> Service -> ServiceImpl -> Mapper -> Mapper XML
```

典型目录：

```text
controller
service
service/impl
mapper
entity
dto
vo
constant
enums
```

## 对象职责

1. **入参对象化**：使用 `DTO` 接收请求参数；查询对象以 `QueryDTO` 结尾。
2. **返回即契约**：使用 `VO` 表达具体接口返回契约；多表查询必须返回 VO。
3. **实体一对一**：`Entity` 一对一映射数据库表，不混入多表展示字段。
4. **共用再拆分**：小业务优先共用一个 Mapper；只有职责或数据源明显分离时再拆分。
5. **链路要完整**：Controller → Service → ServiceImpl → Mapper → XML 各层到位，不跨层直连。
6. **继承要审慎**：字段高度重合时可沿用项目既有 VO 继承方式，但 SQL 仍只查询接口需要的字段；先检查继承字段是否会污染 JSON 契约。

## 约束

- 禁止新增与 Mapper 职责重复的 DAO 层。
- 禁止为尚未确认的功能创建接口、空实现、工厂或扩展点。
- 不为一个页面复制一份 Controller/Service/Mapper 目录。
- 新增辅助类、统计类或内部承载对象前先核对目标模块现有目录，优先放入职责匹配的既有包（如 `util`、`support`、`vo`）；确需新建包时，先说明职责及现有包无法复用的原因并等待确认。
- Controller 不写业务规则，Service 不拼装 HTTP 响应，Mapper 不承载业务判断。

## 示例

### 多表查询返回 VO

```java
// VO 承载多表展示字段
public class UserDetailVO {
    private Long userId;
    private String userName;
    private String deptName;
}
```

```xml
<select id="selectUserDetail" resultType="com.xxx.vo.UserDetailVO">
    SELECT u.id AS userId, u.name AS userName, d.name AS deptName
    FROM sys_user u
    LEFT JOIN sys_dept d ON u.dept_id = d.id
    WHERE u.id = #{userId}
</select>
```

```java
// 不推荐：把部门字段混入 Entity 并直接返回，破坏表一对一映射与 JSON 契约
public class SysUser {
    private Long id;
    private String name;
    private String deptName;
}
```

### Mapper 拆分时机

```java
// 推荐：巡检小模块一个 Mapper 承载全部查询
public interface InspectionMapper {
    IPage<InspectionVO> pageInspection(InspectionQueryDTO queryDTO);
    List<InspectionVO> selectInspections(Long deviceId);
}
```

```java
// 不推荐：为单页功能冗余拆分，并新增与 Mapper 重复的 DAO 层
public interface InspectionDao { ... }
public interface InspectionPageMapper { ... }
```
