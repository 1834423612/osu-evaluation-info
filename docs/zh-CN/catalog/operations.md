# 课程同步运维

[English](../../catalog/operations.md) · 简体中文

首次部署或升级时显式运行 `pnpm catalog:migrate`；计划任务不执行 DDL。同步使用独立 `osu_catalog` schema，按学期、校区和学科分区发现、分页、重试、核对计数，并将断点与数据一起提交。未完成任务默认续跑，`--new-run` 明确开始新一轮。

只有完整分区和父子身份校验通过后才能原子发布不可变版本。advisory lock 避免重叠；事务和连接有边界，不在外部请求期间持有长事务。失败扫描不能替换可用副本。

课程和班次版本永久保留，旧清理选项不删除已发布数据。每学期选择最近完整主版本；当前删改反映在新目录，旧收藏可恢复其最近完整历史副本。官方学期消失只改变来源状态，不清空本地归档。迁移第 4 版增加学期主版本与完整官方学期观察。

GitHub 课程任务按纽约时间每四小时调度。实际执行可能延迟，页面以同步时间为准。空位仍由浏览器实时查询，目录同步不能提供实时席位保证。更多恢复规则见同目录 `lifecycle.md`。

## 覆盖保护与恢复

发布前的覆盖校验和发布触发器，逐学期比较候选目录与该学期最近一次已接受的版本。迁移 16 使用运行 ID 和学期索引读取班次，包含已打包归档的班次，并沿用学期、校区和学科的原有阈值。从 schema 13 或预发布的 14、15 升级时运行一次 `pnpm catalog:migrate`，迁移命令会获取目录维护锁。迁移更新覆盖校验函数和读取视图，保留原有列与授权，无需重写快照、增加索引或重建搜索。旧数据中的空校区或学科分别计数，不会与汇总行混淆。先前在 `coverage-validation` 失败的任务沿用既有检查点恢复规则。校验超时期间仍可使用最近一次已接受的目录。

升级同步器前运行 `pnpm catalog:migrate` 安装第 7 版迁移。数据库发布触发器也保护旧版同步程序：逐学期对照上一版被接受的目录，拒绝整个学期或校区消失、学期或校区 section 数减少超过 20% 且至少减少 20 个，以及单个校区学科减少超过 50% 且至少减少 10 个。小幅变化和新学期仍可发布。大规模真实撤课需要人工调查；计划任务没有绕过保护的开关。

官方总数自洽并不代表数据完整。2026 年 11 月 22 日，Spring 2027 的 Columbus 从 25,524 个 section 降为 10,931，Mansfield 消失；通过上一版完整归档恢复搜索。仅核对计数和摘要无法区分这类来源故障与真实删除。

先调查可疑发布，再应用恢复。将 `RUN_UUID` 替换为准确的运行 ID：

```sh
node scripts/catalog/recover_snapshot.mjs --run RUN_UUID
node scripts/catalog/recover_snapshot.mjs --run RUN_UUID --apply --backup .cache/catalog-quarantine.json
pnpm search:prepare
```

第一条命令只输出计划。应用要求检测到覆盖退化、每个学期都有前一版可用发布，且目标仍是相关学期的当前主版本。恢复持有维护锁，先以 0600 权限独占创建元数据备份，再通过事务把异常运行标为 failed。原始课程、section、发布标记、索引和变更历史都保留；隔离后的已发布源记录仍不可修改。查询与变更动态排除隔离版本，指向隔离版本的旧游标需要重启查询。完整数据库备份仍需单独保存：不可变历史和元数据恢复文件不能防止数据库丢失。

维护任务按发布时间检查每学期最近三个已接受版本的索引，修复缺失或损坏的产物。在同一事务内删除失败且未发布的清单，并回收失去引用的块。隔离的发布不占已接受版本的名额。访客搜索读取预建索引，若加载失败，未固定游标的搜索最多尝试同学期两个较早的已接受版本。分页固定使用原版本，结果保留实际快照时间。元数据、连接等待和详情共用 28 秒总预算，单版本读取最多 6 秒。搜索 CDN 缓存 30 秒，另有 60 秒后台重验证窗口。这些回退仍依赖数据库可连接。

学期列表中的 null 占位会被计数并忽略；其他异常学期或筛选项以明确的数据错误终止，避免写入。JSON 日志包含重试次数、端点、HTTP 状态、受限的学期／校区／学科／页码、发布差异和回退版本 ID；不记录查询正文、响应全文和数据库凭据。最终错误记录失败阶段并脱敏连接凭据。

请求超时为 30 秒，同步请求总预算为 30 分钟，为 70 分钟 workflow 留出维护时间。HTTP 传输错误、408、429、5xx 最多尝试五次，Retry-After 最多等待 30 秒；永久 HTTP 错误和异常响应封装直接失败。

课程 workflow 保持仅按纽约时间 00:17、04:17、08:17、12:17、16:17、20:17 调度，不增加 push、PR 或手动触发，也不执行迁移。摘要分别报告课程同步、RMP 映射、历史回填、索引和校历状态，并附各维护日志末尾 40 行，每行最多 1,000 字符；管道保留失败退出码。结构化错误还展示操作、来源请求、JSON 字段、期望／实际值、记录 ID 和校验器文件／行号；已核验的父子差异单独列表。同步失败后仍修复被接受的旧发布索引。历史回填预算或语句超时回滚未完成学期并记录延期，其他异常仍使任务失败。

官方父课程可能与当前班级的学科／课号不一致。受限调和要求选中学科筛选项的名称与班级两个学科名称一致，显式课程 ID 相同，学期、开课号、父级键有效，且班级两个课号字段相同。原父级身份保留在 `officialParentIdentity`；无法核验的分歧仍失败。另见[有日期的来源与存档对比](source-audit-2026-11-25.md)和[只读复现命令](scheduled-sync.md#排查失败的运行)。

运行时选取缓存 Node 24，必要时下载并校验官方 Node 24.18.1；pnpm 使用 `package.json` 固定的准确版本，当前为 12.18.0。课程 workflow 的 shell 检出核对准确提交，不需要放宽仓库 Actions 策略；私有仓库另需带身份的检出。

## 命令与格式示例

以下示例与英文版使用相同命令、字段和参数；运行前按上文核对环境与影响范围。

```sh
pnpm catalog:migrate
pnpm catalog:sync
```

```sh
CATALOG_DATABASE_TEST=1 node --test tests/catalog/snapshots.integration.test.mjs
```

```sh
CATALOG_DATABASE_TEST=1 node --test tests/catalog/*.test.mjs
```

```sh
CATALOG_LIVE_TEST=1 node --test tests/catalog/live-sync.integration.test.mjs
```

## 课程更新记录

课程第 5 版迁移增加只追加的变化记录；完整目录发布后按学期对比，可独立续跑，不因对比失败使目录失效。回填预算、接口限制和检测时间口径见 [课程更新记录](changes.md)。

## 共享归档迁移

课程迁移 8–13 安装共享内容和归档块、变化断点、历史搜索索引及按学期维护功能。读取端继续使用 `course_snapshots`、`section_snapshots` 的原列名和原数据，包括每条观测的 `fetched_at`。底层热表名以 `_snapshot_rows` 结尾。写入端按 SHA-256 查找已有静态 JSON，并比对 JSON 内容后复用。每次官方同步依然完整核对目录清单和班次数量。

每学期按发布时间和运行 ID 取最近三个已接受版本，保留在带索引的热表内。一次运行覆盖多个学期时，可让其中一个学期留热，同时归档另一个学期的旧记录。失败运行不占热版本名额。维护任务在运行开始满六小时后才可归档，每次取一个学期最多 256 条按键排序的记录，按官方页的精确采集时间分组。相同静态组共用带索引的成员，每份观测保留运行、学期、块和采集时间。组内出现变化时存储新块。

每页归档单独获取目录写入锁、校验完整逻辑行并提交。查询和备份在迁移途中也能读到一致的快照。写入器持锁时，归档任务让出执行机会。隔离发布后需要递补较旧版本，或从两代策略升级时发现第三代已经归档，维护程序按块核对并恢复热表。在维护追赶期间，快照视图仍可读取。空间增量取决于内容变化、分组稳定性、采集时间数量和发布频率。

1. 在还原的数据库上演练。保留经过还原验证的迁移前备份，包含依赖 schema、授权和发布记录。分别测量 `pg_total_relation_size` 和选定格式的备份文件。
2. 安排短暂写入切换窗口。执行 `pnpm catalog:migrate` 前停止或等待旧写入进程结束，装好新维护程序再启用同步。旧写入器的表 upsert 无法用于新的只读视图。从第 7 版升级时，迁移 8–13 由运维显式执行，共用目录维护锁。迁移 8 重命名底层表、重新绑定普通依赖视图、延续整表读取授权，对旧行先添加待验证约束。原内联内容可立即读取。自定义行安全、列授权或物化视图依赖需单独迁移。DDL 需要短暂排他锁。
3. 使用独立角色时，用网站实际角色验证对两个快照视图和 `search_artifact_payloads` 的 **SELECT**。写入端使用迁移所有者或对新增表、函数及自增序列有适当权限的专用维护角色。暂存数据和未发布变化的写入权限仅供维护。
4. 执行下列有时间预算的维护命令。重复归档，直到一次调用同时报告 `moved`、`packedRows`、`restoredRows` 均为零且 `busy: false`。若为 `busy: true`，下一次调用可继续已有进度。`pendingHistory: 0` 表示所有已接受历史学期均已具备当前格式产物。需服务旧搜索游标时，先达到该状态再切换读取端。此后由每四小时的定时任务持续维护。
5. 与还原样本核对各运行／学期的计数、原始采集时间、JSON 以及固定版本课程和班次。查询 `pg_constraint`，按实际约束名验证待验证项。普通 vacuum 使空间可由 PostgreSQL 复用。归还文件系统空间可能需要另行安排表重写，例如逐张对两个物理快照表执行 `VACUUM FULL`。这需要排他锁和临时磁盘空间。按实际数据库检查剩余空间和维护窗口。回到旧写入器／表结构时，从经过验证的迁移前备份恢复并核对后来新增的观测。

```sh
pnpm catalog:migrate
node scripts/catalog/compact_snapshots.mjs --max-seconds 300
node scripts/catalog/backfill_changes.mjs --max-batches 48 --max-seconds 900
pnpm search:prepare --history-limit 48
```

```sql
SELECT c.relname, pg_total_relation_size(c.oid) AS total_bytes
FROM pg_class c WHERE c.relnamespace='osu_catalog'::regnamespace AND c.relkind='r'
ORDER BY total_bytes DESC;
SELECT conrelid::regclass, conname FROM pg_constraint
WHERE connamespace='osu_catalog'::regnamespace AND NOT convalidated;
```

存储和检索使用 PostgreSQL 内置 SHA-256、JSONB、数组和 B-tree 索引，搜索块由 Node 的 gzip 实现压缩，无需额外数据库扩展。 [PostgreSQL 清理与磁盘空间](https://www.postgresql.org/docs/current/routine-vacuuming.html)、[PostgreSQL 关系大小函数](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-DBSIZE)
