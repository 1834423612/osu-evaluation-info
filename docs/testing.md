# Testing

English · [简体中文](zh-CN/testing.md)

## Planning workspace

Use a loopback DEV server and fresh browser profiles for [plan transfers, smart scheduling and file previews](planning/workspace.md). Set `TRANSFER_SCREENSHOTS` and `PLANNING_SCREENSHOT_DIR` to capture directories outside the repository.

```sh
node --test tests/planning/plan-transfer.test.mjs tests/planning/simulation-smart.test.mjs tests/planning/semester-export.test.mjs tests/planning/study-recovery.test.mjs
node --test tests/planning/program-directory.test.mjs tests/gestures/drawer-dismiss.test.mjs
node tests/gestures/drawer.browser.mjs "$BASE_URL"
node tests/planning/plan-transfer.browser.mjs "$BASE_URL"
PLANNING_TEST_BASE_URL="$BASE_URL" node tests/planning/simulation.browser.mjs
```

Test replacement in both directions, retained BDP records, partial copies, quota failures, concurrent edits and undo. Compare small searches against the independent exhaustive oracle. Check real seat and queue status labels with synthetic responses. In the export suites below, check both languages without changing the site language, opt into older coursework, and parse the downloaded PDF, PNG and JSON. Use the no-dump synthetic database for the standalone PDF suite.

Exercise touch tracking, cancellation, expansion, content scrolling, collapse and dismissal. Reload two plans and check program and form isolation. Check the undo countdown, recovery after closing the drawer, quota failures and expiry. Hold a save request to check pending feedback. Inspect the downloaded courses, campuses, timestamps and site domain.

## Public offering history

The offline tests tests/history/test_bulletin_editions.py and tests/history/test_bulletin_audit.py exercise PDF columns, suffixes, edition checks, collisions and title evidence under `pnpm test:python`. They require no external service. Use the separate replay below for real PDFs.

See [history operations](catalog/history.md) and the [independent replay](../tests/history/README.md). Run local commands with Node 24, Python 3.11+, psycopg 3 and the test dependencies in that guide. Set `WORK` outside the checkout. The first three commands are covered by `pnpm test` and `pnpm test:python`, including tests/history/test_import.py and tests/history/test_enrich_bulletin.py. Run the rest separately.

```sh
node --test tests/catalog/term-context.test.mjs
node --test tests/history/client.test.mjs tests/history/source-link.test.mjs tests/history/observation.test.mjs
node --test tests/planning/history-holdout.test.mjs tests/planning/offering-history.test.mjs
python3 -m unittest discover -s tests/history -p 'test_*.py'
node --test tests/history/cache.pg18.mjs tests/history/stock.pg18.mjs
node --test tests/history/projection.test.mjs tests/history/review-boundaries.test.mjs tests/history/benchmark-metrics.test.mjs
node --test --test-concurrency=1 tests/history/cache-auth.pg18.mjs tests/history/review-transition.pg18.mjs tests/history/review-random.pg18.mjs
HISTORY_ZIP="$HISTORY_ZIP" node tests/history/benchmark.pg18.mjs --versions base,work --profile smoke --output "$WORK/history-smoke"
node --test tests/history/review.test.mjs tests/history/review.pg18.mjs
python3 tests/history/deltas.pg18.py
python3 tests/history/recovery.pg18.py "$HISTORY_ZIP" "$TITLES"
PATH="$PG16_BIN:$PATH" python3 tests/history/verify_reference.py "$HISTORY_ZIP"
node scripts/planning/history-backtest.mjs --seasonal "$HISTORY_DIR" "$RELEASE_DATES"
node tests/history/performance.pg18.mjs --local
export HISTORY_SCREENSHOT_DIR="$WORK/screens"
export BASE_URL=http://127.0.0.1:3000
node --test tests/history/api.http.mjs
node tests/history/course.browser.mjs
node tests/history/edge.browser.mjs
node tests/history/review.browser.mjs
node tests/history/planning.browser.mjs
node tests/history/plan-settings.browser.mjs
node tests/history/review-design.browser.mjs
node tests/history/visual.browser.mjs
node tests/history/grades.browser.mjs
node --test tests/evaluations/rating-palette.test.mjs
node tests/evaluations/rating-palette.browser.mjs
node --test tests/preferences/course-views.test.mjs tests/history/selection.test.mjs
node tests/preferences/course-views.browser.mjs
node tests/planning/study-workspace.browser.mjs
node --test tests/planning/exploration-source.test.mjs tests/planning/exploration-fields.test.mjs tests/planning/program-stage.test.mjs tests/planning/progress-destination.test.mjs tests/planning/transition-import.test.mjs tests/planning/nursing-entry.test.mjs tests/planning/transition-programs.test.mjs tests/planning/transition-solver.test.mjs
node tests/planning/exploration.browser.mjs
node scripts/planning/exploration.mjs
node tests/history/fallback.browser.mjs
```

Exploration tests use synthetic students to distinguish official, planned, pre-major and undecided records. They exercise all six campuses, competing entry routes, date boundaries, grade evidence, application eligibility and export privacy. The browser test uses the local release02 catalog and a disposable browser, changes the area independently from the current program, expands alternative prerequisites and reloads the preview in both languages at phone and desktop widths. Set `HISTORY_SCREENSHOT_DIR` outside the checkout. The last command separately compares 19 public OSU pages with the checked-in snapshot and requires network access. Only use `--write` for a reviewed data refresh. Neither operation writes a student record or a database.

Calendar cases cover the end of finals, the break and the first class in Eastern time. Grade cases separate blanks from zeroes, validate the series cutoff, compare pooled and time-weighted marks and confirm a mode change preserves focus, scroll and the mounted card without a search request. Rating cases check source and band colors, zero counts and keyboard tooltip contrast in both themes. The release02 workspace test checks the load chart, credit subtotal and keyboard access to exports and settings on desktop and phone in both languages. It holds the catalog response during reload and compares the form position, focused field and scroll offset before and after recomputation. It also checks the first save, edits, explicit navigation to results and returning from the requirements view.

The isolated PostgreSQL 18 tests create fresh databases. They check active evaluations, publication membership, lost permissions, repeated imports, rollback and restoration. The independent PostgreSQL 16 oracle requires the original full ZIP. Omit the optional `TITLES` argument without a reviewed artifact. For the holdout, use the verified extracted folder and optional evidence date manifest. Benchmark the imported sandbox with the server stopped.

The review suite checks atomic decisions, changed evidence, undo and read-only fallback on disposable PG18. Query old and new codes both separately and together to verify that each class appears once, evaluation counts move with it and planning stays unchanged. Missing or incorrect confirmation of a changed code must reject the whole batch. Browser review tests the mixed 31 + 3 batch, source links and confirmation order using synthetic administrators and classes. It saves no real decisions.

Start the sandbox with `pnpm dev` before testing HTTP and Chromium. Run the full planning and review design scenarios in a release02 sandbox with the verified v2 history import. Run the fallback scenario in a separate synthetic sandbox with the same history import. It requires the synthetic DEV-INFO program (990001), which the public reference catalog does not contain. tests/history/session.browser.mjs runs English and Simplified Chinese on phone and desktop. tests/history/methodology.browser.mjs checks credit and links from the course flow. Set `PLAYWRIGHT_MODULE` to a local Playwright module if needed. The edge case uses synthetic data. The course and planning flows check real responses, focus, error recovery and local save/reopen. The harness blocks external navigation, telemetry and account writes.

Run the fallback scenario separately on the default synthetic sandbox. It simulates a failing evidence endpoint and checks recovery without discarding the plan.

### History cache and query performance

The history PG18 workflow runs isolated, synthetic checks only. The cache tests exercise column grants, row policies, `SET ROLE`, reordered requests, cancellation, nested mutations and eviction. The review tests interleave commits across pools, check live evidence and compare seeded physical classes against an independent result. They create local clusters and roles. No shared database or mail service is needed. Keep `TMPDIR` on a volume with sufficient space.

The benchmark needs an existing private parent directory outside the repository and a new output directory on every run. With no verified v2 ZIP it reports `BLOCKED`. Only `--synthetic` requests the separate generated corpus. The verified corpus still uses local catalog and evaluation fixtures. Install psycopg 3 and tar. Fetch the baseline commits before selecting `--versions parent,base,work` (47350f61, 531b17fa and the checkout, respectively). The default is `work`. Choose one profile per run.

- `screen` covers six campuses. `core` repeats the 200-course card and single-course detail in three rounds. `reviews` varies the number of approvals and journal length.
- `load` exercises the reader over loopback HTTP, including 200 simulated clients in waves. Measure Next.js separately. `scale` takes `--scale 3` or `--scale 10` for additional synthetic terms. `restart` restarts only its disposable PostgreSQL instance.
- Keep environment, plans, raw samples and summaries private. Include errors, queue time, fallbacks, payload size and temporary blocks. Use at least 1,000 comparable responses for p99. Compare with the same dataset, pool size and process limits.

## Planning search and evidence checks

Use Node 24, Python with the project packages and a clean external report directory. Export PLANNING_ORTOOLS_PYTHON as the absolute path to Python with OR-Tools. Put PostgreSQL 18 tools including pg_dump and pg_restore on PATH. The strict check requires a non-root account and a free local port for an isolated temporary cluster. It fails on missing suites, skips, empty results and absent S, R or M case identifiers. The [knowledge audit](planning/knowledge.md) checks its separate K cases. The browser command requires a running local dev site and Playwright with Chromium as described below. It uses synthetic local history and mocked catalog responses.

```sh
export REPORT_DIR="$(mktemp -d)"
KNOWLEDGE_PG18_TEST=1 node scripts/planning/check-suites.mjs
node scripts/planning/audit-engine.mjs --suite exact --seed 20261223 --cases 1000 --out "$REPORT_DIR/exact"
node scripts/planning/audit-engine.mjs --suite adversarial --seed 20261224 --cases 10000 --out "$REPORT_DIR/stress"
node scripts/planning/audit-engine.mjs --suite mutation --out "$REPORT_DIR/mutation"
node scripts/planning/audit-degree.mjs --seed 20261223 --cases 300 --cp --out "$REPORT_DIR/degree-cp"
node scripts/planning/knowledge/audit.mjs --offline --fixtures tests/planning/knowledge --out "$REPORT_DIR/kb"
node scripts/planning/knowledge/rehearse.mjs --local-ephemeral --out "$REPORT_DIR/restore"
PLANNING_TEST_BASE_URL=http://127.0.0.1:3000 node tests/planning/section-witness.browser.mjs
```

Replay only a generated failure descriptor. Replace CASE with its case ID. The descriptor contains only the generator, seed, index and digest. Without failures the mutation suite checks reduction on an injected truncation. Use fresh output paths for each run. For the ten-seed check repeat exact with seeds 20261223 through 20261232.

```sh
node scripts/planning/audit-engine.mjs --replay "$REPORT_DIR/exact/failures/CASE.json" --shrink --out "$REPORT_DIR/replay"
```

The strict entry point runs these files individually. The separate [degree audit](planning/degree-search.md) counts both coverage modes per route.

```text
tests/planning/simulation-exact.test.mjs
tests/planning/simulation-audit.test.mjs
tests/planning/simulation-worker.test.mjs
tests/planning/next-term-search.test.mjs
tests/planning/next-term-sections.test.mjs
tests/planning/recommendation-campuses.test.mjs
tests/planning/reference-solver-impact.test.mjs
tests/planning/reference-solver-knowledge.test.mjs
tests/planning/reference-solver-mansfield.test.mjs
tests/planning/reference-solver-oracle.test.mjs
tests/planning/reference-solver-search.test.mjs
tests/planning/reference-cp-sat.test.mjs
tests/planning/knowledge-postgres.test.mjs
tests/planning/knowledge-rules.test.mjs
tests/planning/knowledge.integration.test.mjs
tests/syllabus/workload.test.mjs
tests/analytics/privacy.test.mjs
tests/catalog/browser-transport.test.mjs
```

The campus and publication checks use a disposable PostgreSQL instance. Scope the local test flag to this command.

```sh
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/mirror-publication.test.mjs
```

## BDP audits, report updates and large imports

Offline tests use generated rows to check Standard, Compact, Expanded, Student Plan and transfer transcripts, source matching, public template filtering, stale writers and three majors with 3,600 choices. The browser tests need a local dev site, Playwright and Chromium. Use the Playwright setup below. These bilingual tests use synthetic PDFs and isolated local storage. They simulate report imports and downloads without changing a BDP account. Set PLANNING_TEST_OUTPUT for degree screenshots and PLANNING_SCREENSHOT_DIR for guide and recovery captures. Never commit real reports, names, extracted text or account screenshots.

```sh
node --test tests/planning/audit-groups.test.mjs tests/planning/bdp-layouts.test.mjs tests/planning/compact-report.test.mjs tests/planning/generic-template.test.mjs tests/planning/import-limits.test.mjs tests/planning/report-refresh.test.mjs tests/planning/format-version.test.mjs
BASE_URL=http://127.0.0.1:3000 node tests/planning/audit-groups.browser.mjs
PLANNING_TEST_BASE_URL=http://127.0.0.1:3000 node tests/planning/import-limits.browser.mjs
PLANNING_TEST_BASE_URL=http://127.0.0.1:3000 node tests/planning/report-guide.browser.mjs
```

## Flexible course lists and schedules linked to your plan

The offline suites cover semester moves, presentation preferences, matching and recalibration across the published sample versions, course estimates, catalog credit ranges and simulation links. Browser checks use synthetic users, isolated browser contexts and local fixtures. The list editor suite uses PGlite and reads the local pathway publication. Prepare the local app and Playwright as described below. No real accounts or registration changes are needed. Set LIST_SCREENSHOTS, TIMETABLE_SCREENSHOTS or SECTION_SCREENSHOTS to an output directory for the corresponding browser run.

```sh
node --test tests/lists/studio.test.mjs tests/lists/study-completion.test.mjs tests/lists/pathway-estimates.test.mjs tests/lists/course-selections.test.mjs tests/calendar/timetable-source.test.mjs tests/planning/section-links.test.mjs
origin=http://127.0.0.1:3000
node tests/lists/review.browser.mjs "$origin"
node tests/calendar/timetable-source.browser.mjs "$origin"
node tests/planning/section-links.browser.mjs "$origin"
```

## Stable semester planning and class schedule previews

Use Node 24 and Playwright with an isolated local app and the published example dataset. Unit tests cover award origin, year removal, duplicate audits, mixed sections and bundle credit totals. Browser tests use disposable contexts, synthetic accounts and local catalog reads. They exercise stale replies across tabs, focus and real list changes, reloading a removed year, section correction, export previews and mobile SSLE boundaries. Optional screenshot directories are SSLE_OUTPUT, YEAR_SCREENSHOTS, GPA_SCREENSHOTS, LIST_SCREENSHOTS and TIMETABLE_SCREENSHOTS.

```sh
node --test tests/gpa/credit-origin.test.mjs tests/planning/year-management.test.mjs tests/planning/course-results.test.mjs tests/lists/sections.test.mjs tests/lists/pathway-bundles.test.mjs
origin=http://127.0.0.1:3000
node tests/planning/tabs.browser.mjs "$origin"
node tests/planning/year-management.browser.mjs "$origin"
node tests/lists/focus.browser.mjs "$origin"
node tests/lists/pathway-bundles.browser.mjs "$origin"
node tests/lists/review.browser.mjs "$origin"
node tests/gpa/calculator.browser.mjs "$origin"
node tests/calendar/timetable.browser.mjs "$origin"
node tests/calendar/ssle-banner.browser.mjs "$origin"
```

## Prerequisite lookup and spelling regression

- Run `node --test tests/search/*.test.mjs` for editor scope, scoped field candidates, corrections and exclusion cases. The normal suite uses local fixtures. Optional PostgreSQL checks need an isolated test database. The synthetic list and RMP tests use PGlite.
- Run `SEARCH_TEST_BASE_URL=http://127.0.0.1:3000 node tests/search/query-builder.browser.mjs` against the local app. This exercises the previous course code, keyboard selection, a simulated suggestion outage, manual input and the displayed evidence. The mocked official routing check in `tests/search/live-routing.browser.mjs` needs a non-sandbox build because the dev sandbox suppresses external routing. The real published-index check in `tests/search/search.browser.mjs` takes `GUIDE_TEST_BASE_URL` and reads the catalog. Browser checks use Playwright and write screenshots.
- Run `DEV_TEST_LOOPBACK_ONLY=1 node tests/development/sandbox.browser.mjs` only against the dev sandbox. It signs in with a sample account and opens the course list picker. Its prerequisite check creates no shared list. The fixture includes scoped PSYCH 1100 examples for both Columbus and Mansfield. Do not assume the small fixture has full catalog counts.
- On a published catalog, compare all pages of `prereq:"PSYCH 1100"` and `prereq:PSYHC1100` for one term and campus at a time. Inspect the published clauses, including local numbers and cross-department lists. Check for duplicates and compare sets of course codes. The total can change between publications.

## Database connections and browser fallback

For `CATALOG_DATABASE_TEST=1` or `CATALOG_LIVE_TEST=1`, pass a disposable local `DATABASE_URL` in the process or use an explicit `CATALOG_TEST_DATABASE_URL` for a remote test cluster. Catalog integration tests no longer load the application environment files. They create, populate and clean up random schemas. An interrupted process can leave test objects behind.

Run `node --test tests/development/database-url.test.mjs tests/user-data/backup.test.mjs tests/user-data/publication-geo.test.mjs`. Synthetic URLs check credential preservation, host verification, backup roots, rejection of invalid options and development isolation. Mock browser responses exercise IPv4 priority, 429 cooldowns and unavailable storage. These checks need no flags, databases or external services.

## Discussions, feedback and course lists

Run `node --test tests/community/*.test.mjs tests/feedback/*.test.mjs tests/lists/*.test.mjs` with Node 24 and installed dependencies. These tests also run under `pnpm test`. They write only to disposable in-memory PostgreSQL instances and make no external requests.

- `tests/community/community.test.mjs` checks guest credential expiry, multiple voters behind a campus address, changes of vote, budgets, response fields and moderation. `tests/community/http.test.mjs` exercises route permissions, account changes, input limits and revoked visibility.
- `tests/feedback/feedback.test.mjs` checks consent, log redaction, annotation bounds, retry identity, report pagination, status conflicts and expiry.
- `tests/lists/editor.test.mjs` checks saved course and section conversion, safe formatting, ordering and conflict choices. `tests/lists/storage.test.mjs` checks immutable storage, shared snapshots, forks, private visibility and merge decisions. `tests/lists/http.test.mjs` runs the routes, including school verification and conditional reads, source lookups and maintenance after deletion.

Start a local build on port 3218 with `pnpm build` and `pnpm start -H 127.0.0.1 -p 3218`. Keep the Git revision fixed during the build. Install Playwright and Chromium separately or set `PLAYWRIGHT_MODULE` to its ESM entry and `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an installed browser. The following scripts use isolated browser contexts and simulated APIs. They exercise UI writes without modifying an application database or contacting school services.

```sh
node tests/ui-review/community.mjs http://127.0.0.1:3218
USER_DATA_TEST_BASE_URL=http://127.0.0.1:3218 node tests/feedback/widget.browser.mjs
node tests/ui-review/course-lists.mjs http://127.0.0.1:3218
```

The community flow covers voting, anonymous comments, account switching, reports and moderator controls. It checks alignment between the discussion title and editor and keeps all three intent choices on one row, including at 320px. The feedback flow covers topic selection, runtime prompts, multiple marks, localized element labels, optional diagnostics, course dialogs and administrator review on desktop and phone. Only an expanded administrator snapshot displays scroll coordinates. Topic labels must have matching heights and the three review actions must stay on one row. Course list checks at 320, 390, 768 and 1280 pixels verify that the heading, creation button and first cover share a left edge and that the button is at least 44px tall. They also cover the docked launcher on phones, gallery and compact views, creation, course import, rich text, links, course and section identification during conflict choices, share preview, privacy changes and draft isolation.

`tests/test_quarter_semester.py` checks the Registrar guide parser with offline examples for historical years, combined courses, explicit decimal ranges and degree-audit exceptions. Run `python3 -m unittest tests.test_quarter_semester`. To rebuild and verify all 405 source pages, install `PyMuPDF==1.26.7` and set `CONVERSION_GUIDE_TEST_PDF` to the local official PDF path. The test uses a temporary output directory and requires no network or database.

A unit test exercises one rule with controlled inputs and checks its output, usually without a browser or external service. Here that includes course-code parsing, score weighting, identity evidence and scroll ownership. These checks catch regressions when implementation changes; passing them does not prove that a remote source, database or layout works.

Integration tests check components together, including SQL, transactions and recovery. Browser scripts check rendering, keyboard/touch input, navigation and API-to-UI behavior. They complement unit tests rather than replacing them.

## Planning, discovery and publishing regressions

### Timetable, GPA and navigation

Run the browser tests against an isolated local app with Playwright and Chromium. Use PLAYWRIGHT_MODULE and PLAYWRIGHT_CHROMIUM_EXECUTABLE for custom paths. TIMETABLE_SCREENSHOTS, GPA_SCREENSHOTS and NAV_TEST_OUTPUT select capture folders. Fixtures cover holidays, weekly exports, link revocation, grade scenarios, responsive navigation and account separation. Sharing tests use isolated grants and do not subscribe an external account.

```bash
node --test tests/calendar/timetable.test.mjs tests/calendar/timetable-week.test.mjs tests/calendar/timetable-sharing.test.mjs tests/gpa/calculation.test.mjs tests/layout/navigation.test.mjs
node tests/calendar/timetable.browser.mjs "$origin"
node tests/calendar/timetable-share.browser.mjs "$origin"
node tests/gpa/calculator.browser.mjs "$origin"
NAV_TEST_BASE_URL="$origin" node tests/layout/navigation.browser.mjs
```

### Public major pathways

```sh
node --test tests/lists/course-finder.test.mjs tests/lists/plan-match.test.mjs tests/lists/course-selections.test.mjs tests/lists/substitution-options.test.mjs tests/lists/substitution-publication.test.mjs
node tests/lists/plan-match.browser.mjs "$origin"
node --test tests/lists/pathway-publication.test.mjs tests/lists/study.test.mjs
node tests/lists/review.browser.mjs "$origin"
node --test tests/lists/pathways.test.mjs tests/lists/pathway-comparison.test.mjs tests/lists/semester-layout.test.mjs tests/planning/check-gallery-paths.test.mjs tests/planning/study-examples.test.mjs
node tests/lists/pathways.browser.mjs "$origin"
LIST_ALL_PATHWAYS=1 node tests/lists/pathways.browser.mjs "$origin"
```

The additional tests check release scoping, paired Surveys, linked labs, accumulated hours, duplicate prevention and personal course matching. Author search exercises official and indexed results, failure recovery and older offerings. Use the same isolated server and Playwright settings as the other list tests. The browser cases use synthetic private data and local publication reads. Optional `LIST_SCREENSHOTS` writes screenshots to a directory you choose.

To refresh alternatives, set `PLANNING_DATABASE_URL` to the matching public planning reference and run `node scripts/planning/substitution-generate.mjs "$SNAPSHOT" "$OUTPUT"` with a checked BDP export and a new local output file. The transaction is read-only. Review the JSONL and scope before replacing `data/planning/pathway-substitutions.jsonl`. Starting with v2.7, the same publication command below verifies and adds a fifth table, `pathway_substitution`. Grant the app read access when using a separate deployment role. Switch the data before deploying the app. Roll the app back first when reverting to a release without choices.

Use the isolated local database seeded by `pnpm dev:db`. The publication tests use PGlite to check insert, readback, duplicate publication, activation and damaged data. The study tests round-trip 30 programs, 189 variants and 1,197 alternative selections through the author schema. Browser tests exercise empty selection, explicit comparison, private plan matching, campus and year changes, renaming, creating from a template and reloading. `tests/lists/review.browser.mjs` saves synthetic lists in PGlite and reads local public evidence.

For deployment, use the deployment's PostgreSQL credentials and exact `PLANNING_SCHEMA`. Run the following with `NODE_ENV=production`. The plan is offline. Status reads the database. Review the release digest and previous active ID, use `none` for a first publication and a fresh private backup path. Backup uses pg_dump and verifies the archive. Publish adds five tables and switches the pointer only after verifying every record. Releases remain available without automatic deletion. Activate rechecks a retained release and requires the current digest. Before the first switch back, use the previous application if there is no earlier database release. Preserve author snapshots when rolling back and suspend edits by clients without study support.

```sh
node scripts/planning/pathway-database.mjs plan
node scripts/planning/pathway-database.mjs status
node scripts/planning/database.mjs backup "$BACKUP" --apply
node scripts/planning/pathway-database.mjs publish --schema "$PLANNING_SCHEMA" --expected-current "$PREVIOUS" --expected-sha256 "$TARGET" --apply
node scripts/planning/pathway-database.mjs status
```

Only for rollback to a retained release, run `node scripts/planning/pathway-database.mjs activate --schema "$PLANNING_SCHEMA" --expected-current "$TARGET" --expected-sha256 "$PREVIOUS" --apply`.

Pair every version within each major by term and check the semester components for a return of inline course evidence accordions. The browser checks cover Chinese and English, phones and desktops, keyboard selection, comparing and applying plans, semester links, course sheets, swaps and independent drafts. The optional `LIST_ALL_PATHWAYS=1` pass also visits every published major and variant at 320 px and checks bar values, anchors, item counts and comparison rows against the generated schedules.

Offline tests cover campus and semester evidence, credits, prerequisite order, tracks, alternatives, pending transfers and independent drafts. The browser command needs a local development `origin` and Chromium. Set `PLAYWRIGHT_MODULE` to the Playwright module or `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a browser binary if needed. It isolates list and account APIs, reads the isolated database release and writes only temporary browser state and a JSON download. Set `LIST_SCREENSHOTS` to a directory outside the checkout for screenshots. It covers English and Chinese on phone and desktop, filtering, back navigation, downloads, concurrent tabs and retry after storage failure.

Follow the [benchmark instructions](planning/benchmark.md) for a trusted `SNAPSHOT` containing 30 trees, 30 Columbus catalogs, three term workloads and `SHA256SUMS` from one publication. These are operator refresh steps. The first two Node commands generate the corpus and a checksummed report offline. Exit 1 indicates scheduling contradictions and 2 invalid input or snapshot. Review placement, approvals, BDP gaps, host sections and proctoring before publishing.

```sh
set -e
(cd "$SNAPSHOT" && sha256sum -c --quiet SHA256SUMS)
out=$(mktemp -d)
node scripts/planning/gallery-export.mjs --snapshot-dir "$SNAPSHOT" --output "$out/paths.json"
node scripts/planning/check-gallery-paths.mjs "$out/paths.json" --snapshot-dir "$SNAPSHOT" --json > "$out/audit.json"
node --env-file=.env.local scripts/planning/gallery-evidence.mjs "$out/paths.json" "$out/stats.json"
node scripts/planning/gallery-publish.mjs "$SNAPSHOT" "$out/paths.json" "$out/audit.json" "$out/stats.json"
```

The evidence step needs authorized PostgreSQL access. It reads public courses, syllabus matches, evaluation summaries, verified RMP aggregates and department examples in a read-only transaction. Intermediate files go to a temporary directory. The last step checks the corpus digest, designs, versions and hours and replaces `data/planning/pathway-index.json` and `data/planning/pathway-details.json`. Recheck host listings and transfer guides manually and update `data/planning/pathway-transfers.json` as needed. Routine tests and builds skip refresh.

Run `node --test tests/calendar/ssle-roster-*.test.mjs` for empty rosters, stale calendars, active survey errors and PGlite archive preservation. The default fixtures work offline. See the [sync guide](catalog/scheduled-sync.md) for live previews and write effects.

### Guided plans and four-year comparisons

The offline group exercises versions, regional availability, campus changes, imported evidence, branch quotas and overlap, major and college rules, prerequisite order, workload preferences, local drafts and concurrent goal edits. It also checks public example provenance and rejects mixed catalog revisions. No account, network or production database is needed.

```sh
node --test \
  tests/planning/campus-feasibility.test.mjs \
  tests/planning/degree-checklist.test.mjs \
  tests/planning/degree-college.test.mjs \
  tests/planning/degree-targets.test.mjs \
  tests/planning/format-version.test.mjs \
  tests/planning/guided-accounting.test.mjs \
  tests/planning/guided-branches.test.mjs \
  tests/planning/guided-budget.test.mjs \
  tests/planning/guided-campus-boundaries.test.mjs \
  tests/planning/guided-catalog-boundaries.test.mjs \
  tests/planning/guided-college.test.mjs \
  tests/planning/guided-continuity.test.mjs \
  tests/planning/guided-degree.test.mjs \
  tests/planning/guided-distribution.test.mjs \
  tests/planning/guided-draft.test.mjs \
  tests/planning/guided-evidence-boundaries.test.mjs \
  tests/planning/guided-evidence.test.mjs \
  tests/planning/guided-impact.test.mjs \
  tests/planning/guided-mix.test.mjs \
  tests/planning/guided-overlap.test.mjs \
  tests/planning/guided-pathways.test.mjs \
  tests/planning/guided-practicum.test.mjs \
  tests/planning/guided-preferences.test.mjs \
  tests/planning/guided-recheck.test.mjs \
  tests/planning/guided-replay-boundaries.test.mjs \
  tests/planning/guided-scope.test.mjs \
  tests/planning/guided-seasonal.test.mjs \
  tests/planning/guided-sequence-catalog.test.mjs \
  tests/planning/guided-sequence.test.mjs \
  tests/planning/mixed-campus.test.mjs \
  tests/planning/preserve-draft.test.mjs \
  tests/planning/reference-evidence.test.mjs \
  tests/planning/regional-programs.test.mjs \
  tests/planning/sample-numbers.test.mjs \
  tests/planning/simulated-examples.test.mjs \
  tests/planning/study-catalog.test.mjs \
  tests/planning/study-comparison-report.test.mjs \
  tests/planning/study-comparison.test.mjs \
  tests/planning/study-alternatives.test.mjs \
  tests/planning/study-adjustments.test.mjs \
  tests/planning/study-export.test.mjs \
  tests/planning/college-entry.test.mjs \
  tests/planning/college-entry-source.test.mjs \
  tests/planning/study-draft-move.test.mjs \
  tests/planning/study-examples.test.mjs \
  tests/planning/study-mix.test.mjs \
  tests/planning/study-pace.test.mjs \
  tests/planning/study-relevance.test.mjs \
  tests/planning/study-route-edits.test.mjs \
  tests/planning/report-campus.test.mjs \
  tests/planning/study-recovery.test.mjs \
  tests/planning/study-subjects.test.mjs \
  tests/planning/study-settings.test.mjs \
  tests/planning/sync-study-goals.test.mjs
```

The draft move tests use synthetic records in memory to check a blocked prerequisite chain, a conditional Columbus visit from each regional campus, a later placement, protected records and save/reopen totals. They need no server and write no student data.

Set `STUDY_REPORT_BROWSER=1` to include the bilingual offline report and narrow-screen rendering checks with Playwright and Chromium. See [Four-year comparison](planning/benchmark.md) for public inputs, six runs, report verification and the save/reopen test.

Use the isolated release02 dev server below for these browser flows. Set `BASE_URL` to its loopback origin and `PLAYWRIGHT_MODULE` to the installed Playwright module if needed. Set `PLANNING_REFERENCE_OUTPUT` and `PLANNING_TEST_OUTPUT` to separate output directories outside the repository for optional captures. Tests exercise local plans in temporary browser profiles, with catalog fixtures where indicated. They do not write a student's cloud backup.

```sh
node tests/planning/regional.browser.mjs
node tests/planning/requirement-tree.browser.mjs
node tests/planning/simulated-examples.browser.mjs
node tests/planning/study-settings.browser.mjs
node tests/planning/study-width.browser.mjs
node tests/planning/study-recovery.browser.mjs
node tests/planning/study-retention.browser.mjs
PLANNING_TEST_BASE_URL="$BASE_URL" node tests/planning/report-campus.browser.mjs
```

The retention test uses a temporary profile and intercepted sign-in responses. It advances the clock and delays authentication, checks that reloads, navigation and repeat previews add no solves, verifies one solve after a credit limit change, then checks cleanup after sign-out.

The adjustment tests vary catalog membership, credit floors and regional routes. They verify the selected set after solving and on copy. The recovery browser test also checks the PDF, PNG and JSON previews before each download in an isolated browser. The college source tests use offline fixtures. The read-only weekly workflow runs `node scripts/planning/college-entry.mjs` against official OSU pages. A failed fetch or changed snapshot needs review. See [college entry](planning/college-entry.md).

Unit tests cover PDF campus evidence, conflicting routes, subject suggestions and preview isolation. Browser tests use synthetic PDFs to check individual and bulk confirmations, widths from 320 to 1536 pixels, bilingual tags, course links and recovery. Recovery checks count worker calls. Unchanged previews survive a reload or return after fresh evidence checks. Changed inputs invalidate the cached result. The checks also verify preference retention, cleared consent and the original plan after saving a copy. Synthetic catalogs check earlier cross-campus and delayed options without changing the schedule. The cross-campus regression checks that opening the original conflict explanation keeps the same solver result and that a locked section cannot produce a misleading graduation projection. Campus import uses loopback `PLANNING_TEST_BASE_URL` and writes captures to `PLANNING_SCREENSHOT_DIR` or the temporary directory.

Regional tests check missing offerings, a planned campus change, retained location choices and keyboard navigation. Settings tests cover separate dates and clearing dependent values. Tree and example tests cover status, nesting, filtering, keyboard operation and loading failures.

### Offline checks

Use Node 24 with project dependencies. These suites use synthetic records, mocked providers and disposable in-memory PostgreSQL (PGlite). They need no running app, personal report, provider key or real account. The default `pnpm test` also discovers the optional tests below. Check the skipped count before recording coverage.

```sh
node --test tests/database/inventory.test.mjs tests/translation/comment-language.test.mjs \
  tests/community/*.test.mjs tests/feedback/*.test.mjs tests/lists/*.test.mjs \
  tests/user-data/institutional-policy.test.mjs tests/user-data/recommendations.test.mjs \
  tests/user-data/discovery.test.mjs tests/user-data/publication.test.mjs \
  tests/user-data/publication-geo.test.mjs tests/user-data/publication-transport.test.mjs \
  tests/planning/recommendation.test.mjs tests/planning/next-term.test.mjs \
  tests/planning/reference-http.test.mjs tests/planning/reference-solver.test.mjs
```

- Inventory checks force read-only connections and identify dependencies and comparable indexes without exporting rows or definitions. Comment language checks distinguish course codes from prose and avoid model downloads.
- Community checks cover term context and moderation. List checks cover anonymous and non-owner access, history and restore, compact course codes, semester labels, stale proposals and group order. Moving a course into a deleted group must leave it exactly once after either layout choice.
- Nickname tests reject unsafe alias defaults. Discovery checks distinguish missing data from zero reviews, deduplicate across terms, preserve campus and decimal variants, and filter recommendations against local progress, requirements and prerequisites.
- Planning tests keep published sequences specific to the program, version and campus. Unverified examples cannot add or promote courses. Check API scope and cache boundaries, credit and load limits, prerequisites, concurrent courses, exclusions, forecast opt-in and stale previews. A feasible placement alone cannot certify graduation.
- Publication tests bind encrypted evidence to the action, issuer and trusted ingress. Geo fixtures cover IPv4/IPv6 selection, timeouts, payload limits, expiry and disabled or sandbox mode. Transport tests decompress the header and check that only eligible same-origin writes carry observations. Provider failure cannot duplicate a write or revive an aborted request.

Use the same Node environment for these offline cases. The education browser test exercises GE lookup logic directly and needs no browser.

```sh
node --test tests/calendar/publication-update.test.mjs \
  tests/lists/draft-review.test.mjs tests/planning/academic-evidence.test.mjs \
  tests/planning/import-evidence.test.mjs tests/planning/education-browser.test.mjs \
  tests/planning/reference-coverage.test.mjs tests/planning/reference-placement.test.mjs \
  tests/planning/reference-workload.test.mjs tests/planning/next-term-constraints.test.mjs \
  tests/lists/equivalence.test.mjs tests/lists/merge-identity.test.mjs \
  tests/planning/share-snapshot.test.mjs \
  tests/planning/reference-standing.test.mjs tests/planning/next-term-placement.test.mjs \
  tests/development/transfer-practice.test.mjs tests/user-data/folder-import.test.mjs \
  tests/user-data/publication-retries.test.mjs tests/user-data/publication-storage.test.mjs
```

### Local database and solver options

Use a non-root Linux or WSL account with temporary disk space and available loopback ports. The first two tests start their own embedded PostgreSQL 18 clusters, generate synthetic data, exercise concurrent connections and remove their temporary roots. Catalog checks cover pagination, statistics and lock contention. RMP checks keep review rollups scoped to the correct instructor, campus and snapshot. These commands measure local workloads only.

```sh
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/catalog-performance.test.mjs
RMP_LOCAL_BENCHMARK=1 node --test tests/rmp/rollup-performance.test.mjs
node --test tests/development/planning-backup.test.mjs
WAHO_PLANNING_REFERENCE_DUMP=/absolute/path/osu_planning_reference_20261212-release02.dump \
  node --test tests/development/planning-reference.test.mjs
```

Put PostgreSQL 18 `pg_dump` and `pg_restore` on `PATH` for backup and restore. The backup case skips without matching tools or on native Windows. It restores the selected planning schema into another temporary database and checks sibling schemas stay out. Without a dump the reference suite still checks sandbox secrets and rejects invalid inputs. With an absolute [release02 archive](../scripts/dev-db/README.md) it restores over a private socket, deliberately damages the temporary copy, checks recovery and verifies that planning backups exclude the reference. It leaves the input archive intact.

```sh
PLANNING_ORTOOLS_PYTHON=/absolute/path/venv/bin/python \
  node --test tests/planning/reference-cp-sat.test.mjs
REFERENCE_TEST_SOCKET=/absolute/path/private-socket REFERENCE_TEST_PORT=53643 \
  node --test tests/planning/reference.integration.test.mjs
```

- The first command needs a Python interpreter with `ortools` installed. It pipes bounded synthetic assignments to `scripts/planning/verify_schedule.py` for independent CP-SAT comparison. It does not verify the extraction of academic rules.
- The second reads a **separately restored local copy** in database `postgres` as `$USER`. Supply an absolute private socket directory (mode 0700) and the matching port. It checks the release's 784 programs and 2,111 versions, aliases, sample attribution and missing offerings. Set `REFERENCE_TEST_ALL=1` for every tree and sample context. Leave `REFERENCE_TEST_LIVE_COPY` unset unless this copy also contains the expected local catalog snapshot. No upstream connection is needed.
- The following integration tests **create and drop schemas**. Set `DISPOSABLE_LOCAL_URL` in the shell to a dedicated local PostgreSQL test database with schema creation rights. They exercise audit retention, share imports, transfer claims and revocations. Keep credentials out of logs and avoid relying on an environment-file fallback.

```sh
USER_DATA_INTEGRATION=1 USER_DATA_TEST_DATABASE_URL="${DISPOSABLE_LOCAL_URL:?}" \
  node --test tests/user-data/maintenance.integration.test.mjs \
    tests/user-data/sharing.integration.test.mjs tests/user-data/transfers.integration.test.mjs
```

Each command below creates and removes temporary PostgreSQL 18 storage. Run as a non-root Linux or WSL user outside production mode. No Next process or database URL is required. The two DEV suites seed synthetic data. The feature matrix restarts its sandbox to check persistence. Without `DEV_MATRIX_TEST`, only its offline cases run. The Linux-only publication test uses a private Unix socket to run migrations, inject failures and verify rollback, legacy writes and lock waits across real connections.

```sh
CATALOG_LOCAL_BENCHMARK=1 node --test tests/catalog/snapshot-writes.test.mjs tests/user-data/discovery-offerings.test.mjs
DEV_MATRIX_TEST=1 node --test tests/development/feature-matrix.test.mjs
LIST_DISCUSSION_FIXTURES=1 node --test tests/development/list-discussions.test.mjs
PUBLICATION_PG18_TEST=1 node --test tests/user-data/publication-postgres.test.mjs
```

For the GE lists use the separately restored read-only release02 copy described above. The test skips without `REFERENCE_TEST_SOCKET`. Leave `REFERENCE_TEST_LIVE_COPY` unset for a reference-only copy, which should return unknown credits and no catalog matches. Set it to `1` only when the copy includes the expected snapshot of public course rows to check tags, campus differences and paired labs.

```sh
REFERENCE_TEST_SOCKET=/absolute/path/private-socket REFERENCE_TEST_PORT=53643 \
  node --test tests/planning/education-reference.integration.test.mjs
```

### Browser acceptance

Use the loopback build and Chromium setup above. Run these in a fresh shell. The scripts simulate guest, account, contributor and owner sessions, intercept application APIs and use temporary browser storage. They can write local screenshots and downloads. No real sign-in, mail delivery, translation service or publication is required.

```sh
origin=http://127.0.0.1:3218
export BASE_URL=$origin USER_DATA_TEST_BASE_URL=$origin CALENDAR_TEST_BASE_URL=$origin
export PLANNING_TEST_BASE_URL=$origin SEARCH_TEST_BASE_URL=$origin RMP_TEST_BASE_URL=$origin
node tests/community/comment-translation.browser.mjs
node tests/lists/review.browser.mjs "$origin"
node tests/user-data/nickname.browser.mjs
node tests/user-data/discovery.browser.mjs
node tests/user-data/favorite-picker.browser.mjs
node tests/user-data/collections.browser.mjs
node tests/user-data/compact-tabs.browser.mjs
node tests/catalog/responsive-layout.browser.mjs
node tests/catalog/course-drawer.browser.mjs
node tests/catalog/section-details-layout.browser.mjs
node tests/rmp/period-layout.browser.mjs
node tests/calendar/agenda-and-sharing.browser.mjs
CALENDAR_TEST_WIDTH=390 node tests/calendar/workspace.browser.mjs
node tests/planning/next-term.browser.mjs
node tests/planning/board-assignment.browser.mjs
node tests/planning/sample-gallery.browser.mjs
node tests/planning/search.browser.mjs
node tests/planning/workspace.browser.mjs
node tests/planning/course-results.browser.mjs
node tests/planning/report-guide.browser.mjs
node tests/planning/simulation.browser.mjs
```

- **Comments and lists.** In the community flow above, official totals are read-only and the semester resets after posting. The translation flow sends the selected review and target language on demand and can return to the original. The list review uses PGlite at 1280, 390 and 320px. Replacing a proposal during review must disable the old merge and require new choices. Verify version restore, withdrawal, detachment and private bylines.
- **Accounts and saved items.** Check nickname visibility for new and configured profiles. Discovery filters synthetic plans locally across courses, instructors and sections. The picker queues two tabs behind one IndexedDB lock, exercises double clicks and quota errors, and closes after a remote removal. Check folder operations, scoped export and compact subject grouping.
- **Catalog and ratings.** Long titles wrap below the code and term. Verify separate sentiment counts, multi-select component and delivery filters, and the instructor scope below the email.
- **Calendar.** Check a bounded read-only sheet for official dates and a retained draft with saving disabled after a second tab edits an event or deletes its calendar. Omit `CALENDAR_TEST_WIDTH` for all viewports. Verify reminders, ICS export and revocation after a delayed share response.
- **Planning.** Check program-specific examples, pagination, evidence, unavailable recommendations and selected-term placement. A 429 retry keeps the query. Moving a course restores focus. Cancelling removal or timetable replacement preserves saved data. Blocking the same time twice is disabled.

Use `COMMENT_TRANSLATION_OUTPUT` and `LIST_SCREENSHOTS` to opt into screenshots. Discovery, next-term and sample-gallery runs default to `.cache/discovery-browser`, `.cache/next-term` and `.cache/sample-plans`. Override with `USER_DATA_SCREENSHOT_DIR`, `PLANNING_NEXT_TERM_OUTPUT` and `PLANNING_SAMPLE_OUTPUT` respectively. Use a separate output directory per run to preserve prior evidence.

Course drawer screenshots default to `.cache/course-drawer`. Set `COURSE_DRAWER_OUTPUT` for a separate directory. The transport check below only requires Node and Playwright Chromium. It intercepts the page, modules, location providers and submissions, so it needs no running site, credentials or real IP lookup.

```sh
node tests/user-data/publication-transport.browser.mjs
```

### Browser checks with a local release02 archive

In a separate local checkout, set `WAHO_PLANNING_REFERENCE_DUMP` as described in the [local planning reference guide](../scripts/dev-db/README.md) and run `pnpm dev --no-tailscale -H 127.0.0.1 -p 3219`. Confirm the launcher verified release02 and the selected port serves this sandbox. Run the check in another terminal.

```sh
BASE_URL=http://127.0.0.1:3219 node tests/planning/reference.browser.mjs
```

By default the script reads the sandbox reference, checks 784 programs, versions, rules and GE, and verifies that planning requests omit private course preferences. To exercise eight-semester loads, saving a draft and recovery from unavailable offerings, also set `REFERENCE_TEST_LIVE_COPY=1`, `REFERENCE_TEST_SOCKET` and `REFERENCE_TEST_PORT` in the test shell. Use a mode-0700 socket directory owned by the current user for the read-only local copy containing the expected public catalog snapshot. Screenshots default to `.cache/planning-reference`. Override with `PLANNING_REFERENCE_OUTPUT`.

### Browser writes in a disposable DEV sandbox

**Both tests below write to the local database.** Use a separate disposable checkout and fresh default synthetic data for each run. Leave `WAHO_PLANNING_REFERENCE_DUMP` unset in the launcher shell and use a dedicated loopback port. Changing the port alone does not isolate storage in the same checkout.

```sh
pnpm dev --no-tailscale -H 127.0.0.1 -p 3220
```

Verify the server uses local DEV sample accounts, then choose one command in another terminal. The community script requires an explicit port of at least 1024 and rejects port 3000.

```sh
LIST_SANDBOX_WRITE=1 node tests/lists/collaboration.browser.mjs http://127.0.0.1:3220
COMMUNITY_SANDBOX_WRITE=1 node tests/development/community-samples.browser.mjs http://127.0.0.1:3220
TRANSFER_SANDBOX_WRITE=1 node tests/development/transfer-practice.browser.mjs http://127.0.0.1:3317
```

The list test creates and deletes the original list and leaves the contributor's private copy after detachment. The community test uses Alex and Robin to check on-demand sample translation and rejection of unverified posts. It leaves saved items, votes, comments and action history. Both block external browser traffic. Set `LIST_SCREENSHOTS` or `COMMUNITY_SCREENSHOTS` to capture screenshots outside the checkout.

The transfer exercise accepts only the disposable sample server on port 3317. It signs Alex and Jordan into separate browser contexts, creates one transfer, checks approval and duplicate handling, then reloads the receiver. It keeps the resulting sample actions. No pairing codes, tokens or remote calls are required from the operator. The list exercise also delays navigation after a same-owner fork, checks that the original cannot be deleted in that interval, cancels the confirmation and tests recovery after reload.

## Interface and development regressions

The [interaction guide](design/interaction-patterns.md) links each workflow to its design references. Start the loopback build described above for the browser checks. They use simulated data, browser storage and local evidence files. They do not publish content or call school services. The Node tests need the project dependencies and a non-root account. They require no running site or external database.

```sh
node --test tests/development/dev-session.test.mjs tests/layout/core-icons.test.mjs
origin=http://127.0.0.1:3218
export GUIDE_TEST_BASE_URL=$origin NAV_TEST_BASE_URL=$origin USER_DATA_TEST_BASE_URL=$origin
node tests/reference/legal.browser.mjs
node tests/layout/floating-actions.browser.mjs
node tests/layout/component-contracts.browser.mjs
node tests/user-data/landscape-focus.browser.mjs
node tests/user-data/share-transfer-codes.browser.mjs
node tests/translation/onboarding.browser.mjs
node tests/catalog/experience.browser.mjs
node tests/diagnostics/diagnostics.browser.mjs
BASE_URL=$origin node tests/catalog/evaluation-tabs.browser.mjs
BASE_URL=$origin node tests/catalog/section-details-layout.browser.mjs
CALENDAR_TEST_BASE_URL=$origin node tests/calendar/workspace.browser.mjs
REVIEW_STRICT=1 node tests/ui-review/catalog-recovery.mjs "$origin" "$(mktemp -d)/notices" notice
```

- The launcher check starts a temporary PostgreSQL 18 cluster, confirms a second start leaves its data intact, then stops and removes the cluster. It checks process and port validation and both forms of `--no-tailscale`. The icon test scans source and bundled Lucide glyphs locally.
- Legal notices check language and section links at 320, 768 and 1440 pixels. Floating actions tap actual bookmarks and feedback controls and check that both the catalog sync status and single-digit search counts remain readable. Touch tests place instructor names and a nested score near the corner and check that the return button leaves them visible and reaches the top. Discovery rows are tested beside the feedback dock at four widths. The live SSLE roster test checks that a closing date stays on one line with its label. Course list tests cover the topic action’s accessible name and the visibility of its count after import. Course tabs keep the survey deadline, time and zone together. History entries show overflow only on the obscured side. Use the development server with `NAV_TEST_BASE_URL` to include the nested DEV panel and Escape order. Component contracts include the missing-page feedback action.
- Landscape focus checks keyboard targets on saved folders and planning screens. Share and transfer tests tap, replace and paste code digits. Translation onboarding checks the first visible action, inline placement, scrolling, retries and settings. Diagnostics checks consent, partial selection and retry with intercepted reports.
- Run the catalog experience script against a local production build. It exercises course facts, zoom and return navigation, update notices and DEV with intercepted API calls. The replay check confirms that the phone panel obscures the translation action, that the tip waits until the panel closes and that dismissing it leaves the original preference intact.
- Evaluation tabs separate survey availability from enrollment and count a co-taught class once. Section details keep keyboard focus below sticky tabs. Calendar checks include new and existing event fields. The notice test exercises footer and navigation targets with the initial language suggestion visible. Use a new output directory each run.
- Course lists also check visible edit cues, alias matching, suggestions, custom tags, long folder names, selection across overlapping folders and visible merge choices. Feedback checks include the optional log preview, separate permission to attach it and the submission receipt.

For a local database run, start `pnpm dev -H 127.0.0.1` in another terminal. Use an unedited sample generation. These commands read the seeded database, create local sessions and can write local telemetry or preferences. They do not require a production database.

```sh
DEV_TEST_LOOPBACK_ONLY=1 node tests/development/sandbox.browser.mjs http://127.0.0.1:3000
RMP_TEST_SEED=1 RMP_TEST_BASE_URL=http://127.0.0.1:3000 RMP_TEST_OUTPUT=.cache/rmp-seed node tests/rmp/library.browser.mjs
```

The first test simulates a two-second sign-in limit and checks retry guidance and recovery. It checks that sample history leaves the saved searches, recording preference and tab position unchanged. It confirms that guest and student sessions cannot read administrator reports. Alex can open both the local account and RMP workspaces. Chromium maps LAN and Tailscale aliases to loopback. With the loopback flag, the test expects the separate preview port to reject these aliases. It still exercises the full switch on the local origin. For a default network launch on a trusted network, omit the flag to exercise the phone preview round trip as well. The faculty check uses the Columbus fixtures and intercepts historical supplements. Without `RMP_TEST_SEED=1`, the script expects the full faculty dataset.

## Catalog storage and historical search

Run `CATALOG_DATABASE_TEST=1 node --test tests/catalog/compact-storage.integration.test.mjs tests/catalog/changes.integration.test.mjs tests/search/shared-archives.integration.test.mjs` with `DATABASE_URL` pointing to disposable PostgreSQL. The tests create and drop uniquely named schemas, replay migration and interrupted change processing, compare all logical values and restore historical prepared searches after repeated identical publications. They make no upstream requests.

Prepared-search regressions cover pinned cursors on the pre-sharing schema, in-place upgrades of v11 manifests, six forms of damaged artifacts, concurrent maintenance locks and restoring cold generations. A database trigger interrupts chunk cleanup so the next run must finish collecting a failed publication's unreferenced chunk and preserve a readable index. Search result tests also check that candidate filtering preserves ranking and matches.

The storage test interleaves several terms and failed publications, checks all logical rows and timestamps from another connection during a move, verifies writer exclusion, and promotes a previously packed fallback after quarantine.

## Local database coverage

`tests/development/sandbox.browser.mjs` also checks public, personal and followed lists, the RMP review thread and both moderation inboxes against the newly seeded data. Use an unedited generation for this test.

- `tests/development/database.test.mjs` verifies database isolation, same-origin sample login and rejection of non-private connections.
- `tests/development/preview.test.mjs` checks the public endpoint allowlist and credential isolation.
- `tests/development/scenarios.test.mjs` requires a fixture assignment for every API route.
- `tests/development/catalog-seed.test.mjs` exercises search, seats, historical conversions and syllabi in PGlite.

The sandbox browser check also maps two private IP addresses to loopback within Chromium. Run the server with the default `pnpm dev` network settings so the phone view can sign in and switch preview ports. Run `node --test tests/development/*.test.mjs`. The database guard, public preview, scenario inventory and catalog seed tests validate connection isolation, anonymous routing, API coverage, search, snapshots, seats, syllabi and historical conversions. These use local fixtures, an injected transport and in-memory PostgreSQL. Run `pnpm dev:db` for an actual local PostgreSQL initialization and row checks. With `pnpm dev` running, `node tests/development/sandbox.browser.mjs http://127.0.0.1:3000` uses the Playwright configuration below, creates a local test session and exercises database-backed endpoints and the preview switch. The browser isolates external traffic. No production database is needed.

## Run the default checks

`tests/catalog/coverage.integration.test.mjs` runs the catalog migrations and checks run/term index conditions, hot and packed section counts, legacy empty classification values, existing snapshot reader permissions, and the publication trigger using real SQL in an in-memory PGlite database. It checks coverage rejection, ordinary/new-term publication, quarantine backups, immutable archives and accepted change-history filtering. It uses synthetic data, temporary local files and no external service or production database. Run `node --test tests/catalog/coverage.integration.test.mjs`.

`tests/search/generation-fallback.test.mjs` checks same-term recovery, a three-generation limit, loop rejection, request/queue deadlines and pinned-cursor isolation with injected loaders. The default checks use no external service or persistent writes. `CATALOG_DATABASE_TEST=1` additionally verifies cancellation of a real read-only PostgreSQL query and reuse of the sole pool slot. Run `node --test tests/search/generation-fallback.test.mjs`, or `CATALOG_DATABASE_TEST=1 node --env-file-if-exists=.env.local --test tests/search/generation-fallback.test.mjs`.

`tests/catalog/sync-safety.test.mjs` also covers null term placeholders, classified malformed facets, bounded retry diagnostics and credential-redacted maintenance errors with synthetic responses and no network calls.

Run `node --test tests/catalog/pagination-repair.test.mjs` offline with synthetic pages and no database. It checks that overlapping pages can be recovered using complete class-session counts when the component breakdown is incomplete. A session split must match the selected filter and each section’s `sessionCode`, cover staged identities and keep class numbers disjoint across sessions.

To verify a resumed scan, conflicting campus or stored session evidence, interruption during search preparation and refusal of conflicting replays, use `CATALOG_DATABASE_TEST=1 node --test tests/catalog/sync-cli.integration.test.mjs` with `DATABASE_URL` set to a disposable PostgreSQL database. The test stubs OSU requests, runs the CLI, creates a private test schema and drops it on exit.

Catalog diagnosis regressions additionally cover verified parent/section reconciliation and rejection of missing or contradictory evidence, source JSON paths, validator locations, transport causes, and preservation of identity differences in Actions summaries. Run `node --test tests/catalog/sync-safety.test.mjs tests/catalog/workflow-diagnostics.test.mjs tests/catalog/inspection.test.mjs`. The inspection test checks term/class identity differences, launches the CLI with injected official responses, and uses in-memory PGlite SQL to verify campus changes against the previous identity. It creates/removes temporary preload files, makes no network requests and never connects to an external database. `CATALOG_DATABASE_TEST=1 node --test tests/catalog/sync-cli.integration.test.mjs` additionally publishes reconciled synthetic records in a disposable PostgreSQL schema and compares that accepted archive through the inspection CLI's read-only transaction. It needs `DATABASE_URL`, creates/removes only its random test schema, and makes no official requests.

The planning review regressions cover unsuccessful retakes, unrelated audit observations, repeated placeholders, JSONB key-order retries, and option-only generic templates. `tests/planning/import-profile.test.mjs` also extracts the synthetic browser PDF with PDF.js before automatic layout detection. The browser workspace script uses custom combobox options and checks the restored label after reload. Private HAR comparisons fail when course credits conflict. Analytics privacy tests cover planning pageviews, metadata allowlists, masked dialog and private-select portals, custom-select wiring and redacted share paths. Run these through `pnpm test`; browser and private-file scripts remain opt-in with their documented setup below.

Run commands from the repository root with Node.js 24+ and installed dependencies:

```sh
pnpm test
pnpm test:python
pnpm typecheck
pnpm lint
pnpm lint:docs
pnpm build
```

`pnpm test` runs `tests/**/*.test.mjs` using Node's test runner. Database/live cases skip unless explicitly enabled. `pnpm test:python` uses unittest discovery; Python requires the dependencies used by the collector/research modules. TypeScript, lint, CSS, documentation and build checks are separate from unit tests.

Run one file while developing:

```sh
node --test tests/search/exact-route.test.mjs
python3 -m unittest tests.rmp.test_course_matching
```

## Database and external-service opt-ins

Use a dedicated test database or a backed-up development database. The schema integration checks create random temporary schemas and remove or roll them back; they need schema privileges. The opt-in RMP queries read existing data in read-only transactions. The default RMP retention test creates an in-memory PGlite database, reapplies the migration and checks deletion and truncation of all three raw tables. It never uses `DATABASE_URL`. Never assume that an arbitrary maintenance/import command has the same isolation as a test.

| Environment flag               | Scope and effects                                                                         |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| `CATALOG_DATABASE_TEST=1`      | Catalog snapshot, term-head and CLI recovery tests in disposable schemas                  |
| `SYLLABUS_DATABASE_TEST=1`     | Syllabus index/document retention and historical-reference matching in disposable schemas |
| `TRANSLATION_DATABASE_TEST=1`  | Provider coordination and usage aggregation in disposable schemas                         |
| `RMP_INTEGRATION_TESTS=1`      | Read-only queries against existing RMP/catalog/evaluation data                            |
| `RMP_RESEARCH_DATABASE_TEST=1` | Python identity evidence database tests in temporary schemas                              |
| `CATALOG_LIVE_TEST=1`          | Real OSU requests and publication into disposable storage; not a default check            |

```sh
RMP_INTEGRATION_TESTS=1 CATALOG_DATABASE_TEST=1 SYLLABUS_DATABASE_TEST=1 TRANSLATION_DATABASE_TEST=1 \
  node --env-file-if-exists=.env.local --test tests/**/*.test.mjs
RMP_RESEARCH_DATABASE_TEST=1 python3 -m unittest tests.test_identity_research_db
```

Keep `DATABASE_URL` in the environment or `.env.local`, never copied into a command/report. Python database checks need that variable loaded into the shell. A skipped test is unexecuted, not passed. Live checks depend on source availability and should be reported separately.

## Browser scripts

Course-update scripts use `CHANGES_TEST_BASE_URL` / `CHANGES_TEST_OUTPUT`; `CATALOG_CHANGES_REAL_TEST=1` adds read-only pagination checks against the configured database.

Start `pnpm dev`, or `pnpm build` followed by `pnpm start`. Browser scripts are standalone `.browser.mjs` files and are not run by `pnpm test`. Install Playwright and its Chromium/runtime dependencies in the testing environment. The scripts accept `PLAYWRIGHT_MODULE` as an absolute module file URL when it is not resolvable from the project, plus optional `PLAYWRIGHT_CHROMIUM_EXECUTABLE`.

| Area                | Base URL / output variables                                                | Data and network                                                                       |
| ------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Navigation          | `NAV_TEST_BASE_URL`, `NAV_TEST_OUTPUT`                                     | Mocked unavailable data; real navigation, forms and keyboard                           |
| RMP                 | `RMP_TEST_BASE_URL`, `RMP_TEST_OUTPUT`                                     | Library/course-lead checks read real local APIs; period-layout uses fixtures           |
| Syllabus            | `SYLLABUS_TEST_BASE_URL`, `SYLLABUS_TEST_OUTPUT`                           | Experience uses fixtures; source-layout uses source content; fonts uses the public CDN |
| Search              | `SEARCH_TEST_BASE_URL`, `SEARCH_TEST_OUTPUT`                               | Deterministic direct/index routing and rendering fixtures                              |
| Calendar workspace  | `CALENDAR_TEST_BASE_URL`, `CALENDAR_SCREENSHOT_DIR`, `CALENDAR_TEST_WIDTH` | Isolated synthetic calendars; all API requests mocked                                  |
| Semester results | `PLANNING_TEST_BASE_URL`, `PLANNING_SCREENSHOT_DIR` | Synthetic records and mocked APIs. Writes isolated browser storage and screenshots only |
| Planning simulation | `PLANNING_TEST_BASE_URL`, `PLANNING_SCREENSHOT_DIR`                        | Synthetic section alternatives; all API requests mocked                                |
| Planning workspaces | `PLANNING_TEST_BASE_URL`, `PLANNING_WORKSPACES_SCREENSHOT_DIR`             | Independent plans, favorites and public-plan copies; all API requests mocked           |

Other browser files declare their own variables at the top. Defaults generally target localhost:3000 and temporary artifact directories. Check that declaration before choosing another server. Use a separate browser context: tests change local favorites/preferences, mock requests and may trigger downloads. They do not publish reviews or vote. Translation/onboarding checks use controlled browser/model responses; model-download tests should run in an isolated browser profile.

```sh
node tests/layout/navigation.browser.mjs
node tests/rmp/library.browser.mjs
node tests/syllabus/experience.browser.mjs
node tests/syllabus/fonts.browser.mjs
```

`FONT_TEST_DOCUMENT_FILE` can provide output of `officialSyllabusFrame` when a Windows browser runner cannot resolve Linux package symlinks. `SYLLABUS_DOCUMENT_FILE` provides a saved official document response for source-layout/PDF checks. Keep screenshots, downloaded PDFs, benchmark JSON and source captures outside tracked documentation.

## Script inventory

Each row identifies the script's primary check. Open the file for fixtures, exact assertions and opt-in conditions. `.integration.test.mjs` files may include both deterministic unit checks and gated database checks.

### Academic evidence, catalog writes and collaboration

| Script                                                                                                                | Type       | Purpose                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/calendar/publication-update.test.mjs](../tests/calendar/publication-update.test.mjs)                           | PGlite     | Audit public calendar changes in the backup transaction and check private fields, link expiry and rollback                                           |
| [tests/lists/draft-review.test.mjs](../tests/lists/draft-review.test.mjs)                                             | Unit       | Stable draft field errors, full offering identities and ordered copying of unique course codes with decimal suffixes                                 |
| [tests/planning/academic-evidence.test.mjs](../tests/planning/academic-evidence.test.mjs)                             | Unit       | Separate completed, in-progress and planned attempts when checking prerequisites, standing and discovery                                             |
| [tests/planning/import-evidence.test.mjs](../tests/planning/import-evidence.test.mjs)                                 | Unit       | Prevent false credit from exam or transfer headings and keep enrollment choices only for matching attempts on reimport                               |
| [tests/planning/education-browser.test.mjs](../tests/planning/education-browser.test.mjs)                             | Unit       | GE list windows, undergraduate catalog tags, scope boundaries and request rejection before database access                                           |
| [tests/planning/reference-coverage.test.mjs](../tests/planning/reference-coverage.test.mjs)                           | Unit       | Distinct child groups, courses and credits, exact thresholds, duplicate allocations and progress estimates                                           |
| [tests/planning/reference-placement.test.mjs](../tests/planning/reference-placement.test.mjs)                         | Unit       | GE and sample actions preserve existing placements, campus and term without importing printed credits                                                |
| [tests/planning/reference-workload.test.mjs](../tests/planning/reference-workload.test.mjs)                           | Unit       | Resolve existing courses locally from public term data and reject mismatched publications, campuses and careers                                      |
| [tests/planning/next-term-constraints.test.mjs](../tests/planning/next-term-constraints.test.mjs)                     | Unit       | Recheck locked prerequisites, concurrent enrollment, exclusions, standing, remaining choices and load at preview and save                            |
| [tests/user-data/publication-retries.test.mjs](../tests/user-data/publication-retries.test.mjs)                       | PGlite     | Idempotent reports, mismatched retries, link reuse, copy permissions and rollback after an audit failure                                             |
| [tests/user-data/publication-storage.test.mjs](../tests/user-data/publication-storage.test.mjs)                       | PGlite     | Authenticate encrypted address pairs separately from ingress and reuse daily observations despite provider clock changes                             |
| [tests/catalog/snapshot-writes.test.mjs](../tests/catalog/snapshot-writes.test.mjs)                                   | Local PG18 | Snapshot row and WAL costs, overlapping pages, interrupted checkpoints and concurrent recovery                                                       |
| [tests/user-data/discovery-offerings.test.mjs](../tests/user-data/discovery-offerings.test.mjs)                       | Local PG18 | Deduplicate discovery results by campus and course number and require consistent career evidence                                                     |
| [tests/development/feature-matrix.test.mjs](../tests/development/feature-matrix.test.mjs)                             | Local PG18 | Exact sample translations and safe table names, then privacy, encrypted evidence and stable sample identities across restarts                        |
| [tests/development/list-discussions.test.mjs](../tests/development/list-discussions.test.mjs)                         | Local PG18 | Verified publishing and moderation, list ownership, term context, votes, pagination and feedback revisions                                           |
| [tests/user-data/publication-postgres.test.mjs](../tests/user-data/publication-postgres.test.mjs)                     | Local PG18 | Migration rollback, old records, concurrent retries for reports and plan shares, audience checks and link copying during revocation                  |
| [tests/planning/education-reference.integration.test.mjs](../tests/planning/education-reference.integration.test.mjs) | Read-only  | Check release02 GE scopes, source editions and paired labs with and without a local catalog snapshot                                                 |
| [tests/user-data/publication-transport.browser.mjs](../tests/user-data/publication-transport.browser.mjs)             | Browser    | Intercept every Chromium request to check dual-stack and fallback behavior, disabled modes and header privacy                                        |
| [tests/catalog/course-drawer.browser.mjs](../tests/catalog/course-drawer.browser.mjs)                                 | Browser    | Bilingual 320, 390 and 1280px checks for title wrapping, bookmarks, filters, discussion and feedback icons, instructor links and read-only RMP votes |
| [tests/planning/board-assignment.browser.mjs](../tests/planning/board-assignment.browser.mjs)                         | Browser    | Board lookups use the actual destination and leave credits unknown for ambiguous, wrong-term, campus or career results                               |
| [tests/planning/reference.browser.mjs](../tests/planning/reference.browser.mjs)                                       | Browser    | Program versions, rules, GE and public catalog availability, with optional term loads, draft creation and recovery checks                            |
| [tests/lists/collaboration.browser.mjs](../tests/lists/collaboration.browser.mjs)                                     | DEV write  | Alex, Jordan and a guest exercise publication, a private fork, conflicting proposals, merging, restoration and detachment                            |
| [tests/development/community-samples.browser.mjs](../tests/development/community-samples.browser.mjs)                 | DEV write  | Cross-term MATH 1151 comments, manual sample translation, saved courses, votes, term-specific posting and unverified-user denial                     |

### Planning, calendars and sharing additions

| Script                                                                                        | Type        | Purpose                                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [tests/planning/scenarios.test.mjs](../tests/planning/scenarios.test.mjs)                     | Unit        | Independent-plan isolation, merge/recovery, account-calendar ownership, public-copy allowlists and old-reader/current-writer compatibility                                                                                                                                     |
| [tests/planning/sharing.test.mjs](../tests/planning/sharing.test.mjs)                         | Integration | In-memory PGlite capability access, owner-scoped retries, content and duration conflicts, revocation, expiry, quotas and sanitized planning snapshots                                                                                                                          |
| [tests/planning/favorites.test.mjs](../tests/planning/favorites.test.mjs)                     | Unit        | Mixed-favorite course imports, duplicate-safe placement and preservation of historical course facts                                                                                                                                                                            |
| [tests/planning/favorites-export.test.mjs](../tests/planning/favorites-export.test.mjs)       | Unit        | Atomic favorite/folder export, capacity validation and rollback on local storage failure                                                                                                                                                                                       |
| [tests/planning/course-results.test.mjs](../tests/planning/course-results.test.mjs) | Unit | Per-attempt results, term completion, reimports, repeats, campuses and credit boundaries. In-memory fixtures only. |
| [tests/planning/course-results.browser.mjs](../tests/planning/course-results.browser.mjs) | Browser | Four bilingual viewports for single and bulk completion, delayed catalog credits, grade conflict handling, undo, reload and privacy. |
| [tests/planning/export-steps.test.mjs](../tests/planning/export-steps.test.mjs) | Unit | Student Plan and both audit paths, including format choices and the order of version selection. |
| [tests/planning/export-timeline.test.mjs](../tests/planning/export-timeline.test.mjs) | Unit | Checks chapter boundaries, timed field changes, scrubbing and exact pointer landings. |
| [tests/planning/report-sources.test.mjs](../tests/planning/report-sources.test.mjs) | Unit | Report grouping, targeted removal, retained grade notes, calendar and plan isolation, and ambiguous source protection. |
| [tests/planning/report-guide.browser.mjs](../tests/planning/report-guide.browser.mjs) | Browser | Synthetic English and Chinese reports at 320, 390, 768 and 1440 px. Checks the Expanded star and all three format hints in both audit views, keyboard switching, playback, reduced motion, file pickers, confirmation and reload. Uses `PLANNING_TEST_BASE_URL` and `PLANNING_SCREENSHOT_DIR`. |
| [tests/planning/course-status.test.mjs](../tests/planning/course-status.test.mjs)             | Unit        | Separate personal enrollment labels, preserved source statuses and labels retained across report refresh                                                                                                                                                                       |
| [tests/user-data/share-groups.test.mjs](../tests/user-data/share-groups.test.mjs)             | Unit        | Course/term/campus grouping, isolated teacher identities and conservative recovery of legacy parent context                                                                                                                                                                    |
| [tests/catalog/workflow-diagnostics.test.mjs](../tests/catalog/workflow-diagnostics.test.mjs) | Unit        | Actionable workflow annotations/summaries, coverage tables, bounded output and credential/command-injection protection                                                                                                                                                         |
| [tests/calendar/workspace.browser.mjs](../tests/calendar/workspace.browser.mjs)               | Browser     | Last-selected calendar after reopening and delayed subscription refresh, bounded scrolling, week previews for mixed sources, private-calendar actions below the preview, keyboard navigation, compact mobile details, reminders and mocked authenticated share/revoke ordering |
| [tests/planning/simulation.browser.mjs](../tests/planning/simulation.browser.mjs)             | Browser     | Per-meeting conflicts with simultaneous seat warnings, primary-action hover contrast, initial Close-focus arrows, fresh seat/waitlist reads, automatic/fixed alternatives and fitted responsive saving Includes event toggling, outside focus and Escape.                                                                             |
| [tests/planning/workspaces.browser.mjs](../tests/planning/workspaces.browser.mjs)             | Browser     | Plan isolation, import/export, share retries and copy permissions, bordered alternative-course selection/removal and compact pending requirements at desktop and phone widths.                                                                                                 |

The `.test.mjs` files above run through `pnpm test` or individually with `node --test <script>`. They use controlled local inputs and no network service. The sharing integration test runs migrations and permission/expiry/quota checks in an in-memory PGlite database; it needs no external database or opt-in flag. The workflow diagnostic test creates and removes temporary log/summary files. The other unit tests use in-memory storage without persistent writes.

For a focused calendar layout check, set `CALENDAR_TEST_WIDTH` to `320`, `375`, `376`, `380`, `384`, `389`, `390`, `768` or `1440`. Leave it unset for all nine viewports. Checks include physical event positions and durations, readable time labels and complete course-code glyph bounds near narrow-screen breakpoints. The mocked authenticated sharing lifecycle still runs.

These browser scripts require a running local app and the shared Playwright/Chromium configuration described above. They use separate browser contexts and mock every API request; they write synthetic browser storage and screenshot artifacts, without production writes or external-source requests. Configure their base URL and output variables from the table above; the workspaces output variable differs from the simulation output variable.

```sh
node tests/calendar/workspace.browser.mjs
node tests/planning/course-results.browser.mjs
node tests/planning/report-guide.browser.mjs
node tests/planning/simulation.browser.mjs
node tests/planning/workspaces.browser.mjs
```

### Account and syllabus additions

| Script                                                                                            | Type | Purpose                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/user-data/draft-guard.test.mjs](../tests/user-data/draft-guard.test.mjs)                   | Unit | Dirty-editor registry, link/refresh prompts and back/forward restoration; simulated history, no network or writes                                                                     |
| [tests/user-data/institutional-policy.test.mjs](../tests/user-data/institutional-policy.test.mjs) | Unit | Exact school-mail domains and opt-in public-author fields; no services or writes                                                                                                      |
| [tests/user-data/network-fallback.test.mjs](../tests/user-data/network-fallback.test.mjs)         | Unit | Mocked failover, bounded cancellation, no coordinates/credentials and private-address exclusion; no external requests                                                                 |
| [tests/user-data/share-scope.test.mjs](../tests/user-data/share-scope.test.mjs)                   | Unit | In-memory capability-cache isolation across account and guest changes                                                                                                                 |
| [tests/syllabus/translation.test.mjs](../tests/syllabus/translation.test.mjs)                     | Unit | Unicode chunks, bilingual and replacement HTML, safe line breaks, cancellation and linked activities in translated timelines. Uses an injected translator with no services or writes. |
| [tests/syllabus/cjk-font.test.mjs](../tests/syllabus/cjk-font.test.mjs)                           | Unit | Local WOFF2 decoding, real Chinese glyphs and OFL attribution; no writes                                                                                                              |

### analytics

| Script                                                                                  | Type | Purpose                                                                                               |
| --------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------- |
| [tests/analytics/audit.test.mjs](../tests/analytics/audit.test.mjs)                     | Unit | the audit paginates submissions and outcomes, isolates production and omits private event identifiers |
| [tests/analytics/search-outcomes.test.mjs](../tests/analytics/search-outcomes.test.mjs) | Unit | distinguishes confirmed empties, incomplete windows, conflicts and request errors                     |
| [tests/analytics/umami.test.mjs](../tests/analytics/umami.test.mjs)                     | Unit | Umami course search labels                                                                            |

### catalog

| Script                                                                                                  | Type        | Purpose                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/calendar/presentation.test.mjs](../tests/calendar/presentation.test.mjs)                         | Unit        | Full mobile course labels, compact same-day/all-day ranges and active-share expiry boundaries                                                                                                |
| [tests/planning/simulation-availability.test.mjs](../tests/planning/simulation-availability.test.mjs)   | Unit        | Fresh per-run official reads, bounded concurrency, cancellation, stale-value clearing and seat/waitlist states                                                                               |
| [tests/catalog/availability.test.mjs](../tests/catalog/availability.test.mjs)                           | Unit        | live-only enrollment availability                                                                                                                                                            |
| [tests/catalog/browser-transport.test.mjs](../tests/catalog/browser-transport.test.mjs)                 | Unit        | normalizes direct search data and enriches it only from the local evaluation database                                                                                                        |
| [tests/catalog/detail-refresh.test.mjs](../tests/catalog/detail-refresh.test.mjs)                       | Unit        | course metadata loads once, retains identifiers and never validates search placeholders                                                                                                      |
| [tests/catalog/empty-card.browser.mjs](../tests/catalog/empty-card.browser.mjs)                         | Browser     | Empty card checks                                                                                                                                                                            |
| [tests/catalog/exact-search.test.mjs](../tests/catalog/exact-search.test.mjs)                           | Unit        | exact course code parsing                                                                                                                                                                    |
| [tests/catalog/experience.browser.mjs](../tests/catalog/experience.browser.mjs)                         | Browser     | Responsive interaction and feature flow                                                                                                                                                      |
| [tests/catalog/filters.browser.mjs](../tests/catalog/filters.browser.mjs)                               | Browser     | Checks campus order, bilingual option hierarchy, compact selected values, category outlines, official facet values, keyboard navigation and stable filter geometry at seven viewport widths. |
| [tests/catalog/floating-controls.test.mjs](../tests/catalog/floating-controls.test.mjs)                 | Unit        | corner control stays within the visual viewport and clears stacked floating widgets                                                                                                          |
| [tests/catalog/live-sync.integration.test.mjs](../tests/catalog/live-sync.integration.test.mjs)         | Integration | publishes the complete live official catalog in disposable storage                                                                                                                           |
| [tests/catalog/inspection.test.mjs](../tests/catalog/inspection.test.mjs)                               | Unit        | Stable identity differences, campus changes and failure context; injected HTTP, in-memory SQL, temporary files, no external services                                                         |
| [tests/catalog/official-availability.test.mjs](../tests/catalog/official-availability.test.mjs)         | Unit        | discovers once, then requests each live read directly from OSU without credentials                                                                                                           |
| [tests/catalog/official-exact.test.mjs](../tests/catalog/official-exact.test.mjs)                       | Unit        | exact course upstream reconciliation                                                                                                                                                         |
| [tests/catalog/pagination-repair.test.mjs](../tests/catalog/pagination-repair.test.mjs)                 | Unit        | campus gaps, repeated hits, ambiguous splits and identity conflicts                                                                                                                          |
| [tests/catalog/permanent-archive.test.mjs](../tests/catalog/permanent-archive.test.mjs)                 | Unit        | legacy cleanup options cannot delete or retire any archived generation                                                                                                                       |
| [tests/catalog/presentation.test.mjs](../tests/catalog/presentation.test.mjs)                           | Unit        | combined student levels remain complete in both languages and old saved records                                                                                                              |
| [tests/catalog/ranked-search.test.mjs](../tests/catalog/ranked-search.test.mjs)                         | Unit        | uses AND and keeps direct title matches ahead of description-only hits                                                                                                                       |
| [tests/catalog/related-search.test.mjs](../tests/catalog/related-search.test.mjs)                       | Unit        | corrects abbreviated and mistyped subjects while preserving exact course numbers                                                                                                             |
| [tests/catalog/request-pool.test.mjs](../tests/catalog/request-pool.test.mjs)                           | Unit        | spaces requests and never exceeds the shared concurrency limit                                                                                                                               |
| [tests/catalog/search-debug.browser.mjs](../tests/catalog/search-debug.browser.mjs)                     | Browser     | Search debug checks                                                                                                                                                                          |
| [tests/catalog/search-query.test.mjs](../tests/catalog/search-query.test.mjs)                           | Unit        | recognizes real subject names, abbreviations and the observed spelling variants                                                                                                              |
| [tests/catalog/search.browser.mjs](../tests/catalog/search.browser.mjs)                                 | Browser     | american experiment                                                                                                                                                                          |
| [tests/catalog/section-availability.test.mjs](../tests/catalog/section-availability.test.mjs)           | Unit        | uses the exact availability identifiers, retaining leading zeroes and offering/session identity                                                                                              |
| [tests/catalog/active-filters.test.mjs](../tests/catalog/active-filters.test.mjs)                       | Unit        | Effective default campus, clearing campus scope and counting actual filters; no services or writes                                                                                           |
| [tests/catalog/section-filters.test.mjs](../tests/catalog/section-filters.test.mjs)                     | Unit        | section filter choices                                                                                                                                                                       |
| [tests/catalog/smart-search.test.mjs](../tests/catalog/smart-search.test.mjs)                           | Unit        | normalizes subject names before querying, keeping every user filter and the original query                                                                                                   |
| [tests/catalog/snapshots.integration.test.mjs](../tests/catalog/snapshots.integration.test.mjs)         | Integration | isolates staged generations, publishes atomically, preserves old cursors, and rolls back incomplete publication                                                                              |
| [tests/catalog/sync-cli.integration.test.mjs](../tests/catalog/sync-cli.integration.test.mjs)           | Integration | executes checkpoint recovery and rejects corrupt data through the real CLI                                                                                                                   |
| [tests/catalog/sync-safety.test.mjs](../tests/catalog/sync-safety.test.mjs)                             | Unit        | derives missing course offering/campus from official sections and strips volatile metadata                                                                                                   |
| [tests/catalog/term-archives.integration.test.mjs](../tests/catalog/term-archives.integration.test.mjs) | Integration | term rollover preserves one complete archive head while current corrections keep updating                                                                                                    |
| [tests/catalog/transactions.test.mjs](../tests/catalog/transactions.test.mjs)                           | Unit        | catalog page transaction recovery                                                                                                                                                            |
| [tests/catalog/watch-selection.test.mjs](../tests/catalog/watch-selection.test.mjs)                     | Unit        | remembers only selected identities, scoped to course/term/campus, with stable snapshots                                                                                                      |
| [tests/catalog/workflow.test.mjs](../tests/catalog/workflow.test.mjs)                                   | Unit        | catalog schedule and confirmed manual retry on master                                                                                                                                |

| [tests/catalog/changes.test.mjs](../tests/catalog/changes.test.mjs) | Unit | Update-filter and pinned-cursor validation |
| [tests/catalog/changes.integration.test.mjs](../tests/catalog/changes.integration.test.mjs) | Integration | Published snapshot diffs, baselines, noise and append-only history |
| [tests/catalog/changes.browser.mjs](../tests/catalog/changes.browser.mjs) | Browser | Responsive update feed, forms, links and optional real API pagination |

### evaluations

| Script                                                                              | Type | Purpose                                                                                        |
| ----------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------- |
| [tests/evaluations/batch-input.test.mjs](../tests/evaluations/batch-input.test.mjs) | Unit | accepts bounded evaluation identities without carrying official course payloads or seat counts |
| [tests/evaluations/scoring.test.mjs](../tests/evaluations/scoring.test.mjs)         | Unit | evaluation aggregation                                                                         |

### gestures

| Script                                                                              | Type | Purpose                                                |
| ----------------------------------------------------------------------------------- | ---- | ------------------------------------------------------ |
| [tests/gestures/drawer-dismiss.test.mjs](../tests/gestures/drawer-dismiss.test.mjs) | Unit | accepts a deliberate downward pull or short fast flick |

### layout

| Script                                                                        | Type    | Purpose                                                                                                                                                                   |
| ----------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/layout/navigation.browser.mjs](../tests/layout/navigation.browser.mjs) | Browser | Checks active routes including course lists and feedback, unique menu destinations, mobile bounds, keyboard and form values. The personal menu has no empty update badge. |

### people

| Script                                                                                | Type    | Purpose                                                                        |
| ------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------ |
| [tests/people/identity-research.test.mjs](../tests/people/identity-research.test.mjs) | Unit    | upgrades old official links and follows only bounded official redirects        |
| [tests/people/evidence.browser.mjs](../tests/people/evidence.browser.mjs)             | Browser | Current and archived public appointments, empty records and retry              |
| [tests/people/people-cache.test.mjs](../tests/people/people-cache.test.mjs)           | Unit    | verified directory cache                                                       |
| [tests/people/people-directory.test.mjs](../tests/people/people-directory.test.mjs)   | Unit    | compact badges preserve academic ranks, research jobs and qualified assistants |
| [tests/people/photo.test.mjs](../tests/people/photo.test.mjs)                         | Unit    | direct official instructor photos                                              |

### preferences

| Script                                                                                            | Type | Purpose                                                                                        |
| ------------------------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------- |
| [tests/preferences/build-info.test.mjs](../tests/preferences/build-info.test.mjs)                 | Unit | version metadata validates complete SHAs, zoned dates, environment and a single commit subject |
| [tests/preferences/debug-services.test.mjs](../tests/preferences/debug-services.test.mjs)         | Unit | pauses survive reload with exact-key snapshots; uncaptured requests never load                 |
| [tests/preferences/debug-ui-state.test.mjs](../tests/preferences/debug-ui-state.test.mjs)         | Unit | late authorization cannot reopen a panel the user has just collapsed or hidden                 |
| [tests/preferences/debug.test.mjs](../tests/preferences/debug.test.mjs)                           | Unit | logo taps require seven quick presses and reset after an accidental pause                      |
| [tests/preferences/locale.test.mjs](../tests/preferences/locale.test.mjs)                         | Unit | first-visit language detection                                                                 |
| [tests/preferences/logo-clicks.test.mjs](../tests/preferences/logo-clicks.test.mjs)               | Unit | a single logo click navigates only after the double-click window                               |
| [tests/preferences/release-time.test.mjs](../tests/preferences/release-time.test.mjs)             | Unit | release dates follow browser zones across date boundaries and daylight-saving offsets          |
| [tests/preferences/storage-migrations.test.mjs](../tests/preferences/storage-migrations.test.mjs) | Unit | migrations merge identities and nested instructor-course links before removing old keys        |
| [tests/preferences/update-notice.test.mjs](../tests/preferences/update-notice.test.mjs)           | Unit | only a deployed production version differing from the loaded bundle needs a refresh            |

### reference

| Script                                                                                      | Type    | Purpose                                                                                        |
| ------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------- |
| [tests/reference/experience.browser.mjs](../tests/reference/experience.browser.mjs)         | Browser | Responsive interaction and feature flow                                                        |
| [tests/reference/methodology.browser.mjs](../tests/reference/methodology.browser.mjs)       | Browser | Methodology checks                                                                             |
| [tests/reference/nested-drawer.browser.mjs](../tests/reference/nested-drawer.browser.mjs)   | Browser | Nested drawer checks                                                                           |
| [tests/reference/dialog-actions.browser.mjs](../tests/reference/dialog-actions.browser.mjs) | Browser | Trusted clicks, reference links, focus restoration and Undo across course and planning dialogs |

### rmp

| Script                                                                                                    | Type        | Purpose                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [tests/rmp/course-groups.test.mjs](../tests/rmp/course-groups.test.mjs)                                   | Unit        | current sections determine the group, not historical evaluations or the date of a review                                                                                                                                                                                                                                                   |
| [tests/rmp/course-leads.browser.mjs](../tests/rmp/course-leads.browser.mjs)                               | Browser     | Course leads checks                                                                                                                                                                                                                                                                                                                        |
| [tests/rmp/course-leads.integration.test.mjs](../tests/rmp/course-leads.integration.test.mjs)             | Integration | unconfirmed RMP course leads preserve campus, original labels and verified-score isolation                                                                                                                                                                                                                                                 |
| [tests/rmp/course-matching.integration.test.mjs](../tests/rmp/course-matching.integration.test.mjs)       | Integration | full-database RMP course links and serving queries                                                                                                                                                                                                                                                                                         |
| [tests/rmp/course.browser.mjs](../tests/rmp/course.browser.mjs)                                           | Browser     | Course checks                                                                                                                                                                                                                                                                                                                              |
| [tests/rmp/display.test.mjs](../tests/rmp/display.test.mjs)                                               | Unit        | source missing-value sentinels are not shown as negative percentages or zero ratings                                                                                                                                                                                                                                                       |
| [tests/rmp/inline-unconfirmed.integration.test.mjs](../tests/rmp/inline-unconfirmed.integration.test.mjs) | Integration | course history retains every same-course/campus profile and paginates unconfirmed reviews inline                                                                                                                                                                                                                                           |
| [tests/rmp/library-input.test.mjs](../tests/rmp/library-input.test.mjs)                                   | Unit        | library filters bound source queries without excluding unconfirmed profiles                                                                                                                                                                                                                                                                |
| [tests/rmp/counts.browser.mjs](../tests/rmp/counts.browser.mjs)                                           | Browser     | English faculty library counts at zero, one and two profiles and reviews.                                                                                                                                                                                                                                                                  |
| [tests/rmp/library.browser.mjs](../tests/rmp/library.browser.mjs)                                         | Browser     | Faculty views, course filters, pagination and browser back                                                                                                                                                                                                                                                                                 |
| [tests/rmp/library.integration.test.mjs](../tests/rmp/library.integration.test.mjs)                       | Integration | RMP library serves every saved profile and original course labels                                                                                                                                                                                                                                                                          |
| [tests/rmp/period-layout.browser.mjs](../tests/rmp/period-layout.browser.mjs)                             | Browser     | Course and instructor scores, exact term values, instructor deep links and browser history, email copying, identity controls, pagination and nested scrolling                                                                                                                                                                              |
| [tests/rmp/review-facts.test.mjs](../tests/rmp/review-facts.test.mjs)                                     | Unit        | review facts distinguish missing sentinels, recorded zero and unknown source values                                                                                                                                                                                                                                                        |
| [tests/rmp/review-fields.integration.test.mjs](../tests/rmp/review-fields.integration.test.mjs)           | Integration | Course previews, date-filtered pages and faculty pages preserve counts and stored review facts                                                                                                                                                                                                                                             |
| [tests/rmp/rmp-input.test.mjs](../tests/rmp/rmp-input.test.mjs)                                           | Unit        | RMP course selection                                                                                                                                                                                                                                                                                                                       |
| [tests/rmp/rmp-insights.test.mjs](../tests/rmp/rmp-insights.test.mjs)                                     | Unit        | RMP quality uses valid recent quality counts and does not substitute difficulty                                                                                                                                                                                                                                                            |
| [tests/rmp/rmp-pagination.test.mjs](../tests/rmp/rmp-pagination.test.mjs)                                 | Unit        | RMP review pagination                                                                                                                                                                                                                                                                                                                      |
| [tests/rmp/source-retention.integration.test.mjs](../tests/rmp/source-retention.integration.test.mjs)     | Integration | In-memory RMP retention triggers and repeatable installation                                                                                                                                                                                                                                                                               |
| [tests/rmp/test_course_matching.py](../tests/rmp/test_course_matching.py)                                 | Unit        | Course matching checks, including decimal recovery, suffixes and compatible-name evidence                                                                                                                                                                                                                                                  |
| [tests/rmp/test_mapping_batches.py](../tests/rmp/test_mapping_batches.py)                                 | Unit        | Mapping batches checks                                                                                                                                                                                                                                                                                                                     |
| [tests/rmp/test_mapping_coverage.py](../tests/rmp/test_mapping_coverage.py)                               | Unit        | Mapping coverage checks                                                                                                                                                                                                                                                                                                                    |
| [tests/rmp/test_review_resume.py](../tests/rmp/test_review_resume.py)                                     | Integration | Checks recovery of missing campus profiles and shifted review pages, saved retries, request budgets and deactivation guards. Set `RMP_COLLECTOR_TEST_DSN` to a test PostgreSQL server and run `python3 -m unittest discover -s tests/rmp -p test_review_resume.py`. Requires psycopg and database creation rights. Each case creates and drops its own database and uses a simulated RMP feed. |
| [tests/rmp/test_rmp_collector.py](../tests/rmp/test_rmp_collector.py)                                     | Unit        | Rmp collector checks                                                                                                                                                                                                                                                                                                                       |
| [tests/rmp/test_rmp_mapping.py](../tests/rmp/test_rmp_mapping.py)                                         | Unit        | Rmp mapping checks                                                                                                                                                                                                                                                                                                                         |
| [tests/rmp/test_rmp_supplement.py](../tests/rmp/test_rmp_supplement.py)                                   | Unit        | Rmp supplement checks                                                                                                                                                                                                                                                                                                                      |
| [tests/rmp/word-cloud.test.mjs](../tests/rmp/word-cloud.test.mjs)                                         | Unit        | Weighted font sizes and collision-free word placement across widths and translations                                                                                                                                                                                                                                                       |

### search

| Script                                                                            | Type    | Purpose                                                                                        |
| --------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------- |
| [tests/search/cache.test.mjs](../tests/search/cache.test.mjs)                     | Unit    | index builds coalesce, serialize, retry failures and retain bounded published generations      |
| [tests/search/client.test.mjs](../tests/search/client.test.mjs)                   | Unit    | the primary index accepts typos unchanged and never falls through on a legitimate empty result |
| [tests/search/engine.test.mjs](../tests/search/engine.test.mjs)                   | Unit    | retrieves unseen subjects and whole descriptions without an official-query candidate gate      |
| [tests/search/exact-route.test.mjs](../tests/search/exact-route.test.mjs)         | Unit    | complete codes use catalog-derived names and abbreviations without a fixed mapping             |
| [tests/search/live-routing.browser.mjs](../tests/search/live-routing.browser.mjs) | Browser | One-page official routing, partial schedules, and detail-only requests for fuzzy alternatives  |
| [tests/search/result-cache.test.mjs](../tests/search/result-cache.test.mjs)       | Unit    | a hundred identical users share one query and one hydrated result                              |
| [tests/search/results.test.mjs](../tests/search/results.test.mjs)                 | Unit    | all selected facets must match the same section, and seats retain exact offering identifiers   |
| [tests/search/search.browser.mjs](../tests/search/search.browser.mjs)             | Browser | Search checks                                                                                  |

### styles

| Script                                                                    | Type | Purpose                                             |
| ------------------------------------------------------------------------- | ---- | --------------------------------------------------- |
| [tests/styles/css-hygiene.test.mjs](../tests/styles/css-hygiene.test.mjs) | Unit | detects repeated selectors hidden in selector lists |

### syllabus

| Script                                                                                        | Type           | Purpose                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/syllabus/assets.test.mjs](../tests/syllabus/assets.test.mjs)                           | Unit           | relay accepts only fixed public OSU image and BUX font paths                                                                                                                                                         |
| [tests/syllabus/check-pdf.py](../tests/syllabus/check-pdf.py)                                 | PDF inspection | OSU · Simple Syllabus                                                                                                                                                                                                |
| [tests/syllabus/choices.test.mjs](../tests/syllabus/choices.test.mjs)                         | Unit           | default order is stable; unavailable syllabi remain after available sections                                                                                                                                         |
| [tests/syllabus/experience.browser.mjs](../tests/syllabus/experience.browser.mjs)             | Browser        | Responsive interaction, scrolling, and placement of the active translation action beside the quick-reference heading                                                                                                 |
| [tests/syllabus/fonts.browser.mjs](../tests/syllabus/fonts.browser.mjs)                       | Browser        | Real CDN fonts, CORS and iframe CSP                                                                                                                                                                                  |
| [tests/syllabus/insights.test.mjs](../tests/syllabus/insights.test.mjs)                       | Unit           | Archive week lists, mixed ranges, source dates, localized labels and linked topics                                                                                                                                   |
| [tests/syllabus/normalize.test.mjs](../tests/syllabus/normalize.test.mjs)                     | Unit           | discovers real term UUIDs and keeps current independent of catalog codes                                                                                                                                             |
| [tests/syllabus/official-render.test.mjs](../tests/syllabus/official-render.test.mjs)         | Unit           | keeps published layout classes, typography, table widths and image sources                                                                                                                                           |
| [tests/syllabus/pdf-content.test.mjs](../tests/syllabus/pdf-content.test.mjs)                 | Unit           | official gray heading rules keep their browser color in PDF canvas                                                                                                                                                   |
| [tests/syllabus/pdf-typography.test.mjs](../tests/syllabus/pdf-typography.test.mjs)           | Unit           | CSS line height compensates for the actual embedded font ascent and descent                                                                                                                                          |
| [tests/syllabus/save.test.mjs](../tests/syllabus/save.test.mjs)                               | Unit           | save picker cancellation never becomes an automatic download                                                                                                                                                         |
| [tests/syllabus/saved.test.mjs](../tests/syllabus/saved.test.mjs)                             | Unit           | first official observation establishes a baseline; later versions require explicit acknowledgement                                                                                                                   |
| [tests/syllabus/scroll-chain.test.mjs](../tests/syllabus/scroll-chain.test.mjs)               | Unit           | short and exhausted documents pass the whole gesture to the panel                                                                                                                                                    |
| [tests/syllabus/scroll-intent.test.mjs](../tests/syllabus/scroll-intent.test.mjs)             | Unit           | fast wheel bursts stay in the hovered document, including the event that reaches its edge                                                                                                                            |
| [tests/syllabus/selection.test.mjs](../tests/syllabus/selection.test.mjs)                     | Unit           | default skips missing, empty and failed documents while preserving source order                                                                                                                                      |
| [tests/syllabus/source-layout.browser.mjs](../tests/syllabus/source-layout.browser.mjs)       | Browser        | Real official content, dates and responsive reading                                                                                                                                                                  |
| [tests/syllabus/history.integration.test.mjs](../tests/syllabus/history.integration.test.mjs) | Integration    | Exact course/campus/teacher matches, latest references, aliases and unpublished/future exclusions; run with `SYLLABUS_DATABASE_TEST=1`, reads env DB and creates/removes random temporary schemas, no upstream calls |
| [tests/syllabus/storage.integration.test.mjs](../tests/syllabus/storage.integration.test.mjs) | Integration    | sync options require bounded, explicit refresh controls                                                                                                                                                              |
| [tests/syllabus/teacher-data.test.mjs](../tests/syllabus/teacher-data.test.mjs)               | Unit           | teacher ratings require exact OSU identities and never mix instruments or people                                                                                                                                     |
| [tests/syllabus/time.test.mjs](../tests/syllabus/time.test.mjs)                               | Unit           | official timestamps follow the browser zone with an explicit timezone label                                                                                                                                          |
| [tests/syllabus/transport.test.mjs](../tests/syllabus/transport.test.mjs)                     | Unit           | explicit update checks replace stale document cache entries. A mocked official term filter keeps autumn entries out of the spring STAT 1350.01 list                                                                  |

### tests

| Script                                                                        | Type        | Purpose                      |
| ----------------------------------------------------------------------------- | ----------- | ---------------------------- |
| [tests/test_identity_pdf_research.py](../tests/test_identity_pdf_research.py) | Unit        | Identity pdf research checks |
| [tests/test_identity_research.py](../tests/test_identity_research.py)         | Unit        | Identity research checks     |
| [tests/test_identity_research_db.py](../tests/test_identity_research_db.py)   | Integration | Identity research db checks  |

### translation

| Script                                                                                                                  | Type        | Purpose                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [tests/translation/local-model.browser.mjs](../tests/translation/local-model.browser.mjs)                               | Browser     | Local model checks                                                                                                                 |
| [tests/translation/onboarding.browser.mjs](../tests/translation/onboarding.browser.mjs)                                 | Browser     | Onboarding checks                                                                                                                  |
| [tests/translation/provider-state.integration.test.mjs](../tests/translation/provider-state.integration.test.mjs)       | Integration | database state coordinates workers, fences late outcomes, survives restart and isolates browser observations                       |
| [tests/translation/provider-state.test.mjs](../tests/translation/provider-state.test.mjs)                               | Unit        | manual slow-node admission keeps capacity limits, real failure cooldowns and operator disable                                      |
| [tests/translation/translation-browser-usage.test.mjs](../tests/translation/translation-browser-usage.test.mjs)         | Unit        | browser usage reports only bounded metadata and never influences provider health                                                   |
| [tests/translation/translation-browser.test.mjs](../tests/translation/translation-browser.test.mjs)                     | Unit        | feature and language-pair probes never create a translator or download a model                                                     |
| [tests/translation/translation-concurrency.test.mjs](../tests/translation/translation-concurrency.test.mjs)             | Unit        | queued work can reuse a result completed by another mode without renewing its TTL                                                  |
| [tests/translation/translation-gateway.test.mjs](../tests/translation/translation-gateway.test.mjs)                     | Unit        | NAS requests use configured model, target prompt, Access headers and non-streaming output                                          |
| [tests/translation/translation-handler.test.mjs](../tests/translation/translation-handler.test.mjs)                     | Unit        | legacy and batch requests expose only normalized no-store results                                                                  |
| [tests/translation/translation-management.test.mjs](../tests/translation/translation-management.test.mjs)               | Unit        | inspection and ordinary management never replace live registration with shell configuration                                        |
| [tests/translation/translation-model.test.mjs](../tests/translation/translation-model.test.mjs)                         | Unit        | manual Google skips the NAS API, shares duplicates and keeps device-side endpoint recovery                                         |
| [tests/translation/translation-onboarding.test.mjs](../tests/translation/translation-onboarding.test.mjs)               | Unit        | only a non-English page activates the guide, with no server-side storage access                                                    |
| [tests/translation/translation-recovery.test.mjs](../tests/translation/translation-recovery.test.mjs)                   | Unit        | temporary NAS failures expire and the same input can probe and recover                                                             |
| [tests/translation/translation-retry.test.mjs](../tests/translation/translation-retry.test.mjs)                         | Unit        | snippet failures back off exponentially, honor longer hints and reset after recovery or key changes                                |
| [tests/translation/translation-scheduler.test.mjs](../tests/translation/translation-scheduler.test.mjs)                 | Unit        | bounds concurrent snippets and deduplicates duplicate previews and details                                                         |
| [tests/translation/translation-service.test.mjs](../tests/translation/translation-service.test.mjs)                     | Unit        | translation actions distinguish bilingual hiding from replaced text Provider escape sequences in prose, JSON, code and file paths. |
| [tests/translation/translation-usage.integration.test.mjs](../tests/translation/translation-usage.integration.test.mjs) | Integration | PostgreSQL schema aggregates atomically, constrains dimensions and prunes old days                                                 |
| [tests/translation/translation-usage.test.mjs](../tests/translation/translation-usage.test.mjs)                         | Unit        | usage stores only small daily aggregates with bounded flush frequency                                                              |
| [tests/translation/word-cloud-preference.test.mjs](../tests/translation/word-cloud-preference.test.mjs)                 | Unit        | new and legacy users keep cloud auto-translation off until a dedicated explicit opt-in                                             |

Fixture files such as `tests/syllabus/fixtures.mjs` and HTML samples support these tests and are not standalone test commands. `scripts/catalog/benchmark-search.mjs` measures localhost search concurrency; `scripts/search/evaluate.mjs` evaluates corpus recall. Neither is part of the default unit suite.

## Account, favorites and replay checks

`USER_DATA_INTEGRATION=1` enables auth, sharing and sync database tests. They create random disposable tables/schemas and remove them afterward; no real mail is sent. `USER_DATA_TEST_DATABASE_URL` can select a dedicated database; otherwise environment files supply the database. The sharing browser test requires `ALLOW_SERVER_WRITES=1`, creates synthetic guest shares and revokes them in cleanup, retaining audit rows; remote targets additionally require `ALLOW_REMOTE_USER_DATA_TESTS=1`. Sync and replay browser checks intercept auth/sync or collector traffic and do not write server favorites. Browser tests use `USER_DATA_TEST_BASE_URL`; sharing/sync screenshots use `USER_DATA_SCREENSHOT_DIR`.

| Script                                                                                                      | Type        | Purpose                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/analytics/privacy.test.mjs](../tests/analytics/privacy.test.mjs)                                     | Unit        | Replay defaults, all-route eligibility, serialized filtering and capability capture                                                                                                                                                                                                                        |
| [tests/analytics/replay.browser.mjs](../tests/analytics/replay.browser.mjs)                                 | Browser     | All-page recorder mounting, remote-only options and persisted opt-out; collectors mocked                                                                                                                                                                                                                   |
| [tests/user-data/history.test.mjs](../tests/user-data/history.test.mjs)                                     | Unit        | Local history deduplication, retention, bounds and safe navigation                                                                                                                                                                                                                                         |
| [tests/user-data/workspace.test.mjs](../tests/user-data/workspace.test.mjs)                                 | Unit        | Atomic local snapshots, per-field deltas, exact acknowledgements and corrupt-data handling                                                                                                                                                                                                                 |
| [tests/user-data/local.test.mjs](../tests/user-data/local.test.mjs)                                         | Unit        | Import/removal/undo preserve complete snapshots and intervening edits                                                                                                                                                                                                                                      |
| [tests/user-data/exchange.test.mjs](../tests/user-data/exchange.test.mjs)                                   | Unit        | Four-kind exchange validation, limits, public redaction and import identity                                                                                                                                                                                                                                |
| [tests/user-data/auth.test.mjs](../tests/user-data/auth.test.mjs)                                           | Unit        | Pinned origins, Tailscale CIDR boundaries and same-origin enforcement, bounded streamed bodies and isolated development namespaces                                                                                                                                                                         |
| [tests/user-data/auth-errors.test.mjs](../tests/user-data/auth-errors.test.mjs)                             | Unit        | Password, OTP, origin, throttle and passkey error classification; no services or writes                                                                                                                                                                                                                    |
| [tests/user-data/auth-boundary.integration.test.mjs](../tests/user-data/auth-boundary.integration.test.mjs) | Integration | `USER_DATA_INTEGRATION=1`; disposable PostgreSQL schema; auth HTTP guards, policy acknowledgment, 8-character passwords, domain-scoped foreign keys, one-use school-mail codes, loopback/Tailscale login, callback, session and sign-out, plus signed WebAuthn email matching; mocked delivery and cleanup |
| [tests/user-data/auth.integration.test.mjs](../tests/user-data/auth.integration.test.mjs)                   | Integration | Real email-OTP/password/passkey/session/recovery protocols; injected delivery, disposable auth tables                                                                                                                                                                                                      |
| [tests/user-data/sharing.integration.test.mjs](../tests/user-data/sharing.integration.test.mjs)             | Integration | Real SQL capabilities, expiry, codes, ownership, counters, concurrent quotas and retry receipts                                                                                                                                                                                                            |
| [tests/user-data/sharing.browser.mjs](../tests/user-data/sharing.browser.mjs)                               | Browser     | Creates and revokes synthetic guest shares; partial import, in-place details, retry and mobile management                                                                                                                                                                                                  |
| [tests/user-data/sync-model.test.mjs](../tests/user-data/sync-model.test.mjs)                               | Unit        | In-flight edits, deletion conflicts, cursor expiry and account workspace keys                                                                                                                                                                                                                              |
| [tests/user-data/sync.integration.test.mjs](../tests/user-data/sync.integration.test.mjs)                   | Integration | Real SQL versioning, replay, concurrent conflicts, deletion, ownership and stale reconciliation                                                                                                                                                                                                            |
| [tests/user-data/sync.browser.mjs](../tests/user-data/sync.browser.mjs)                                     | Browser     | Mocked auth/sync; two independent devices, lost response/reload, conflicts, pause/resume and guest isolation                                                                                                                                                                                               |
| [tests/user-data/sync-initialization.browser.mjs](../tests/user-data/sync-initialization.browser.mjs)       | Browser     | Delayed automatic initialization, one-time merge and explicit pause using an isolated signed-in account                                                                                                                                                                                                    |

```sh
USER_DATA_INTEGRATION=1 node --test tests/user-data/*.integration.test.mjs
node tests/analytics/replay.browser.mjs
node tests/user-data/sync.browser.mjs
node tests/user-data/sync-initialization.browser.mjs
ALLOW_SERVER_WRITES=1 node tests/user-data/sharing.browser.mjs
```

The initialization test holds the first automatic sync response while the account panel completes a one-time merge or pauses sync. It checks both the displayed action and the persisted setting after releasing the response, plus normal automatic setup on a new device. Set `USER_DATA_TEST_BASE_URL` to a running local app and `USER_DATA_SCREENSHOT_DIR` for screenshots (default `/tmp/osu-sync-initialization`). API requests use fixtures and writes stay in the isolated browser profiles and local screenshot directory.

Temporary transfer tests use the sharing database/browser flags. The browser test creates synthetic transfers and revokes them in cleanup, retaining audit rows.

| Script                                                                                              | Type        | Purpose                                                                                                        |
| --------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------- |
| [tests/user-data/transfers.integration.test.mjs](../tests/user-data/transfers.integration.test.mjs) | Integration | Real SQL pairing approval, ownership, concurrent leases, expiry, idempotent completion and read-only access    |
| [tests/user-data/transfers.browser.mjs](../tests/user-data/transfers.browser.mjs)                   | Browser     | Real API two-browser pairing, partial import, refresh recovery, lost completion response and 320/390px layouts |
| [tests/user-data/transfer-recovery.browser.mjs](../tests/user-data/transfer-recovery.browser.mjs)   | Browser     | Terminal transfer links, retryable failures and the bilingual legal reading measure at 390 and 1440 pixels     |

Page-link browser tests require `ALLOW_SERVER_WRITES=1`, create synthetic public links and delete them through the owner API in cleanup. Course source requests and external collectors are intercepted. Database tests use `USER_DATA_INTEGRATION=1` and disposable schemas; target/opt-in variables match other sharing tests.

| Script                                                                                                | Type        | Purpose                                                                                                         |
| ----------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| [tests/user-data/page-links.test.mjs](../tests/user-data/page-links.test.mjs)                         | Unit        | Public URL allowlist, secret removal and course, source and instructor selection                                |
| [tests/user-data/page-links.integration.test.mjs](../tests/user-data/page-links.integration.test.mjs) | Integration | Real SQL canonical-link reuse, public snapshots and separate preview/open counters                              |
| [tests/user-data/page-links.browser.mjs](../tests/user-data/page-links.browser.mjs)                   | Browser     | Real link creation and removal, bot previews, missing-result course drawers, reference anchors and cancellation |

First-party telemetry database checks use `USER_DATA_INTEGRATION=1`. The browser test mocks collectors and other data APIs, writes no live telemetry, and uses `USER_DATA_TEST_BASE_URL` with an isolated browser profile.

| Script                                                                                              | Type        | Purpose                                                                                              |
| --------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| [tests/user-data/telemetry.test.mjs](../tests/user-data/telemetry.test.mjs)                         | Unit        | Typed event redaction, query normalization, stable instructor keys and trusted network headers       |
| [tests/user-data/telemetry.integration.test.mjs](../tests/user-data/telemetry.integration.test.mjs) | Integration | Atomic batched SQL replay receipts, daily dimensions and IP provenance; disposable schema            |
| [tests/user-data/telemetry.browser.mjs](../tests/user-data/telemetry.browser.mjs)                   | Browser     | Mocked collector; durable retries, Strict Mode, cross-tab favorites, actual course opens and opt-out |

Maintenance/statistics database checks use `USER_DATA_INTEGRATION=1` and random disposable schemas. Popular-page browser tests mock APIs and write no live ranking or visit data; they use `USER_DATA_TEST_BASE_URL` and `USER_DATA_SCREENSHOT_DIR`.

| Script                                                                                                  | Type        | Purpose                                                                                                                  |
| ------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| [tests/user-data/maintenance.integration.test.mjs](../tests/user-data/maintenance.integration.test.mjs) | Integration | Ownership-checked retention, dry runs, permanent source preservation, live favorites and expired-cursor reconciliation   |
| [tests/user-data/statistics.integration.test.mjs](../tests/user-data/statistics.integration.test.mjs)   | Integration | Active-account popularity, deletion, ambiguous-identity exclusion, public summaries and environment-separated aggregates |
| [tests/user-data/popular.browser.mjs](../tests/user-data/popular.browser.mjs)                           | Browser     | Mocked bilingual 320/390/1440px lists, initial-render errors, navigation, in-place details and empty states              |

Diagnostic database tests use `USER_DATA_INTEGRATION=1`, generate a disposable schema and remove it afterward. Diagnostic browser tests read browser/device capabilities locally after explicit toggles; collectors and submission APIs are intercepted, so they upload no reports. Set `USER_DATA_TEST_BASE_URL`, `USER_DATA_SCREENSHOT_DIR`, and the usual Playwright module/executable overrides as needed. Statistics checks use synthetic responses and include a locked administrator view.

| Script                                                                                              | Type        | Purpose                                                                                                               |
| --------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------- |
| [tests/diagnostics/protocol.test.mjs](../tests/diagnostics/protocol.test.mjs)                       | Unit        | Complete registry, consent categories, budgets, credential-field rejection, trusted headers and bounded JPEG metadata |
| [tests/diagnostics/reports.integration.test.mjs](../tests/diagnostics/reports.integration.test.mjs) | Integration | Idempotent session-bound reports, independent observations, seven-day visibility and exact keyset pagination          |
| [tests/diagnostics/diagnostics.browser.mjs](../tests/diagnostics/diagnostics.browser.mjs)           | Browser     | Local checks, opt-in fingerprints, permission isolation, reviewed retry and 320/390/1440px layouts                    |
| [tests/diagnostics/statistics.browser.mjs](../tests/diagnostics/statistics.browser.mjs)             | Browser     | Protected loading, long request fields, report preview and 320/390/768/1440px layouts                                 |

The capacity browser check seeds an isolated browser profile with synthetic favorites, mocks data/collector APIs, and tests a failed undo after an intervening addition. It writes no server data. Use `USER_DATA_TEST_BASE_URL` and `USER_DATA_SCREENSHOT_DIR` as for the other browser checks.

| Script                                                                          | Type    | Purpose                                                                                                                             |
| ------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [tests/user-data/capacity.browser.mjs](../tests/user-data/capacity.browser.mjs) | Browser | Full-collection errors, non-destructive undo failure, retained intervening favorites, empty export rejection and phone toast layout |

The live replay test is excluded from `pnpm test` and requires `ALLOW_UMAMI_WRITES=1`. It uses actual Umami scripts/configuration and creates synthetic remote events and recordings; application APIs are mocked. `REPLAY_REQUIRE_ROUND_TRIP=1` requires authenticated retrieval using server-only `UMAMI_API_KEY`. Use `REPLAY_TEST_WIDTH=390` for the phone run. See [replay operations](analytics/umami.md) for production-build and browser settings.

| Script                                                                                | Type                     | Purpose                                                                                                                     |
| ------------------------------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| [tests/analytics/replay-live.browser.mjs](../tests/analytics/replay-live.browser.mjs) | Live browser integration | Real chunk acceptance, single-visit startup, authenticated replay retrieval, snapshots, menus, paused portals and scrolling |

Concurrent saved-item checks use two tabs in one isolated browser context, share local storage/IndexedDB, and mock all APIs. They observe real transaction callbacks and assert that overlapping remove/undo operations retain both items. No server data is written.

| Script                                                                                          | Type    | Purpose                                                                                      |
| ----------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------- |
| [tests/user-data/concurrent-saved.browser.mjs](../tests/user-data/concurrent-saved.browser.mjs) | Browser | 32 cross-tab commits, shared transaction coverage, retained unrelated edits and phone layout |

The scoped-management browser check uses a synthetic account and local/paused-cloud snapshots. Authentication and all API traffic are mocked; cross-tab sign-out must remove the prior account's management rows, selection and draft name without a page reload.

| Script                                                                                            | Type    | Purpose                                                            |
| ------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------ |
| [tests/user-data/scoped-management.browser.mjs](../tests/user-data/scoped-management.browser.mjs) | Browser | Workspace-scoped management state and cross-tab sign-out isolation |

Collection and backup browser checks use the Node/Playwright environment above. All APIs are mocked; writes stay in isolated browser storage and local downloads. The migration integration check requires `USER_DATA_INTEGRATION=1`, creates a random disposable account schema, runs the real CLI and removes its temporary tables. The backup unit test does not connect to PostgreSQL.

| Script                                                                                                        | Type         | Purpose                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/user-data/collections.test.mjs](../tests/user-data/collections.test.mjs)                               | Unit         | Private collection validation, preserved organization, bounded batches and rename conflicts                                                                                        |
| [tests/user-data/compact-tabs.browser.mjs](../tests/user-data/compact-tabs.browser.mjs)                       | Browser      | Compact category tabs stay above results at 1440/768/390/320 pixels; synthetic local data, external requests blocked                                                               |
| [tests/user-data/collections.browser.mjs](../tests/user-data/collections.browser.mjs)                         | Browser      | Create, organize, rename, delete/undo, scoped export and private restore at 1440/768/390/320 pixels                                                                                |
| [tests/user-data/rmp-favorites.test.mjs](../tests/user-data/rmp-favorites.test.mjs)                           | Unit         | RMP source identities, preserved ratings and public exchange validation                                                                                                            |
| [tests/user-data/rmp-favorites.browser.mjs](../tests/user-data/rmp-favorites.browser.mjs)                     | Browser      | Library/profile/saved-page favorites and Undo with same-name verified/unconfirmed profiles                                                                                         |
| [tests/user-data/backup.test.mjs](../tests/user-data/backup.test.mjs)                                         | Unit         | Exact auth model allowlist and credential-safe backup connection options                                                                                                           |
| [tests/user-data/auth-migration.integration.test.mjs](../tests/user-data/auth-migration.integration.test.mjs) | Integration  | Refuse unowned authentication tables in an explicit account schema                                                                                                                 |
| [tests/user-data/history.browser.mjs](../tests/user-data/history.browser.mjs)                                 | Browser      | Sanitized export, clear/cancel, cross-tab deletion, column alignment across short and long entries and keyboard scrolling with pinned actions at 1440px English and 320px Chinese. |
| [tests/user-data/email-login.live.browser.mjs](../tests/user-data/email-login.live.browser.mjs)               | Live browser | Two real delivered email codes, consumed-code rejection, same account on independent devices and separate sign-out                                                                 |

Run `BASE_URL="$TEST_ORIGIN" node tests/search/history-navigation.browser.mjs` for search replay at 1440px in English and 320px in Chinese. It exercises an edited keyword followed by a facet or sort change, recent searches with distinct filters, reopening from history, returning from course details and scrolling a long row. Set `HISTORY_TEST_OUTPUT` to store screenshots outside the repository. It also checks that a filter-only search waits for its own response term and that a result without term metadata creates no history entry. Opening and closing a course detail preserves an unsubmitted keyword until a search action applies it.

The filter browser test compares panel and footer bounds after switching between nine subjects and two time-of-day options. Calendar and planning browser fixtures check seven-course simulations, full-day columns and their thumbnails, long mobile titles, event details, and unscheduled courses above the school years.

Run the history UI check with `node tests/user-data/history.browser.mjs`. It uses isolated browser storage, triggers a local download and sends no real mail or external analytics.

The live email check requires configured SMTP and an interactive terminal. Set `ALLOW_SMTP_TEST_EMAILS=1` and `AUTH_TEST_EMAIL` to a mailbox you control, then run `node tests/user-data/email-login.live.browser.mjs`. Enter each delivered six-digit code when prompted; terminal echo is disabled. The script sends two real messages, can create an account in the target server's authentication namespace, and creates then signs out two sessions. It does not upload favorites. Use the development server by default; remote targets additionally require `ALLOW_REMOTE_USER_DATA_TESTS=1`. Browser module/executable variables and `USER_DATA_TEST_BASE_URL` match the other user-data checks. Do not store codes in scripts, logs or CI variables.

```sh
node --test tests/user-data/collections.test.mjs tests/user-data/rmp-favorites.test.mjs tests/user-data/backup.test.mjs
node tests/user-data/collections.browser.mjs
node tests/user-data/compact-tabs.browser.mjs
node tests/user-data/rmp-favorites.browser.mjs
USER_DATA_INTEGRATION=1 node --test tests/user-data/auth-migration.integration.test.mjs
```

## Browser compatibility and synchronization budgets

The unit checks below run in default `pnpm test` without external requests. The syllabus integration check requires `SYLLABUS_DATABASE_TEST=1` and `DATABASE_URL`; it creates, writes and removes a random disposable schema, mocks official requests and does not rewrite business archives. Catalog history integration also compares chunked results with the original SQL and verifies interrupted rollback. `telemetry.browser.mjs` additionally disables randomUUID and then all crypto to verify navigation remains usable; collectors are mocked. RMP Python collector tests cover request/runtime ceilings, long cooldown pauses and completeness checks after pipeline flush.

| Script                                                                                                    | Type        | Purpose                                                                                                            |
| --------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| [tests/user-data/uuid.test.mjs](../tests/user-data/uuid.test.mjs)                                         | Unit        | Secure UUID fallback when randomUUID is unavailable; native binding and failure without a secure random source     |
| [tests/catalog/change-budgets.test.mjs](../tests/catalog/change-budgets.test.mjs)                         | Unit        | Bounded history batches/runtime and no completion marker after expiry                                              |
| [tests/syllabus/refresh-budget.test.mjs](../tests/syllabus/refresh-budget.test.mjs)                       | Unit        | Runtime-aware pacing and Retry-After pause without extra requests                                                  |
| [tests/syllabus/refresh-cache.test.mjs](../tests/syllabus/refresh-cache.test.mjs)                         | Unit        | Active/archive/missing freshness, closing week and final post-term check                                           |
| [tests/syllabus/refresh-cache.integration.test.mjs](../tests/syllabus/refresh-cache.integration.test.mjs) | Integration | Real SQL cache reuse, changed metadata, fresh index after pause, migration seeding, failures and retained archives |

## Personal workspace and authentication checks

These unit checks run with `pnpm test` without external requests. The account integration check requires PostgreSQL and `USER_DATA_INTEGRATION=1`; it creates and deletes one random test schema, uses an in-memory email delivery stub, and sends no real mail. It exercises registration, verification, password login, OTP login and consumed-code rejection. Other user-data integration tests also use random disposable namespaces.

| Script                                                                                                        | Type        | Purpose                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| [tests/user-data/storage-status.test.mjs](../tests/user-data/storage-status.test.mjs)                         | Unit        | Cloud acknowledgement, pre-outbox edits and pending removals never show a false saved status                                          |
| [tests/user-data/domains.test.mjs](../tests/user-data/domains.test.mjs)                                       | Unit        | Account/analytics/diagnostic namespace separation and safe responsive code emails                                                     |
| [tests/user-data/recommendations.test.mjs](../tests/user-data/recommendations.test.mjs)                       | Unit        | Evidence-weighted recommendations, eligibility of unrated courses, preserved multi-view selections and permission-only data rejection |
| [tests/user-data/account-domain.integration.test.mjs](../tests/user-data/account-domain.integration.test.mjs) | Integration | Complete verified account flow in a disposable explicit schema; mocked email                                                          |

`USER_DATA_INTEGRATION=1 node --test tests/user-data/*.integration.test.mjs tests/diagnostics/reports.integration.test.mjs` runs the related database suite. It writes only its disposable schemas. Production application APIs and real SMTP delivery are not used.

## Prepared search regression tests

`tests/search/results.test.mjs` checks bounded transfers, the final partial or empty batch and interruption on a later batch with synthetic data. It requires no database or network access.

`tests/search/prepared-corpus.test.mjs` uses synthetic public course fixtures and
mock database responses to verify engine equivalence, compressed artifact integrity,
generation matching, schema-free request reads, preparation reuse and publication
ordering. It makes no network calls and writes no database.
`tests/catalog/sync-cli.integration.test.mjs` includes migration 6 and staged index
preparation when explicitly enabled with `CATALOG_DATABASE_TEST=1`; it writes only
its disposable catalog schema. A skipped integration run is not validation of
production PostgreSQL performance.

```sh
node --test tests/search/results.test.mjs tests/search/prepared-corpus.test.mjs
```

`tests/translation/translation-release.test.mjs` covers confirmed completion,
rejected or failed finish, timeout settlement, and cleanup races with in-memory
provider/store mocks. Its six cases make no external calls or database writes.

```sh
node --test tests/translation/translation-release.test.mjs
```

`tests/search/prepared-corpus.integration.test.mjs` optionally loads an already
installed PGlite module through `PGLITE_MODULE`. It creates only in-memory tables
and validates migration 6, rollback and retry after an interrupted fetch,
compressed bytea restoration, corruption repair and
retention that protects published generations. It does not use `DATABASE_URL`,
credentials, a network database, or external services. Native PostgreSQL
connectivity and concurrent-session behavior still require separate validation.

```sh
PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node --test tests/search/prepared-corpus.integration.test.mjs
```

## Account readiness regression

Run `node --test tests/user-data/account-status.test.mjs` (also included in `pnpm test`). The in-memory tests cover missing extension tables, pending or failed readiness requests, complete setup, and fail-closed guest entry. They do not connect to a database, change accounts, or call external services. A valid session keeps the account workspace visible when extensions are unavailable; school-email settings remain unavailable until their tables exist. This is degraded UI handling, not a substitute for applying the user-data migrations.

## Collection icon picker

`node --test tests/user-data/collection-icons.test.mjs` checks all bundled icon identities against the saved-collection schema, Chinese/English local search and categories, required Lucide SVG stroke attributes, and the search Enter/selection cues. It needs Node.js 24+ and installed dependencies, writes no data, and calls no external service. These assertions do not replace browser verification.

The picker bundles 99 local icons in eight categories. Search does not send queries to an icon provider. Existing icon identifiers remain valid. Neutral tiles use the shared foreground/surface tokens; selection adds an accent border and check mark rather than relying only on color.

Browser regression: open a new collection, search in both languages, filter categories, test a query with no results, and press Enter in search without saving. Select an icon, save a synthetic group, refresh and reopen it; the selected icon must persist. Changing only filters must not trigger the unsaved-draft warning, while changing the icon must. Check icon strokes and focus rings at 320, 390, 768 and 1440px. Use an isolated local origin without production credentials; saving a group writes to that origin's browser storage.

## Schedule planning

- `tests/planning/model.test.mjs`: Whitelist, local serialization, storage failures and course links. `node --test tests/planning/model.test.mjs`. No services or external writes.
- `tests/planning/parser.test.mjs`: Synthetic layouts, unknown credits, placeholders, conflicting versions and print ordering. `node --test tests/planning/parser.test.mjs`. No services or external writes.
- `tests/planning/curriculum.test.mjs`: Official candidates, isolated namespace and import validation. `node --test tests/planning/curriculum.test.mjs`. No services or external writes.
- `tests/planning/test_sync.py`: Public URL restrictions and unknown layouts. `python3 -m unittest discover -s tests/planning -p 'test_*.py'`. Offline; no database or network writes.
- `tests/planning/workspace.browser.mjs`: Local report import, moves, backup, bilingual layouts and privacy. The requirement tree fixture checks keyboard navigation, report and program selection, course details, fixed-credit assignment to the displayed semester, campus-specific credits for existing placements, disclosure focus and a pending lookup during a PDF import into another plan. Screenshots in `/tmp/planning-evidence` cover status markers, alternative course titles and transfer credit at 320, 390, 768 and 1440 px. `node tests/planning/workspace.browser.mjs`. Requires a running local app, Playwright and Chromium; configure `BASE_URL`, `PLAYWRIGHT_MODULE`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE` as needed. Writes synthetic data only to isolated browser storage and temporary screenshots; no official-source or production database calls.
- `tests/planning/pdf.integration.test.mjs`: Exercises PDF.js extraction into the whitelist model using an in-memory generated PDF; `node --test tests/planning/pdf.integration.test.mjs`. No browser, database or network required.
- `tests/planning/synthetic-pdf.mjs`: Shared synthetic PDF generator for the browser and PDF integration tests; not standalone and writes no private data.
- `tests/planning/import-guard.test.mjs`: Late completion versus edits, loading, deletion and newer imports. `node --test tests/planning/import-guard.test.mjs`. Synthetic data only; no network service, production configuration or credentials.
- `tests/planning/snapshots.test.mjs`: Multi-source identifiers, per-program versions, rule hierarchy and duplicate-safe allocation checks. `node --test tests/planning/snapshots.test.mjs`. Synthetic data only; no network service, production configuration or credentials.
- `tests/planning/database.integration.test.mjs`: Real planning SQL in isolated in-memory PGlite PostgreSQL; migrations, foreign keys, review constraints and rollback. `node --test tests/planning/database.integration.test.mjs`. Synthetic data only; no network service, production configuration or credentials.
- `tests/planning/private-regression.mjs`: Opt-in local private PDF regression. Set `PLANNING_PRIVATE_PDF_DIR` to the local attachment directory, then run `node tests/planning/private-regression.mjs`. By default reads PDFs only; explicitly set `PLANNING_PRIVATE_HAR_COMPARE=1` for response-only offline HAR comparison. Writes no extracted text and emits only type-level counts/failure totals and agreement aggregates. Do not supply private attachments to public CI or upload source data.

- `tests/planning/private-har.test.mjs`: Synthetic XSSI/base64 response decoding, academic-field minimization, aggregate status/credit/year agreement, normalized requirement parent edges and exclusion of ambiguous repeated courses. No real attachment fixtures.

- `tests/planning/audit-evidence.test.mjs`: Distinguishes audit options from observations, explicit audit credits, layout hints and unreviewed hierarchy. `node --test tests/planning/audit-evidence.test.mjs`. Synthetic/public fixtures only; no external services, network or persistent writes (PGlite is in memory).

- `tests/planning/batch-import.test.mjs`: Atomic multi-file append/replace, bounded JSON restore and cancellation. `node --test tests/planning/batch-import.test.mjs`. Synthetic/public fixtures only; no external services, network or persistent writes (PGlite is in memory).

- `tests/planning/schedule.test.mjs`: Separate placement overrides, locked credit groups and duplicate-safe semester totals. `node --test tests/planning/schedule.test.mjs`. Synthetic/public fixtures only; no external services, network or persistent writes (PGlite is in memory).

- `tests/planning/template.test.mjs`: Requirements-only seed whitelist, explicit review gate, remapped references and cycle rejection. `node --test tests/planning/template.test.mjs`. Synthetic/public fixtures only; no external services, network or persistent writes (PGlite is in memory).

- `tests/planning/archive.integration.test.mjs`: Real PGlite raw-byte archive, hash verification, immutable parser revisions, Unicode compatibility, version collision rejection, rollback and backup restoration. `node --test tests/planning/archive.integration.test.mjs`. Synthetic/public fixtures only; no external services, network or persistent writes (PGlite is in memory).

- `tests/planning/recommendation.test.mjs`: Workload/prefix caps, completed-course exclusion, rating shrinkage/request allowlist, pending public samples, source-preserving draft application, alternative selection on acceptance and mutually exclusive course bundles. `node --test tests/planning/recommendation.test.mjs`. Synthetic/public fixtures only; no external services, network or persistent writes (PGlite is in memory).

- `tests/planning/test_inventory.py`: Official college index, title/version metadata and source-discovery boundaries. `python3 -m unittest discover -s tests/planning -p 'test_*.py'`. Offline synthetic fixtures; no services or external writes.

- `tests/planning/test_public_layouts.py`: Official subject aliases, paired-year HTML, optional summer, Music/Engineering/Nursing/Knowlton/Public Health PDF columns, wrapped credits, alternatives and footer exclusion. `python3 -m unittest discover -s tests/planning -p 'test_*.py'`. Offline synthetic fixtures; no services or external writes.

- `tests/planning/directory.test.mjs`: College/program coverage, bounded paging, explicit requirement-term facets and public metadata minimization. Synthetic/public inputs only; no external network, database or writes. `node --test tests/planning/directory.test.mjs`.

- `tests/planning/import-profile.test.mjs` checks minimal report selection, explicit Official/Planned mode and program headers. Run `node --test tests/planning/import-profile.test.mjs`. Synthetic input, no network or writes.

- `tests/planning/course-catalog.test.mjs` checks identifier allowlists, shared reads, failure retries without evicting successful metadata, fixed versus variable requirement credits for the selected catalog and campus, and inherited prerequisite prefixes. Run `node --test tests/planning/course-catalog.test.mjs`. Mock transport, no network or writes.

- `tests/planning/workspace.test.mjs` checks duplicate-safe placement, protected records across sources and semester defaults. Run `node --test tests/planning/workspace.test.mjs`. Synthetic input, no network or writes.

- `tests/test_planning_samples.py` checks inspected CSE table layouts and grouped Earth Sciences choices. Run `python3 -m unittest discover -s tests -p test_planning_samples.py`. Offline, no services or writes.

- `tests/planning/automatic-import.test.mjs` checks cross-report attendance precedence, full academic titles, automatic serialization and metadata privacy. Run `node --test tests/planning/automatic-import.test.mjs`. Synthetic inputs only; no network or persistent writes.

- `tests/planning/requirement-search.test.mjs` checks exact GE attributes and bounded course-family fallback. Run `node --test tests/planning/requirement-search.test.mjs`. Offline synthetic inputs; no network or writes.

- `tests/planning/cloud.test.mjs` validates account isolation, revision conflicts, idempotent retries, deletion revisions, generic template privacy, deduplication and repeated client/server template projection using the real migration in in-memory PGlite. Run `node --test tests/planning/cloud.test.mjs`. Synthetic data only, with no network, external service or persistent writes.

- `tests/planning/reconcile.test.mjs` Concurrent plan changes, deletions, in-flight acknowledgements and identity remapping on first sync. It also checks repeated same-term recommendation containers and merges exceeding 100 courses. Run `node --test tests/planning/reconcile.test.mjs`. Synthetic inputs and mocked transports only. No external services or persistent writes.

- `tests/planning/groups.test.mjs` Credit/course quotas, linking existing planned records without moving them, protected credit and audit options, alternative groups, selected-course movement between semesters or back to the pending area, duplicate audit views and repeated imports. `node --test tests/planning/groups.test.mjs`. Synthetic inputs and mocked transports only. No external services or persistent writes.

- `tests/planning/simulation.test.mjs` Cached course details in credit/unassigned buckets, fixed sections, blocked times, session overlap, unknown dates and closed-section warnings. `node --test tests/planning/simulation.test.mjs`. Synthetic inputs and mocked transports only. No external services or persistent writes.

- `tests/planning/timetable.test.mjs` Per-meeting online/on-campus display, mixed-delivery sections, unknown locations, unscheduled meetings and weekend slots. `node --test tests/planning/timetable.test.mjs`. Synthetic inputs only. No external services or persistent writes.

- `tests/planning/requirement-catalog.test.mjs` Eligible category filtering, pagination and strict attribute matching. `node --test tests/planning/requirement-catalog.test.mjs`. Synthetic inputs and mocked transports only. No external services or persistent writes.

- `tests/planning/course-details.test.mjs` Shared course detail panels, translation, outside-dismissal protection and mobile drag handles. Planning dialogs preserve child state across responsive breakpoints. `node --test tests/planning/course-details.test.mjs`. Synthetic inputs and mocked transports only. No external services or persistent writes.

- `tests/planning/backup.test.mjs` validates portable backup restoration, stable IDs, semester campuses, section choices, simulation preferences, legacy versions, privacy allowlists and cancellation. Run `node --test tests/planning/backup.test.mjs`. In-memory fixtures only, with no external services or persistent writes.

The saved-preview entry point is covered by `tests/catalog/detail-refresh.test.mjs`. `tests/catalog/change-budgets.test.mjs` also checks rollback and smaller-batch retry after a statement timeout. The planning database integration test checks immutable catalog releases, repeat publication, complete public template round trips and rollback using in-memory PGlite and repository public fixtures. These tests run through `pnpm test` without network services or external database writes.

- `node --test tests/calendar/academic-sync.test.mjs` writes disposable fixtures to an in-memory PGlite database and mocks upstream responses to exercise rollback, repeat syncs and retries. It requires no flags, external PostgreSQL or network access.
- `node --test tests/calendar/academic-source.test.mjs` checks date ranges, ambiguous matches, refunds and enrollment conditions using local fixtures. It requires no flags or services and performs no database writes or network requests.
- `tests/calendar/sharing.test.mjs` exercises the same public and subscription URLs against an isolated database after the owner changes presentation, including event UIDs and private-calendar entries.
- `tests/calendar/ical.test.mjs` covers bounded ICS recurrence, exclusions, stable identities, all-day feeds, UTF-8 folding, holiday-aware class generation, daylight-saving offsets and stable, partitioned official calendar sources, Eastern Today/month boundaries, exclusive all-day ends and missing-source replacement capacity. Run `node --test tests/calendar/ical.test.mjs`. Synthetic fixtures only, with no external services or persistent writes.
- `tests/planning/eligibility.test.mjs` checks that a same-term planned prerequisite cannot unlock its successor and that standing restrictions remain unresolved. Run `node --test tests/planning/eligibility.test.mjs`. Offline synthetic inputs, no writes.

- `tests/calendar/security.test.mjs` checks reserved addresses, unsupported URLs, overnight event splitting and excessive old recurrence. Run `node --test tests/calendar/security.test.mjs`. Offline synthetic inputs; no network or persistent writes.
- `tests/calendar/sharing.test.mjs` checks stable subscriptions, live changes, source URL privacy, revocation, refresh leases and failure retention, live official-source references without duplicate overlays, permanent favorite links and manually renewed numeric codes. Run `node --test tests/calendar/sharing.test.mjs`. In-memory PGlite migrations and a synthetic source reader; no network or external database writes.
- `tests/development/accounts.test.mjs` checks encryption, automatic pull, three-way conflicts, stale previews, explicit production merge, retention of production-only edits across repeated merge cycles, revocation and atomic rollback. Run `node --test tests/development/accounts.test.mjs`. In-memory PGlite and a mocked production transport; never contacts or writes a real production account.
- `tests/user-data/share-selection.test.mjs` checks folder-first defaults, partial membership, overlapping-folder privacy, deduplicated item counts and restored-selection draft fingerprints. Run `node --test tests/user-data/share-selection.test.mjs`. Synthetic in-memory favorites only; no services, network or persistent writes.

## Sync, revision and integrity regressions

`node --test tests/planning/sync-selection.test.mjs tests/syllabus/diff.test.mjs tests/calendar/security.test.mjs tests/calendar/ical.test.mjs tests/planning/requirement-catalog.test.mjs` checks paused-domain resume baselines, semester chunks, feed freshness metadata, competing field edits, exact bounded syllabus diffs, Node DNS callback contracts, Canvas assignment/category round trips, and official requirement attributes. These tests use controlled in-memory inputs and do not write application data or call external services. `node scripts/user-data/audit.mjs` is an opt-in, configured-database read-only audit; see [User data](user-data.md#integrity-audit-read-only) for flags, output and failure behavior. Never run private SQL exports as test fixtures.

## Reconciliation, history and workspace controls

The default JavaScript suite includes these additional rules and real SQL checks:

| Tests                                                                   | Coverage                                                                                                                                                                                                                                                        |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth/admin-roles.test.mjs`                                       | Existing-account roles, prefix isolation, immutable audit, explicit CLI grants, origin checks and final-administrator protection in PGlite.                                                                                                                     |
| `tests/auth/admin-roles-postgres.integration.test.mjs`                  | Opt-in real PostgreSQL locks, concurrent final-admin revocation and actor-role recheck while waiting. Set `ADMIN_ROLES_DATABASE_TEST=1`; it creates and removes an isolated temporary schema, without granting roles in application namespaces.                 |
| `tests/calendar/no-class-days.test.mjs`                                 | Official no-class metadata, calendar validation and exclusive date-only holiday boundaries.                                                                                                                                                                     |
| `tests/gestures/tab-swipe.test.mjs`                                     | Registered visible tab order, gesture direction and non-swipe targets.                                                                                                                                                                                          |
| `tests/rmp/admin-auth.test.mjs`                                         | Valid sessions, verified accounts, current roles, denied machine tokens and role enforcement in the sample database.                                                                                                                                            |
| `tests/rmp/dev-ingress.test.mjs`                                        | Real HTTP socket proof, header replacement, HMAC expiry and private-network ranges.                                                                                                                                                                             |
| `tests/rmp/admin-decisions.test.mjs`                                    | Manual overlays, rejection of stale writes, audit retention, transaction rollback and schema rebuild persistence in PGlite.                                                                                                                                     |
| `tests/rmp/admin-list.test.mjs`                                         | Effective binding, decision origin and campus filters, including counts and pagination.                                                                                                                                                                         |
| `tests/rmp/admin-batch.test.mjs`                                        | Required source fingerprints, version conflicts, official targets, atomic rollback and per-group audit.                                                                                                                                                         |
| `tests/rmp/official-courses.test.mjs`                                   | Exact course/campus matching, published term scope, official teaching history and batched lookups.                                                                                                                                                              |
| `tests/rmp/library-overlay.test.mjs`                                    | Profile-only course search, manual bind/unbind/reject precedence, campus isolation and raw-review exact fallback in PGlite; `node --test tests/rmp/library-overlay.test.mjs`, without network or persistent writes.                                             |
| `tests/rmp/assistance-access.test.mjs`                                  | Run `node --test tests/rmp/assistance-access.test.mjs` with in-memory PGlite fixtures. Checks scope, read and publish permissions, candidate evidence, atomic audit, expiry, revocation, issuer-only retrieval, legacy rotation and expired credential erasure. |
| `tests/rmp/assistance.test.mjs` · `tests/rmp/assistance-queue.test.mjs` | Scoped tokens, immutable proposals, paging, partial review, replay and invalidation when live teaching evidence changes; real SQL in PGlite.                                                                                                                    |
| `tests/rmp/assistance-evidence.test.mjs`                                | Batched export, campus isolation, sampling flags, public evidence clipping and Unicode boundaries.                                                                                                                                                              |
| `tests/rmp/assistance-client.test.mjs`                                  | Explicit destinations, TLS/private-network boundaries, token privacy and rejected redirects; mocked transport.                                                                                                                                                  |
| `tests/search/advanced-query.test.mjs`                                  | Exact prerequisite, title and individual-instructor filters; decimal boundaries, combined prerequisite headings, syntax errors and no semantic fallback.                                                                                                        |
| `tests/syllabus/revisions.test.mjs`                                     | Semantic rendered diff, source/format categories, duplicate folding and incomplete historical rendering.                                                                                                                                                        |
| `tests/syllabus/revision-storage.test.mjs`                              | Real PGlite archive insertion/deduplication without rewriting existing content.                                                                                                                                                                                 |

`tests/rmp/test_numeric_reconciliation.py` checks official-subject numeric candidates, campus verification and multi-subject collisions. `tests/rmp/test_course_matching.py` checks dated quarter conversions, Fisher course renames and verified instructor evidence for student shorthand. `tests/rmp/test_reconciliation_plan.py` checks course-only diff and plan fingerprints. Run with `pnpm test:python` alongside the default suite. These tests use local fixtures. The opt-in course matching database check independently verifies review dates for accepted quarter-course equivalents in a read-only transaction.

Browser scripts use controlled API fixtures and existing local browser tooling; they do not grant production roles or modify production RMP records. Set the script's base URL and, where necessary, `PLAYWRIGHT_MODULE` and `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to your installed browser runtime.

| Browser script                             | Checks                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth/admin-users.browser.mjs`       | Desktop/mobile account search, reason validation, role mutation payloads, audit preview, final-admin errors and forbidden-state privacy.                                                                                                                                                                                                                    |
| `tests/rmp/admin.browser.mjs`              | English and Chinese at 320/390/768/1440px, combined filters, pagination, ambiguity, candidate evidence and decision editing.                                                                                                                                                                                                                                |
| `tests/rmp/admin-batch.browser.mjs`        | English and Chinese fixtures cover bulk fill, column paste, keyboard navigation, edits retained across filters, cell highlights, atomic save and conflict recovery. API requests are intercepted.                                                                                                                                                           |
| `tests/rmp/assistance.browser.mjs`         | Bilingual desktop and mobile fixtures exercise issuing, reopening, copying and revoking credentials, legacy replacement, expired deletion, offline export and partial approval.                                                                                                                                                                             |
| `tests/calendar/no-class-days.browser.mjs` | Single-day and multiday holiday spans, whole-day shading, day agenda, Eastern today marker, course-code typography and true event duration across viewport sizes and browser time zones.                                                                                                                                                                    |
| `tests/gestures/course-tabs.browser.mjs`   | Actual touch navigation to/from syllabus and visible official/RMP source counts.                                                                                                                                                                                                                                                                            |
| `tests/gestures/scroll-chain.browser.mjs`  | Native and same-origin iframe wheel/touch handoff at boundaries, including modal background containment.                                                                                                                                                                                                                                                    |
| `tests/planning/search.browser.mjs`        | Long-semester campus placement, sticky actions and natural undocking, compact decimal course searches, explicit variant selection, search breadcrumbs and advanced fields at desktop and phone sizes. The desktop flow checks the originating requirement, its credit quota, placeholder retention and separate prerequisite additions from course details. |

`tests/planning/simulation.browser.mjs` additionally observes progress before all section reads complete and verifies that a sufficiently wide event retains its exact time. It continues to cover refreshed seat states, schedule alternatives, saved groups and responsive fitting. `tests/syllabus/experience.browser.mjs` additionally checks rendered/line comparison, semantic tables, color distinction, suppression of unchanged wording and mobile focus/layout.

## Interface, account and translation modernization checks

The following additions run with `pnpm test` when named `*.test.mjs`, except explicitly gated live cases. Ordinary unit/SQL cases use synthetic data, injected transports or disposable in-memory PGlite; they do not alter production accounts, RMP mappings or glossary records. `glossary-command` creates temporary local input files. Browser scripts are standalone and use controlled application APIs.

| Script                                                | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/auth/devices.test.mjs`                         | Active sessions throughout session lifetime, owner-only revocation lookup, token exclusion and optional-location failure isolation in PGlite.                                                                                                                                                                                                                                                                             |
| `tests/auth/account-session.browser.mjs`              | Old active sessions, independent passkey/device errors, live administrator access and bounded field comparisons while preserving collection metadata.                                                                                                                                                                                                                                                                     |
| `tests/rmp/admin-draft.test.mjs`                      | Bulk target corrections, version conflicts, and bilingual ambiguity and candidate evidence descriptions.                                                                                                                                                                                                                                                                                                                  |
| `tests/rmp/assistance-sources.test.mjs`               | Job-group source scope, strict public field allowlists, complete paginated comments/course descriptions, stale sources and privacy boundaries.                                                                                                                                                                                                                                                                            |
| `tests/search/local-text.test.mjs`                    | One-time normalization, accents, reordered words, compact course codes and field extraction once per snapshot.                                                                                                                                                                                                                                                                                                            |
| `tests/search/query-builder.test.mjs`                 | Visual field edits and chip removal preserve existing keywords, exact clauses and query bounds.                                                                                                                                                                                                                                                                                                                           |
| `tests/search/query-builder.browser.mjs`              | English/Chinese primary instructor search, campus-scoped profile results, field-specific hints, unavailable suggestions, field editing, validation, chips and overflow across phone and desktop widths using controlled APIs.                                                                                                                                                                                             |
| `tests/translation/academic-glossary.test.mjs`        | Academic term disambiguation, bidirectional matching, bounded validation, prompt-data boundaries and version-sensitive gateway caches.                                                                                                                                                                                                                                                                                    |
| `tests/translation/bilibili.test.mjs`                 | Fixed official endpoint/model requests, preferred-model failover, output validation and cooldown/rate-limit handling with mock transport.                                                                                                                                                                                                                                                                                 |
| `tests/translation/bilibili-api.integration.test.mjs` | Opt-in real calls to both Bilibili models with synthetic university text; set BILIBILI_TRANSLATION_TEST=1.                                                                                                                                                                                                                                                                                                                |
| `tests/translation/bilibili.browser.mjs`              | Model choices, actual provider badges after fallback, escaped line breaks, line-limited original/bilingual/replacement previews, expansion and glossary revision refresh with mocked translations. Checks original, translation, action and provider font sizes in the course drawer at 320, 390 and 700px and on desktop. Mobile text matches course tags. Desktop prose is 16px and both translation controls use 13px. |
| `tests/translation/glossary-client.test.mjs`          | Bounded public snapshot reads, request deduplication, monotonic versions, forced refresh and retention of the last valid glossary.                                                                                                                                                                                                                                                                                        |
| `tests/translation/glossary-command.test.mjs`         | Seed/show/local-file validation and apply commands, file bounds and revision-preserving edits using injected storage.                                                                                                                                                                                                                                                                                                     |
| `tests/translation/glossary-store.test.mjs`           | Translation-domain JSONB snapshots, revision-zero seed and atomic optimistic replacements in PGlite.                                                                                                                                                                                                                                                                                                                      |
| `tests/translation/text-priority.test.mjs`            | Ready on-device translation starts without waiting for online glossary metadata; online fallback retains current terminology.                                                                                                                                                                                                                                                                                             |
| `tests/user-data/saved-search.test.mjs`               | Private local item/collection/tag indexing and refresh after collection membership changes.                                                                                                                                                                                                                                                                                                                               |
| `tests/user-data/sync-differences.test.mjs`           | Nested changed fields, false/empty/deleted values and collection member/tag differences without altering sync mutation rules.                                                                                                                                                                                                                                                                                             |

Run related unit/SQL checks or standalone browser scripts from the repository root:

```sh
node --test tests/auth/devices.test.mjs tests/user-data/sync-differences.test.mjs tests/user-data/saved-search.test.mjs
node --test tests/search/local-text.test.mjs tests/search/query-builder.test.mjs tests/rmp/admin-draft.test.mjs tests/rmp/assistance-sources.test.mjs
node --test --test-isolation=none tests/translation/*.test.mjs
USER_DATA_TEST_BASE_URL="$TEST_ORIGIN" node tests/auth/account-session.browser.mjs
SEARCH_TEST_BASE_URL="$TEST_ORIGIN" node tests/search/query-builder.browser.mjs
GUIDE_TEST_BASE_URL="$TEST_ORIGIN" node tests/translation/bilibili.browser.mjs
BILIBILI_TRANSLATION_TEST=1 node --test tests/translation/bilibili-api.integration.test.mjs
```

Set `TEST_ORIGIN` to the running test application; browser scripts need Playwright and optionally `PLAYWRIGHT_MODULE`/`PLAYWRIGHT_CHROMIUM_EXECUTABLE`. The account browser script accepts `USER_DATA_SCREENSHOT_DIR`. Query-builder and Bilibili scripts save local visual evidence. Their mocked translation requests do not call live models. The Bilibili integration opt-in above does make external requests and sends only synthetic academic text; skips are unexecuted checks.

The existing `tests/rmp/admin-auth.test.mjs` now covers full valid-session authorization, verified accounts, current roles and rejection of machine tokens. `tests/rmp/library-overlay.test.mjs` continues to check matching/manual-overlay semantics against real PGlite SQL after the set-based query rewrite. `tests/rmp/admin-batch.browser.mjs` also checks corrected bulk target errors; `tests/rmp/assistance.browser.mjs` checks copied research instructions and source-manifest disclosure. `tests/user-data/sync.browser.mjs` retains sync and collection transaction coverage. These are verification scopes, not a claim that the current release passed every script.

Catalog experience checks cover task headings, compact footer build details and current navigation groups. Debug authorization is mocked, including wrong-key rejection; this fixture does not unlock real maintenance endpoints. Calendar checks use the shared dialog-title scale and preserve complete course codes and glyph bounds in constrained chart cells. Syllabus checks read the canonical saved workspace, await durable acknowledgements and poll sandboxed frame state from the parent test process while exercising real wheel and touch input.

Translation onboarding uses the exact guest-session/access responses and real touch taps on mobile model submenus. It verifies both Bilibili choices and Auto persist without prematurely completing the guide, alongside scrolling, retry and explicit-completion checks. It changes only isolated browser preferences and mocks translation requests.

`node --test tests/layout/classnames.test.mjs` checks that semantic type roles survive foreground-color merging, size overrides and responsive variants. It needs Node.js and installed dependencies, with no database or external requests.

`node tests/catalog/responsive-layout.browser.mjs` checks English/Chinese filter availability at 800/801/1023/1024px boundaries, filter label/count separation, long course titles, normal/syllabus detail widths and a short landscape viewport. The 540/541/600/639/640px cases check the course summary across its layout transition. At 320, 390 and 1440px it also checks the campus label and icon and confirms the seat-watch switch stays in position when the refresh interval appears. The fixtures separate SSLE responses from RMP quality, difficulty and total reviews. Keyboard checks cover inline schedule and word-cloud expansion, detail tabs and focus restoration. The 390px and 1440px cases check translated text in both display modes and distinguish partially loaded sections, asynchronous delivery and an unposted time. Mobile checks also verify the full-width transparent drawer handle, title alignment and native CDP touch-drag dismissal. Set `SEARCH_TEST_BASE_URL` to a running test application; Playwright and optional `PLAYWRIGHT_MODULE`/`PLAYWRIGHT_CHROMIUM_EXECUTABLE` are required. `SEARCH_QA_DIR` chooses local screenshots/reports; optional `RESPONSIVE_TEST_WIDTH` selects a width. API responses are mocked and only isolated browser state and local artifacts change. It does not write production records.

### Search database tools

| Script                         | How to run and effects                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/search/audit.mjs`     | `node --env-file-if-exists=.env.local scripts/search/audit.mjs REPORT_FILE`; needs existing database data, uses a read-only transaction and EXPLAIN ANALYZE, writes only a local report.    |
| `scripts/search/benchmark.mjs` | `node --env-file-if-exists=.env.local scripts/search/benchmark.mjs`; optional baseline module and report-file arguments, read-only database comparisons and local report output.            |
| `scripts/search/migrate.mjs`   | `node --env-file-if-exists=.env.local scripts/search/migrate.mjs --after-query-release`; writes additive CONCURRENTLY indexes and can create pg_trgm. Deploy the new set-based query first. |

These tools require `DATABASE_URL`; none calls an external AI service. The first two can consume real database resources even though their transactions are read-only. Migration is an operator action and is not part of `pnpm test`. Read [search operations](search-operations.md) for safe deployment order, partial-index handling and dated local benchmarks. Measurements and equal sample hit counts do not guarantee production latency or complete semantic equivalence.

## Route comparison and transfer drafts

Run `GUIDE_TEST_BASE_URL=http://localhost:3436 node tests/catalog/exact-preview.browser.mjs` to verify a visible, exact course search fills a partial roster and retains the subset for filtered searches. Playwright intercepts the course and section data locally. `tests/search/query-builder.browser.mjs` checks the keyword field with the five advanced inputs. `tests/catalog/filters.browser.mjs` checks the inline category panel from 768px and the Sheet below that width. Set `SEARCH_QA_DIR` to choose where search screenshots are written.

Set `REVIEW_MATRIX_IMAGES=1` with `capture.mjs ... matrix` to also save an image and hash for every matrix case. Use the same flag on both revisions for full viewport comparisons.

Run `USER_DATA_TEST_BASE_URL=http://localhost:3436 USER_DATA_SCREENSHOT_DIR=.cache/transfer-draft node tests/user-data/transfer-draft.browser.mjs` to check dismissal of pristine, reverted and edited transfer drafts at 390 and 1440 pixels. The test also opens Transfer from Saved → Export, checks that the expiration menu appears above the nested dialog and selects an option by pointer. It intercepts APIs, seeds temporary favorites, writes screenshots locally and needs a local server and Playwright Chromium.

`tests/test_ui_review_package.py` checks that evidence archives preserve a selected root `index.html` and its checksum after extraction. A selection containing only a nested index gets a generated landing page that links to it. File links must resolve inside the evidence root, and each screenshot referenced in a manifest must be selected for the archive. Run `python3 -m unittest discover -s tests -p test_ui_review_package.py` with Python 3.11 or later. It creates temporary local files and runs offline.

Run `CALENDAR_TEST_BASE_URL=http://localhost:3436 CALENDAR_SCREENSHOT_DIR=.cache/calendar-review node tests/calendar/agenda-and-sharing.browser.mjs` to exercise planning semester focus, long agenda titles and locations, the settings heading while the last personal calendar closes after deletion, the subsequent create dialog, shared-calendar selection, missing and expired links, and empty events at 390 pixels in both languages. The script requires a loopback server and Playwright Chromium, intercepts browser APIs, seeds synthetic browser storage and writes local screenshots.

`NAV_TEST_BASE_URL=http://localhost:3436 node tests/layout/browser-zoom.browser.mjs` measures native 200% browser zoom through an isolated Chromium extension and disposable profile. Set `PLAYWRIGHT_MODULE` and `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to Playwright and a full Chromium executable. The test uses local fixtures, checks the rendered UI and does not write application data.

`NAV_TEST_BASE_URL=http://localhost:3436 NAV_TEST_OUTPUT=.cache/component-contracts node tests/layout/component-contracts.browser.mjs` measures navigation wrapping at 1024 pixels in both languages, the filter Sheet close target, reference contents at 360 pixels and account subheading hierarchy. It uses loopback fixtures and Chromium, reads rendered geometry and writes local evidence.

Run `BASE_URL=http://localhost:3438 EVALUATION_TABS_OUTPUT=.cache/evaluation-tabs node tests/catalog/evaluation-tabs.browser.mjs` to verify that the three course navigation tabs center as a group and the bilingual source choices fit above their panels. It uses isolated fixtures at 320, 390, 600, 768, 1024 and 1440 CSS pixels and checks keyboard switching and horizontal alignment with the other detail tabs.

Run `node --test tests/ui-review/public-ratings.test.mjs` to check the local rating reader’s request boundaries. With an isolated local database configured, `node tests/ui-review/dev-public-ratings.mjs 3436` starts a development preview that can read public ratings. The RMP course and course-lead browser scripts can use this preview for checks against published course records.

Run `tests/catalog/section-details-layout.browser.mjs`, `tests/layout/workspace-controls.browser.mjs` and `tests/user-data/receiver-filters.browser.mjs` using Node and local Chromium. They use intercepted fixtures to exercise multi-meeting sections and seats, keyboard selection, account access and receiver filter bounds. The receiver test also reloads shared course details, moves back and forward, and checks exact item identity, unavailable items and expired shares. The review server accepts `node tests/ui-review/dev-public-ratings.mjs 3443 --built --public-catalog` for an optimized local build with anonymous public catalog and evaluation reads. Dashboard and account writes use the configured local database. It also verifies the fixed drawer shell, date groups, and mobile folder selection with 24 local folders. The section layout test measures the gap between each instructor and their scores and checks the alignment and width of both filter groups. The syllabus experience test measures the spacing after the schedule note and between week labels, including a two-digit week range.

### Course preview, navigation and workspace sync

Run `node --test tests/catalog/section-availability.test.mjs tests/catalog/course-roster.test.mjs` for persistent preview caches, expiry and forced detail refreshes. With an isolated local app, run `node tests/catalog/seat-cache.browser.mjs` using `GUIDE_TEST_BASE_URL`. Run `node tests/catalog/course-roster-cache.browser.mjs` against the same fixture origin for persistent full meeting rosters. The seat test counts official-seat fixture requests across a reload, entry into details and cache expiry.

Run `node tests/layout/navigation.browser.mjs` with `NAV_TEST_BASE_URL` to check keyboard focus and reading position after closing the sticky navigation. Run `node tests/user-data/workspace-sync.browser.mjs` with `USER_DATA_TEST_BASE_URL` to compare device/cloud field values and resolve conflicts from saved items, planning and calendar. Use `USER_DATA_SCREENSHOT_DIR` for private test evidence. The desktop and phone fixtures verify that an existing check-time-only conflict clears while sync is paused and retains the device’s check time. Divergent course and class numbers still appear in red conflict review. The sync model tests exercise offline checks and in-flight edits. The opt-in PostgreSQL sync integration test sends legacy timestamp-only writes and verifies the cloud version and retry receipts.

### Category, update notice and share controls

- `BASE_URL=http://127.0.0.1:3436 node tests/layout/category-navigation.browser.mjs` checks paired filters, single-row category navigation, long history titles and focus restoration in both languages at 320, 390, 768 and 1440 pixels. Set `LAYOUT_TEST_OUTPUT` to select the screenshot directory.
- `GUIDE_TEST_BASE_URL=http://127.0.0.1:3436 node tests/layout/update-notice.browser.mjs` checks pointer and keyboard activation above a course dialog and inside the normal page.
- `USER_DATA_TEST_BASE_URL=http://127.0.0.1:3436 node tests/user-data/share-link-actions.browser.mjs` exercises link visibility, copy feedback centered at the top of the viewport, one automatic copy, clipboard failure, manual retry and mobile native sharing. The notice and sharing scripts accept `SHELL_TEST_OUTPUT`. All three use local browser fixtures.

The planning workspace browser fixture checks report selection, keyboard tree navigation, status filters, and course-to-requirement assignment using synthetic records. The calendar sharing browser suite checks the top presentation controls and the Google subscription workflow. The translation browser suite checks provider icons in all six model options and the selected trigger.

The bilingual RMP course-panel browser fixtures also cover a course with zero reviews, verified instructors’ all-course ratings, original course labels, on-demand comment previews and an unlinked namesake. The people-cache regression exercises recent department appointments. Historical directory sources retain their observation dates separately.

Run `node tests/people/evidence.browser.mjs` to check current appointments, archived rosters, empty records and retry. Set `PEOPLE_TEST_BASE_URL` for the test site and `PEOPLE_TEST_OUTPUT` to save screenshots. Fixtures are the default. Set `PEOPLE_EVIDENCE_LIVE=1` to read actual records through an instance configured with a read-only database connection.

`node --test tests/rmp/course-conversion-query.test.mjs` exercises the public historical course lookup with exact, approximate, ambiguous and incomplete queries. It reads local reference data and fixtures without a database or network access.

Run `node --test tests/catalog/course-conversion-download.test.mjs` to verify uncompressed and gzip downloads, the manifest, HEAD, cache validation and archive errors using an in-memory fixture. No network or database access.

Run `node --test tests/catalog/course-conversion-archive.test.mjs` for immutable editions, checksums, repeat import, an exact backup and restore in PGlite. This uses only local temporary files. Set `CONVERSION_GUIDE_TEST_DIR` to an exported edition directory when running the query suite to check the full guide.

### Real course drawer screenshots

Run against an instance connected to real catalog, official evaluations and syllabus data. An isolated anonymous browser visits all three tabs for spring 2027 Mansfield BUSOBA 2320 at 320, 390, 768 and 1024 pixels. It checks distinct meetings, the official aggregate, the published document, overflow and the close route, then saves screenshots and a manifest outside the checkout. Supply Chromium and Playwright via `PLAYWRIGHT_MODULE` and `PLAYWRIGHT_CHROMIUM_EXECUTABLE` if needed. Course reads use the service’s usual caching behavior. At 390px it also verifies independent scrolling and the week 2 and 3 label for CSE 2231 section 5177.

```sh
BASE_URL=http://localhost:3000 WORKSPACE_SCREENSHOT_DIR=/tmp/workspace-captures node tests/catalog/course-workspace-live.browser.mjs
```

## Full source collection

Run `SYLLABUS_DATABASE_TEST=1 node --test tests/syllabus/refresh-cache.integration.test.mjs` to verify two fresh sweeps, individual document timeouts and recovery from a missing term index. Run `CATALOG_DATABASE_TEST=1 node --test tests/catalog/sync-cli.integration.test.mjs` for catalog coverage and publication. Both use disposable schemas on `DATABASE_URL` and simulated upstream responses. Run `python3 -m unittest discover -s tests/rmp` for profile failure isolation. Setting `RMP_COLLECTOR_TEST_DSN` also creates and drops isolated databases for cursor recovery and zero-rating profiles. The two-source calendar failure check uses simulated HTTP in `node --test tests/calendar/academic-sync.test.mjs`.

## SSLE dates and notices

Offline cases cover a future spring roster before calendar publication, bounded catalog rereads and one fresh syllabus sweep on pagination changes. Run `node --test tests/calendar/ssle-roster-*.test.mjs tests/catalog/{pagination-repair,workflow}.test.mjs tests/syllabus/revision-storage.test.mjs` with installed dependencies. PGlite fixtures are isolated. External PostgreSQL cases require an explicit test database.

Run `python3 -m unittest discover -s tests/evaluations -p 'test_*.py'` after installing `scripts/evaluations/requirements.txt`. [Collector fixtures](../tests/evaluations/test_sync_ssle.py) check Blue term filtering, zero results, first detection, incomplete or duplicate pages and sanitized failures using temporary files without network or database access. `node --test tests/calendar/ssle.test.mjs` covers Eastern midnight, sync gating and publication expiry. With local synthetic data, `node tests/calendar/ssle-banner.browser.mjs http://127.0.0.1:3000` uses Playwright and mocked calendar responses to check both languages, widths, keyboard dismissal and reduced motion. Optional screenshots use `SSLE_OUTPUT`.

Run `node --test tests/calendar/ssle*.test.mjs` for offline source fixtures, time-zone and notice boundaries, and an in-memory PostgreSQL test of source isolation and term rollover. The date parser fixtures are in `tests/calendar/ssle-source.test.mjs`. Overlapping session tests cover staggered openings, shared deadlines and banner dismissal across phase changes. Calendar storage and display boundaries are in `tests/calendar/ssle.test.mjs`. The evaluation tabs browser suite in `tests/catalog/evaluation-tabs.browser.mjs` also checks bilingual course-specific notices, report-day boundaries and source switching with fixture dates. Course ribbon cases also cover conflicting session deadlines, campus and decimal course numbers.

With the local app running, `node tests/catalog/evaluation-tabs.browser.mjs` also checks the home ribbon, shared calendar request, co-instructor grouping, roster search, directory width and iCalendar download using synthetic responses in both languages. Set `EVALUATION_TABS_OUTPUT` to a temporary screenshot directory. It uses the Playwright setup above without external service calls or database writes.

With a local app serving a populated planning archive and published course catalog, run `node tests/calendar/ssle-directory.browser.mjs` to compare live roster, class and course counts and exercise the schedule, whole-row and keyboard disclosure, search, paging and calendar export. It reads the configured database through local APIs. Chromium writes screenshots to `SSLE_OUTPUT` (default: the system temporary directory under `ssle-directory`) and uses isolated browser storage. Set `SSLE_PREVIEW_CHECK=1` against a development server with an overlapping survey season, published report date and matched open courses to open the sitewide DEV panel on the directory and search pages, simulate a ratings update, select an Eastern date, and restore live time. For staggered openings it checks the countdown names the upcoming session on mobile and desktop. The check covers staggered and simultaneous openings when the term has overlapping Full Term and 7-week Session 2 windows. At 320 and 390 pixels it compares banner text with the site header subtitle and checks countdown size and action spacing. At 320, 390 and 1024 pixels it checks that the report flag meets the upper-right corner and clears the course code, title and buttons. No database writes or official survey submissions occur.

The roster source and archive suites in `tests/calendar/ssle-roster-source.test.mjs` / `tests/calendar/ssle-roster-archive.test.mjs` run with the command above. Registrar form fixtures and in-memory PostgreSQL cover empty partitions, multiple instructors, same-day revisions, historical terms, transaction rollback and repeated writes.

Set `SSLE_ROSTER_TEST_DATABASE_URL` to a disposable PostgreSQL database to exercise two real connections during first publication. This optional test creates and drops an isolated schema.

## Study plan regression cases

Run `node --test tests/planning/waho-infosys-regression.test.mjs tests/planning/study-sample.test.mjs` on Node 24. Six CASE tests preserve timing and prerequisite contracts. Four SNAPSHOT tests record the compatibility limits of the original search review, forecast and visit policy. The seven-term synthetic projection checks separate counts, redaction and credit totals. The solver receives only the input, including variants without future pins. These tests use no network or database and write only test output.

Run `node --test tests/planning/study-assessment.test.mjs tests/planning/study-credit-ledger.test.mjs tests/planning/study-export-v2.test.mjs` for bounded witnesses, separate credit totals and the public document boundary. The offline tests use synthetic inputs and do not write to a database. For the bilingual review flow run `node tests/planning/study-risk.browser.mjs` with Chromium, Playwright, `PLANNING_TEST_BASE_URL` set to an isolated DEV server and `PLANNING_TEST_OUTPUT` set to a fresh external directory. Keep the browser storage and screenshots separate from live accounts.

Run `node --test tests/planning/study-candidate.test.mjs` on Node 24. Synthetic inputs run locally without network or database access. Results go to the terminal.

Run `node --test tests/planning/study-replay.test.mjs` to compare capped electives before and after applying an isolated synthetic plan. It runs without a database or network and logs to the terminal.

Run `node --test tests/planning/rule-resolution.test.mjs tests/planning/visit-policy.test.mjs` on Node 24. Synthetic inputs run locally without network or database access. Results go to the terminal.

Run `node --test tests/planning/reference-grade-projection.test.mjs` on Node 24 to check how minimum grades survive catalog projection, scheduling and validation before saving. The test uses synthetic rows in memory, makes no network or database calls and prints results to the terminal.

Run `node --test tests/planning/study-concurrency.test.mjs tests/planning/study-risk-graph.test.mjs` on Node 24. Synthetic inputs run locally without network or database access. Results go to the terminal.

Run `node --test tests/planning/study-history.test.mjs tests/planning/reference-history.test.mjs` on Node 24. Synthetic inputs run locally without network or database access. Results go to the terminal.

Run `node --test tests/planning/reference-history.pg18.mjs` from the repository root on Node 24 as a non-root user. The test creates an isolated PostgreSQL 18 cluster with synthetic records and removes it at exit. It does not use an application database. To compare seasons offline, run `node scripts/planning/history-backtest.mjs /path/to/public-observations.json` with a JSON array of dated public records including campus, career, program, code, courseId, offering, term, publishedAt, state and critical. It prints per-fold counts, including missing truth and abstentions, to standard output. The first publication of each held-out term is the cut-off. These checks make no enrollment promises.

Run `node --test tests/planning/study-portfolio.test.mjs tests/planning/study-diff.test.mjs` on Node 24. Synthetic inputs run locally without network or database access. Results go to the terminal.

Run `node --test tests/planning/study-source-url.test.mjs tests/planning/study-pdf-preview.test.mjs tests/planning/study-export-privacy.test.mjs tests/planning/study-pdf.test.mjs` on Node 24. Synthetic inputs run locally without network or database access. Results go to the terminal.

With Node 24 and Chromium, run `node tests/planning/study-pdf.browser.mjs` against an isolated DEV sandbox. Set BASE_URL and PLANNING_TEST_BASE_URL to its loopback URL and PLANNING_TEST_OUTPUT to a new external directory. Use the separate release02 development database for `node tests/planning/study-recovery.browser.mjs`. These flows use temporary browser storage and local downloads, with no production writes. The offline export tests above verify strict schemas, allowlisted links, data minimization, PDF text, typography and preview cancellation using local fonts and PDF.js.

Run `node --test tests/planning/study-section-bridge.test.mjs tests/planning/study-workdays.test.mjs tests/planning/study-witness.test.mjs tests/planning/study-rating.test.mjs` on Node 24. Synthetic inputs run locally without network or database access. Results go to the terminal.

For class identity, races, weekday constraints and recovery, run `node tests/planning/study-sections.browser.mjs` with the local synthetic Playwright environment above. Set `PLANNING_SECTIONS_REFERENCE=release02` for an isolated release02 sandbox. The app uses its disposable local database. The test supplies simulated meetings and seats. Screenshots and summaries go to `PLANNING_TEST_OUTPUT`.

Run `node --test tests/planning/study-replay.test.mjs` for the initial and residual search passes. The local fixtures cover insufficient capacity, locked and tentative courses, forged branch identities, the common node budget and a serialized round trip. No database is used. Results go to the terminal.

### Local explanation and rollback checks

Run `node --test tests/planning/study-explanation.test.mjs tests/planning/study-boundaries.test.mjs tests/planning/study-features.test.mjs` on Node 24 to check evidence, small exhaustive assignment sets and independent switches. These print to the terminal without a database. For clipboard denial and keyboard recovery run `node tests/planning/study-explanation.browser.mjs` with the synthetic development database and Playwright setup above. The browser writes only to the sandbox, temporary browser profile and `PLANNING_TEST_OUTPUT`. Use `PLANNING_TEST_BASE_URL` for the loopback address.

For the rollback rehearsal, start a separate no-dump sandbox with `NEXT_PUBLIC_WAHO_STUDY_DISABLED=portfolio,historyEvidence,visitScenarios,nativeStudyPdf,assessmentV2,candidateValidation,explanation,sections` in the server environment. Run `node tests/planning/study-rollback.browser.mjs` against this instance. It verifies disabled writes, absence of history reads and the actual bytes of both JSON downloads against their previews. Restart without this variable to restore normal behavior.
