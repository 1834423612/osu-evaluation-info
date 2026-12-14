# RMP faculty library and unconfirmed reviews

English · [简体中文](../zh-CN/rmp/library.md)

## Pages and navigation

`/rmp` searches saved profiles by campus, name, department, raw course code, supported course aliases and official identity status. It shares the Courses navigation group with course search. The homepage remains `/`.

`/rmp/[id]` shows one source profile and its reviews across courses. Course navigation is a desktop sidebar and a compact mobile selector. Raw RMP course labels remain distinct; misspellings and abbreviations are not silently merged on this page. Course filtering, pagination, browser back, source links, teacher replies and review details remain available.

Grid/list mode is stored locally as `course-atlas:rmp-view:v1`. Switching still works in page memory when browser storage is unavailable. The library does not duplicate the catalog, official evaluation trends or section search.

## Course groups and score eligibility

The course panel opens on reviews for the selected course and campus. It shows confirmed course reviews separately from matching course labels whose instructor or teaching association still needs verification. Only verified course and teaching links contribute to course quality, difficulty and tags. The instructor overview shows course-specific quality, difficulty and sample sizes for the selected window. Choose the past two years or all time. Selecting an instructor opens the corresponding reviews, with pagination and translation.

The instructors tab follows the current official section roster. An exact OSU account links a roster entry to each verified RMP profile, including archived profiles. A matching name alone leaves the association open. A linked profile can have other-course reviews even with zero reviews of the selected course. Missing account, no verified profile, zero reviews and a failed lookup have distinct presentations.

Each profile shows RMP's reported all-course ratings alongside the locally saved review counts for each original course label. Select a label to compare its quality and difficulty and read the latest two saved comments. The full profile link opens the complete collection. The course-level score uses the selected course and campus throughout.

Course leads require the same RMP campus and an exact code or evidence-backed course mapping. Similar names, number fragments and other campuses are insufficient. Preview and pagination use the same profile predicate. Unknown names never produce invented OSU email addresses. Search cards without RMP data show a text entry, without an empty-result illustration.

## Review fields

The shared review component displays overall quality, helpfulness, clarity, difficulty and willingness to take again. Grade, attendance, textbook, online and for-credit facts are in expandable details. Existing teacher replies are retained. Helpful/unhelpful counts are read-only source observations, not voting buttons.

Missing values remain distinct from `false` and `0`. A negative textbook sentinel is missing; undocumented numeric enumerations retain their `n (RMP)` value. Preview and paginated comments are not truncated. A missing re-enrollment percentage (`-1`) is not displayed as a negative percentage.

See the [RMP rating scale](https://help.ratemyprofessors.com/article/31-rating-scale).

## Retention

Source professors, reviews and campus relationships have DELETE/TRUNCATE protection. An unresolved identity does not delete source data. Confirmed source removals can update soft state; the library still exposes retained records with archived/removed labels.

Ordinary course scoring excludes source-removed reviews. Profile source averages are retained from RMP, not recalculated from uncertain legacy supplements. Supplements without immutable RMP review IDs appear in a separate disclosure and do not duplicate review counts or scores.

```sh
pnpm rmp:library:migrate
```

## Refresh policy

Pages read the local database: 24 profiles or 12 reviews per page, with short API caching and the actual sync time. Reload reads this copy; the source link opens current RMP content.

`.github/workflows/rmp-sync.yml` targets Saturday 03:30 America/New_York. Each run fetches all six directories and every profile’s review pages. It batches up to 20 teachers and waits at least 10 seconds between requests. Incomplete runs exit with an error after checking independent profiles.

Collection does not run on each page visit. It is followed by identity and course reconciliation; explicit manual decisions survive. Mapping conflicts have bounded retries, leaving collected data for a later job. Unconfirmed new profiles are immediately browsable. GitHub schedules may be delayed; see its [schedule documentation](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

Official catalog, syllabus and RMP jobs have separate timestamps and states.

## APIs and verification

- `GET /api/rmp/professors?q=&campus=ALL&identity=all&offset=0`
- `GET /api/rmp/professors/[id]?course=MATH1131&offset=0`
- `GET /api/rmp/course/leads?subject=MATH&catalog=1131&campus=MNS&scope=course-history`

Inputs, page sizes and offsets are bounded; SQL values are parameterized. Failures report unavailable data rather than empty reviews. Profile counts, course lists and review pages use one read-only transaction.

The full-data checks run inside read-only transactions. The source-retention check runs by default against its own in-memory PGlite instance. It applies the migration twice, verifies a review can be deactivated and checks that all three raw tables reject deletion and truncation.

```sh
RMP_INTEGRATION_TESTS=1 node --env-file-if-exists=.env.local --test tests/rmp/*integration.test.mjs
node tests/rmp/library.browser.mjs
node tests/rmp/course-leads.browser.mjs
node tests/rmp/period-layout.browser.mjs
```

Browser scripts accept `PLAYWRIGHT_MODULE`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE`, `RMP_TEST_BASE_URL` and `RMP_TEST_OUTPUT`. They cover bilingual responsive views, browser back, real Mansfield leads, long identity controls and wheel/touch handoff.

The library grid uses compact metrics and a bookmark action beside the identity. List mode uses aligned identity, score and review columns on desktop; phones retain a distinct dense row with compact score columns and review metadata rather than reverting to cards. Long identities wrap within their column, and department text remains available in profile details.
