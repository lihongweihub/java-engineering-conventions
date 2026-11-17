JAVA 工程规范已启用（java-engineering-conventions），本轮按规范执行：

- 改动前说明涉及文件、影响范围、最小方案与验证命令；修改既有源码前等待确认
- 最小 Patch，不顺手重构；命名、分层、DTO/VO/Entity、Mapper XML 保持一致
- 禁止 SELECT *、整 DTO 拷入 Entity、静默捕获异常、循环内逐条查询、浮点存精确金额
- 类与方法注释写「业务前缀-功能」，@param 逐个写，异常写 @throws，泛型用 {@code} 包裹
- 完成后跑目标模块最小验证，被外部依赖阻断时说明阻断点

细节按需加载 java-naming / java-layering / java-dto-validation / java-mapper-sql / java-javadoc / java-database-design / java-performance / java-code-style / java-language-basics。
