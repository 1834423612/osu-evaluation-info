# Public offering history

English · [简体中文](../zh-CN/catalog/history.md)

## Evidence and ownership

[OSU EARI](https://eari.osu.edu/course_enrollment.aspx) · [Grades LLC](https://grades.llc/terms) · [OSU / Grades LLC](https://foia.grades.llc/schools/osu/requests/c995479e)

The 2026-12-25 v2 delivery spans 44 terms from SU2012 through AU2026. Catalog owns published courses and sections. Evaluations contribute one signal per section with an active source. Neither supplies historical registration counts. See [archive policy](lifecycle.md), [planning](../planning/degree-search.md) and the bilingual methodology page at `/methodology#offering-history` for the individual requests and exclusions.

The domain helper selects `osu_history_dev` locally and `osu_history` for production. Its publication counter, batch journal, document metadata, section extensions and Columbus course-term registrations are independent of hot tables. Numeric document IDs stay in PostgreSQL or Python. Rollback data covers only changed records. A separately corroborated title references the historical edition and locator. It cannot create a course or imply availability. Treat grades as released section-level distributions only. Count A–E marks separately from all reported marks. A null cell, absent label and explicit zero stay different. No personal uploads, GPA ranking, source harvesting or model training.

Class number and STRM locate a section. Compare campus, subject, full catalog string and available offering identities before matching. EARI uses the next year's positive 15th-day count when available. A later report is excluded before its report term in planning. Zero enrollment, missing data and cancellation remain distinct. The inferred SP2020 correction requires the identified sixth workbook and original 1208. Strict mode excludes these grades. See [tests](../testing.md).

`POST /api/catalog/history` takes up to 200 public course codes in 48 KiB. Use one course for detail. The API separates a compact card, on-demand distributions and a publication-bound planning batch. Package projections use a bounded, per-pool cache. The reader checks current authorizations, archive heads, active evaluations and collisions even on a cache hit. A past timestamp cannot reconstruct earlier activation state, so historical as-of requests fail closed. Service failure displays a retry and planning retains the standard solver. Set `NEXT_PUBLIC_WAHO_STUDY_DISABLED=historyEvidence` at build time to disable planning evidence.

## Semester bulletin comparison

Only semester editions from 2012–13 onward apply to the SU2012–AU2026 history. Use the [University Archives](https://library.osu.edu/node/12471) and the [2026–27 supplement](https://hdl.handle.net/1811/107180). Rebuild all three files in `$WORK/semester` with the [replay guide](../../tests/history/README.md). Replaying both copies of 2025–26 contributes one edition. Course entries provide a historical title and source location only. The printed catalog does not establish which campus actually taught the course.

Run this **after** the base batch, on each target separately. The inventory reads public terms and published snapshots in one read-only transaction. A new private output directory contains observations, current titles, the comparison, counts and a candidate file. Check that the extracted files and intended target match. Review the differences and digest before applying. The CLI accepts a reviewed JSONL up to 128 MiB with a 256 KiB line limit. Keep the original artifact for verification and undo.

```bash
pnpm history local compare-bulletins --input "$HISTORY_ZIP" --editions "$WORK/semester" --output "$WORK/audit"
sha256sum "$WORK/audit/titles.jsonl"
```

```bash
: "${APPROVED_SHA:?Set the reviewed title artifact digest}"
args=(--input "$HISTORY_ZIP" --batch bulletin-2012-2026-r1 --editions "$WORK/semester" --titles "$WORK/audit/titles.jsonl" --titles-sha256 "$APPROVED_SHA")
pnpm history local dry-run "${args[@]}" --report "$WORK/bulletin-preview.json"
pnpm history local apply "${args[@]}"
pnpm history local verify "${args[@]}"
pnpm history local apply "${args[@]}"
```

A fresh comparison after successful import should show zero new titles. Never use its empty candidate file to verify the previous batch. For production omit `local`, pass `--production --target "$TARGET"`, back up and migrate first. The migration adds the publication marker view `osu_history.evaluation_head`. Grant the migration owner read access to `osu_eval.ingest_run` and the web role SELECT on the view. Reverse only the newest active batch with `pnpm history local rollback --batch bulletin-2012-2026-r1`. Replay the same reviewed artifact to reactivate.

Autumn and the following spring use the same printed edition. Summer, unresolved headings, ambiguous levels, inconsistent campus editions, disputed sections and conflicting live titles stay for review. Subject matching accepts literal headings or a one-to-one subject mapping in that edition's regional schedules. Enrollment and grade keys can receive an annual title when the full number and indexed text agree. Schedule-backed rows retain their stricter row, document and edition requirements. A revised release, missing document, conflicting anchor or different target can require a new comparison.

## Reading a history

Search results show the latest earlier term. Open **Past terms** and select a campus, year and season for counts, provenance and released grades. The year grid marks gaps separately from zero enrollment. The methodology page collects source policies and release windows. Course conditions link to the documents that contributed to the estimate.

In **Balance semesters**, the itinerary follows the transfer setting. A load bar opens the corresponding semester. Previous and next move between semesters and the chart button returns focus to that term in the graph. The credit breakdown separates known hours from estimates and reservations. Check eligibility and degree gaps even if the projected sum reaches the target. Opt-in seasonal evidence separates otherwise tied eligible forecasts. An unverified publication date does not qualify for a strict historical backtest.

## Fresh local project

Use Linux or WSL, Node 24, the pinned pnpm, Python 3.11+ with psycopg 3 and PostgreSQL 18 client tools. Set `HISTORY_ZIP` to the external full archive and `WORK` to an existing private directory outside Git. Do not combine v1 or Clean with v2. The ZIP SHA-256 is `b9fd1df984247c5f95501ec18edc1a184aa609145b7d4bbeaca828c1ad9d9ae0`. An extracted input uses the SHA256SUMS digest. Validation checks all files offline without running package code. Stop development before using the local launcher. It opens a marked project sandbox, never an implicit remote URL. Schema or fixture changes may select a new generation.

```sh
export HISTORY_PYTHON="$(command -v python3)"
pnpm history validate --input "$HISTORY_ZIP"
pnpm dev:db
pnpm history local migrate
pnpm history local dry-run --input "$HISTORY_ZIP" --batch osu-v2 --report "$WORK/preflight.json"
pnpm history local apply --input "$HISTORY_ZIP" --batch osu-v2
pnpm history local verify --input "$HISTORY_ZIP" --batch osu-v2
pnpm history local apply --input "$HISTORY_ZIP" --batch osu-v2
node tests/history/performance.pg18.mjs --local
pnpm dev
```

Expect 8,510 documents, 110,208 section keys and 182,852 EARI records on an empty history domain. Verification compares both directions for 198,913 course terms and 58,222 grade groups, including every bin. Repeating the batch changes no facts. Inspect `ACCTMIS 2200` in Columbus and Mansfield. After stopping the server, rehearse undo and reactivation.

```sh
pnpm history local rollback --batch osu-v2
pnpm history local apply --input "$HISTORY_ZIP" --batch osu-v2
pnpm history local verify --input "$HISTORY_ZIP" --batch osu-v2
```

For reviewed title enrichment see the [replay guide](../../tests/history/README.md). Include `--titles "$TITLES" --titles-sha256 "$TITLES_SHA"` consistently on dry-run, apply and verify. Store backups and manifests privately. Never edit a batch in place.

The external JSON report keeps per-term rows in `links` and `facts`, plus aggregate counts in `summary.links` and `summary.facts`. Identity conflicts are recorded separately from field conflicts. A section disputed at import stays excluded if a later evaluation disappears or a snapshot is replaced. Live conflicts invalidate previously cached evidence. Roll back and re-import a reviewed correction to resolve a dispute.

## Existing database

Rehearse on an isolated copy first. Export `DATABASE_URL` via a secret manager, use verified TLS and the appropriate `PGSSLROOTCERT`. The initial migration needs schema creation and read access to published catalog and evaluation tables. Use a dedicated owner for DDL and a runtime role with schema usage and read access only. Grant the importer temporary table rights, history DML and sequence access. It does not need Catalog or evaluation writes. Obtain `TARGET` from inspect on the intended host and set a unique `BATCH`. Keep fingerprints and database addresses private.

For an existing history schema, take the backup before migration. Restore into an empty history namespace in a **different isolated** project database with the Catalog and evaluation schemas present. The archive intentionally excludes roles and ACLs. Reapply least-privilege grants and verify the restored release. Use `local` after `history` and omit the production flags for sandbox backups.

```sh
pnpm history backup --production --target "$TARGET" --output "$WORK/before.dump"
pg_restore --exit-on-error --no-owner --no-acl -d "$RESTORE_DB" "$WORK/before.dump"
```

On first installation there is no history backup. Run inspect, review the target, then the remaining commands separately. Review field-level conflicts and the counts in the external report before apply. A file already present at the report path is never overwritten.

```sh
pnpm history inspect --production
pnpm history migrate --production --target "$TARGET"
pnpm history dry-run --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH" --report "$WORK/review.json"
pnpm history apply --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH"
pnpm history verify --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH"
```

Rollback is limited to the newest active batch. Reapply the original verified delivery to reactivate it.

```sh
pnpm history rollback --production --target "$TARGET" --batch "$BATCH"
pnpm history apply --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH"
pnpm history verify --production --target "$TARGET" --input "$HISTORY_ZIP" --batch "$BATCH"
```

Each write holds a transaction advisory lock with fail-fast contention, a 3-second lock timeout and a 100-second per-statement deadline. Invalid facts or failed comparisons roll back the transaction. Interrupted COPY may leave reusable dead pages until autovacuum. Keep the input, the latest verified backup and undo chain while any batch is active. Never prune these facts with Catalog snapshots. Wait for a writer to finish before inspecting and reissuing a failed command.

## Next term

Prepare an independently audited ZIP or directory with the same three data CSVs, two audit CSVs, headers, source kinds, grade templates and complete checksums. Pin its reviewed digest. Use a new batch and retain raw evidence separately. A missing page never retires facts. Conflicting values block publication. A reviewed positive next-year 15th-day replacement alone can use `--approve-prior` after a field comparison. A regional v1 migration in this normalized format uses `--batch v1-regional` to map the documented CLASSICS heading to CLAS. Do not apply this mapping to current catalogs.

```sh
pnpm history local dry-run --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
pnpm history local apply --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
pnpm history local verify --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
```
