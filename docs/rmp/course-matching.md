# RMP course reconciliation

English · [简体中文](../zh-CN/rmp/course-matching.md)

The matcher reads every active RMP profile, actual review course label and cached
profile course list. Official references come from complete published catalog
generations and active evaluation history. No reviews, source labels or RMP IDs
are rewritten. This is a separate identity process from tolerant course search:
ratings must retain exact catalog numbers, decimals and honors/track suffixes.

## Evidence and ambiguity

- Official subject names and codes generate initials, word prefixes and shortened
  subject forms. Documented historical equivalents are evaluated separately on review groups.
- Known official subject codes retain their identities. Unknown abbreviations
  need a unique interpretation compatible with the RMP academic department or
  the identified teacher's official taught subjects. A number existing under an
  unrelated subject is insufficient evidence.
- Number-only labels require verified same-campus official taught-subject evidence and exact catalog candidates; department-only guesses remain pending. No digit
  substitution, reversal, inferred renumbering or suffix removal is
  used to assign ratings. A subject followed by four digits and a two-digit suffix can recover a missing decimal if the full restored key exists in the same campus’s published catalog or official teaching history. The digits and honors/track letters must match exactly. A competing literal course key makes the label ambiguous. If the undotted base is also offered, official teaching evidence must distinguish the decimal course from a possible section number.
- Teacher links require exact observed names, the same campus, academic evidence,
  overlapping courses and exactly one fully supported official identity per RMP
  profile. A compatible variation in the middle name requires two distinct exact course matches at the same campus. A second supported account or a previous ambiguous official research result holds a new automatic link for review. Several independently verified source profiles can reference the same
  OSU username; their profiles/reviews are not merged or rewritten. Competing
  official identities stay pending. A regional administrative
  department can be supplemented by the official subject taught at that campus.
- Unresolved and ambiguous rows retain their reasons and candidates. Reviewed
  accept/reject decisions take priority over automatic proposals.

### Historical course evidence

Historical inference requires a single known campus on the source profile because reviews carry no campus of their own.

- OSU lists quarter Biology 113 as the equivalent of semester Biology 1113. A `BIO113` group can link to the unsuffixed `BIOLOGY1113` when its department unambiguously identifies Biology, the campus has that exact target and every active review predates June 18, 2012. A missing date or a group spanning the switch leaves the historical inference pending. Review dates are posting dates. Unsuffixed labels do not establish a specific lecture, honors or decimal variant. [Registrar conversion guide, Biology](https://registrar.osu.edu/media/1526/q2s_guide.pdf#page=50) · [OSU calendar transition](https://news.osu.edu/ohio-state-marks-400th-commencement/)
- Biology 1131 was a separate, one-credit peer-led workshop accompanying Biology 1113. It entered limbo in May 2025. A `BIO1131` review alone cannot establish a 1113 match. [OSU workshop syllabus](https://ascnet.osu.edu/storage/request_documents/3474/Biology%201131%20New%20Course.pdf#page=4) · [Registrar limbo report](https://registrar.osu.edu/media/ia4mt3v2/final-limbo-courses-report_summer-2025.pdf#page=6)
- Fisher documents `BUSMGT 2320` and `BUSOBA 2320` as Decision Sciences: Statistical Techniques, and `BUSMGT 7334` and `BUSOBA 7334` as Sports Analytics. The matcher checks the campus for the exact target and dates all reviews to the semester system or, for 7334, to Summer 2019 or later. For the student abbreviations `BMGT2320`, `BMNGT2320` and `BUSMG2320`, a verified instructor must also have taught the exact target at that campus with no competing same-number teaching record. Bare `2320` follows the regular numeric rules. These equivalences only classify course labels. [Fisher 2320 syllabus](https://files.fisher.osu.edu/public/2320_fall_2017.pdf) · [Registrar 7334 course approval](https://registrar.osu.edu/media/2057/feb2019.pdf#page=2) · [Fisher department rename](https://fisher.osu.edu/news/fisher-announces-renamed-department-focusing-operations-and-business-analytics) · [Fisher course listings](https://fisher.osu.edu/people/draper.34)

For example, `BIO` can mean more than one official subject. In the audited local
snapshot, `BIOLOGY1101` exists, while `BIOLOGY1100` was not present. A Biology
review labelled `BIO1100` must remain unresolved rather than being assigned to
`BIOMSCI1100`. This observation is specific to that snapshot, not a claim about
every historical OSU catalog.

## Storage and serving

`db/schemas/rmp-course-matching.sql` is installed by a normal mapping refresh.
It adds `course_identity_match`, `course_matching_refresh`, an immutable token
normalizer, and `course_review_query`. The large review-token index is built
concurrently by the installer. Install it explicitly before deploying serving
code that depends on the new view.

Derived keys are `(professor_id, campus_code, raw_course_token)`. Each accepted
row has one canonical `course_key` and source evidence. The serving view preserves
existing exact lookups, adds accepted aliases, and excludes the alias branch when
it would duplicate an exact review. Summary statistics, tags, comments and review
pagination use this same view and the same campus/profile gates.

The API defaults to `instructorScope: "selected"`. Syllabus teacher labels and
other individual summaries remain restricted to the requested identities. Course
pages explicitly request `"course-history"` (`scope=course-history` for GETs),
which adds active official `instructor_course` evidence for this exact campus and
course. History queries also work when the current section list has no usernames
or cannot be refreshed. Accepted profile results remain bounded to 120 per request.

Source reads use a read-only repeatable snapshot. Official catalog/evaluation,
department and name-history reads are bounded batches; snapshot readers use the
published generation/term primary-key prefix. Empty sections still advance the
cursor, and all instructors in a section remain together. Large RMP payloads are paged and
ASCII-encoded with SHA-256 checks. Stage inserts are bounded; derived identity and
course updates commit together. Every staged course row is compared with storage
before commit. Unchanged evidence avoids update churn and duplicate refresh hashes.

## Run and audit

```sh
python3 -m venv .cache/rmp-python
. .cache/rmp-python/bin/activate
python -m pip install -r scripts/rmp/requirements.txt
pnpm rmp:mappings --coverage-only
pnpm rmp:mappings --dry-run --audit-report /tmp/rmp-audit.json
pnpm rmp:mappings --audit-report /tmp/rmp-applied.json
```

After any RMP collection/import, rerun the same mapping command. It rereads
current source reviews, official facts and labels across every campus; there is
no campus-specific invocation or list of manually repaired professors to replay.
Activate the existing `.cache/rmp-python` environment in later terminal sessions,
or invoke its Python executable directly. Reconciliation itself makes no RMP
network requests.

`--coverage-only` quickly reads stored results in a read-only transaction without
taking the writer lock, running matching, or installing schemas. It returns
`overall` and `campuses`, each with `total`, `linked`, `unlinked`, `pending`,
`no_candidate`, `rejected` and distinct `official_instructors`. Counts use active
RMP profile IDs. Multiple RMP profiles may belong to one official instructor;
profile totals cannot be described as deduplicated real people. One profile in
several campuses is counted once globally, so campus totals can overlap. Profiles
without a school are retained under `UNASSIGNED`.

Full/dry-run audit reports include the proposed counts at
`summary.profile_coverage`. This includes profiles without any reviews, and
prioritizes accepted links over pending candidates to avoid double counting.

The default `--term-window 0` reads all available history. `--dry-run` never
installs schemas or changes mapping rows. JSON reports include every profile/
campus/course label, accepted target or missing reason, review counts, source
counts/fingerprints, identity changes, course transitions, prior research outcomes by profile and unresolved legacy supplement evidence.
Reports contain source-derived identifiers; keep them outside Git, for example
under ignored `data/local/rmp/`.

To apply the exact result of a reviewed audit, use a new output path for the apply report. This uses the installed schema and the same PostgreSQL advisory lock as the scheduled mapping job.

```sh
umask 077
pnpm rmp:mappings --require-schema --dry-run --audit-report /tmp/rmp-plan.json
plan_sha=$(python3 -c 'import json; print(json.load(open("/tmp/rmp-plan.json"))["plan_sha256"])')
pnpm rmp:mappings --require-schema --audit-report /tmp/rmp-applied.json --expected-plan-sha256 "$plan_sha"
```

The guarded run rereads the source and refuses to write if the plan or its baseline changed. A committed run writes a receipt next to its apply report. For deliberately reviewed identity exceptions, pass the same optional `--reviewed-identities <file>` to both runs. It accepts a JSON object whose keys are `RMP_ID:OSU_USERNAME` and whose values explain the official evidence with source links. Exact repeats preserve the existing decision. Omit this option for unattended operation.

After successful scheduled catalog synchronization/pruning, the existing workflow
runs `--require-schema`. That mode requires installed migrations and indexes and
performs no DDL. New official labels, reviews and faculty facts are incorporated
on the next scheduled refresh. RMP collection still requires its separate existing
authorization; reconciliation makes no external RMP requests.

Unreconciled SQLite supplements remain excluded from scores until a genuine RMP
review ID can be established. An apparent missing record is not sufficient reason
to invent an ID or include a possible duplicate.

## Validation

```sh
python3 -m unittest discover -s tests/rmp -p 'test_*.py'
RMP_INTEGRATION_TESTS=1 node --env-file=.env.local --test tests/rmp/course-matching.integration.test.mjs
```

Integration checks compare all accepted course labels with source review IDs,
verify no duplicate course/campus reviews or altered catalog numbers, and exercise
the actual summary/pagination queries across all six campuses. They also verify
the independent selected-teacher and course-history scopes. The real-data browser
flow is `tests/rmp/course.browser.mjs`; it uses the existing Playwright environment
variables and `GUIDE_TEST_BASE_URL` to check course → RMP tab → database → rendered
reviews at desktop/mobile widths. API responses are not mocked.


[Administration, durable manual overrides and operational audit](administration.md)
