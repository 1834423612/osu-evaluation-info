# 搜索控件与运维

[English](../search-operations.md) · 简体中文 · [课程检索](catalog/search.md) · [测试说明](testing.md)

## 课程查询控件

可视字段编辑器使用现有的有界课程查询语法，支持 `prereq`、`title`、`instructor`、`subject`、`number`。普通关键词与字段条件共存，字段按 AND 组合，精确条件不静默改成模糊查询。多词值加引号，例如 `software prereq:"CSE 1223" instructor:"Jane Smith"`。

编辑字段保留关键词与其他条件；移除标签只删该条件，即使手动重复输入同一字段。完整查询最多 200 字符、12 条件；未知字段、空值、未闭合引号显示错误。小数课程后缀保持区分。来源和检索规则见[课程搜索](catalog/search.md)。

收藏搜索基于当前工作区快照、项目详情、分类名和标签建立本机文本索引，支持重音规范化、词序变化和紧凑课程代码。分类成员变化后重新建立快照索引；私有收藏不进入服务端搜索索引。

## RMP 数据库迁移顺序

RMP 教师库查询先集合化收集命中教师／课程，再输出分页。匹配和来源／身份规则保持不变。仅加索引不能安全替代部署新查询：两个评论 GIN 索引存在时，旧的逐教师相关查询可能选择更慢计划。

1. 备份 RMP 域并记录现有查询与索引状态，需要时运行只读审计。
2. 部署集合查询，核对已部署提交及空查询、姓名、课程的代表性搜索。
3. 确认部署后才执行：

```sh
node --env-file-if-exists=.env.local scripts/search/migrate.mjs --after-query-release
```

没有 `--after-query-release` 会被拒绝；该参数是操作者声明，不自动证明部署正确。迁移读取 `db/schemas/search-indexes.sql`，需要时创建 `pg_trgm`，通过 `CREATE INDEX CONCURRENTLY IF NOT EXISTS` 增量创建六个索引。它不包裹大事务，锁等待三秒，并在最后检查有效性；写入数据库结构，不改原始教师、评论或映射。失败可能留下部分或无效索引，重试前先检查。

两个评论 GIN 索引为 `rmp_review_label_trgm_idx`、`rmp_review_course_trgm_idx`。其他索引覆盖教师文本、教师课程文本、已接受课程键、评论组分页。旧相关查询仍在线时不要建立两个评论 GIN。若回滚查询，先检查索引状态与执行计划，不能假设旧查询配合新索引仍然安全。

## 审计与基准

```sh
mkdir -p .cache
node --env-file-if-exists=.env.local scripts/search/audit.mjs .cache/search-audit.json
node --env-file-if-exists=.env.local scripts/search/benchmark.mjs
```

两个脚本需要 `DATABASE_URL` 和已有 RMP／目录／教学评价数据，使用可重复读、只读数据库事务，不调用外部服务，仅写本地报告。审计读取服务器、扩展、表和索引元数据，对空查询、姓名、课程执行 `EXPLAIN ANALYZE`，仍会占用真实数据库资源。基准每种查询四轮，暖缓存汇总排除首轮，并记录命中数与教师 ID。可选首参数为导出 `LIBRARY_SEARCH_SQL` 的已审阅基线模块，第二参数指定报告文件；每轮交替比较顺序。命中数相同不等于结果完全相同，还需核对 ID 集合与语义。

迁移命令与两个只读诊断分开，必须按上述发布顺序并以适当数据库权限执行。

## 已记录本地比较

2026 年 11 月 28–29 日的本地开发暖缓存比较对每组使用相同数据／索引条件，记录中位数：

| 查询 | 旧查询 | 集合查询 |
| --- | ---: | ---: |
| 教师库空查询 | 250 ms | 90 ms |
| 姓名查询 | 1470 ms | 92 ms |
| 课程查询 | 11694 ms | 94 ms |

这些样本命中数相同。它们是带日期的本地测量，不保证生产耗时。发布前生产仍需部署新查询，本地优化或部分索引安装不代表线上已修复；发布后重新核对计划与行为。
