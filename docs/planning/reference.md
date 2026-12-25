# Versioned programs, planning and verification

English · [简体中文](../zh-CN/planning/reference.md) · [Planner guide](guide.md) · [Development setup](../development-tools.md) · [Database review](../database-review.md)

## How to read a section search

The local worker checks class identity, locked components, dates, closures and time margins. A time witness concerns the submitted sections. Seat status, linked enrollment and degree eligibility have separate evidence. A diagnostic conflict stays outside the alternatives. Only exhaustive failure in the modeled domain can establish infeasibility. A missing listing, partial input or exhausted budget can leave an unknown result. The screen lists up to 24 choices. Replacement counts use only those choices.

The default budget is 150,000 expansions and two million work checks. Large domains also have memory limits. Set NEXT_PUBLIC_PLANNING_BOUNDED=1 at build time to use the capped fallback with the same evidence guards. For recommendations, turn off optional seat checks, reviewed workload or example order separately. See [planning evidence](knowledge.md) for the server switch and release recovery.

## Establish the evidence

This guide describes `20261212-r02`, assembled on 2026-12-13 UTC. The application reads the dedicated `osu_planning_reference_20261212` schema through the catalog database pool. Keep the planning workspace and private cloud backups separate. The academic reference contains no person's course progress. Keep `training_release=false` in effect. No training data export or model training is part of the application.

| Source | Identity to preserve | Permitted use |
| --- | --- | --- |
| Buckeye Degree Planner | Edition, program ID, version ID, tree ID, node path, rule number, conditions | Requirements, choices and review notices. Only an observed tree supports a projection. |
| Published OSU catalog | Publication, term, campus, career, course ID, offering number, full subject and catalog number | Current availability and credit range. Automatic placement requires one active, fixed-unit offering and verified rules. |
| Department example | Source URL, review date, document and example, program association, year, period, row, printed title and units | Illustrate a sequence. Review proposals, old curricula and incomplete rows separately. |
| Student workspace | Individual observation, term, status, placement and explicit assignment | Local adjustment of workload and course matching. User-selected cloud backups and share snapshots have independent permissions. |

The edition enumerates 784 programs and 2,111 published version labels. There are 784 observed trees and 1,327 labels with metadata alone. Of the observed program cases, 102 are on hold. The remaining 682 still require checks for local conditions. A hold, a missing tree or a recorded exclusion cannot become an automatic recommendation. A tree's publication label can differ from the student's catalog term and the applicable GE version. Never borrow the nearest year's tree.

The sample index holds 733 records. The linked program views include repeated use of the same source. They are not independent confirmations. This release provides no verified one-to-one alignment between a published four-year candidate and an audit version. The gallery shows the document's own period labels, coverage, review state and source. A suggested sequence must be a linked, published four-year candidate with a usable semester, expected year and positive course placement. A confirmed abbreviation also requires a matching version and route scope. A hint affects order only. An unresolved alias, a footnote or a proposal never establishes membership.

- For [Information Systems](https://degreeplanner.osu.edu/app/program/info?id=918), AU2022 is version `30392`. The three older labels have no observed tree. Check the [Fisher specialization page](https://fisher.osu.edu/undergraduate/academics/specializations/information-systems) for context. Linked historical and proposed curricula do not establish a current eight-semester plan.
- For [Art Education](https://degreeplanner.osu.edu/app/program/info?id=145), version `30808`, route `licensure`, the [handbook, page 8](https://aaep.osu.edu/sites/default/files/2026-01/BAE%202026%20Handbook.pdf#page=8) shortens the number. The scoped match is `ARTEDUC 4189.02`, corroborated by the tree and the catalog. Spring 2027 Columbus, course ID 153670, offering 1 had 12 credits. The [department course page](https://aaep.osu.edu/academics/aaep-courses-0) is a secondary check. Revalidate the complete number family and live units on refresh. Do not globally rewrite 4189.
- Manual pools, variable limits, other-program predicates, permission, grade and residency checks remain visible. Only positive, explicit members of the observed branch qualify as options. Do not fill gaps from examples, unmatched personal courses or the first several courses in a subject.

## Install and verify locally

Use Node 24, pnpm from `package.json`, PostgreSQL 18 client tools and the separately supplied archive on Linux or WSL. Verify its digest against the release manifest before loading. The launcher validates the byte length (42,201,577), SHA-256 and the exact bytes passed to `pg_restore`. It checks the local PostgreSQL user, data directory, private socket, version, database and generation marker. The archive is never fetched from a URL.

```sh
export WAHO_PLANNING_REFERENCE_DUMP=/absolute/path/osu_planning_reference_20261212-release02.dump
sha256sum "$WAHO_PLANNING_REFERENCE_DUMP"
pnpm dev:db --default-reference
unset WAHO_PLANNING_REFERENCE_DUMP
pnpm dev -H 127.0.0.1
```

Expected SHA-256 is `688ab94eed7228a3a8ed12dac40420245b60c749b72b00daa4f730377bbba487`. Restore uses a single schema-scoped transaction in the managed sandbox. The release has 83 tables, 68 views, 150 indexes and three functions. The launcher verifies the edition, structural counts and a digest of per-table counts. A failed check prevents selection of this generation. Keep extensions to the reference outside the managed schema. The personal planning backup is a different artifact. Retain this reference archive and its manifest separately.

The local release fixture verifies 135 Columbus course records and 91 further campus records in Autumn 2026 and Spring 2027. Another 46 exact records cover Lima, Marion, Newark and Wooster. The six-campus test checks one publication and verifies that a missing autumn Wooster offering stays absent even when the spring course is present. Sections, calendars, ratings, students and their histories are synthetic. A missing local offering can reflect limited fixture coverage. Use the [testing guide](../testing.md) for disposable restore and browser tests. For a different environment, rehearse the complete release in an isolated database with compatible catalog views, verify the counts and sample queries, and grant the application read access only. Deploy the schema and catalog prerequisites before enabling application readers. Keep the preceding edition and code available for rollback. Never point the dev launcher at an existing hosted database.

## Read-only API

All views use `GET /api/planning/reference`. Duplicate or unexpected parameters fail validation. Missing objects, a version requiring selection and service unavailability have distinct responses. The public library can be cached. The catalog views use `no-store`. The in-process cache key includes the catalog publication.

| Query | Result and checks |
| --- | --- |
| `?view=index` | Program, level, campuses, category, versions, hold state and sample counts. |
| `?view=tree&program=918&version=30392` | Public nodes with parent paths, constraints, explicit options, exclusions, unresolved codes, notices and omitted count. This version has 61 projected nodes and seven omitted nodes. |
| `?view=examples` and `?view=sample&example=<24-hex-id>&program=918` | Example index and matching periods with source status. Choose the example from the program's index. |
| `?view=catalog&program=918&version=30392&campus=COL` | Eligible identities, term-specific units and prerequisite evidence from the latest complete publication. |
| `?view=workload&campus=COL&term=1272&career=UGRD` | Supplemental public term data for existing courses outside the selected program. The browser filters it locally. Requests contain no personal course list, grades or ability profile. |

The supplemental batch must match the revision, campus, term and career. Workload-only courses cannot expand a major. The reader uses the live unit range even if a handout differs. It only reuses archived clauses when the offering identity, academic level, number, status, title and description still agree. An unpriced or ambiguous elective never silently becomes three credits. An unknown required offering remains a gap. A conflicting existing registration blocks additions to that term until checked.

## Three different decisions

1. **Discovery.** Select a term, campus and a program or open requirement. The active plan stays in the browser. Hide completed work, exclude unusable sources and review conditional prerequisites. The ranking computes separate priors for SEI, SSLE and matched RMP quality. Scores move toward the corresponding prior for small samples. The denominators add 30 responses for official scores, ten reviews for peer quality and eight reports for perceived difficulty. Missing evidence stays visible. Popularity has a limited contribution. Reordering spreads subjects and removes duplicates. See [Google's explanation of reranking](https://developers.google.com/machine-learning/recommendation/dnn/re-ranking).
2. **Next term.** A single eligible branch must cover the selection. The search validates the actual target campus, career, units, exclusions, strict prerequisites, combinations of corequisites and courses already scheduled. A prior registration may make a result conditional. Unresolved permission or grade evidence blocks an automatic addition. The search compares subsets within its budget and retains at most 128 partial states in large pools. Preview and apply both recheck eligibility.
3. **Multiple terms.** A browser worker builds distinct course choices bottom up, honors confirmed paths, and keeps the fixed units for each term together with its course. It checks child, course and credit minima and exact quotas. Courses requiring a shared term stay together. Earlier coursework and same-term registration are separate predicates. The user can supply earned credits before the first term or keep the deduplicated lower bound. Only explicit standalone undergraduate standing thresholds use the [registrar's class-standing rules](https://registrar.osu.edu/policies-information/university-policy/buckeyes-guide-to-academic-policies/). Permission and grades remain for review.

The multi-term objective first avoids impossible existing commitments, then reduces missing requirements and unresolved conditions, then prefers suitable routes and spreads load. The effort score puts greater weight on a selected subject or exact course and smaller weight on its direct dependents. The user can set a hard per-term limit for these focus courses. For example, try `MATH 1151, STAT`, one focus course, 15 credits and eight terms. Inspect the prerequisites and remaining gaps, then change the difficulty or term limits. The program does not infer academic ability from ratings.

Forecasting applies only to unpublished terms beyond the latest publication. Use the latest matching season to reserve workload, leave confirmed credits null and keep forecasts out of requirement allocations. The student can opt in to saving unlinked drafts in a separate plan. See the [four-year comparison](benchmark.md) for a reproducible test. The search has explicit bounds and can miss a better combination. An independent [OR-Tools CP-SAT](https://developers.google.com/optimization/cp/cp_solver) check is available through `scripts/planning/verify_schedule.py`. It checks a compiled route with integer units. Report feasible and proven-optimal stages separately. It runs offline in tests. No student plan goes to an optimization API.

Review the exact degree version and catalog publication before saving. The solver verifies the input again, preserves existing registrations and user choices, and lets the student select individual matches for local progress. The default keeps the original plan and creates a separate scenario. Linking a course never changes its grade or status. Moving an estimate to another term or campus requires a fresh lookup. A match, a link and a forecast are all distinct from a degree audit. Review the suggested Survey, GE and civic literacy checks against the applicable entry and graduation dates. Check additional programs, unresolved restrictions and section conflicts separately.

### Change scope and rollback

A catalog number can be reused. When supplied, course ID and offering number must also match the active evidence. A replacement cannot overrule a current source outside its scope. Restore saved preferences through the versioned session reader. Compare a copy before replacing a plan. Older sessions carry no inferred consent, temporary permissions or cached results.

For local builds only, set `NEXT_PUBLIC_WAHO_STUDY_DISABLED` to a comma-separated list before starting Next. The default is empty. First disable `portfolio,historyEvidence` to return to one preview and the existing published-term / single-season fallback. Then add `visitScenarios,assessmentV2,explanation,sections,nativeStudyPdf` for the compact preview and JSON or PNG export. An unavailable option cannot be applied silently. No image-only PDF is substituted. Add `candidateValidation` to pause writes. Hard rules always run. Restart with an empty list to restore the features. Rehearse only against a disposable local database. No production switch, schema migration or student record rewrite is needed.
