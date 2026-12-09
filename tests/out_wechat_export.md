PostgreSQL 19 GA计划于2026 年11 月19 日发布。本文基于PostgreSQL 19 RC 2 官方公告及Release Notes 整理，重点解读新版本在性能优化、存储维护、查询规划、复制、高可用和数据库运维方面的变化。当前仍处于正式版发布前阶段，具体行为和最终细节以PostgreSQL 19 GA 发布版本及官方文档为准。

![](http://127.0.0.1:8668/tests/harness_wechat_lines.html)

图1 PostgreSQL 19 全新特性总览

# 一、先聊背景：为什么PostgreSQL 19迟到了？

熟悉PostgreSQL 的朋友都知道，社区长期保持**每年发布一个大版本**的节奏。PG 19 原计划在2026 年9—10 月左右发布，但最终GA 时间调整为11 月19 日。这次调整并不是简单的开发进度延误，而是一次以稳定性为优先的发布决策。

根据全球开发组2026 年10 月15 日发布的RC 1 公告，11 月12 日有一次覆盖所有受支持版本的例行更新，其中包含大量安全修复和Bug 修复。发布团队决定将相关修复提前纳入PostgreSQL 19，在11 月12 日发布RC 2，再进行一轮候选版本验证。11 月12 日，RC 2 如期发布，官方同时确认正式版计划于11 月19 日发布。

版本时间线如下：

| **阶段** | **时间** |
| --- | --- |
| Beta 1 | 2026-06-04 |
| Beta 3 | 2026-08-13 |
| Beta 4 | 2026-09-24 |
| RC 1 | 2026-10-15 |
| RC 2 | 2026-11-12 |
| **GA****（计划）** | **2026-11-19** |

值得注意的是，PostgreSQL 19 在Beta 阶段也**撤回了一批尚未达到社区质量要求的特性**。根据Beta 4 官方公告，被撤回或移除的内容包括：

·SQL/PGQ（属性图查询）支持；

·在线启用、关闭数据校验和（data checksums）的能力；

·FOR PORTION OF子句提供的时态更新与删除；

·ALTER TABLE ... MERGE PARTITIONS与ALTER TABLE ... SPLIT PARTITIONS；

·pg_get_role_ddl()、pg_get_tablespace_ddl()、pg_get_database_ddl()三个DDL 函数。

这说明社区对新功能的取舍并不是简单追求数量，而是把稳定性、正确性和可维护性放在首位；这些特性在经过更充分的开发与评审后，仍有望在后续大版本中回归。

**笔者判断：**PG 19 的发布节奏虽有所调整，但从数据库生产应用角度看，多一轮验证远比匆忙发布更有价值。对企业用户而言，真正重要的不是大版本发布得有多快，而是新功能能否长期稳定地运行在生产环境中。

# 二、核心新特性：PG 19 的六个值得关注的方向

如果从DBA、开发人员和数据库架构师的实际工作出发，PG 19 最值得关注的变化可以归纳为六个方面：

1.I/O 性能和查询执行优化；

2.数据库维护自动化；

3.SQL 开发和数据处理能力增强；

4.逻辑复制与高可用能力完善；

5.查询优化器控制能力增强；

6.安全与可观测性提升。

![](http://127.0.0.1:8668/tests/harness_wechat_lines.html)

图2 PostgreSQL 19 核心特性结构图

## 2.1 性能与存储：异步I/O 持续进化

（1**）AIO ****自动伸缩，进一步提升I/O ****调度能力**

**PostgreSQL 18**引入了异步I/O（Asynchronous I/O，AIO）子系统，改善了数据库读取数据时的I/O 处理方式。传统同步I/O 模式下，进程发起读取请求后往往需要等待I/O 完成才能继续；异步I/O 则允许系统更好地组织和调度多个I/O 请求，提高I/O 与计算之间的重叠程度。

PG 19在此基础上继续增强。当使用io_method=worker时，系统可以根据实际需求自动管理I/O Worker 数量，新增参数包括：

·io_min_workers：最小Worker 数量；

·io_max_workers：最大Worker 数量；

·io_worker_idle_timeout：Worker 空闲超时；

·io_worker_launch_interval：Worker 启动间隔。

同时，PG 19 优化了大请求场景下的预读调度。另一个值得关注的变化是EXPLAIN ANALYZE新增IO选项，可以查看SQL 执行期间的异步I/O 活动，这对分析复杂查询的I/O 行为、判断磁盘读取瓶颈和评估AIO 效果具有实际价值。

**DBA****关注点：**AIO 并不意味着所有SQL 都会自动变快，实际效果与存储设备、操作系统、查询类型、缓存命中率以及I/O 访问模式密切相关。建议在升级测试中，针对大表扫描、分析型查询和高并发读场景进行对比测试。

**（****2****）外键约束检查性能提升**

**这是**PG 19 对OLTP 场景非常实用的一项优化。在具有外键约束的业务系统中，INSERT、UPDATE 等操作需要检查引用关系的完整性。例如，订单表引用客户表：

```sql
CREATE TABLE customers (
```

每次插入订单时，数据库都需要验证对应客户是否存在；当外键较多、写入频繁时，约束检查本身可能形成一定的性能开销。PG 19 优化了外键约束检查机制，官方测试数据显示，**在特定存在外键检查的场景下，****INSERT ****性能最高可达原来的约****2 ****倍**。

需要强调，这不是所有业务系统都能获得两倍提升，实际收益与外键数量、索引、数据分布和并发负载有关。建议重点测试订单、交易、账户、库存等具有较多关联关系的OLTP 场景。

**（****3****）查询优化器和执行器持续改进**

PG 19对优化器和执行器进行了多项改进，主要包括：

·NOT IN在能够证明NULL 不会影响语义时，转换为更高效的Anti Join；

·更多LEFT JOIN可以转换为Anti Join；

·对部分聚合操作进行提前处理（Eager Aggregation），减少连接前后需要处理的数据量；

·扩大增量排序（Incremental Sort）的适用范围；

·优化Hash Join 对NULL 连接键的处理；

·当输入被证明不可能为NULL 时，简化IS DISTINCT FROM和IS NOT DISTINCT FROM表达式；

·改善并行顺序扫描的存储读取；

·使用Radix Sort 优化排序性能；

·使用SIMD 指令加速文本和CSV 格式的COPY FROM。

这些优化的共同目标，是减少不必要的数据处理、降低查询执行开销。对DBA 来说，这类优化不一定需要修改业务SQL，但需要关注执行计划变化。建议选取核心业务SQL，在升级前后分别执行：

```css
EXPLAIN (ANALYZE, BUFFERS, WAL)
```

比较执行时间、扫描行数、Buffer 访问量、连接方式和WAL 产生情况；不要只比较SQL 总耗时，还要观察执行计划是否发生了不合理变化。

## 2.2 数据库维护：从被动维护走向更加自动化

这是我认为PG 19 最值得DBA 关注的一个方向。PostgreSQL 长期采用MVCC 多版本并发控制机制，UPDATE 和DELETE 并不会立即物理删除旧版本数据，因此需要VACUUM 持续回收空间、维护可见性信息并防止事务ID 回卷。PG 19 在这一领域有三项值得重点关注的改进。

**（1****）并行Autovacuum**

过去Autovacuum 对表进行维护时，主要依赖单个Worker 完成相应工作。PG 19 允许Autovacuum 在**索引清理阶段**使用并行Worker，新增配置包括autovacuum_max_parallel_workers以及表级参数autovacuum_parallel_workers。

此外，PG 19 引入了新的Autovacuum 评分系统，会综合考虑普通事务ID 冻结需求、Multixact 冻结需求、死元组回收需求、INSERT 触发的Vacuum 需求以及ANALYZE 统计信息更新需求，通过评分机制确定表的维护优先级。新增系统视图可查看各表的评分情况：

```sql
SELECT *
```

需要注意，并行Autovacuum 并不是整个Vacuum 流程都并行执行，它主要并行化索引清理阶段，并且受到索引大小、数量、并行配置和Worker 资源等条件限制。

**DBA****的实际价值：**对于大表、多索引、高频UPDATE/DELETE 的业务系统，索引清理阶段往往是Vacuum 的重要开销来源，并行能力有助于缩短维护时间、降低表膨胀风险。但也需要关注Worker 数量与CPU 资源、Vacuum 与业务I/O 竞争、autovacuum_vacuum_cost_limit等成本控制、长事务和复制槽对死元组回收的影响，以及事务ID 回卷风险——不能简单地认为Worker 越多越好。

**（****2****）查询即维护：扫描过程中更新可见性映射**

PG 19允许普通表扫描在满足条件时，将页面在可见性映射（Visibility Map）中标记为all-visible 状态；此前这项工作主要依赖VACUUM 和COPY FREEZE。

Visibility Map是PostgreSQL 实现Index Only Scan 的重要机制：当页面中的元组都对所有相关事务可见时，数据库就可以减少访问数据堆表的必要性。这项变化意味着数据库在正常查询过程中也能为后续查询优化创造条件，其价值不仅是减少维护工作，还可能提高后续Index Only Scan 的效率。

需要注意，页面能否被标记为all-visible 仍取决于元组的可见性条件，不能理解为任意SELECT 都会自动完成Vacuum。

**（3****）原生REPACK****：表重组能力进入数据库内核**

在PostgreSQL 中，UPDATE 和DELETE 会产生死元组，当大量数据反复更新或删除时，可能造成表和索引膨胀。普通VACUUM 可以回收死元组占用的空间、使其被后续写入复用，但通常不会将空间直接归还给操作系统；如果希望压缩表文件、重组数据，过去需要考虑VACUUM FULL、CLUSTER 或第三方工具pg_repack。

PG 19引入原生REPACK命令，将相关表重组能力整合进数据库内核，可用于回收磁盘空间、重组表内容，并可能改善查询性能。它通过重写整个表到新的磁盘文件来回收空间，从而把未使用的空间归还给操作系统。特别值得关注的是并发形式：

REPACK (CONCURRENTLY) your_table;

默认情况下REPACK 会在整个过程持有ACCESS EXCLUSIVE 锁；而CONCURRENTLY选项允许在不全程持有ACCESS EXCLUSIVE 锁的情况下完成重组——其大部分操作以SHARE UPDATE EXCLUSIVE 锁运行，仅在最后文件切换阶段短暂获取ACCESS EXCLUSIVE 锁，期间的数据变更通过逻辑解码捕获，因此能显著降低对业务读写的阻塞。

但这并不等于完全无锁、无代价。生产环境还需要关注：

·表和索引的总体大小，以及剩余磁盘空间（REPACK 会创建表和索引的副本，需要至少相当于表与索引之和的空闲空间）；

·长事务、复制槽和副本延迟，以及操作期间的I/O 压力；

·重组过程的进度和失败恢复，可通过新增视图查看：

```css
SELECT *
```

该视图可查看REPACK、CLUSTER 和VACUUM FULL 的执行进度。此外还要注意CONCURRENTLY的若干使用限制：**分区表、****UNLOGGED ****表、物化视图、缺少主键或基于索引的复制标识的表、系统目录等均不支持**，且不能在事务块中执行；同时它并非严格的MVCC 安全——如果一个并发事务使用的是REPACK 开始前获取的快照，在重组提交后可能看到空表。

**笔者判断：**原生REPACK 对长期运行的大型OLTP 数据库很有价值，它降低了表重组对业务连续性的影响，也减少了对外部工具的依赖。不过常规Autovacuum 仍然是日常维护的基础，REPACK 不应成为替代日常Vacuum 的常规手段。

**（****4****）默认****TOAST ****压缩算法改为****LZ4**

PG 19将default_toast_compression默认值从pglz调整为lz4。TOAST 是PostgreSQL 处理较大字段数据的机制，对于TEXT、JSONB 等可能包含大字段的数据类型，TOAST 压缩能够减少存储空间和I/O 开销。LZ4 通常具有更好的压缩和解压速度，因此对大字段访问频繁的业务场景具有积极意义。

需要注意两点：一是LZ4 的压缩率不一定总是优于pglz，实际空间占用取决于数据内容和压缩特征；二是这一变化主要影响新写入或重新写入的数据，并不意味着已有TOAST 数据会自动全部重新压缩。

## 2.3 开发者体验：SQL、数据处理与查询能力增强

PG 19在SQL 和开发者体验方面也增加了不少实用能力。

（1**）INSERT ... ON CONFLICT DO SELECT ... RETURNING**

过去使用UPSERT 时，通常采用如下形式，发生冲突时数据库执行UPDATE：

```bash
INSERT INTO users(id, name)
```

PG 19新增DO SELECT形式，可以在发生冲突时直接返回冲突行，并且可以选择使用FOR UPDATE或FOR SHARE锁定相关行。这为一些只需要获取现有记录、又希望避免无意义UPDATE 的业务场景，提供了更合适的SQL 表达方式。

**（2****）窗口函数支持IGNORE NULLS / RESPECT NULLS**

PG 19为lead()、lag()、first_value()、last_value()、nth_value()等窗口函数增加了NULL 处理选项。例如在分析时间序列数据时，可以忽略中间的NULL 值，获取前一个或后一个有效数据，这对时序数据分析、指标补齐和报表计算比较有价值。

**（3****）JSONPath ****字符串处理增强**

新增JSONPath 字符串方法，包括lower()、upper()、initcap()、replace()、split_part()、ltrim()、rtrim()、btrim()，可以减少复杂JSON 数据处理中对外部函数或应用层字符串处理的依赖。

**（****4****）****COPY ****性能优化和数据导出增强**

PG 19对COPY 进行了多项增强：

·使用SIMD 指令优化文本和CSV 的COPY FROM；

·支持跳过多行CSV 表头；

·支持通过ON_ERROR SET_NULL将无效输入值设置为NULL；

·COPY TO支持JSON 格式（并可用FORCE_ARRAY输出为单个JSON 数组）；

·支持直接导出分区表。

对于数据导入、批量交换、ETL 和数据迁移场景，这些功能具有直接的实用价值。

**（****5****）其他值得关注的****SQL ****和类型增强**

·新增64 位无符号OID 类型oid8；

·新增range_minus_multi()和multirange_minus_multi()，用于范围减法结果处理；

·新增日期、时间戳（含timestamptz）类型的random(min, max)；

·新增bytea与uuid类型转换；

·增强GRANT/ REVOKE的GRANTED BY能力；

·支持CHECK约束的ENFORCED / NOT ENFORCED 管理；

·PL/Python 支持事件触发器。

这些增强虽然不像REPACK 那样引人注目，但对于数据库开发、数据处理和自动化运维都有实际价值。

## 2.4 逻辑复制与高可用：更加灵活、更加易用

PG 19在逻辑复制方面有几项重要更新。

（1**）无需预先设置logical WAL ****级别即可按需启用逻辑复制**

传统情况下，逻辑复制通常要求wal_level=logical，而修改WAL 级别需要重启数据库。PG 19 增强了逻辑复制的启用机制：当wal_level=replica时，系统可以在需要时自动启用逻辑复制所需的WAL 记录能力，无需为了这一目的预先重启数据库。按正常流程创建Publication 和Subscription 时，订阅创建过程中默认会在发布端创建逻辑复制槽。

新增只读参数用于查看当前实际生效的WAL 级别，可观察其是否从replica提升为logical：

SHOW effective_wal_level;

这项功能对需要临时使用逻辑复制的场景很有意义，例如数据迁移、在线升级、数据同步、临时数据订阅和部分数据集成任务。

需要注意，这并不意味着逻辑复制无需任何预先配置：容量、WAL Sender、用户权限、网络访问等仍需满足要求，同时要关注复制槽导致的WAL 堆积风险。

**（****2****）逻辑复制支持序列值同步**

过去逻辑复制主要针对表数据变更，对于使用SERIAL 或IDENTITY 的业务系统，序列值需要额外处理。PG 19 增加了逻辑复制序列值同步能力，主要包括：支持发布序列、订阅端同步序列值、支持ALL SEQUENCES、支持REFRESH SEQUENCES，并可通过pg_get_sequence_data()查看序列同步信息。

这对在线迁移和主备切换场景具有实际意义——尤其是业务表依赖自增主键时，序列状态不一致可能导致迁移后的主键冲突。需要注意，序列同步并不意味着整个业务切换过程自动完成，切换时仍需合理安排写入停顿、最终同步和业务连接切换。

**（3****）Publication ****支持EXCEPT**

PG 19增加了EXCEPT 子句，可以在发布所有表的同时排除指定表，让逻辑复制的对象管理更加灵活：

```sql
CREATE PUBLICATION pub_all
```

**（4****）postgres_fdw ****与订阅连接增强**

PG 19对postgres_fdw 进行了改进：支持数组操作下推、能够获取外部表统计信息（通过import_stats选项）辅助本地查询规划，有助于提升跨实例的数据访问和集成效率。此外，订阅还可以通过外部服务器定义连接参数，即CREATE SUBSCRIPTION ... SERVER，从而简化凭证管理。

**（****5****）****WAIT FOR LSN****：在副本上实现****“****读己之写****”**

针对读写分离场景，PG 19 新增WAIT命令，可让会话等待指定LSN 按指定模式被写入、刷盘或回放后再继续。其基本语法为：

WAIT FOR LSN 'lsn' [ WITH ( option [, ...] ) ];

其中MODE支持standby_replay（默认，等待副本回放）、standby_write、standby_flush以及主库上的primary_flush，并可用TIMEOUT设置超时、用NO_THROW把超时或状态异常作为结果返回而非报错。典型的“读己之写”用法是：先在主库提交写入并取得LSN，再到副本执行等待，回放到位后再查询：

WAIT FOR LSN '0/303EC60';

这有效缓解了主从延迟导致“刚写完却查不到”的问题。需要注意，WAIT必须作为顶层命令执行，不能在函数、过程或DO 块中调用，也不能在当前事务持有快照时执行；若等待期间副本被提升，命令会返回not in recovery，应用需重新评估目标LSN 是否仍然有效。

## 2.5 查询优化器：从自动选择走向可控优化

这是我认为值得技术架构师特别关注的一项变化。数据库优化器的工作，是根据SQL、统计信息、索引和成本模型选择执行计划；正常情况下，优化器自动选择执行计划是最合理的方式。但在一些复杂业务场景中，可能出现数据分布变化导致计划不稳定、参数化查询在不同参数下选择不同计划、重要SQL 对计划变化非常敏感，以及成本估算与真实执行成本存在偏差等问题。

PG 19引入两个值得关注的扩展模块：

·pg_plan_advice：用于控制和稳定查询优化器的部分决策；

·pg_stash_advice：可以基于查询识别信息（query id）保存并应用相关计划建议。

这为重要SQL 的执行计划管理提供了新的工具。需要强调，它们不是简单地关闭优化器，也不是让DBA 永远手工指定执行计划，而是为特殊场景提供额外的控制能力。对于企业核心SQL，建议仍遵循以下流程：

1．使用pg_stat_statements识别重要SQL；

2．使用EXPLAIN (ANALYZE, BUFFERS)获取实际执行计划；

3．分析统计信息、索引和数据分布；

4．评估是否确实需要计划干预；

5．在测试环境验证计划建议；

6．持续监控数据分布变化和执行效果。

这项能力值得未来结合PostgreSQL 的SQL 性能管理、自动诊断和数据库智能体进一步研究。

## 2.6 安全与可观测性：提升数据库运行透明度

（1**）TLS SNI ****支持**

**PG 19**增加服务端SNI（Server Name Indication）支持。通过新增配置文件PGDATA/pg_hosts.conf，可以根据客户端请求的主机名匹配相应的证书和密钥，这对于多域名、多租户以及统一数据库接入场景有一定价值。

（2**）密码到期提醒**

**新增参数**password_expiration_warning_threshold，默认预警时间为7 天，可以在密码到期前提醒用户，改善账号生命周期管理。

（3**）MD5 ****认证进一步退场**

**MD5**密码认证在PG 18 已被标记为弃用。PG 19 在成功使用MD5 认证后会发出警告，可通过md5_password_warnings控制。同时，PG 19 移除了RADIUS 认证支持，官方给出的原因是原有RADIUS 实现仅支持UDP，存在无法通过现有方式修复的安全问题。企业升级时应提前检查认证配置，规划向SCRAM-SHA-256 等更安全方式迁移。

（**4****）新增监控视图**

**PG 19**新增多个重要的系统视图：

| **视图** | **主要用途** |
| --- | --- |
| pg_stat_lock | 按锁类型统计锁相关信息 |
| pg_stat_recovery | 查看恢复过程状态 |
| pg_stat_progress_repack | 监控REPACK 等重组任务进度 |
| pg_stat_autovacuum_scores | 查看Autovacuum 表优先级评分 |

同时，多个统计视图增加了更多任务发起来源和运行模式信息，例如pg_stat_progress_vacuum新增started_by和mode、pg_stat_progress_analyze增加任务发起信息。此外，日志级别可以按进程类型设置，VACUUM / ANALYZE 日志可以报告WAL 全页写入字节数。

这些增强有助于提高数据库运行过程的可观测性：过去DBA 可能只能看到某个维护任务正在执行，现在可以进一步了解它由谁发起、处于什么模式、产生了多少资源开销。

# 三、升级前必须留意的兼容性变化

新版本功能再多，升级也不能只关注性能提升。PG 19 有一些兼容性变化，建议DBA 在升级前重点检查。

## 3.1 JIT 默认改为禁用

PG 19将JIT 默认调整为关闭。此前JIT 根据优化器成本判断是否启用，但社区认为现有成本模型并不够可靠。对于大量运行复杂分析查询的系统，需要重新评估JIT 的配置：检查现有jit参数、识别大型分析查询、对比开启和关闭JIT 的执行耗时，再根据真实负载确定是否启用。不要认为JIT 开启就一定更快。

## 3.2 standard_conforming_strings 强制为on

PG 19强制服务器端standard_conforming_strings = on，这可能影响旧版工具生成的导出文件。官方特别提醒：如果使用旧版本pg_dump或pg_dumpall、且导出时standard_conforming_strings=off，生成的dump 文件可能无法正确导入PG 19。建议统一使用PG 19 或更新版本的备份工具，并提前在测试环境验证完整恢复过程。

## 3.3 inet / cidr 默认索引操作类发生变化

PG 19将inet和cidr类型的默认索引操作类从btree_gist调整为GiST，原因是原有btree_gist操作类存在可能漏掉应返回记录的问题，pg_upgrade会拦截使用相关旧操作类的索引。建议升级前检查inet、cidr列，使用btree_gist的相关索引、相关扩展和索引定义，确认是否需要提前重建索引，并将其列入升级前的专项检查。

## 3.4 max_locks_per_transaction 默认值调整

默认值从64 调整为128。由于锁内存分配机制也发生变化，如果希望保持旧版本相同的等效容量，需要重新评估配置，不能简单照搬原有参数值，尤其需要关注大量分区表操作、大批量DDL、单事务涉及大量对象以及使用扩展进行复杂批量维护的场景。

## 3.5 其他兼容性变化

还需要关注：

·移除RADIUS 认证和MULE_INTERNAL编码；

·数据库、角色、表空间名称不再允许包含回车和换行符；

·json_array()在无行时返回空数组，而不是NULL；

·READ ONLY 事务不能再通过postgres_fdw 修改远端数据；

·pg_stat_subscription_stats中的sync_error_count更名为sync_table_error_count；

·等待事件类型和名称发生调整。

## 3.6 升级方式

PG 19是一个大版本升级，不能像小版本升级那样只替换二进制文件，主要方式包括pg_upgrade、pg_dump/ pg_restore，以及通过逻辑复制进行迁移，具体选择应结合数据库规模、停机窗口、扩展兼容性和回退要求。

特别提醒：使用pg_upgrade时，应重点检查全文检索、pg_trgm、fuzzystrmatch 相关索引和数据；官方建议在相关场景下升级后重新建立索引，并重新计算可能受排序规则变化影响的tsvector 数据。

# 四、DBA 实战：如何验证PG 19 是否真正带来收益？

# 我建议不要仅仅通过新版本发布说明判断升级价值，而是结合实际业务负载建立一套对比测试方案。

## 4.1 性能测试

| **测试场景** | **重点观察指标** |
| --- | --- |
| 高并发INSERT | TPS、响应时间、外键检查开销 |
| 大表扫描 | I/O 吞吐、AIO Worker、Buffer 命中 |
| 复杂JOIN | 执行计划、实际行数、耗时 |
| 排序和聚合 | Sort、Hash、内存和临时文件 |
| 批量导入 | COPY 吞吐量、CPU 利用率 |

推荐使用pgbench 和实际业务SQL 进行测试。

## 4.2 维护能力测试

重点选择数据量较大、UPDATE / DELETE 频繁、索引数量较多、存在明显表膨胀、Autovacuum 维护时间较长的表，对比PG 18 和PG 19 的Vacuum 耗时、并行Worker 使用情况、死元组数量、表和索引膨胀情况、REPACK 所需时间，以及操作期间的业务响应时间。

## 4.3 复制和高可用测试

建议验证：wal_level=replica下逻辑复制的按需启用、逻辑复制序列同步、Publication 的EXCEPT 功能、WAIT FOR LSN的等待行为、主备切换期间序列状态，以及网络中断、延迟和恢复场景。不要只验证正常情况下复制成功，还需要测试异常恢复和边界条件。

## 4.4 兼容性测试

建议建立升级测试清单，覆盖：所有业务SQL、存储过程和自定义函数、第三方扩展、认证配置、备份和恢复、监控及告警、连接池和驱动、复制和高可用组件、数据库迁移脚本。

尤其要注意，PostgreSQL 核心版本升级并不意味着所有第三方扩展和外围工具都能够立即兼容。

# 五、总结：如何看待PostgreSQL 19？

# 如果用三个关键词概括PG 19，我认为是：

**第一，性能持续进化。**异步I/O 自动伸缩、外键检查优化、查询优化器改进、SIMD 加速等，进一步提高了数据库在不同负载下的执行效率。

**第二，运维更加自动化和在线化。**并行Autovacuum、自动评分、查询过程中的可见性维护、原生REPACK、免重启逻辑复制以及更丰富的监控视图，让数据库维护和管理更加灵活。

**第三，数据库能力更加可控。**pg_plan_advice、pg_stash_advice为重要SQL 的计划管理提供了新工具，逻辑复制序列同步和WAIT 命令进一步改善了数据迁移与读写一致性场景。

## 给不同角色的建议

DBA /**数据库运维人员**，重点关注：并行Autovacuum、原生REPACK、AIO 自动伸缩、逻辑复制序列同步、新增监控视图、升级兼容性检查。

**数据库开发人员**，重点关注：UPSERT 新语法、窗口函数NULL 处理、JSONPath 字符串方法、COPY 增强、查询优化器执行计划变化。

**数据库架构师和技术管理者**，重点关注：PG 19 的维护自动化能力、在线运维和业务连续性、查询计划稳定性管理、逻辑复制和数据迁移能力、升级成本及第三方生态兼容性。

## 写在最后

PostgreSQL的持续演进，并不只是增加SQL 语法或提高单项性能指标。从PG 18 的AIO，到PG 19 的自动Worker 管理、并行Autovacuum、原生REPACK，再到查询计划管理和逻辑复制能力增强，可以看到PostgreSQL 正在持续强化数据库内核的性能、自动化运维和可管理性。

对于企业用户来说，PG 19 值得关注，但没有必要在GA 发布后立即将所有核心生产数据库升级到新版本。建议先在测试环境、非核心业务环境和典型业务负载下完成验证，再根据业务收益、兼容性和运维成熟度制定升级计划。

**数据库技术的进步，最终要落到三个结果：更稳定的业务运行、更低的运维成本，以及更高的数据处理效率。**这也是我们持续关注PostgreSQL 每一个大版本演进的意义。

# 参考资料

以下优先采用PostgreSQL 官方资料，具体功能细节和兼容性要求请以官方文档为准。

1.[PostgreSQL 19 Release Notes](https://www.postgresql.org/docs/19/release-19.html)

2.[PostgreSQL 19 RC 2 Released](https://www.postgresql.org/about/news/postgresql-187-1712-1616-1520-1425-and-19-rc-2-released-3442/)

3.[PostgreSQL 19 RC 1 Released](https://www.postgresql.org/about/news/postgresql-19-rc-1-released-3409/)

4.[PostgreSQL 19 Beta 4 Released](https://www.postgresql.org/about/news/postgresql-19-beta-4-released-3386/)

5.[PostgreSQL 19 Open Items](https://wiki.postgresql.org/wiki/PostgreSQL_19_Open_Items)

6.[Upgrading to PostgreSQL 19](https://www.postgresql.org/docs/19/upgrading.html)

7.[REPACK](https://www.postgresql.org/docs/19/sql-repack.html)

8.[WAIT](https://www.postgresql.org/docs/19/sql-wait.html)

*版本说明：本文整理时间为2026 年11 月16 日，基于PostgreSQL 19 RC 2 阶段资料。正式版发布后，建议对照GA Release Notes 再进行一次核验。*

![图片](http://127.0.0.1:8668/tests/harness_wechat_lines.html)
