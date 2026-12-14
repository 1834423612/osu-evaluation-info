# Database review and rollout rehearsal

English · [简体中文](zh-CN/database-review.md) · [Testing](testing.md) · [Catalog operations](catalog/operations.md) · [Search operations](search-operations.md)

**2026-12-13** · The strongest opportunities were to reduce the rows considered for each catalog page, refresh estimates after large imports and reuse course reviews within a query. These changes use existing indexes and preserve historical records. The timings below come from synthetic PostgreSQL 18 databases. The initial inventory used read-only access. The release procedure below covers subsequent maintenance.

## Connecting through a verified TLS endpoint

Use a DNS name covered by the certificate and `sslmode=verify-full` in the remote `DATABASE_URL`. Configure a public CA bundle for libpq and psycopg with `PGSSLROOTCERT`. A URL with an explicit CA path takes precedence. Without either setting, the backup helper uses the [system roots supported by libpq](https://www.postgresql.org/docs/18/libpq-connect.html#LIBPQ-CONNECT-SSLROOTCERT). Remote production backups reject weaker modes. Keep file paths out of URLs shared with clients on different operating systems.

A host that already stores a masked database secret can set server-only `DATABASE_TLS_ENDPOINT=db.example.org:6432`. The application retains the database name and credentials in that secret. It replaces the network address, discards legacy TLS settings and connects with hostname verification. Unexpected connection options fail closed. Leave this override unset when the URL already has the right endpoint. A separate `PLANNING_DATABASE_URL` must specify its own verified endpoint. For Actions and standalone jobs use a complete verified URL in the secret store. Redeploy after changing hosting settings. Never use the public endpoint in the development sandbox.

Check a real connection with each client, including the authentication schema and session options. Verify that wrong names and plaintext fail. If TLS ends on a local proxy, restrict the upstream to a dedicated source, role and database with SCRAM. Test certificate renewal and effective certificate replacement. Keep a verified release that supports the endpoint for rollback. Restore service through the secure connection before reopening writes.

## What the inventory established

The review covered all non-system schemas. At this scale there were hundreds of relations and indexes, thousands of columns and constraints and over ten thousand dependency edges. Physical course and section snapshots together accounted for roughly three quarters of measured relation storage. The section table alone held an estimated several million live rows. A new public run can add tens of thousands of sections while remaining small relative to the table.

[The collector](../scripts/database/inventory.mjs) requires read-only startup and verifies a repeatable-read, read-only transaction. It bounds statements and lock waits, snapshots cumulative statistics and rolls back. It records tables, partitions, views, sequences, column types and flags, key and index structure, triggers, dependencies, sizes, scans, writes and estimated dead rows. It omits application rows, literal defaults, SQL definitions and routine bodies. The separate catalog check used bounded public course samples and plain `EXPLAIN`. Only the local experiments executed the measured plans. See [PostgreSQL plan interpretation](https://www.postgresql.org/docs/18/using-explain.html).

Object names, configurations and complete results stay private. Follow the [collector instructions](../scripts/database/README.md) only with authorized access. The CLI reads the configured database and writes owner-only reports outside the checkout. Use the offline test below for routine validation.

The inventory flagged overlapping B-tree keys, similar table layouts, indexes without observed scans and foreign keys lacking an obvious leading index on the referencing side. These are candidates for review. Compare key order, collation, operator classes, included columns, predicates, uniqueness, replication requirements and application dependencies. An archive and a live table can intentionally look alike. Check parent updates and deletes before indexing a foreign key. The reset window for [cumulative statistics](https://www.postgresql.org/docs/18/monitoring-stats.html) was uncertain. Zero scans cannot rule out rare work, and dead-row estimates alone cannot establish bloat. See [GitLab's foreign key guidance](https://docs.gitlab.com/development/database/foreign_keys/).

## Query and transaction changes

### Catalog history

The old page query combined two published versions through the observation view, then deduplicated and sorted course IDs. [The revised query](../scripts/catalog/changes.mjs) applies the same term, exclusive cursor, collation and page size K to each version's direct rows and archive members. It takes the first K distinct IDs per branch, unions the results and applies global distinct, order and limit again.

Any excluded ID has at least K smaller distinct IDs in its own branch. Those predecessors also occur in the union. With two versions the final step therefore receives at most 4K rows, even with overlapping campuses, offerings and partially archived runs. Internal scans can still visit more rows. Preserve both branches and recheck equivalence whenever the observation view changes. Roles without base-table access or with active row security use the view. Compare early and late pages as recommended in [GitLab's keyset pagination guide](https://docs.gitlab.com/development/database/keyset_pagination/).

[Backfill](../scripts/catalog/backfill_changes.mjs) now releases the session advisory lock between run/term batches. Each acquisition selects the oldest outstanding batch again and checks its predecessor and durable cursor. Staged events commit with the page cursor. Only the final transaction makes a complete term visible. One large term can still hold the lock for the remaining time budget. Normal sync retains the lock across ingestion and publication. Keep a session-bound connection for [session advisory locks](https://www.postgresql.org/docs/18/explicit-locking.html).

### New section runs

A read-only plan severely underestimated a new run. Repeating a broad run/term scan for each course can be expensive even with a suitable index available. [Sync](../scripts/catalog/sync_osu_catalog.mjs) attempts one [column-targeted ANALYZE](https://www.postgresql.org/docs/18/sql-analyze.html) for runs with at least 1,000 distinct sections after coverage validation and before search preparation. The sample spans the physical table, including older runs. It refreshes run, term, campus, subject, catalog number and course ID statistics.

[The maintenance transaction](../scripts/catalog/database.mjs) allows 250 ms for lock acquisition and 5 s per statement, with no retry. Permission, lock and cancellation outcomes can leave publication eligible. Unexpected errors propagate. The publication transaction stays separate. No permanent autovacuum change is needed.

### Snapshot writes and retries

[The page writer](../scripts/catalog/writer.mjs) records the observation time, encodes both arrays before `BEGIN` and reuses the strings on transaction retries. With 100 courses and 400 sections, a forced serialization failure after both writes plus one retry encoded 424,342 bytes instead of 848,684. Serialization after acquiring course row locks fell from 625,538 bytes to zero. A second connection verified the lock with `FOR UPDATE NOWAIT`. Both strings now stay live until the operation finishes. This removes work from the critical section. The database still writes the same rows, and elapsed lock time depends on server and network conditions.

The [write test](../tests/catalog/snapshot-writes.test.mjs) also measures nine synthetic runs with three overlapping pages per partition. It takes deltas of [transaction counters](https://www.postgresql.org/docs/18/monitoring-stats.html) for both snapshot tables and differences in [cluster WAL insert positions](https://www.postgresql.org/docs/18/functions-admin.html) across each transaction. Median WAL was about 332 kB for 500 inserts, 326 kB for 500 updates at the same timestamp and 300 kB for 500 updates at a later timestamp. These stress fixtures isolate the writer. Publication still has separate coverage checks. WAL includes other activity and varies with page layout and checkpoints. It does not measure persistent table growth.

A test-only [conflict predicate](https://www.postgresql.org/docs/18/sql-insert.html) skipped same-time updates. WAL fell to about 28 kB **on a rejected transaction**. The row count guard classified the valid overlap as a conflict. Keep the existing SQL and archive trigger. A different observation time must still reach storage. A replay of an already checkpointed page must fail without changing counts. Before release, also exercise inline and shared payloads, conflicting identities, interruption before checkpoint advancement, two simultaneous resumes and rejection of writes after publication. Revert the writer alone if page memory becomes a concern. No data conversion is required.

### RMP reviews

[The summary SQL](../src/lib/rmp/queries.ts) filters the course review view by professor, campus and matched course before [materializing a common table expression](https://www.postgresql.org/docs/18/queries-with.html). Ratings, the latest three reviews and the most frequent tags share those rows within one statement. Compact previews omit comments and teacher notes. A course-history page uses the scoped active reviews directly. Roster-only requests still require a verified match to a selected instructor. Keep both the base and manual decision views limited to active reviews on active profiles. A historical review does not establish an official teaching assignment.

## Reproduce the measurements

Use Node.js 24 with project dependencies on Linux or WSL as an unprivileged user. Run from the repository root. The first test uses in-memory PGlite. Each opt-in benchmark starts and removes its own temporary loopback PostgreSQL 18 cluster with synthetic fixtures. All three benchmarks avoid configured credentials and upstream requests. Omitting its flag skips the benchmark.

```sh
node --test tests/database/inventory.test.mjs
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/catalog-performance.test.mjs
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/snapshot-writes.test.mjs
RMP_LOCAL_BENCHMARK=1 node --test tests/rmp/rollup-performance.test.mjs
```

Each entry in the table below is the median execution time from five warm runs after one warm-up with `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, FORMAT JSON)`. Blocks are shared hits plus reads on the median plan, including repeated visits. Catalog IDs compare the original view against branch limits for approximately 10,000 IDs per version. Section counts compare the same SQL before and after sampling. RMP compares an inlined reference (`NOT MATERIALIZED`) with shared evaluation over 9,000 profiles and 109,440 reviews.

| Synthetic query     | Reference ms | Revised ms |   Shared blocks |
| ------------------- | -----------: | ---------: | --------------: |
| Direct, first 200   |        9.598 |      0.239 |        617 → 18 |
| Archived, first 200 |        5.999 |      0.239 |        111 → 17 |
| Mixed, first 200    |        8.161 |      0.352 |        216 → 22 |
| Direct, last 50     |        0.097 |      0.138 |          11 → 9 |
| 12 section counts   |       27.657 |      0.076 |     25,248 → 48 |
| RMP roster          |       51.343 |     22.373 |  20,605 → 6,949 |
| RMP compact preview |       36.200 |     21.253 |  13,777 → 6,949 |
| RMP course history  |      104.124 |     50.401 | 35,795 → 12,437 |

The section fixture analyzed 100,000 rows and added 10,000 under a fresh run ID. Its estimate moved from 1 to 9,904 rows. All five lookup filters became index conditions for the 12 counts. Sampling took about 33 ms, and a conflicting maintenance lock ended the attempt after about 252 ms. The RMP roster plan reduced review scan loops from 33 to 11. No RMP temporary blocks were written in this sample.

The small tail page got slower. Cache state, data skew and sampling affect the results. Timings omit planning, HTTP, application caches, subsequent change classification and staging, and the separate roster lookup. Large profiles can spill to disk. Independent requests can see different commits even when a [repeatable-read transaction](https://www.postgresql.org/docs/18/transaction-iso.html) retains a stable snapshot.

## Release gates and recovery

1. **P0 · Prove equivalence in isolation.** Compare complete ID walks, empty and uneven pages, duplicate offerings, cross-campus overlap and restricted roles. Race two writers on a checkpoint. Verify that conflicting data rolls back and valid duplicate hits preserve one snapshot row. Interrupt a batch and resume it. Check event order and visibility against the previous build. For RMP, compare reviews, totals, tags, empty profiles and date filters. Deactivate a review and reject a manual binding in a second transaction, then check both snapshots.
2. **P0 · Rehearse rollback.** Keep the previous application and catalog builds and verify restoration of a recent backup in isolation. Confirm catalog schema version 16 or later, view definitions and connection affinity. Rehearse a maintenance lock conflict and a missing maintenance privilege. Confirm the previous publication remains readable if preparation fails.
3. **P1 · Roll out separately.** Keep the catalog scripts together and release the RMP query changes as a separate unit. Compare matched traffic windows for p95 latency, estimate error, filter removals, block visits, temporary writes, lock waits and publication duration. Inspect `catalog.section_statistics` status and elapsed time. Stop expansion on changed results, skipped checkpoints, persistent contention or latency regression.
4. **Recover.** Set `CATALOG_ANALYZE_SECTIONS=0` before the next sync to bypass sampling. Existing estimates persist until refreshed. Let active commands finish, restore the affected previous build and resume from durable checkpoints. Verify the public version, event order and review totals again. Keep work tables, history and publication markers intact. These query changes need no reverse migration.
5. **P2 · Measure before adding indexes.** Isolate archive candidate classification, trigger costs and WAL generated by retries and compaction. Compare representative full workflows and storage overhead before changing indexes or maintenance policy. Keep row-level publication guards and payload identity checks in place.
