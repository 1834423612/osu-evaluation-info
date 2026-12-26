# Public offering history

English · [简体中文](../zh-CN/catalog/history.md)

## Evidence and ownership

[OSU EARI](https://eari.osu.edu/course_enrollment.aspx) · [Grades LLC](https://grades.llc/terms) · [OSU / Grades LLC](https://foia.grades.llc/schools/osu/requests/c995479e)

The 2026-12-25 v2 delivery spans 44 terms from SU2012 through AU2026. Catalog owns published courses and sections. Evaluations contribute one signal per section with an active source. Neither supplies historical registration counts. See [archive policy](lifecycle.md), [planning](../planning/degree-search.md) and the bilingual methodology page at `/methodology#offering-history` for the individual requests and exclusions.

The domain helper selects `osu_history_dev` locally and `osu_history` for production. Its publication counter, batch journal, document metadata, section extensions and Columbus course-term registrations are independent of hot tables. Numeric document IDs stay in PostgreSQL or Python. Rollback data covers only changed records. A separately corroborated title references the historical edition and locator. It cannot create a course or imply availability. Treat grades as released section-level distributions only. Count A–E marks separately from all reported marks. A null cell, absent label and explicit zero stay different. No personal uploads, GPA ranking, source harvesting or model training.

Class number and STRM locate a section. Compare campus, subject, full catalog string and available offering identities before matching. EARI prefers the next year’s 15th-day enrollment count when it exceeds zero. A later report is excluded before its report term in planning. Zero enrollment, missing data and cancellation remain distinct. The inferred SP2020 correction requires the identified sixth workbook and original 1208. Strict mode excludes these grades. See [tests](../testing.md).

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

## Reviewing conflicting classes

Administrators can open **Manage → Course history review** (`/admin/history`) or use the review link on a course. Search either spelling, term or class number. The queue compares history imports to published sections and active evaluations by term and class number. Status counts overlap the filters for types of difference.

1. Choose **Compare**. Open the original grade workbook or the campus schedule and its linked course details. Match the term, campus and class number to the evaluation. Check the full subject, number and any course ID, offering and career available for that term. Read IDs as text, preserving leading and trailing zeros. EARI can confirm a course and term, but cannot identify an individual class.
2. For **Trailing zeros**, check that only fractional padding differs in the evaluation. Both sources must have the same subject, integer part and nonzero fractional value. Check for another course using either spelling. A missing leading zero, a lost `.01` or a change from `1234.0` to `1234` needs separate investigation.
3. For **Verified changes**, open both **Change record** and **University record**. Check the effective term against OSU Registrar notices and the bulletins before and after the change. Verify the class against the original release or schedule. A proposal, matching title or restriction on duplicate credit alone cannot establish a match. Use **Investigate** or **Keep hidden** until a specific change is documented for that class. Missing sources, inferred terms, cancellations, ambiguous claims and competing codes block restoration.
4. Select only verified classes (up to 50), confirm the destination code for each change, choose **Restore history** and record the source and reason in the review log. **Return to pending** reverses the decision without deleting the log. The comparison shows the latest five events. A concurrent edit rejects the submission. Changed evidence invalidates the decision and requires a fresh check. A live-only discrepancy leaves the queue when it disappears. An import hold still needs a valid release.

Review affects public history only. Preserve the original strings in both sources. Never apply a change across all terms or a whole subject. A restored class cannot establish eligibility, future offerings, transfer equivalence or degree credit. Verified offerings of one course share a labeled campus and course code view without pooling their multi-term grades. Unresolved course identity conflicts remain isolated.

Preview `pnpm user-data:migrate` in the intended namespace and back up before using `--apply`. Restart older development sandboxes with `pnpm dev`. Without a review table, administrators can inspect the queue read-only and disputed classes stay hidden. Keep the event log when rolling back the application.

### Evidence for the 34 classes reviewed on 2026-12-26

**31 classes differ only in trailing zeros.** Keep the full number in the grade file for 30 Columbus classes. For example, AU2024 #37638 appears as ARTEDUC `7000.1` in the evaluation and `7000.10` in the [grade release](https://foia.grades.llc/schools/osu/requests/c995479e) and [OSU enrollment report](https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=ARTEDUC&YrQtr=20254&strm=1258). For Marion AU2025 #36797, the [schedule](https://solutions.org.ohio-state.edu/MRN/_Flat/MRN20254.html) and [course details](https://solutions.org.ohio-state.edu/MRN/_Flat/_CLARK/x1258165831.html) agree on EEOB `3310.20`. The evaluation export already omits the zero. Its cause is unknown.

**Three classes have documented code changes.** Each decision covers only the listed class, campus and term.

| Campus, term and class  | Display once under | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mansfield AU2023 #37114 | ENGLISH 3271       | The [schedule](https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20234.html) prints 2271. Its [linked details](https://solutions.org.ohio-state.edu/MNS/_CLARK/x1238150482.html) and the evaluation say 3271. [Academic Affairs minutes, p. 5](https://oaa.osu.edu/sites/default/files/links_files/CAAM20170322.pdf#page=5) confirm the renumbering. Show the schedule only, with no grade distribution or second entry under 2271.                                                                                                                          |
| Columbus SP2024 #4980   | BUSOBA 7332.01     | The [Registrar change, p. 1](https://registrar.osu.edu/media/vjxc3zud/dec2023.pdf#page=1) replaces 7332 effective SP2024. The evaluation retains 7332. The [grade release, workbook 2, row 483](https://foia.grades.llc/schools/osu/requests/c995479e) uses 7332.01. The [2024 enrollment column](https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=BUSOBA&YrQtr=20252&strm=1252) separates the two courses. [7332.02 on p. 3](https://registrar.osu.edu/media/vjxc3zud/dec2023.pdf#page=3) has the same title but carries 1.5 credits instead of 3. |
| Columbus AU2025 #11452  | TLCTE 8610         | The [Registrar change, pp. 1–2](https://registrar.osu.edu/media/kf2dght0/08-2025-august-circulating-form.pdf#page=2) moves EDUTL 8610 to TLCTE effective AU2025. The evaluation retains EDUTL. The [grade release, workbook 1, row 5679](https://foia.grades.llc/schools/osu/requests/71e861cb) uses TLCTE, as does the [OSU term report](https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=TLCTE&YrQtr=20254&strm=1258).                                                                                                                            |

## Reading a history

Search results show the latest earlier term. Open **Past terms** and select a campus, year and season for counts, provenance and released grades. The year grid marks gaps separately from zero enrollment. The methodology page collects source policies and release windows. Course conditions link to the documents that contributed to the estimate.

The grid follows [Ohio State’s academic calendar](https://registrar.osu.edu/academic-calendar/academic-calendar-5-year-view-2023-2028/) in Eastern time. A term runs from the first class day through the last full-term exam. From December 18, 2026 through January 10, 2027, AU2026 has ended and SP2027 is the next term. These labels describe calendar dates only. Seat availability comes from the section listing.

Selecting AU2026 in the grid leaves the surrounding search on its original term. This browser remembers the last 64 combinations of course code, academic career, original campus and term, and campus viewed. Each combination keeps its own matrix choice and filters. Clearing recent activity or turning off history removes those choices. The last detail tab, evaluation source and grade display (list or bars) are device settings shared across courses. Opening a particular section still leads straight to that section.

Valid detail links take precedence over local choices. The history panel uses `historyCampus`, `historyTerm`, `historyYear`, `historySeason`, `historyStrict`, `historyView` and `historyGlossary`. The last two remember the chart style and whether other marks include definitions. A reload can restore these controls even when local storage is blocked. Closing the panel clears its parameters. Shared course links include only recognized controls from the active tab.

**Grades** shows the latest earlier release for the same campus and course code. It can predate the latest offering. The count includes all marks reported for the covered sections. The colored strip and percentages group plus and minus grades and use only A–E as the denominator. W and other marks have separate counts. Expand **Other marks** for definitions from the [OSU transcript key](https://registrar.osu.edu/student-hub/transcripts-and-verifications/transcript-key/). A blank has no reported count. Releases limited to A–E omit W entirely. [OSU withdrawal rules](https://trustees.osu.edu/bylaws-and-rules/3335-8) allow some early drops to leave no record, so W cannot measure all drops. The release describes a single course and term. The distributions do not rate instructors or predict individual outcomes.

The green check, blue chart and red triangle describe the distribution in one release. Green, blue, violet, orange and pink-red bars show A, B, C, D and E in that order. A includes A− and D includes D+. The same bands and percentages appear in the compact strip, the popover and the detailed chart. Under 30 reported letter grades, a neutral label identifies the small sample. With at least 30, apply the first matching rule to unrounded counts.

1. A D/E share of at least 15% of A–E shows a triangle and the D/E share.
2. When at least 10% of all reported marks are W, show the W count. Other mixes with at least 10% outside A–E get a neutral label.
3. When at least 75% of A–E are in the A band and at least 95% in A or B, show a check and the A share.
4. Otherwise show the reported A/B share when available.

These thresholds are display choices. They have no effect on search order, scheduling, GPA or instructor ratings.

**Overall** appears beneath the latest release when at least two eligible earlier terms have numeric A–E marks for this course and campus. The published sources include the latest eligible term once. The same query checks identity, cancellations, disputes and the cutoff. With limited catalog coverage, the result describes that printed course code at that campus. The term list links to each release.

**Recent weighted** assigns each A–E mark a weight of `2^(-age/9)` where age counts spring, summer and autumn slots since that release, relative to the most recent eligible term. Three years halve each record's weight. Gaps still count. A band's percentage divides its weighted total by the weighted total of all A–E marks. A larger class contributes more records. A weighted total below 30 keeps a small-sample label. **All grades equally** instead pools reported counts. The header always shows the actual number of A–E records. No overall W rate is inferred. The browser remembers `gradeMode=decay` or `gradeMode=pooled` separately from the parent course term.

The card uses the same batched history request as **Past terms**. Only `latestBefore` responses may include `gradeSummary`. Inferred terms, contested or cancelled offerings and conflicting course identities cannot supply the summary. Planning requests with offering identities receive no grade counts. Each release links to the corresponding public records request, such as [Ohio State University via Grades LLC, SU2026](https://foia.grades.llc/schools/osu/requests/43eeb95c).

In **Balance semesters**, the itinerary follows the transfer setting. A load bar opens the corresponding semester. Previous and next move between semesters and the chart button returns focus to that term in the graph. The credit breakdown separates known hours from estimates and reservations. Check eligibility and degree gaps even if the projected sum reaches the target. [Optional seasonal evidence](../planning/degree-search.md) can fill a season missing from the entire catalog when the two latest matching seasons show a course ran. It can also separate otherwise tied eligible forecasts. An unverified publication date does not qualify for a strict historical backtest.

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

The external JSON report keeps per-term rows in `links` and `facts`, plus aggregate counts in `summary.links` and `summary.facts`. Identity conflicts are recorded separately from field conflicts. A section disputed at import stays excluded if a later evaluation disappears or a snapshot is replaced. Live conflicts invalidate previously cached evidence. Use the review log for display decisions. Roll back and re-import only when correcting the underlying batch.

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

Prepare an independently audited ZIP or directory with the same three data CSVs, two audit CSVs, headers, source kinds, grade templates and complete checksums. Pin its reviewed digest. Use a new batch and retain raw evidence separately. A missing page never retires facts. Conflicting values block publication. Only a verified next-year 15th-day count greater than zero can use `--approve-prior` after a field comparison. A regional v1 migration in this normalized format uses `--batch v1-regional` to map the documented CLASSICS heading to CLAS. Do not apply this mapping to current catalogs.

```sh
pnpm history local dry-run --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
pnpm history local apply --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
pnpm history local verify --input "$NEXT" --sha256 "$REVIEWED_SHA" --batch "$NEW_BATCH"
```
