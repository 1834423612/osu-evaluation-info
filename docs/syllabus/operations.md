# Simple Syllabus: protocol, matching and operations

English · [简体中文](../zh-CN/syllabus/operations.md)

See [catalog and syllabus retention](../catalog/lifecycle.md) for term heads, current removals and recovery. Migration 5 adds separate document-refresh checkpoints; migration 4 adds complete index heads and term-discovery evidence; rechecking an old document does not replace a newer retained version.

Course cards and details expose section-level syllabi, teacher/section choices, textbooks, assessment and schedules. The reader supports official layout, semantic reading, search, outline, progress, zoom and supported fullscreen. Course lists do not prefetch every document or load PDF libraries.

## Verified protocol

Anonymous checks on 2026-11-10 established that PNGs are thumbnails and published HTML components are document content. Protocol samples did not import accounts, cookies, authentication or reading statistics.

| Endpoint                                       | Purpose                                                                                                                                                     |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api2/app-state?locale=en-US`                 | `items[0].state.terms`: term UUIDs, labels, status, publication and dates; only term fields are extracted                                                   |
| `/api2/doc-library-search?term_ids[]=UUID&page=0` | Zero-based pagination checked against total/returned/page/page_size; records include code/entity/term/title/visibility; supports subject_name/course_number |
| `/api2/doc-full-page-get?code=CODE`            | Published document, term, snapshot, modification and ordered public components                                                                              |
| `/api2/doc-png/CODE/...`                       | Thumbnail, never body content                                                                                                                               |
| `/api2/doc-version-check?...`                  | Sample versioning flags cannot prove content unchanged; not an archive-skip signal                                                                          |

Accept only published, nonworking documents and public English components from the published snapshot. Reject unknown envelopes, invalid IDs, repeated/drifting pages, cross-term results and oversized responses. Preserve nondigit section identifiers. Term UUIDs and availability come from discovery, never fixed current-term assumptions. On December 4, 2026 the official library selected a single term with the array parameter `term_ids[]`. The singular `term_id` returned Autumn 2026 records for a Spring 2027 request. For Spring 2027, the corrected filter returned zero entries for STAT 1350.01 and a published syllabus for AEDECON 3680.

## Retrieval and failure states

The browser tries the fixed official origin anonymously with `credentials: omit`. On CORS/network/official failure, `/api/syllabus` tries the same source anonymously before database backup. Responses distinguish `official-direct`, `official-relay` and `backup` with retrieval/backup times.

The observed JSON service lacked CORS. A public browser User-Agent resolved a Node-default CDN 403 without credentials or version headers. HTML 403 is service/CDN failure; JSON 401/403 is access restriction. Failures do not mean no syllabus exists. The official HTML shell has no document body; no server browser process is used.

The relay accepts fixed resources and validated IDs, never arbitrary URLs or visitor authorization. It bounds time, bytes, concurrency and queue size, with short successful-response caches. If protocol or access changes, retain source links and backups while updating the adapter.

## Rendering and PDF

`officialHtml` retains sanitized source DOM, layout classes, images, table widths and permitted inline styles. The isolated iframe uses `public/syllabus/official.css`; scripts and forms are blocked. Its constrained scroll region keeps tools, outline and progress available. Mobile outlines start collapsed and close after a jump.

BUX fonts use the [official webfont CDN](https://bux.osu.edu/typography/fonts/): `https://assets.bux.osu.edu/bux-webfonts2/`. On 2026-11-13 it returned `Access-Control-Allow-Origin: *`; the older S3 host did not. CSS, iframe CSP, PDF font URLs and the asset allowlist use the same CDN. Font declarations retain the checked syllabus weights and styles. The source-layout Latin fonts use that CDN; translated CJK text uses the local face described below.

Semantic reading and `extractSyllabusSections`, `extractSyllabusHighlights`, `extractSyllabusSchedule` support other views. Week paragraphs, ranges, tables, dates, line breaks and reading lists preserve order, repeated/overlapping weeks and full source text. Unknown structures remain source content. Extraction never invents difficulty, workload or missing assessment weights.

PDF code, pdfmake and WOFF2 decoding load on download. Export runs entirely in the browser against an independent 816px official layout, unaffected by current filters, zoom or reading mode. Computed fonts, weight, colors, line/paragraph spacing, padding and flex columns are retained. WOFF2 is decoded to SFNT and subset-embedded; images are converted to PNG while text stays selectable.

US Letter is 612 × 792 pt. The 816px preview's 48px margins map to 36pt, with a 720px/540pt content width. Adjacent margins collapse; links decorate visible text only. Table captions are handled separately. Footer source links and page numbers remain. Uploaded attachments stay available through OSU rather than being presented as merged PDF content.

Download PDF creates a browser-local file with a standard Blob download and retains a manual save link. The adjacent Save as action uses `showSaveFilePicker` where supported, within the click event. Its success requires writing and closing; cancellation stops that export. Explicit `SecurityError`/`NotAllowedError` can show a save-window warning and fall back to downloading. Ordinary downloads cannot reveal whether a browser displayed a dialog, so timers, blur and visibility are not used to guess.

Images/fonts first use anonymous browser reads. `/api/syllabus/assets` relays only known public account-image UUID paths and BUX font paths, rejecting other URLs, credentials, redirects and bad signatures. It bounds concurrency, queue, time and bytes and never receives user documents or builds PDFs. Unreadable images fail export explicitly. External assets remain source-dependent; database retention does not archive their binary files.

## Database and matching

```sh
pnpm syllabus:migrate
pnpm syllabus:discover
pnpm syllabus:sync
```

Use `DATABASE_URL` from the environment or `.env.local`. Migrations are explicit; scheduled sync performs no DDL or changes to evaluation tables. Migration 3 permanently protects document/index history; later discovery observations and head selection are described in the lifecycle guide. Previously deleted history cannot be recovered by installing protection.

| Object                         | Purpose                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| `osu_syllabus.terms`           | Term UUID, OSU code, label and publication metadata                                        |
| `sync_runs`, `sync_partitions` | Term sets, checkpoints, index publication and source unavailability                        |
| `entry_observations`           | Page staging, deduplication and document checkpoints                                       |
| `entries`                      | Persistent raw section identity and term/course/class keys                                 |
| `document_versions`            | Code, published snapshot and SHA-256 versions; identical content only refreshes check time |
| `document_checks`              | Last conclusive network check, index metadata and refresh status                           |
| `catalog_links`                | Links to published catalog identity, offering, campus and match method                     |

Matching requires term, subject, full course number and actual class number. Decimal/Honors suffixes stay distinct. An imported alias such as `s_10356` is accepted only with independent same-term/course section evidence; raw identifiers remain unchanged. Title similarity is insufficient.

If syllabus is installed before the versioned catalog, rerun `syllabus:migrate` to create `catalog_links`. No cross-schema cascade can delete syllabi when course snapshots change.

```sql
SELECT match_method,count(*) FROM osu_syllabus.catalog_links GROUP BY match_method;
SELECT status,started_at,completed_at,error FROM osu_syllabus.sync_runs ORDER BY started_at DESC LIMIT 5;
SELECT document_status,count(*) FROM osu_syllabus.entry_observations WHERE run_id=$1 GROUP BY document_status;
```

## Schedule and recovery

See [scheduled source synchronization](../catalog/scheduled-sync.md) for the 25-minute work budget, rotating freshness intervals and migration 5. Document progress survives a fresh index run; cache reuse does not advance the last network-check time.

`.github/workflows/osu-syllabus-sync.yml` targets 03:43 America/New_York daily, using the `DATABASE_URL` Actions secret. Migrate before enabling the schedule. Requests are serial and anonymous, spaced by 350 ms, with bounded retry/backoff for 429/recoverable 5xx. Pages and checkpoints commit together. Index publication follows full term count verification; an advisory lock prevents overlap. Five consecutive document failures stop the run without losing history or resume state.

Historical terms remain retained. Explicit source removal/restriction skips invalid old work and continues other terms. Repeated pages or count drift reject publication; a failed generation is rescanned. Unknown structures require adapter inspection and sometimes an explicit new run.

```sh
pnpm syllabus:sync --index-only
pnpm syllabus:sync --max-documents 20
pnpm syllabus:sync --new-run
```

`partial` does not mean all documents are archived. `missing` includes unreadable empty shells and removed/unpublished records; `uploaded` requires the official attachment. Index totals alone do not establish body coverage. The first 2026-11-10 index had 8,972 entries, with 8,420 numeric links and 66 verified imported aliases; these are historical observations.

## Choices, updates and scroll gestures

Default selection checks documents in source order and skips unpublished, failed and empty entries. At most two document checks run per course. An earlier slow result cannot cause a default-selection race; manual choices remain selected. Unavailable entries stay below readable choices. Staff/score filters keep nonmatches below, never invent zero scores or mix instruments. Official modification times use the browser timezone with a zone label.

Saved syllabi open directly, retain course/section destinations and check for newer official versions. Opening does not acknowledge an update: clearing the notification is explicit, so an accidental open does not discard it.

Speed never implies outer-panel browsing. One shared controller covers trends, RMP comments and syllabi. A wheel burst/swipe initially belongs to its scroller; no single event applies its leftover to both. At an edge, pausing/restarting or sustained wheel pressure (two events, at least 60 ms and 80px accumulated) can hand off to the panel. A new swipe from the edge can move the panel; reversing an already handed-off touch can read inward again. Short nonoverflowing regions do not trap scrolling. Iframe handoff uses screen coordinates. Fullscreen stays local; choice lists retain their own native scrolling.

## Validation

```sh
pnpm test
SYLLABUS_DATABASE_TEST=1 node --env-file-if-exists=.env.local --test tests/syllabus/*.test.mjs
node tests/syllabus/experience.browser.mjs
node tests/syllabus/source-layout.browser.mjs
node tests/syllabus/fonts.browser.mjs
node --env-file=.env.local scripts/syllabus/audit-schedules.mjs .cache/syllabus-schedule-audit.json
```

Database checks use temporary schemas, not cleared business tables. Browser checks cover responsive source/semantic reading, nested help drawers, PDF download, touch/wheel gestures, saved notifications and Dev Tools focus. Native save-dialog branches have unit coverage; do not infer full native-dialog automation from download tests.

Browser settings: `PLAYWRIGHT_MODULE`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, `SYLLABUS_TEST_BASE_URL`, `SYLLABUS_TEST_OUTPUT`. `SYLLABUS_DOCUMENT_FILE` supplies a saved official response for real-layout checks. The font check can accept a pre-rendered `FONT_TEST_DOCUMENT_FILE` when the browser runner cannot resolve Linux package symlinks.

The read-only structure audit visits all retained versions in batches of 100. Its 2026-11-13 run covered 9,578 versions: 8,285 structured and 1,293 source fallbacks, including independent study, internships and flexible schedules. It never fetches, remaps or deletes data.

The audit reads one repeatable database snapshot with a read-only cursor. The JSON report lists every version, its schedule component fingerprints, extraction outcome, source-form counts and representative labels. Latest means the newest archived version of each syllabus code. Historical versions are older revisions of that code. A structured schedule has at least one timeline item. Source-only outcomes distinguish blank sections, placeholders, links, flexible schedules, unresolved markers and unclassified text.

On 2026-12-06 the archive contained 25,058 versions across 8,415 codes. One latest version had no schedule section. Of the 25,057 schedule sections, 22,790 yielded timeline entries and 2,267 retained their original presentation, including 192 blank sections. English and Chinese labels preserve explicitly listed weeks, ranges and combinations such as `Weeks 8–13 and 15`. Dates, subweek identifiers and open-ended labels retain their source meaning. Run `node --test tests/syllabus/insights.test.mjs` for local parser checks without a database, network access or writes.

## Full-document translation

The syllabus toolbar shares the existing translation client. It offers automatic, browser, kjch service and Google routing, Chinese/English targets, and replace/bilingual output. Bilingual appends translated text to source paragraphs; replacement retains source links, images and tables. Two workers translate bounded Unicode-safe chunks with progress and reusable results. Failed/cancelled runs do not publish partial documents. The limit is 600 text blocks / 350,000 source characters. This does not OCR scanned uploads or translate attachments that the official API does not expose as readable content.

Preview and PDF receive the same translated document, with a translated-mode filename and machine-translation warning. **Show original** restores the source. Translation may reflow lines/pages and is not a guarantee of academic accuracy. Source snapshots and saved update acknowledgments are unchanged. Closing or navigating during translation/PDF generation invokes the shared unfinished-work guard.

Translated CJK text uses a local regular Noto Sans SC WOFF2, loaded only when needed; retain `public/fonts/OFL-NotoSansSC.txt`. The original Latin BUX fonts still use the official CDN. The asset is built from the [upstream OFL variable font](https://github.com/google/fonts/tree/main/ofl/notosanssc). To rebuild, install Python `fonttools[woff]` and `brotli` in an isolated environment, obtain the upstream TTF, and run:

```sh
python scripts/syllabus/build-cjk-font.py NotoSansSC.ttf
node --test tests/syllabus/translation.test.mjs tests/syllabus/cjk-font.test.mjs
```

The build script makes no network requests and writes only `public/fonts/noto-sans-sc-regular.woff2`. These tests use local assets and injected translation, without provider requests or application-data writes.

Verification on 2026-11-15: a published Autumn 2026 BUSFIN syllabus completed both translation modes through the Google route. Standard downloads produced a five-page bilingual PDF and a four-page replacement PDF; all pages were rendered for inspection. Both used Letter pages, retained selectable Chinese text and source links, and displayed the complete Chinese title. Native Save as remains covered by unit tests rather than a completed native-dialog browser test.

## Historical references and optional translation

When no current section has a readable syllabus, `resource=references` offers up to twelve readable archived syllabi for the exact course and campus from earlier terms. Published catalog generations establish section identity; matching official instructor email addresses take precedence, then the latest term. Equal names alone do not establish a teacher match. A focused current class restricts the teacher comparison. Missing archives remain empty; another course, campus or future term is never substituted. Reading a reference stays in the current panel and labels the historical term. It does not change the selected search term.

Full-document translation controls start collapsed and retain their progress/output while collapsed. Each assessment, materials and schedule quick-reference tab also has an independent bilingual translation action using the shared provider preference and bounded paragraph translator. Original links and tables remain available; restoring the structured original is explicit. These quick-reference translations do not change the main reader or PDF output.

## Revision comparison

The syllabus reader offers **Revision history**. `GET /api/syllabus/revisions?code=...` lists up to 30 distinct archived content hashes; adding `before` and `after` hashes returns a line diff for those exact versions of that same syllabus. Data comes from `osu_syllabus.document_versions`; no additional table or live-source request is needed. Comparisons remove HTML formatting and active content, show added/removed line numbers, and can include the full text. A bounded matrix falls back to an exact replacement block for very large changes. Fewer than two archives is an explicit empty state; a new snapshot does not necessarily mean the text changed. Historical section selection stays in the syllabus panel; **Open selected syllabus** deliberately opens its document.
