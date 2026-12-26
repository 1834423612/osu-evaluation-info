# Academic evidence in the planner

[简体中文](../zh-CN/planning/knowledge.md) · [Planner guide](guide.md) · [Reference editions](reference.md) · [Testing](../testing.md)

## What can change a suggestion

The optional evidence layer starts disabled. When requested, a reviewed example can break a tie in course order. Explicit weekly hours can help compare sections of the same course in the same term. A contradiction opens a review item. Check its official source and applicable dates before acting. These signals cannot award credit, confirm admission, reserve seats or certify an absence of exams. The planner keeps its base results when the evidence service is unavailable or returns inconsistent editions.

The public reader binds a reference edition, a catalog publication and an active knowledge release. It requires an exact program code, version, track, population, academic career, campus, requirement term and target term. Dates include the first applicable term and exclude the end term. The value `all` matches only the same recorded value. Older versions, other sections, conflicts, withdrawn records and incomplete rules have no automatic effect. Search terms are limited to the academic dictionary. Course filters preserve suffixes and decimal numbers.

A withdrawal or access restriction wins when a successful check has the same timestamp. Both publication and lookup compare the reviewed snapshot ID and content hash with the current syllabus for that section. A revised syllabus hides the old weekly hours until the new evidence is reviewed. A planning-only restore can verify past releases, but weekly hours stay hidden without the matching syllabus archive.

The [Office of Academic Affairs directory](https://oaa.osu.edu/about-office/campuses-and-colleges) supplies six campus entry points and 15 college entry points. Review Columbus (COL) first, then Lima (LMA), Mansfield (MNS), Marion (MRN), Newark (NWK) and CFAES Wooster (WST). The undergraduate inventory groups programs under 14 labels. These labels may differ from official college names. A review row indicates a gap until a source confirms that a program, version and rule apply on that campus.

## Replay offline

Use Node 24, the locked dependencies, Python 3 and a Linux or WSL checkout. Run these commands in the repository root. Each invocation creates its own output folder outside the repository and refuses to overwrite previous reports.

```sh
REPORT_DIR="$(mktemp -d)"
node scripts/planning/knowledge/audit.mjs --offline --fixtures tests/planning/knowledge --out "$REPORT_DIR/audit"
node scripts/planning/knowledge/rehearse.mjs --local-ephemeral --out "$REPORT_DIR/restore"
pnpm planning:refresh --offline --source-id fisher-core --out "$REPORT_DIR/fisher"
node --test tests/planning/knowledge-rules.test.mjs tests/planning/knowledge.integration.test.mjs tests/syllabus/workload.test.mjs
python3 -m unittest discover -s tests/planning -p 'test_*.py'
```

The audit reads checked-in public indexes and synthetic fixtures. Use `--college Business` or `--source-id fisher-core` to filter the inventory. The coverage matrix lists campus-specific gaps. URL counts include unresolved leads. A name match, a page with an old curriculum, a registered link or a sample schedule cannot approve a rule. The synthetic grammar benchmark covers course membership, conjunction, disjunction, minimum counts and exact counts. Dates, footnotes, prerequisites, grade conditions, credit thresholds, image-only material and complex layouts require independent review when their meaning is ambiguous. The benchmark does not estimate accuracy on real programs.

The rehearsal creates two in-memory PGlite instances. It verifies archive hashes, independent parser revisions, distinct reviews, conflicts, deduplication, exact section identities, publication failures, rollback and damaged evidence. For an isolated PostgreSQL 18 run, install matching `pg_dump` and `pg_restore` clients. Run as a non-root user with temporary disk space and a free loopback port. The optional test creates a temporary local cluster, checks two publishers and restores a schema-only backup to another database. It stops the server and removes the test directory.

```sh
KNOWLEDGE_PG18_TEST=1 node --test tests/planning/knowledge-postgres.test.mjs
```

## Collection and review boundaries

The existing refresh command prints a plan without `--apply`. Do not start collection without authorization. These examples make no requests.

```sh
pnpm planning:refresh --discovery --source-id aerospace-curriculum --limit 1 --request-budget 4 --delay 2 --auto-retry
pnpm planning:refresh --college Engineering --request-budget 8
```

A partial fetch stops before directory replacement and archive writes. Discovery uses the seed registry. Inspected samples use their own approved source list. Both keep robots and redirect checks, a shared host interval of at least two seconds and an 8 MiB limit. Only explicitly registered Word attachments are accepted. A discovery refresh may retry one transient failure when `--auto-retry` is set. The request budget counts robots requests and redirects. A cached body must still match its digest before a 304 can reuse it. An unavailable source keeps a separate last success and pending attempt. Missing archived bytes remain a gap. No schedule runs automatically.

Use `data/planning/academic-sources.json` for manual inventory links. Machine output stays in reports. The default policy grants no new archive, display or collection permission. Each review is tied to one claim and its exact source, extractor, span and scope. A new version needs a new review. Syllabus features come only from a matching sanitized document revision. Explicit positive and negative statements are separate from missing evidence. Unknown preferences receive a neutral cost and a coverage interval. No private grades, course history or raw reports enter the public reader.

## Release checks and recovery

The additive schema is restricted to `osu_planning_dev`. Local planning initialization creates the evidence tables. Keep all versions and activation history. The planning backup includes feature values and version identifiers. Original sanitized syllabus documents remain in the separate syllabus archive. Retain both backups when rebuilding features. The rehearsal checks that public documents and evidence spans are reachable before activation.

The internal reader `GET /api/planning/knowledge` is off unless `PLANNING_KNOWLEDGE_READ=1` and the isolated development schema is selected. Keep it off for unreviewed inputs. Only a successful compare-and-swap can move the active release. Switching back requires a compatible reference edition and catalog publication. If either changes, the rollback disables the optional layer. A stale preview requires a new lookup. Recovery leaves private plans and live seats unchanged.

### Evidence boundaries

A verified public workload can break a tie among compatible schedules. Unknown instructor, date or instrument identity removes the evaluation signal. Neither an aggregate nor a shared name establishes who teaches a class. Historical offerings use read-only published snapshots by campus, career and season. A missing release leaves a gap. It cannot establish absence or registration eligibility. Advisor questions use only validated public references and course identifiers from the selected option. An unavailable source leaves a question open.
