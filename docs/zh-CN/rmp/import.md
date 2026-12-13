# RMP 采集与维护

[English](../../rmp/import.md) · 简体中文

采集前须已获得 Rate My Professors 授权。采集器默认重新扫描六个校区的教师和评论分页，单页超时 180 秒。GraphQL 请求串行发送，间隔至少 10 秒，遇到 429 时遵循 `Retry-After`。

教授和评论使用稳定源 ID，保留完整原始 JSON、时间、独立分数、评论详情和运行游标。数据与断点一起提交，可用 `--resume` 继续断点。显式迁移先于采集和映射，正常计划任务不能夹带 DDL。

[RMP 定时工作流](../../../.github/workflows/rmp-sync.yml) 每周六纽约时间 03:30 启动新一轮全量采集。采集成功后才执行身份和课程关联。课程目录定时工作流也会更新关联，并保留已确认的人工决定。

教师库读取服务器副本并标注同步时间；官方评价和 RMP 不混分。维护命令及可选旧资料导入如下，执行时使用受控环境中的数据库凭据。

## 补查校区遗漏的教师档案

即使分页行数与校区总数相同，不同页面也可能返回相同的教师 ID。校区搜索结束后，若去重后的 ID 数量不足，采集器会用该校区以往记录中的姓名分批搜索。姓名仅用作检索线索，必须通过 RMP 当前返回的教师 ID 和校区核实档案。若仍有缺口，采集器会错开分页边界，再做一次有上限的补扫。补查请求同样至少间隔 10 秒。

补查期间校区总数必须保持不变，且去重后的教师 ID 数量须与总数一致。仅查到教师详情无法确认该档案仍在校区搜索结果中。若仍不完整，全量任务以非零状态退出，保留缺失档案和评论的启用状态。可用 `--resume` 从断点重试，增量任务使用 `--resume --incremental`。只有教师评论分页通过校验后才可停用缺失评论，全库评论对账还须完成全量采集。停用后仍保留源 ID 和审计记录。

## 命令与格式示例

以下示例与英文版使用相同命令、字段和参数；运行前按上文核对环境与影响范围。

```sh
pnpm rmp:collect --confirm-authorization
```

```sh
pnpm rmp:collect --confirm-authorization --max-requests 1
pnpm rmp:collect --confirm-authorization --resume
```

```sh
pnpm rmp:collect --confirm-authorization --new-run --full-refresh
```

```sh
pnpm rmp:mappings --dry-run
pnpm rmp:mappings
```

```sh
pnpm rmp:mappings --accept RMP_ID:lastname.123 --reason 'Verified public course and department evidence'
pnpm rmp:mappings --reject RMP_ID:lastname.123 --reason 'Different instructor'
```

```sh
pnpm rmp:collect --confirm-authorization && pnpm rmp:mappings
pnpm rmp:mappings --coverage-only
# Optional while retaining the legacy source archive:
pnpm rmp:supplement
```

第二条查询显示最近一轮采集中各校区的进度。搜索校验后，对比去重档案数 `stored_count` 和校区总数 `result_count`。分页行数 `loaded_count` 可能包含重复项。

```sql
SELECT id, status, started_at, completed_at, validation_status,
       expected_reviews, observed_reviews, deletion_check_status, last_error
FROM osu_rmp.collection_run
ORDER BY id DESC
LIMIT 5;

SELECT rs.run_id, s.campus_code, rs.complete, rs.result_count,
       rs.loaded_count, rs.stored_count
FROM osu_rmp.run_school rs
JOIN osu_rmp.school s ON s.legacy_id = rs.school_id
WHERE rs.run_id = (SELECT max(id) FROM osu_rmp.collection_run)
ORDER BY s.campus_code;

SELECT count(*) FILTER (WHERE active) AS active_reviews,
       count(*) FILTER (WHERE NOT active) AS inactive_reviews
FROM osu_rmp.review;

SELECT state, count(*) FROM osu_rmp.professor_identity_map GROUP BY state;
SELECT kind, count(*) FROM osu_rmp.legacy_supplement GROUP BY kind;
```

```sh
python3 -m unittest discover -s tests -p 'test_rmp_*.py'
```
