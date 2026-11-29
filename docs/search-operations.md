# Search controls and operations

English · [简体中文](zh-CN/search-operations.md) · [Catalog retrieval](catalog/search.md) · [Testing](testing.md)

## Course query controls

The visual field builder edits the existing bounded course-query syntax. Available fields are `prereq`, `title`, `instructor`, `subject` and `number`. Plain keywords and field clauses coexist, field clauses are ANDed, and exact clauses do not silently become fuzzy search. Use quotes for multiword values, for example `software prereq:"CSE 1223" instructor:"Jane Smith"`.

Editing a field preserves keywords and other clauses. Removing a chip removes that clause only, including when manually entered fields repeat. The full query is at most 200 characters and 12 clauses; invalid fields, empty values and unclosed quotes report a validation error. Decimal course suffixes remain distinct. See [catalog search](catalog/search.md) for retrieval and source freshness.

Saved-item search builds a local text index from the current workspace snapshot, item details, collection names and tags. It handles normalized accents, reordered words and compact course codes. Collection membership changes rebuild the snapshot index. Private favorites do not enter a server search index.

## RMP database migration order

The RMP faculty-library query collects matching profile/course sets before producing its page. Matching and source/identity rules remain unchanged. Indexes alone are not a safe substitute for deploying this query: the previous per-profile correlated query can choose a much slower plan when the two review GIN indexes exist.

1. Back up the RMP domain and record the existing query/index state. Run the read-only audit if needed.
2. Deploy the set-based library query and verify the deployed commit and representative empty/name/course searches.
3. Only after that deployment, run:

```sh
node --env-file-if-exists=.env.local scripts/search/migrate.mjs --after-query-release
```

The guard rejects execution without `--after-query-release`; passing the flag is an operator assertion, not automatic proof that the deployment is correct. The migration reads `db/schemas/search-indexes.sql`, creates `pg_trgm` if necessary, and creates six additive indexes with `CREATE INDEX CONCURRENTLY IF NOT EXISTS`. It runs outside a wrapping transaction, uses a three-second lock timeout and checks index validity afterward. It writes database schema, not source profiles, reviews or mappings. A failed build can leave a partial or invalid index; inspect before retrying.

The two review GIN indexes are `rmp_review_label_trgm_idx` and `rmp_review_course_trgm_idx`. The other indexes cover profile text, profile course text, accepted matched course keys and review-group pagination. Do not build the review GIN indexes while the earlier correlated query is still serving traffic. If rolling the query back, first review the index state and query plans rather than assuming the old query remains safe with the new indexes.

## Audit and benchmark

```sh
mkdir -p .cache
node --env-file-if-exists=.env.local scripts/search/audit.mjs .cache/search-audit.json
node --env-file-if-exists=.env.local scripts/search/benchmark.mjs
```

Both scripts need `DATABASE_URL` and existing RMP/catalog/evaluation data. They open repeatable-read, read-only database transactions, call no external services and write only local report files. The audit reads server/extensions/table/index metadata and uses `EXPLAIN ANALYZE` for empty, name and course queries; it can consume real database resources. The benchmark runs four rounds per query, excludes the first round from warm summaries and records hit counts and profile IDs. An optional first argument supplies a reviewed module exporting `LIBRARY_SEARCH_SQL` as a baseline; the second supplies an output file. Comparison order alternates by round. Equal counts alone do not establish equal results; inspect profile-ID sets and semantics too.

The migration command is separate from these read-only diagnostics. Run it only with the release order above and appropriate database privileges.

## Recorded local comparison

A local warm development comparison during November 28–29, 2026, using the same data/index conditions for each pair, recorded these medians:

| Query | Earlier query | Set-based query |
| --- | ---: | ---: |
| Empty library search | 250 ms | 90 ms |
| Name search | 1470 ms | 92 ms |
| Course search | 11694 ms | 94 ms |

Hit counts matched for these samples. These are historical local measurements, not production response-time guarantees. The production verification below is a separate observation with its own deployment and index state.

## Recorded production verification — November 29, 2026

Production commit `34aac990a7222add8467bfaf8ef93335e9b5a242` reached READY, and the custom domain reported that same SHA before the guarded migration ran. The migration then retained four valid supporting indexes and created the two review GIN indexes; all six were valid afterward. The read-only audit passed.

The audit recorded one SQL execution sample for each query. Subsequent HTTP searches all returned 200 with profile results and the same totals observed before migration:

| Query | SQL execution sample | HTTP hit count at verification |
| --- | ---: | ---: |
| Empty library search | 120.568 ms | 9436 |
| Name search | 99.256 ms | 57 |
| Course search | 128.409 ms | 52 |

These are dated single observations, not medians, HTTP response times or future latency guarantees. Data, caches, load and query plans can change. Other installations must follow the deployment-before-index order above. Rolling back to the earlier correlated query requires reviewing plans and the review GIN index state first because that combination can produce a much slower plan.
