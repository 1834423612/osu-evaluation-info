# PostgreSQL metadata inventory

Run from the repository root on Linux or WSL with Node.js 24, the project dependencies and an authorized PostgreSQL 15+ connection in `.env.local`. The collector reads that file's `DATABASE_URL` directly. Use a read-only account where available.

```sh
node scripts/database/inventory.mjs "$HOME/.local/state/waho/db-audit"
node --test tests/database/inventory.test.mjs
```

The optional path defaults to the directory shown above. Keep it outside version control. The command creates it with mode 0700 or checks that the caller owns an existing directory with that mode. Each run creates new JSON and Markdown files with mode 0600. Object names and sizes can be sensitive. Share only reviewed summaries.

## Scope

The collector connects with read-only startup settings, a 15-second statement limit, a 1.5-second lock timeout and a 30-second idle transaction timeout. It checks both session and transaction read-only settings in a repeatable-read transaction, requests a consistent statistics snapshot and ends with rollback. Unsupported startup settings fail closed. It reads system catalogs, cumulative statistics and relation sizes. Concurrent DDL can interrupt collection. Retry later if needed.

JSON is the complete machine-readable snapshot for non-system schemas. It covers regular and partitioned tables, foreign tables, sequences, views and materialized views. Match relation OIDs to column positions, constraints, triggers, index keys and included columns. Dependency endpoints use the catalog, OID and subobject number. The object map includes schema-local types, routines, policies, rewrite rules and defaults. External endpoints can remain numeric. PostgreSQL tracks catalog dependencies, and dynamic SQL or external application references may be absent.

The report records flags for defaults, generated columns, predicates and expressions. It excludes application rows, literal defaults, SQL text, function bodies, trigger arguments and authentication details. Physical relation sizes include indexes and TOAST. Empty schema names appear even when no relation is present.

## Interpreting candidates

- Compare full B-tree keys, operators, sort flags, collations, uniqueness and included columns. A prefix match may have different size or workload benefits. Confirm constraints, replication, partitioning, storage settings and workload use before considering changes.
- Verify foreign keys whose referencing columns lack a usable leading B-tree key set. Check parent updates, deletion patterns and representative plans. Partial or expression indexes need separate examination.
- Table shape matches omit business meaning and SQL definitions. Development, publication and archival schemas may intentionally share columns.
- Scan and write counts are cumulative. Live and dead row estimates do not measure bloat. A missing reset timestamp leaves the measurement period uncertain. A zero-scan candidate may support infrequent tasks. Compare multiple snapshots and examine application plans before acting.

The collector performs no cleanup or migrations. The offline test uses an isolated in-memory PGlite database to verify read-only enforcement, sensitive-literal exclusion, dependency collection and index coverage. It does not use the configured database.

See [PostgreSQL index metadata](https://www.postgresql.org/docs/18/catalog-pg-index.html), [cumulative statistics](https://www.postgresql.org/docs/18/monitoring-stats.html), [constraint behavior](https://www.postgresql.org/docs/18/ddl-constraints.html) and [GitLab foreign key guidance](https://docs.gitlab.com/development/database/foreign_keys/).

## Catalog synchronization and history

Run the following check from the repository root. It requires the project's embedded PostgreSQL 18 package and an unprivileged local user. It creates an empty private temporary directory, starts an independent loopback instance on a free port, applies the catalog schema and migrations, then stops and removes only that instance. It never uses a supplied database URL or calls the upstream API.

```sh
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/catalog-performance.test.mjs
```

### What the benchmark checks

The reference query reads distinct course IDs through `osu_catalog.course_observations`. Each optimized page reads both physical arms for each version, including partially packed versions. A key beyond the first K distinct keys of one arm already has K smaller predecessors in the union. Every arm must use the same cursor, collation and limit. Keep the final global distinct, sort and limit. Recheck this invariant whenever the observation view changes. Restricted maintenance roles use the original view when base table SELECT is unavailable or row security is active.

The test compares every ID across complete page walks, single-ID and uneven chunks, a missing term, duplicate offerings and cross-campus overlap. Two connections compete for a single write checkpoint. A conflicting payload must roll back and a subsequent valid duplicate must advance the source hit count without duplicating a snapshot row. Other checks cover lock contention, release on failure, a concurrent uncommitted writer and a restricted maintenance role.

Each timing below is the median of five warm PostgreSQL executions after a warm-up using `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)`. Blocks are shared hits plus reads, including repeat visits. This synthetic PG18 sample uses two versions per pair and approximately 10,000 distinct IDs per version. It excludes planning time, network latency and the later change classification and staging queries. Compare the emitted first, middle and late cursor samples on the same hardware. Small tail pages can have little benefit.

| Sample                           | Original ms | Revised ms | Original blocks | Revised blocks |
| -------------------------------- | ----------: | ---------: | --------------: | -------------: |
| Direct rows, first 200           |       9.598 |      0.239 |             617 |             18 |
| Archived, first 200              |       5.999 |      0.239 |             111 |             17 |
| Mixed, first 200                 |       8.161 |      0.352 |             216 |             22 |
| Twelve correlated section counts |      27.657 |      0.076 |          25,248 |             48 |

The statistics case inserts 100,000 rows, analyzes, then inserts 10,000 in a new run. The estimate for the new run changed from 1 to 9,904 rows in this sample. Correlated lookups switched from `section_snapshots_course` to `section_snapshots_browse`. The refresh took about 33 ms. An incompatible maintenance lock ended the attempt after about 252 ms. Sampling and plans vary. The test checks equivalence, lock behavior and estimate recovery without a timing threshold. Only the disposable fixture disables autovacuum on its synthetic table to reproduce stale statistics.

### Deployment and rollback

- Deploy the catalog scripts together against the existing schema version 16. No schema migration, permanent configuration change or new grant is required. Run the isolated check before deployment. Keep a previous script build available.
- Runs with at least 1,000 distinct sections attempt one [targeted ANALYZE](https://www.postgresql.org/docs/18/sql-analyze.html) after coverage validation and before preparing search. This cutoff avoids paying a table sample for small imports. Sampling covers six lookup columns across the physical section table, including earlier runs. It changes planner statistics only. The dedicated transaction has a 250 ms lock timeout, a 5 s statement timeout and no retries. The session still holds the synchronization advisory lock. No publication or page transaction is open during sampling.
- Inspect `catalog.section_statistics` for status and elapsed milliseconds. A permission warning reports `skipped`. SQLSTATE 42501, 55P03 or 57014 leaves publication eligible after rollback. Unexpected database errors propagate. Inspect fresh-run row estimates, lookup index conditions, statement times and maintenance waits before increasing rollout. Set `CATALOG_ANALYZE_SECTIONS=0` for the next sync to bypass this step. Existing estimates persist until the next statistics refresh.
- Backfill releases its session advisory lock after each complete run/term batch or error. Each acquisition selects the oldest outstanding accepted batch again and checks its predecessor and durable cursor. A competing maintenance operation can take the lock in between. Retry the normal backfill command after contention. Each page still commits independently and the public feed becomes visible only after a whole term completes. A single large term can retain the lock for the remaining runtime budget.
- To revert both changes, let active commands end and restore the previous catalog script build as a unit. Resume ordinary synchronization or backfill with the existing checkpoints. Do not delete historical rows, publication markers or work tables. No reverse migration is needed.

## RMP course summaries and review pagination

Run the local benchmark from the repository root with the embedded PostgreSQL 18 package. It uses a fresh temporary cluster, creates the existing schema and search indexes inside it, and shuts it down after testing. It does not require a configured database, a collector run or RMP network access.

```sh
RMP_LOCAL_BENCHMARK=1 node --test tests/rmp/rollup-performance.test.mjs
```

For each selected profile the course summary restricts the existing review view to the professor, campus and matched course first. A [materialized CTE](https://www.postgresql.org/docs/18/queries-with.html#QUERIES-WITH-CTE-MATERIALIZATION) shares that result among rating calculations, the latest three reviews and tag ranking. Compact previews omit comment text and teacher notes. Reuse ends with the statement. Course-history pagination can use the active, course-scoped rows directly to establish eligibility. Roster-only pagination still requires a verified profile for a selected instructor. Keep these checks aligned if either the base or manual course view changes.

The fixture includes 9,000 synthetic profiles and 109,440 reviews. It compares the shared result to an inlined version of the same summary, checks pagination against known counts, and uses two connections to test a review becoming inactive and an administrator rejecting a course binding in one concurrent transaction. Repeatable read protects a transaction already in progress. Independent web requests can observe different committed versions.

In one comparison with the original SQL on this fixture, execution times were medians of five warm measurements after a warm-up. PostgreSQL shared block accesses count visits, including repeated hits. The test uses query plan loops and result equality for assertions. Timings vary with the machine and workload.

| Request                  | Original ms | Revised ms | Original blocks | Revised blocks |
| ------------------------ | ----------: | ---------: | --------------: | -------------: |
| Selected instructors     |      60.589 |     26.141 |          20,605 |          6,949 |
| Compact preview          |      39.402 |     22.015 |          13,777 |          6,949 |
| Course history           |      98.951 |     46.819 |          35,795 |         12,437 |
| One instructor           |      13.637 |      5.795 |           7,235 |          2,421 |
| No matching reviews      |       0.529 |      0.276 |              29 |             19 |
| Unconfirmed history page |       0.676 |      0.478 |             310 |             94 |

Deploy or revert the application queries together. No new index, schema change, cache invalidation or source rewrite is needed. Validate endpoint latency and temporary file use for unusually large profiles after deployment. This fixture produced no temporary block writes. Its measurements exclude application caches, HTTP overhead, planning time and the separate roster profile lookup.
