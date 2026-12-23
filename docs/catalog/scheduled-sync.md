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

To retry with the latest fixes rather than rerun an old commit, dispatch `osu-catalog-sync.yml`, `osu-syllabus-sync.yml` or `ssle-roster.yml` with `gh workflow run <filename> --ref master -f apply=true`. These runs use the scheduled database and concurrency group. Without explicit confirmation, catalog and syllabus jobs skip and the roster runs a read-only preview.

If a multi-page catalog partition overlaps and cannot be subdivided, it gets one independent reread within the original request budget. A fresh syllabus run restarts discovery once if page totals or page sizes drift. Failed page evidence remains archived. Repeated inconsistencies still block publication. For a bounded local history backfill, run the following command.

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

## SSLE dates

Every four hours the catalog workflow discovers published date tables from the [Registrar’s SSLE hub](https://registrar.osu.edu/faculty-support/survey-of-student-learning-experience-ssle/). Each session has separate opening and closing events. Report releases belong to the term. Records retain the published time zone and source URL. A report date is stored only when announced. Reconciliation replaces SSLE events for successfully parsed terms and preserves past terms and other calendar sources.

```sh
node scripts/calendar/sync-ssle.mjs
node scripts/calendar/sync-ssle.mjs --apply
```

The default command previews official data. Apply uses the existing `DATABASE_URL` and planning namespace.

## AU 26 student results

The Registrar scheduled instructor reports for December 22, 2026 (Eastern). The banner shows a delay from the following day until Blue supplies a valid AU 26 row. Detection starts syncing. Only a verified, committed import enables the 14-day publication banner and one celebration per browser with motion enabled.

On `master`, `ssle-release.yml` runs at minute 17 every two hours UTC or by manual dispatch. Both modes write to PostgreSQL. Configure repository Actions secrets `SSLE_BLUE_URL` (private Canvas view) and `DATABASE_URL` (existing evaluation database). Never put the link in source, command arguments or logs. For an authorized run with those variables injected, use `python -m pip install -r scripts/evaluations/requirements.txt` then `python scripts/evaluations/sync_ssle.py`.

The collector initializes `db/schemas/ssle-release.sql` in the existing `osu_eval` schema. Read `expected_date`, `first_detected_at`, `synced_at`, `row_count` and `course_count` from `osu_eval.ssle_release` for `term_label = 'AU 26'`. Zero hits leave the state unchanged. Errors fail the run. A retry preserves first detection and repeats the full term scan. Two complete nonempty scans must contain identical rows, regardless of order. The collector checks source totals, term and row validity, distinct identities and active imported rows before publication. Completed runs skip Blue. Disable the workflow after completion to stop scheduling jobs.

## Participating SSLE classes

The [Registrar’s class roster](https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp) updates nightly. The independent `ssle-roster.yml` workflow checks every campus and each Columbus department daily at 06:43 America/New_York. The public form requires no account, cookies or HAR file. From the repository root:

```sh
node scripts/calendar/sync-ssle-roster.mjs
node scripts/calendar/sync-ssle-roster.mjs --apply
```

The default command previews a complete batch. Apply initializes the archive in the planning schema and writes a transaction after validating the partitions, term and official data date. Missing pages or an unverified term leave the previous publication available. Snapshots retain multiple instructors per class, individual activation dates, official comments and empty partitions. Reprocessing the same snapshot reuses its rows. Historical snapshots and their publication order remain queryable. The roster publishes class activation dates. The term calendar separately publishes general deadlines and report dates.

On December 23, 2026 the roster already had spring activation dates while the hub still listed only autumn. The job returns `roster-awaiting-calendar` when a complete, single-vintage roster follows the closed autumn windows and all its activations are still in the future within the next spring range. It warns and preserves the archive. Missing or inconsistent evidence once activations start still fails.

Retrieve the latest complete record by term, campus and class number:

```sql
SELECT r.subject, r.catalog_number, r.component, r.class_number,
       r.first_name, r.last_name, r.activation_date, r.comments,
       s.accurate_as_of
FROM osu_planning.ssle_roster_current AS c
JOIN osu_planning.ssle_roster_snapshot AS s ON s.id = c.snapshot_id
JOIN osu_planning.ssle_roster_row AS r ON r.snapshot_id = s.id
WHERE c.term = 'Autumn 2026' AND r.campus = 'COL' AND r.class_number = '39002'
ORDER BY r.ordinal;
```

If all three discovery attempts show only the campus and department placeholders, disabled submission and no table, the sync checks the official calendar for the current Eastern semester. With complete dates and outside each term’s first opening through last closing, it returns `roster-not-published` with an Actions warning and keeps the previous batch. An empty form in an active period, stale dates, partial rosters and changed markup still fail. The Registrar showed this unpublished state on December 21, 2026.

With an authenticated GitHub CLI and Actions permission, run `gh workflow run ssle-roster.yml --ref master` to check the current main branch. This starts a read-only Registrar check without a database secret. Scheduled runs continue to use `--apply`.

## Syllabus refresh

Every run starts from the first index page and fetches every listed document, including recent checks, unchanged index entries and previously inaccessible documents. Each item gets 120 seconds by default. Anonymous requests remain spaced by 350 ms. An incomplete term index still allows checking known documents from its last published inventory. Failed items are identified in the log and retain their readable versions. Only conclusive network checks advance the verification timestamp.

```sh
pnpm syllabus:sync --new-run --item-timeout-seconds 120
```

## RMP collection

Scheduled and manually dispatched jobs perform the same full traversal. Requests batch up to 20 profiles, run at least 10 seconds apart and have a 180-second page deadline. A failing batch is split to isolate affected profiles. Failed profiles and schools retain their checkpoints while independent profiles continue. Global removal checks and downstream source reconciliation require complete coverage.

## Observed verification

On November 15, 2026, a two-request RMP Actions run completed collection and reconciliation in about three minutes. A bounded syllabus run reused all 7,851 current index checks and fetched no document bodies. A 200-course catalog comparison completed in about one second; disposable-schema checks also matched the previous SQL results and verified rollback after interruption. These are dated observations, not performance guarantees.
