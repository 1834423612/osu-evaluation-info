# Scheduled source synchronization

English · [简体中文](../zh-CN/catalog/scheduled-sync.md)

All three jobs use the existing `DATABASE_URL` Actions secret. Migrate the catalog, syllabus and RMP schemas before scheduled runs. Schedules use America/New_York; GitHub can delay their start.

| Job | New York schedule | Coverage per run |
| --- | --- | --- |
| Course catalog and calendar | Every four hours at :17 | Every searchable term, subject and partition page, plus both official calendar feeds |
| Syllabi | Daily at 03:43 | Indexes and every document body in all available terms |
| RMP | Saturday at 03:30 | All six campus directories and every professor’s review pages |

Each run starts with fresh discovery. GitHub jobs have a 360-minute limit. Per-item timeouts record failed items and allow independent work to continue. Incomplete coverage fails the workflow. Course history backfill and storage compaction have separate maintenance limits.

## Course catalog

The catalog publishes once all term search manifests are ready. A separate worker commits a last-course checkpoint and staged events for each chunk. The complete term becomes visible in one final transaction. When the time budget expires, the Actions summary records the committed course count and cursor for the next invocation. Compaction packs eligible archived records separately. See [storage rollout](operations.md#shared-archive-rollout).

The catalog workflow remains schedule-only. Run a bounded retry locally.

```sh
node scripts/catalog/backfill_changes.mjs --max-batches 1 --max-seconds 60
```

This writes pending change history; it does not refetch or delete course snapshots. See [retention and term lifecycle](lifecycle.md) for source removals, current heads and archived terms.

### Diagnose a failed run

Open the run's **Summarize catalog maintenance** output. Its summary lists configuration, checkout, runtime, dependencies, catalog, RMP evidence, change history, search indexes and calendar outcomes separately, with a link to the complete step logs. Expand a stage for its last 40 captured lines, bounded to 1,000 characters per line. Setup failures have a fallback summary when the Node reporter cannot start. Captured summaries redact database URLs, credentials and token fields and keep log content separate from workflow commands and Markdown.

Structured catalog failures retain their stage and error code. GitHub error annotations surface the reason directly. A `CATALOG_COVERAGE_REGRESSION` rejection also produces a term/campus/subject table comparing accepted and candidate section counts, plus the total number of affected comparisons. This rejection deliberately leaves the run failed: incomplete official data must not be published or disguised as a successful refresh. The last accepted catalog and its accepted indexes remain available. When dependencies were installed and the run was not cancelled, search-index repair and academic-calendar refresh still run independently; inspect their own outcomes rather than inferring them from the catalog failure.

Ingestion errors also identify the operation (`official-request`, `page-validation` or `page-write`), candidate run, partition, page, official URL, JSON field, expected/actual values and course/class IDs. Annotations carry the validator's repository file and line. Transport diagnostics preserve HTTP status, attempt and the underlying cause. The candidate's stored error retains the same bounded, redacted context. Query text, response bodies and SQL parameters are omitted.

Verified parent/section differences appear in a separate summary table even when later progress moves them out of the last 40 log lines. A subject/catalog disagreement is reconciled only when selected-facet and explicit section evidence agree; the original parent identity is retained. Unverified disagreements remain errors. The [November 25 comparison](source-audit-2026-11-25.md) records the observed AIRSCI and MILSCI cases and full-source/archive counts.

Reproduce one subject locally without writing checkpoints or publications:

```sh
node scripts/catalog/inspect-official.mjs --term 1272 --subject airsci
node scripts/catalog/inspect-official.mjs --term 1272 --subject airsci --compare-archive
```

Inspection uses installed runtime dependencies and official requests, with a two-minute budget and fewer than 10,000 hits. Optional `--campus col` narrows the source. Without `--compare-archive` it does not load database configuration; with that flag it loads `DATABASE_URL` from the environment or `.env.local` and compares the latest accepted archive in a read-only transaction. The JSON result distinguishes additions, records not returned in this subject traversal, identity changes and broken archived parent links. These are dated differences, not proof of deletion or source correctness. Invalid responses exit nonzero with structured field diagnostics.

## Syllabus refresh

Every run starts from the first index page and fetches every listed document, including recent checks, unchanged index entries and previously inaccessible documents. Each item gets 120 seconds by default. Anonymous requests remain spaced by 350 ms. An incomplete term index still allows checking known documents from its last published inventory. Failed items are identified in the log and retain their readable versions. Only conclusive network checks advance the verification timestamp.

```sh
pnpm syllabus:sync --new-run --item-timeout-seconds 120
```

## RMP collection

Scheduled and manually dispatched jobs perform the same full traversal. Requests batch up to 20 profiles, run at least 10 seconds apart and have a 180-second page deadline. A failing batch is split to isolate affected profiles. Failed profiles and schools retain their checkpoints while independent profiles continue. Global removal checks and downstream source reconciliation require complete coverage.

## Observed verification

On November 15, 2026, a two-request RMP Actions run completed collection and reconciliation in about three minutes. A bounded syllabus run reused all 7,851 current index checks and fetched no document bodies. A 200-course catalog comparison completed in about one second; disposable-schema checks also matched the previous SQL results and verified rollback after interruption. These are dated observations, not performance guarantees.
