# Rate My Professors OSU Collection

English · [简体中文](../zh-CN/rmp/import.md)

Rate My Professors records live in the separate `osu_rmp` PostgreSQL schema. They are third-party student reviews and must not be merged into the official OSU SEI/SSLE tables or score policy.

The collector covers the six OSU campus school records found through RMP search: Columbus (724), Mansfield (726), Lima (725), Marion (723), Newark (2610), and Wooster/ATI (5207). School IDs and search totals can change; the collector stores returned names, IDs, and counts with the run.

## Authorization and request pace

Only run the collector when prior authorization from Rate My Professors is in place. It sends one sequential GraphQL request at a time with a minimum 10-second interval, uses no parallel workers, persists the last request time, and honors `Retry-After` on throttling. A PostgreSQL advisory lock prevents two local runs from collecting concurrently.

## Run

The supported collector is `scripts/rmp/collect_rmp_osu.py`. The obsolete SQLite collector has been retired; keep `db/osu_rmp.sqlite` as a local source archive and `db/osu_rmp.sql` as the existing dump. The collector reads `DATABASE_URL` from the environment or `.env.local`, records each successful page, and starts a fresh full sweep by default. Python requires `psycopg[binary]`.

```sh
pnpm rmp:collect --confirm-authorization
```

For a bounded connectivity check, collect one page and resume later:

```sh
pnpm rmp:collect --confirm-authorization --max-requests 1
pnpm rmp:collect --confirm-authorization --resume
```

By default the collector fetches every campus and all review pages, including profiles with unchanged summaries and zero ratings. Requests are paced at least 10 seconds apart. The per-page timeout includes retries. Use `--resume` for an interrupted full run. A deliberately limited check exits nonzero when work remains.

```sh
pnpm rmp:collect --confirm-authorization --new-run --full-refresh
```

The saved run retains its original mode across interruptions. Use `--resume --incremental` to resume an incremental run. Cursor history detects repeated or stalled pages. Review completeness uses `ratingsDistribution.total`, since `numRatings` can differ from the published connection.

### Recovering missing campus profiles

Search pages can repeat a professor ID even when the row count matches the campus total. If a completed search yields too few distinct IDs, the collector uses names from earlier records at that campus to search RMP in batches. A name is only a search hint. The current response must confirm the professor ID and campus. If gaps remain, the collector makes one bounded pass with different page boundaries. Recovery requests follow the same 10-second minimum interval.

Recovery requires a stable campus total and the same number of distinct professor IDs. A profile detail lookup alone cannot confirm its presence in campus search. If coverage remains incomplete, the full refresh exits nonzero and leaves missing profiles and reviews active. Use `--resume` to retry from saved progress. Only a verified professor scan may deactivate missing reviews. Global review reconciliation requires a complete full refresh. Deactivation preserves source IDs and audit history.

The collector uses a nonblocking session advisory lock, connection/statement/lock timeouts, and short page transactions. Network waits happen outside page writes. Installed schema versions skip repeated DDL. An interrupted transaction rolls back before progress is marked paused; add `--resume` to continue its checkpoints.

## Identity mapping and application queries

Run the mapping refresh after a successful catalog or RMP update:

```sh
pnpm rmp:mappings --dry-run
pnpm rmp:mappings
```

`osu_rmp.instructor_identity` uses the official OSU `name.number` as its key. `instructor_course` retains term, campus, course, and source evidence. `professor_identity_map` links stable RMP IDs to OSU identities without changing collector source tables. Automatic acceptance requires a unique exact normalized name plus campus, academic subject/department, and overlapping course evidence. Ambiguous candidates remain unaccepted; a matching name alone is insufficient. Complete official snapshots update evidence, while incomplete catalog imports cannot erase prior evidence.

Manual decisions are retained across refreshes and recorded in `mapping_decision_log`:

```sh
pnpm rmp:mappings --accept RMP_ID:lastname.123 --reason 'Verified public course and department evidence'
pnpm rmp:mappings --reject RMP_ID:lastname.123 --reason 'Different instructor'
```

Review the evidence before accepting. The mapping installer applies additive migrations and builds the large course/recent-review index concurrently. Recurring collection does not require reimporting or migrating all reviews.

The course detail API queries accepted profiles for the selected campus and a verified canonical course. Course pages explicitly include official course-history teachers; individual teacher scores retain the selected-teacher scope. Accepted subject aliases are resolved through the derived course mapping, and catalog numbers are never fuzzy-matched. It returns independent recent quality/difficulty sample sizes over two years and at most three dated comments per profile. Historical totals remain visible. RMP samples never enter the official SEI/SSLE scores. Catalog result lists do not load RMP comments. Query inputs, database pool size, statement duration, response caches, and concurrent photo requests are bounded.

## Maintenance order

The [weekly RMP workflow](../../.github/workflows/rmp-sync.yml) starts a new full refresh on Saturdays at 03:30 New York time. It runs mapping only after successful collection. The scheduled catalog workflow also refreshes mappings.

After a successful manual collection or import, run mapping again. It reevaluates all campuses and preserves manual decisions. A nonzero exit must stop dependent steps. Refresh the official catalog first when new teaching facts are needed.

```sh
pnpm rmp:collect --confirm-authorization && pnpm rmp:mappings
pnpm rmp:mappings --coverage-only
# Optional while retaining the legacy source archive:
pnpm rmp:supplement
```

The [SQLite supplement importer](supplement.md) preserves unmatched records with provenance and reconciles real source review IDs on subsequent runs. It never invents RMP IDs or double counts uncertain legacy comments in displayed ratings.

The serving tables are `osu_rmp.school`, `osu_rmp.professor`, `osu_rmp.professor_school`, and `osu_rmp.review`. `osu_rmp.collection_run`, `osu_rmp.run_school`, and `osu_rmp.run_professor` retain run state and cursors so interrupted runs can continue. Collector schema v2 also stores hash-deduplicated source versions in `osu_rmp.professor_observation` and `osu_rmp.review_observation`; search summaries and detailed profile responses remain distinct, and changed upstream payloads are retained without duplicating unchanged comments on every run. Existing latest-state rows are not backfilled as historical versions, so this preserves changes collected after the migration rather than reconstructing overwritten history. Reviewer device identifiers are not requested or stored.

The second query shows the latest run by campus. After search validation, compare `stored_count` (distinct profiles) with `result_count` (campus total). The page row count `loaded_count` can include duplicates.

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

The stored review text is licensed third-party content. Keep it inside the authorized project/database scope and do not publish, redistribute, or expose it through a public endpoint unless the authorization allows that use.

Database files, dumps, SQLite sidecars, detailed comparison reports, and locally derived RMP datasets are ignored by Git. Only schema SQL, application code, tests with synthetic fixtures, and documentation belong in commits. Preserve PostgreSQL source fields (`legacy_id`, professor, raw course/date, separate scores, tags, comment, provenance) for traceability; use normalized course/date and accepted identity views for queries. Broad professor averages describe all their courses and must not replace course-specific recent evidence.

Collector unit tests:

```sh
python3 -m unittest discover -s tests -p 'test_rmp_*.py'
```
