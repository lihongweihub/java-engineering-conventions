---
name: java-database-design
description: 表结构设计与 DDL：表职责划分、历史快照、字段类型选型、字典短码、命名族、中文注释、主键与业务编号分离、索引与约束的确认边界。设计新表、评审 DDL 或排查历史数据失真时使用；不涉及 Java 分层、Mapper SQL 写法与注释文案排版。
---

# 数据库设计

## 目标

建表前先区分业务事实、配置、执行日志、变更历史和通用审计；历史可还原、事实不冗余、选型贴语义、命名成体系，DDL 带全注释并在执行前单独确认。

## 原则

1. **事实只一份**：同一业务事实只保存一份，不为不同查询页面复制结果表。
2. **数值用定点**：金额、积分、系数和比例使用符合语义的 `numeric` 精度。
3. **注释跟建表**：DDL 为所有表和字段补充中文注释，字段注释紧随所属建表语句。
4. **键号要分离**：主键与业务编号分离；主外键类型保持一致，业务批次号使用明确名称。
5. **命名成一族**：表、字段、序列和关联字段使用一致命名族；SQL 中需要模式时使用全限定名称。
6. **历史可还原**：历史结果需要可还原时保存计算快照；历史查询不得关联可能变化的当前配置反推旧结果。
7. **状态用短码**：业务状态、来源和类型优先使用数据字典短编码；项目已有两位编码体系时使用 `varchar(2)`。
8. **快照要取舍**：能通过稳定主从关系获得的数据不重复保存；会随时间变化且影响历史解释的数据允许冗余快照。
9. **月份贴语义**：月份字段按业务语义选型。仅表示年月且不做日期运算时用规范化 `varchar(7)`（`yyyy-MM`）；需要日期运算、范围查询或与日期字段统一时用 `date`，并明确取值规则。

## 约束

- 禁止用浮点类型存储精确业务数值。
- 禁止用 `boolean` 代替可扩展业务状态。
- 禁止一张万能表同时承担业务事实、配置、执行日志、变更历史和通用审计职责。
- 生成 DDL 不等于执行数据库变更；执行前必须单独确认。
- 未确认业务规则前，不擅自添加外键、唯一、检查、索引、触发器或 `CASCADE`。
- 不为主键使用含业务含义的编号；不对主键做业务变更。
- 表名、字段名、索引名、序列名使用同一命名族；关联字段与主表主键同名同类型。

## 示例

### 历史结果保存快照

```sql
-- 考核结果表：发生时保存当期系数快照，历史可还原
CREATE TABLE biz_assess_result (
    id           numeric(20)    PRIMARY KEY,
    org_id       numeric(20)    NOT NULL,
    assess_month varchar(7)     NOT NULL,
    score        numeric(10, 2) NOT NULL,
    coefficient  numeric(6, 4)  NOT NULL
);
COMMENT ON TABLE biz_assess_result IS '考核结果表';
COMMENT ON COLUMN biz_assess_result.assess_month IS '考核月份 yyyy-MM';
COMMENT ON COLUMN biz_assess_result.score IS '当期得分';
COMMENT ON COLUMN biz_assess_result.coefficient IS '考核系数（发生时快照）';
```

```sql
-- 不推荐：缺少系数快照，历史得分依赖配置表当前值计算；配置一改，历史全变；表和字段无注释
CREATE TABLE biz_assess_result (
    id           numeric(20)    PRIMARY KEY,
    org_id       numeric(20)    NOT NULL,
    assess_month varchar(7)     NOT NULL,
    score        numeric(10, 2) NOT NULL
);
```

### 状态与数值选型

```sql
-- 推荐
CREATE TABLE biz_work_order (
    id     numeric(20)    PRIMARY KEY,
    status varchar(2)     NOT NULL,
    bonus  numeric(12, 2) NOT NULL DEFAULT 0
);
COMMENT ON COLUMN biz_work_order.status IS '工单状态（数据字典编码）';
COMMENT ON COLUMN biz_work_order.bonus IS '奖励积分';
```

```sql
-- 不推荐：boolean 无法扩展「待处理/处理中/已退回」；浮点存积分产生精度误差
CREATE TABLE biz_work_order (
    id     numeric(20) PRIMARY KEY,
    status boolean      NOT NULL,
    bonus  float8       DEFAULT 0
);
```

### 职责拆分

```text
biz_work_order        业务事实：当前状态与关键属性
biz_work_order_log    执行日志：每次处理动作与结果
biz_work_order_snap   变更历史：需要还原的字段快照
sys_dict              通用配置：状态编码与名称
```

不把上述五类内容塞进一张表，也不为每个查询页面新建结果表。
