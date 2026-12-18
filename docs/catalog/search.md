# Course search engine

English · [简体中文](../zh-CN/catalog/search.md)

Text queries use a full-catalog index built from validated, published OSU snapshots.
They do not depend on the official API first returning an exact or AND match.
The original input remains in the URL. Every result retains its actual course,
term, campus and instructor identities; approximate retrieval never changes rating joins.

## Research and implementation choice

[MiniSearch](https://lucaong.github.io/minisearch/) provides an in-process inverted
index, field boosts, prefixes and BM25-family scoring. Its
[7.2.0 source](https://github.com/lucaong/minisearch/blob/v7.2.0/src/MiniSearch.ts)
is the installed implementation. The current corpus fits process memory, so this
adds no external search service or credentials. Persistent prepared indexes use
catalog migration 6.

[Typesense](https://typesense.org/docs/30.2/api/search.html) documents bounded typo
expansion, split/join repair, numeric tolerance and progressive token relaxation.
[Meilisearch](https://www.meilisearch.com/docs/capabilities/full_text_search/relevancy/ranking_rules)
separates coverage, typo, attribute and proximity signals. These informed the
policy below; this project does not claim to reproduce either engine's ranking.
A managed or dedicated search service remains an option when process memory,
cold-start cost or independent scaling become the limiting factor.

## Retrieval policy

- Normalize Unicode width, accents, case and punctuation. Apply conservative
  plural normalization and stop words, retaining Roman `I` for course levels.
- Build the vocabulary from every indexed title, description, subject and teacher
  name. Candidate spellings come from a radix-tree vocabulary, not a list of
  observed mistakes. Index meaningful descriptions before prerequisite clauses.
- Allow one edit for words of 4–6 characters and two for longer words, including
  adjacent transpositions. Three-character words get one edit with query context.
  Retain at most 16 spelling alternatives per term and 12 meaningful query terms.
- Search titles, subjects, descriptions and teacher names with field boosts.
  Prefer whole-title equality, complete coverage and contiguous phrases before
  weaker prefixes or spelling matches. When a longer query has no full match,
  require at least 70% of terms and sufficient rarity-weighted coverage. Mark
  partial matches explicitly; never force a nearest result for unrelated input.
- Derive initials, word prefixes, omitted words, consonant abbreviations and close
  subject spellings from all official subject names/codes. Resolve at most 12
  plausible subjects, using the number and text to narrow actual course matches.
  No subject alias table participates in this primary engine.
- Match numbers against the course's own catalog number. Prefer exact numbers,
  then prefixes, then bounded edits/reversal; adjacent digit swaps cost less than
  arbitrary substitutions. Keep decimal/suffix identities intact.
- Support number-before-subject, irregular separators, split/joined words, and
  mixed input such as an incorrect number plus course-title words. Corrections
  display actual query/catalog words, not internal normalized stems.
- When a possibly wrong number is itself a valid course, keep the exact result
  and provide separate, expandable nearby choices. Do not silently replace it.

These are lexical retrieval rules, not an LLM or an embedding model. Arbitrary
unrelated abbreviations, paraphrases with no shared vocabulary, and an incorrect
number that names another valid course cannot be resolved with certainty.

## Data lifecycle and bounds

`GET /api/catalog/search` reads PostgreSQL only. The existing complete-snapshot
publication is authoritative; running or failed syncs never enter the index.
The reader verifies the publication in a read-only repeatable-read transaction, then restores a prepared index. Bulk source extraction, normalization and search-index construction run in the maintenance process.

The index stores compact metadata and section filter facts. A result page hydrates
only its visible sections from the same generation. Pages contain 12–24 courses,
with at most 24 preview sections each; opening a course still refreshes full official
details in the browser. Seats remain separate live OSU requests. Both the index
source and sync timestamp are shown. Search never proxies official live reads.

Publication pointers refresh after 30 seconds. Cold restores coalesce and serialize, with eight queued restores and two cached indexes per Node process. A corpus supports up to 50,000 course/campus documents. An unpinned query may try an earlier accepted generation if its prepared artifact is missing or damaged. A pinned query must restore its exact generation or report unavailability.

Search cursors use `s:` and pin the generation, term, normalized query, filters,
page size, sort and algorithm version. Changing any of those requires restarting.
Totals refer to matched courses/sections in that complete snapshot. Manual subject
and catalog sorting applies across the full matched set, not an upstream window.

Facets are available from the snapshot even when official facet discovery fails.
Every selected filter must match the same section. For unsupported semantics
(currently OSU's evening classification), the client explicitly switches to live
search with limited typo correction; it never approximates or ignores the filter.
Index unavailability is also labelled as a limited live fallback. A pinned page
cannot silently switch generations or data sources. Users can choose live search
at any time without losing their query or filters.

Broad browsing without a query still uses the existing direct OSU transport and
explicit backup mirror. Live fallback and exact routing also derive subject names and abbreviations from metadata;
there is no enumerated alias map.

## Files and validation

- `analyzer.ts`, `subjects.ts`: text normalization and data-derived subject resolution.
- `engine.ts`, `types.ts`: retrieval, ranking and match evidence.
- `catalog-source.ts`, `filters.ts`: validated snapshot loading, facets and page hydration.
- `index-cache.ts`, `service.ts`, `results.ts`: lifecycle, scope and stable pagination.
- `client.ts`: primary index transport and explicit live fallback policy.

Run `pnpm test` for deterministic engine, filter, cancellation, integrity, hydration
and pagination tests. Browser tests are `tests/search/search.browser.mjs` (real
published index, three widths/two languages), `tests/catalog/search.browser.mjs`
(legacy fallback) and `tests/catalog/search-debug.browser.mjs` (paused services).
Set `GUIDE_TEST_BASE_URL`, `PLAYWRIGHT_MODULE` and
`PLAYWRIGHT_CHROMIUM_EXECUTABLE` for local browser runs.

The reproducible, read-only corpus evaluator needs `DATABASE_URL`:

```sh
node --expose-gc --env-file=.env.local scripts/search/evaluate.mjs /tmp/search-spring.json
SEARCH_EVAL_TERM=1268 node --expose-gc --env-file=.env.local scripts/search/evaluate.mjs /tmp/search-autumn.json
SEARCH_EVAL_TERM=1264 node --expose-gc --env-file=.env.local scripts/search/evaluate.mjs /tmp/search-summer.json
```

It sweeps all distinct codes/titles, corrupts varying words across all titles, and
adds subject-stratified spelling, transposition, abbreviation and description
queries plus negative controls. Real alternative-number collisions are reported
separately. For ambiguous identical titles/descriptions, equivalent indexed content
is acceptable. Reports include failures, Recall@1/5/12, reciprocal rank, CPU query
timings, cold load/build time and heap usage. `--expose-gc` enables a retained-heap
measurement. These synthetic recall figures are not production success rates or
a guarantee for every possible query. Keep generated reports outside the repository.

Result-load analytics distinguish the engine, fuzzy result count and fallback
reason; see [Umami analytics](../analytics/umami.md).

## Automatic exact routing and concurrent requests

Complete codes first use a small subject vocabulary (`GET /api/catalog/subjects`), not the full search index.
It reads course metadata only and coalesces the generation-scoped result; no section transfer or index build is required.
Unique metadata-derived abbreviations can route to an official subject. Ambiguous names stay in tolerant search.
An unseen literal subject code can be tried as written, so a new official subject need not wait for the next local sync.

The browser tries one official search page, within a two-second budget including vocabulary resolution.
This is a direct OSU request, with no server proxy or server cache of the live response.
Official term discovery may add its usual metadata request on a cold browser session.
Automatic search does not fetch more official pages or query spelling alternatives. A partial page is marked incomplete;
opening a course retains the existing on-demand expansion. Empty, failed or slow exact reads use the local tolerant index.
Keywords, ambiguous subjects and pinned index cursors keep the index path. An explicit index mode skips official routing.

Immutable hydrated index pages are shared by generation, query, filters, sort and cursor. Defaults per Node process:
96 pages, a 12 MiB serialized-size budget, 120-second TTL and 128 distinct pending keys.
A hundred simultaneous copies of one query share one ranking/hydration operation. A new publication has a new key.
Failed requests are not cached. Capacity limits produce 429 with Retry-After, and the client does not amplify overload
by switching those requests to OSU. The existing PostgreSQL pool bounds connections; search uses reads, never DDL or data writes.
The vocabulary adds at most 8 cached entries / 512 KiB per process; the browser retains at most 8 term vocabularies for five minutes.

Exact identifiers use maps and metadata lookup. Descriptions and spelling correction use the inverted index;
binary search on a sorted course list cannot replace those matching rules. These bounds limit each process;
capacity across serverless instances and arbitrary distinct-query floods still depends on deployment limits.

Initial local measurement on 2026-11-13: an uncached development search took 12.4 s including cold index work;
ready-index queries took about 53–74 ms. These are local measurements, not a production latency guarantee.
Tests cover 100-way request coalescing, byte/entry/pending limits, cancellation, dynamic subjects,
one-page official routing, empty/slow fallback, and no official fanout for fuzzy alternatives.

A production-build localhost benchmark with 200 simultaneous requests for the same cached query
on 2026-11-13 returned the same page to all clients: p50 248 ms, p95 416 ms, max 446 ms.
The first uncached description search still took 8.6 s; automatic exact routing avoids that cold index work.
This checks shared-query coalescing, not 200 unrelated production queries. Run locally with:

```sh
node scripts/catalog/benchmark-search.mjs
```

The tool accepts localhost only, caps clients at 200, and writes its report under `.cache/`.

The effective Columbus campus default is included in the filter count and active chips even when omitted from the URL. Removing the campus chip selects all campuses. Clear filters removes campus scope as well; Reset restores the Columbus default. Query text, term, sorting and detail/share parameters do not count as facets.

## Preparing indexes during synchronization

Apply the additive catalog migration explicitly, then prepare the current published
terms once before rolling out the runtime:

```sh
pnpm catalog:migrate
pnpm search:prepare
```

The commands use the operator's `DATABASE_URL`. Migration performs DDL. Preparation reads accepted or staged catalog records and writes derived search data. Schema 11 compresses content-defined blocks and stores ordered block references per run, term and format. Identical term inputs reuse a verified manifest. A changed term is rebuilt offline and reuses identical compressed blocks. Every accepted manifest remains available for pinned cursors.

Synchronization verifies a prepared artifact for every staged term before publication. Separate maintenance checks the three most recent accepted generations per term and prepares up to three missing older terms per invocation. During migration, repeat `pnpm search:prepare --history-limit 48` until `pendingHistory` is zero. To rebuild a particular accepted artifact from its archived inputs, run `pnpm search:prepare --run UUID --term 1268`. See [storage rollout](operations.md#shared-archive-rollout).


Migration 13 binds the ordered block identities, complete wire digest, payload origin, run, term, format and source signature in a SHA-256 checksum. Routine checks verify this checksum and each compressed block in PostgreSQL. They take the catalog writer lock only to build, repair or collect blocks. Normal maintenance reports `deferred: "catalog-writer-active"` if a writer is active when a change is needed. Each completed generation commits independently. The explicit `--run` repair reports contention as an error so the operator can retry it.

The current writer hashes source identities in primary-key order in groups of 128. The hash chain uses up to 4 KiB of row hashes per group. Matching inputs reuse a verified manifest. A changed corpus is compressed and written in batches of up to 64 unique blocks. When maintenance first encounters a healthy schema-11 manifest without a checksum, it validates the original wire format before recording the checksum. Older inline artifacts remain readable. A maintenance run before schema 11 prepares the three newest accepted publications and preserves existing older artifacts. The regular sync writer requires all catalog migrations through 13.

Publication lookup obtains the selected run and term labels in one SQL statement. Keyword searches apply section filters to candidate courses, and queries without section filters reuse the prepared section lists. On December 1, 2026, a PostgreSQL 18.6 fixture contained 81 term artifacts across three terms, with 500 courses and 2,000 sections per term. The previous maintenance command checked six artifacts in 1.37 s at 576,392 KiB peak Node RSS. Three fresh processes running the new command each checked nine existing artifacts in 0.12–0.13 s at 88,248–88,456 KiB. One cold corpus restore took 294 ms. All 81 pinned corpora restored. These local observations exclude network and upstream service time.

Artifacts contain compressed normalized metadata, section filter facts, ranking
vocabulary and the MiniSearch index. They are keyed by run, term and format version,
bounded to 192 MiB uncompressed, and verified by SHA-256 before restoration.
Damaged artifacts fall back safely and are rebuilt by preparation. Bump
`SEARCH_ARTIFACT_VERSION` whenever the analyzer, normalization, index inputs or
MiniSearch serialization changes, then rerun preparation before runtime rollout.

A new server process still fetches and decompresses the prepared artifact and
hydrates visible sections from the database. This removes full-source transfer,
normalization and tokenization from the usual first request; it does not guarantee
instant results or prewarm every serverless instance. Existing live exact-code
routing and official-service latency are unchanged. Validate cold and warm
end-to-end timings against an isolated representative database before deployment.

## Shared response caching

Public indexed-search responses use a 30-second browser cache, five-minute shared cache and ten-minute stale-while-revalidate window. Filtered URLs and pinned cursors remain distinct cache keys. Failed requests remain uncached. The browser honors these headers unless debug cache bypass is enabled. `Server-Timing` reports origin search duration for distinguishing database/index work from network latency.

Search-index maintenance runs whenever catalog publication succeeds, including after an independent RMP or change-history maintenance failure. Timed-out change-history chunks roll back to their committed cursor and retry with fewer courses. The final transaction publishes the whole term atomically.

## Shared search controls and advanced field filters

Every search input uses `SearchField`, with the parent retaining its domain, icon, labels and layout. The catalog, planning search and course list picker use `CourseSearchBox` and `searchCatalogWithRelated`.

Advanced search offers prerequisite, instructor, course title, subject and course number fields. After two characters, each field shows up to eight published values for the selected term, campus, facets, keywords and other fields. Click or tap a value to fill it, or use the arrow keys and Enter. Escape closes the suggestions. Apply filters submits the completed fields.

Field clauses include `prereq:"MATH 1151.01"`, `title:"Software Engineering"`, `instructor:"Ja* Sm*"`, `subject:CSE` and `number:2221`. Multiple clauses and ordinary keywords combine with AND before pagination. Text fields support multiple words, prefixes and bounded spelling differences. A published subject code selects that subject exactly. Other subject-name inputs of three or more characters can match prefixes such as `subject:Comput`. All instructor words must match one person's catalog name in a section satisfying the other facets. An asterisk in an instructor word matches any sequence of characters within that word. Submitted course numbers and prerequisite references preserve decimal and suffix identities. The prerequisite field uses published requirements wording. General keyword scoring excludes prerequisite tails.

To see what a course can lead to, select **Prerequisite** and enter `PSYCH 1100`. A standalone code left in the main box no longer restricts this search. Both `prereq:PSYCH1100` and `prereq:"PSYCH 1100"` search the published prerequisites of the **result courses**. A bare number in a psychology course can refer to its own department. An explicit subject can carry across a list, even if that department has no section in this term. The search excludes separate concurrent-only and credit exclusion clauses. A match can be one option or allow concurrent enrollment. Check the full requirement before registering.

The restored publication lazily supplies per-field word postings and prerequisite references. Suggestions and results apply the same term, campus, section and remaining field conditions. Spelling repair can recognize `PSYHC1100`. A numeric near miss can produce a suggestion, never an automatic substitution. Ordinary keyword searches continue to exclude requirement text. Existing prepared snapshots remain compatible. Restart pagination on a stale field cursor.

`GET /api/catalog/search/suggestions` accepts `field`, `prefix` and the catalog scope parameters. It returns `{ suggestions: [{ value, label }] }`. The server reuses the prepared index. Prefixes share field values within the same restored generation and filter scope. Field filters require the published index. If suggestions are unavailable, fields still accept typed values. Invalid syntax fails before a database read. Queries are limited to 200 characters and twelve field clauses.

A base-number search can return the actual decimal variants. Opening an unavailable base code in the planner offers exact published family members for the selected campus and term; the user chooses a variant explicitly. Contextual requirement searches provide an All courses breadcrumb back to general search.

### Checked decimal-course example

On November 26, 2026, the official exact-base lookup for `ECON 2001` had no standalone base course, while the published catalog returned `ECON2001.01` and `ECON2001.03H`. A raw official keyword query also returns courses whose prose mentions that number. Family recovery therefore filters exact subject and catalog-number boundaries, retrieves every bounded page and asks the user to select a real variant. It does not silently pick the first keyword result.
