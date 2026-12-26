# Course timing and multi-term search

[简体中文](../zh-CN/planning/degree-search.md) · [Planner](guide.md) · [Evidence](reference.md) · [Testing](../testing.md)

## Reading a preview

Start with credits and term loads. Select a bar to reach the schedule and a course to inspect the forecast evidence. **Settings** edits the route and workload. **Export plan** opens a preview before any download. A subtotal counts deduplicated, calculable hours including labeled estimates. Courses with unknown hours are excluded. The target is a reference for planning. The effective specialization term is the first term to which that track's rules apply.

Schedule settings stay above the preview. **Preview schedule** and **View results** take you to the term loads. Reopening the planner or editing a setting recalculates the preview in place and keeps your focus in the form.

The browser remembers your planning view, last choice of settings or results, check filters, alternative views and export format. Choosing results highlights the shortcut without changing the order of the page. Valid link parameters take priority. These display preferences exclude term filters, student information, acknowledgments and solver output.

Existing courses with missing hours use the exact fixed credits for their term, campus, academic career and full course code. Recorded enrollment hours take precedence. Development sandboxes with the release02 reference also check unique, verified matches for courses omitted from the sample catalog. These unit values can fill a workload gap without adding sections or changing saved records. Historical offerings and draft estimates cannot confirm current credits.

**Course timing** shows possible terms on the selected route. The count is an upper bound. A course offered twice can have several terms between its first and last offering. The planner checks unconditional prerequisite cycles and shared terms, including the credit load of a simultaneous group. An alternative that can satisfy a rule independently can remove a dependency. The counts do not certify open seats, class times, admission or graduation.

**Skip this term** reruns both the original and changed problem on the device. It excludes only that course in that term and permits other compiled routes. A delay is stated only when both earliest finishes are proved within the selected window and no unresolved evidence limits the comparison. A forecast or incomplete search yields an estimate or a request to extend the window. Closing the panel cancels the comparison. Only a separate review and save can modify the plan.

**Use reviewed course order** starts off. When enabled, the browser requests public program, version, campus, career and term dimensions with no individual course list or grades. Reviewed examples can break a tie between two published courses with equal load and unchanged constraints. The comparison shows both terms, source, reference edition, catalog publication and knowledge release. Conflicts require review. A missing service, truncated response, unsupported version label or mismatched release leaves the base schedule available. The browser retries a mixed edition once. Restoring or saving rechecks the same inputs. Turn the option off and regenerate to use the original ordering. No grade or admission requirement can be waived this way.

The preview follows the selected campus for each term at Columbus, Lima, Mansfield, Marion, Newark or Wooster. Without approval, suggested Columbus courses after a move stay tentative. A Columbus term can include another selected campus only from the chosen start term. Recheck availability and permissions after changing the route. Course order examples apply only to matching campus offerings.

**Cross-campus drafts and later terms.** With forecasting on, a single future draft missing from its campus's same-season catalog can block a prerequisite chain. The degree planner may try a Columbus visit for that course from year two, keeping the regional home campus. It checks for 30 dated, projected institutional credits before that term and fewer than half the term's credits at Columbus. Review [Ohio State advising guidance](https://advising.osu.edu/sites/default/files/uploads/Faculty/Transfer-Return-Withdraw/main-categories-of-regional-std-enrollments-in-COL-courses_170308-1pgus9z.pdf#page=1) with your advisor. Confirm credits earned after high school, cumulative OSU GPA, college requirements, travel and permission before enrolling.

**Why adjust this course?** shows the original term, campus and courses with prerequisites to review. Opening it leaves the schedule intact. **Try a later term** checks up to three eligible terms on the original campus route. If a later term cannot produce an equally complete schedule, the planner explains why it kept the cross-campus suggestion.

If an existing course blocks the search, **Schedule incomplete** shows credits on record and the target while the graduation projection is unavailable. Registered and completed courses remain in place. Saving a proposed change requires review and creates a separate plan. Check graduation eligibility separately.

## Changing the preview

Open **Alternatives** or **Swap or bundle** under a suggestion. The planner derives choices from the selected audit, distinct course options and the campus catalogs. For example, a six-credit group can offer several pairs of three-credit courses. **Bundles** shows a sample of combinations. Search by subject or course title, or select courses individually. A GE candidate uses catalog attributes and the applicable theme rules. A listing alone cannot establish eligibility.

The term button shows earlier or cross-campus options. Choose a term to rerun the schedule with that specific course and campus. Other terms may rebalance. A dashed outline marks a moved course or another teaching campus. Confirm transport, registration and online availability when sections open. See [college requirements](college-entry.md). A failed change leaves the previous preview intact. Undo a change or clear custom choices without resetting the rest of your settings. Only explicit choices are saved on this device. A new catalog or a changed plan may invalidate them.

## Scope and limits

- The route compiler retains 12 alternatives initially. If it reports truncation and the evaluated alternatives all have gaps, it retries with width 48. Pass `{maxWidth:12}` to `solveReference` to disable this retry. A single route above 180 variables is skipped while smaller routes are evaluated. A search with no complete witness reports unknown. Its diagnostic gaps are specific to that preview.
- The allocator uses a 200,000-node total budget, an intermediate frontier cap of 50,000 states and a worker time guard. The beam widths are 4,096 for up to 7 variables, 128 for 8–17, 48 for 18–54, 20 for 55–84 and 8 for 85–180. On interruption a partial assignment is returned only after validating it with all outstanding choices omitted. Existing locks are mandatory.
- `report` covers only route placement. `search` counts intermediate generated combinations, discarded and duplicate combinations, distinct final routes, evaluated routes, oversized routes and unfinished evaluations separately. The objective lists lock conflicts, missing required courses, route gaps, omissions, caution, route cost, timing, load and mix. `timing` records upper bounds and necessary downstream courses. These diagnostics belong to the preview. The personal backup format is unchanged.

## Independent checks

Run in the repository root with Node 24. Use a fresh output directory under an existing external report folder.

```sh
node --test tests/planning/reference-solver-*.test.mjs
node scripts/planning/audit-degree.mjs --seed 20261223 --cases 300 --out "$REPORT_DIR/degree"
PLANNING_ORTOOLS_PYTHON=/absolute/path/to/venv/bin/python \
  node scripts/planning/audit-degree.mjs --seed 20261223 --cases 300 --cp --out "$REPORT_DIR/degree-cp"
```

The offline audit accepts a 32-bit unsigned seed and 1–10,000 synthetic cases. It independently enumerates exact course counts, AND/OR prerequisites, ordering, fractional hours, slots and omissions. It compares every compiled alternative at the production width and a wider width. Run the same seed and case count in a new folder to replay. The optional CP-SAT run needs a local Python with OR-Tools. It checks both strict and partial coverage per route. A skipped, unsupported or unproved required comparison cannot pass. No student plan, network or database is used.

| CP-SAT capability     | Boundary                                                                                                                                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Coverage              | Up to 100 problems per batch, 180 variables, 128 slots per variable and 1–12 terms. Strict selects one slot per course. Partial explicitly represents each omission.                                                                                                                                         |
| Identity and evidence | Course, term, campus and slot ID. A missing slot ID uses the input position. Locks already count in base. Standing checks prior hours, inter-term changes and provisional reservations only within the compiled projection.                                                                                  |
| Objective             | Minimize required omissions when optional seats exist, total omissions, review cost and load plus timing. Fix each proven optimum before the next stage. Non-negative credits use millionths, rounded half up to tenths for load cost.                                                                       |
| Limits                | Each stage uses one worker, seed 20261212, three seconds and 200,000 conflicts. The result includes status, bounds and branches. Guided objectives, mixed workload, practicum and out-of-range integers are unsupported. A compiled assignment cannot prove the accuracy of its source or degree completion. |

## Choosing and rechecking a route

The solver compares complete placements after checking the term's campus totals, unmatched requirements and credit floor. A lower workload score cannot override a known conflict. Up to three assignments per route can enter comparison. A bounded shortlist can miss another valid option. For a truncated pool the solver can widen from 12 to 48 routes when the initial result fails the visit check or misses an explicit target.

Before a change is saved, the planner rebuilds the selected route at its recorded width, reconstructs the assignment and checks hours, degree rows, prerequisites and teaching campuses again. A changed witness calls for recalculation. The internal witness stays out of the public download.

The maximum applies starting with the first term you select. Set a lower figure under **Workload preference** to favor lighter terms while keeping your original maximum. A label on each affected term shows the excess over that preference. Clear the optional field to remove it. A locked overload still needs a change to the plan or to the hard maximum.

### Enrollment and degree rules

Use the term's teaching campus for credit totals, even for a fully online course. Regional visitors can compare additional Columbus courses and tied workloads only within their selected terms. An approval-dependent comparison cannot be applied. The single-course and second-year defaults are conservative product limits. Never derive approval from a billing split. Only dated prior work can establish the planning threshold. Missing high-school dates, grades or registration evidence require review. [Campus change](https://campuschange.osu.edu/process.html) and [Fisher admission](https://fisher.osu.edu/undergraduate/admissions/current-buckeyes) use different evidence.

An effective specialization is independent of college admission. Registration evidence is scoped to the selected offering. The audit uses the degree version at entry. Explicit applicable corrections can retire older evidence. Conflicting paths stay visible for advising. Edits and saves re-run term checks against the current inputs.

### What if a course is missed?

The first three risk checks share up to 1.5 seconds after preview. Expand a course for deeper analysis. Exclusion can move it earlier. Missing it freezes unaffected work through that term and moves unearned corequisites together. Losing a specific offering leaves other locations eligible. Forced terms, changed admission dates and unlocking a future plan are isolated experiments. The main result and saved credits do not change.

A candidate window counts distinct terms. Confirmed windows need a complete scheduling witness. An optional extension adds two regular terms without enabling summer. The reported end of a conditional schedule is not necessarily the earliest possible end. An empty delay means it was not proved. Nodes, time and evidence can each limit the search. Confirm transfer, grade and program assumptions separately.

### Seasonal evidence

The original catalog remains authoritative for published terms. The optional history reader asks for public campus, career and page only. Each page must use the same publication time and accepted run vector. Unknown years keep their calendar positions. A full class counts as offered. A catalog row alone does not establish an available section.

An active timetable section counts even when the archive omits live seat data. Cancelled and inactive sections do not count as active. If the entire campus and career lack section statuses for a term, the planner can still make a labeled single-season forecast from the catalog. When the term has evidence but the latest entry for a particular course is unknown or ambiguous, the planner withholds that suggestion.

For unpublished terms the planner shows up to three prior observations of the same season. A recently cancelled offering with older support is a comparison only. If history fails to load, the previous single-season forecast remains available and labeled. After an edit or before saving, the browser refreshes the evidence and checks the version. V2 exports include counts and public observation states, excluding run IDs, internal scores and raw records.

### Optional multi-year comparison

With forecasting on, select **Use same-season history** and regenerate. This option starts off. It uses published grades, student enrollment and regional timetables to estimate future offerings. The browser requests up to 200 public degree options per batch, with their campus, career, full code, course ID and offering. It never sends the student's grades, selected courses or individual audit. Only unambiguous matches enter the worker. Editing, reopening and saving refresh the evidence. A failed request, timeout or mixed version discards this channel. To restore the original order, clear the option and regenerate. The build setting `NEXT_PUBLIC_WAHO_STUDY_DISABLED=historyEvidence` disables both history readers.

Policy `same-season-2` can suggest an unpublished term when the catalog omits that entire season. Both most recent matching seasons must show released grades or enrolled students. The current catalog must uniquely identify the same course, campus and career, with consistent title, fixed credits, tags and rules. The archive query must succeed with no known observations for the season. A cancellation, identity conflict or failed lookup prevents this addition. Summers require a separate opt-in. Current catalog rules and estimated workload still apply, including prerequisite, campus, timing and credit limits. The course detail distinguishes the source term for rules from the evidence of past offerings. A forecast creates no official section or earned credit.

When the original objectives tie, both schedules must be free of gaps, approval-only scenarios and unmet credit targets. The planner can replace one forecast elective within the same requirement, term and campus. It can also swap the terms of two forecasts on one campus if both show repeated evidence in their new seasons and both scores increase. Credits, workload, checks, degree results and other placements stay the same. The proposal identifies the original choice whenever the order changes.

The window ends at the earlier of the latest published catalog term and the planning date's season (January, May and August cutoffs in UTC). Five years cover gaps beyond the three-year archive. For the five most recent matching seasons the weights are 16, 8, 4, 2 and 1. Each elapsed year halves the weight. Multiply by three for published grades or evidence of enrolled students and by one for a timetable alone, so a recent listing carries less weight than strong evidence one year older. Take the strongest signal once per year. Known archived seasons already counted by the existing policy, inferred dates, cancellations, zero enrollment and missing observations add nothing. A missing year carries no penalty. Grade values and class size never affect the score. Scores range from 0 to 93 and do not estimate probability. The largest positive gain wins, with equal gains ordered by stable route and assignment identifiers. No gain preserves the original choice.

Run the local paired checks with Node 24. The optional rolling comparison also needs Python 3.11+, an extracted, verified history package and an external JSON file of verified publication dates.

```sh
node --test tests/planning/offering-history.test.mjs tests/planning/history-holdout.test.mjs
node scripts/planning/history-backtest.mjs --seasonal "$HISTORY_DIR" "$RELEASE_DATES"
```

The date file is an array of objects with string `doc`, exact `sha256`, `url` and `publishedAt` (YYYY-MM-DD or null). Optional `lastCorrespondence` gives a separate retrospective proxy for grade releases. Omit the last argument to report the undated package alone. The script reads local files and prints aggregates and up to twelve examples to standard output. It makes no requests or database changes.

For each held-out season, pair adjacent codes in the same subject and campus that both had a record in the previous matching season. This tests ordering without assuming that those courses are interchangeable for a degree. The recent-season baseline takes the first code on a tie. The comparison uses the same five-year score as the planner. Only documents available before the first month of the target season may inform the choice. Later EARI reports and inferred records are excluded. Separately compare courses with evidence in the preceding matching season and the subset with evidence in both preceding matching seasons. Count a repeat only when grades are released or students enrolled in the held-out season. Other outcomes remain unknown. Group by term, campus and one or multiple years of prior coverage. The supplied package has no verified web publication dates, so the strict comparison has zero eligible pairs. Last correspondence dates cannot establish web publication or predictive accuracy.

### Comparing schedules and preserving choices

Compare keeps the selected program, terms, credits, locks, campus route and evidence fixed. The worker normalizes placements, evaluates up to twelve candidates and displays up to three. A different but more demanding elective may be shown without a preference label. Only completed probes count toward a comparison of the tested risk windows. A forced earlier class is shown separately with its campus. A missing result under a limit is inconclusive. Section attendance stays unknown without meeting evidence.

Use term, campus, class or elective locks to try a change. A partial adoption recomputes the entire preview from the merged locks. Undo restores the last valid in-memory preview. Only settings, choices and a placement identifier survive refresh. Reopening recalculates and requires a new confirmation. A conflicting edit from another tab blocks applying the preview. Export the current version before loading the saved settings if needed. The storage fallback verifies revisions before and after writing but lacks atomic cross-tab locking on browsers without Web Locks.

### When the target exceeds the available hours

For an empty plan in full-degree mode, a target above the sum of the term limits leaves a shortfall even if every term fills. The planner reserves up to one eighth of its node budget to check leftover spaces after the first placements. It can add up to two rounds of compatible suggestions, including smaller electives. It holds earlier placements fixed, rebuilds the branch from the same catalog and validates the combined assignment again. All passes share a deadline. Unresolved requirements and estimated hours stay visible. On save, each branch is reconstructed before any changes are written.

### Exporting a reviewed schedule

Open Export plan to freeze the current findings and course list. Open it again to include any risk checks that arrived later. JSON starts with the detailed v2 document. Choose v1 for earlier readers. Both use the first and last term in the file name and include the schema version. The PDF uses the same v2 projection. It contains searchable text, internal navigation and links to registered public sources. PDF previews are rendered from the exact bytes saved on download. PNG saves the displayed page. Generating these files runs locally. If PDF font loading fails, retry or choose PNG or JSON. A successful export does not authorize applying the plan.
