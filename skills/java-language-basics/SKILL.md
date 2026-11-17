---
name: java-language-basics
description: Java 语言级写法规范：不可变字段、Optional、Stream、异常与日志、泛型、空值边界、JUnit 5/AssertJ/Mockito 测试。编写或重构普通 Java/Spring 方法、排查 NPE、包装异常、拆分 Stream 时使用；不涉及分层链路、命名、SQL 与表设计。
---

# Java 语言级写法

## 目标

写法清晰、状态可控、类型安全、失败可观察。优先可读与可维护，不做未被证明必要的微优化。

## 不可变与状态

- 字段无变更需求时声明 `final`；集合字段优先返回不可变视图，避免外部修改内部状态。
- 需要值语义的小对象优先用 `record`；实体、DTO 的可变性服从框架与序列化约束。
- 禁止静态可变状态；协作对象通过构造注入或依赖注入获取。

```java
public record Money(BigDecimal amount, Currency currency) {}

public class MarketService {
    private final MarketRepository marketRepository;

    public MarketService(MarketRepository marketRepository) {
        this.marketRepository = marketRepository;
    }
}
```

## Optional

- `find*` 类查询返回 `Optional`，不要返回 `null` 表达「可能不存在」。
- 用 `map` / `filter` / `orElseThrow` 取值，禁止先 `isPresent()` 再 `get()`。

```java
Optional<Market> market = marketRepository.findBySlug(slug);
return market
    .map(MarketResponse::from)
    .orElseThrow(() -> new MarketNotFoundException(slug));
```

## Stream

- 只用于转换、过滤、聚合，管道保持短；嵌套或需要中间状态时改回普通循环。
- 循环体内要抛受检异常、要提前 `break`、要复用局部变量时，普通 `for` 更清楚，不必改成 Stream。
- 不为了「函数式」而在循环内做远程调用或数据库查询。

```java
List<String> names = markets.stream()
    .map(Market::name)
    .filter(Objects::nonNull)
    .toList();
```

## 异常

- 领域失败用非受检的具名业务异常，例如 `MarketNotFoundException`、`OrderStateException`。
- 包装技术异常时保留原始异常与业务上下文，不吞掉堆栈。
- 避免宽泛的 `catch (Exception ex)`；仅在统一入口处兜底并记录后重抛。
- 禁止静默捕获，也禁止用空结果伪装失败。

```java
try {
    return marketMapper.selectBySlug(slug);
} catch (DataAccessException ex) {
    log.error("查询市场失败，slug={}", slug, ex);
    throw new MarketQueryException(slug, ex);
}
```

## 泛型与类型

- 不使用原始类型，集合、返回值、可复用工具方法都声明泛型参数。
- 需要约束时使用有界泛型，而不是在方法体里强转。

```java
public <T extends Identifiable> Map<Long, T> indexById(Collection<T> items) { ... }
```

## 空值与边界

- 只在无法避免时接受 `@Nullable`；其余参数与返回值默认非空。
- 外部输入在边界处校验（Controller 的 Bean Validation），内部调用信任已校验的契约。
- 不在深层逻辑里反复判空弥补上游缺失的校验。

## 日志

- 使用参数化占位符，不拼接字符串。
- 记录可定位问题的键值上下文；不记录密码、令牌、身份证号等敏感信息。

```java
private static final Logger log = LoggerFactory.getLogger(MarketService.class);
log.info("fetch_market slug={}", slug);
log.error("failed_fetch_market slug={}", slug, ex);
```

## 测试

- JUnit 5 + AssertJ 写流畅断言；Mockito 做替身，尽量不 partial mock。
- 测试保持确定性，不依赖真实时间、网络和外部服务；不写隐藏的 `sleep`。
- 断言业务结果与边界，不为覆盖率堆无意义用例。
