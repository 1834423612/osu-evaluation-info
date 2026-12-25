# Four-year comparison and save/reopen checks

[简体中文](../zh-CN/planning/benchmark.md) · [Planner](guide.md) · [Evidence](reference.md) · [Testing](../testing.md)

The frozen comparison covers Columbus undergraduate programs. Its six scenarios reuse the same programs. Report the number of changed suggestions separately from invalid saved records. The [offline checks](../testing.md) include synthetic campus transitions, verified pairing, workload and course order. They do not establish accuracy on unseen regional catalogs.

## Interpreting the results

The first full run on December 15, 2026 used 30 undergraduate trees in `20261212-r02` and the catalog published December 14, 2026 at 02:14 UTC. Selection used awards by CIP from [IPEDS 2023–24 completions](https://nces.ed.gov/ipeds/datacenter/data/C2024_A.zip) with `UNITID=204796`, `AWLEVEL=5`, `MAJORNUM=1` and `CTOTALT`. We included varied colleges, requirement structures and available evidence. CIP counts can span several programs. This sample cannot establish the 30 most requested majors.

Three independent groups used departmental schedules, handbooks and requirements to design eight-term AI simulations before comparison. The 119 citations use 89 URLs. We could read 68 directly or via redirects, check 11 through public indexing and identify 10 login-gated BDP links. OSU has not certified the assembled plans. Of 1,232 placements, 1,230 have fixed same-season catalog units and two reserve space for Social Work fieldwork. Historical proposals, old numbers and printed credits cannot override the current catalog.

The solver receives program, version, track and language choices. The synthetic undergraduate attends Columbus from Autumn 2026 through Spring 2030 with no summers or transfer work. The simulation assumes entry readiness and admission in Autumn 2026. Individual examples may have additional clinical or admission assumptions. Summer and Autumn 2026 and Spring 2027 provide catalog evidence. Later terms use seasonal projections. Regional feasibility and personal progress have separate tests. Example courses, deadlines and ordering pairs go to the grader. Inspect sources, assumptions and course lists in `tests/planning/study-examples.json`.

| First default run | On time | Milestones present | Tied or reversed / comparable pairs | Mean absolute term load error |
| --- | ---: | ---: | ---: | ---: |
| Previous workflow, 30 | 109/352 | 198/352 | 25/138 | 8.79 |
| Development, 24 | 218/281 | 230/281 | 1/174 | 0.85 |
| First holdout, 6 | 51/71 | 62/71 | 3/51 | 0.83 |
| Combined, 30 | 269/352 | 292/352 | 4/225 | 0.84 |

The previous workflow at `b3f2eb4b` primarily covered major requirements. GE and supplemental catalog coverage account for some of the change. After the first evaluation, holdout observations informed fixes for same-number courses across subjects, scoped prerequisites and save/reopen discrepancies. Subsequent comparisons measure regression behavior. Reserve fresh, unseen programs to assess generalization again.

The release rerun reached 270/352 milestones on time. Of 334 pairs, 226 had both courses and one was tied or reversed. Mean absolute load error was 0.85 credits. All 30 default drafts reopened consistently. With math set to harder, quantitative stacking fell from 32 to 19 and quantitative courses from 113 to 104. Coverage changed from 292 to 291 milestones. Hard caps changed unresolved suggestions on reopening in 1 of 30 math runs and 19 of 30 light runs. None of the 180 replays duplicated a course or invalidated a saved commitment.

The bounded search reached the example credit floor in 28 default cases. Psychology was three credits short and Social Work was four short before variable fieldwork. Seven plans had open gaps. The automated rule scan left 50 review flags and 1,060 manual findings in default drafts. It cannot certify admission, grades, substitutions or degree completion. For Information Systems, choosing MATH 1131 in place of the example’s MATH 1151 loses a literal milestone even though this version accepts either calculus course.

## Run locally

Use Node 24 in the repository root on Linux or WSL. Set `SNAPSHOT` to the trusted frozen public inputs and `REPORT_DIR` to an existing writable directory outside the checkout. Inputs are 30 tree, 30 catalog and three workload JSON files with a checksum manifest. The first manifest has SHA-256 `dbec6ff3ba1e5c3d881558c352e056aba307ccf6ec78c3fdf57ce31df66450df`. No accounts, personal backups, logs or raw HAR files are needed.

```sh
set -eu
: "${SNAPSHOT:?}" "${REPORT_DIR:?}"
(cd "$SNAPSHOT" && sha256sum -c --quiet SHA256SUMS)
out=$(mktemp -d "$REPORT_DIR/study-XXXXXXXX")
node scripts/planning/generate-simulated-examples.mjs --check
node scripts/planning/check-study-examples.mjs --snapshot-dir "$SNAPSHOT" --cohort all --json > "$out/ai-review.json"
changed=0
for s in default gentle confident coding math light
do
  node scripts/planning/run-study-comparison.mjs --snapshot-dir "$SNAPSHOT" --cohort all --scenario "$s" --report "$out/$s.json"
  node scripts/planning/run-study-comparison.mjs --verify "$out/$s.json" --cohort all --scenario "$s"
  node scripts/planning/check-study-examples.mjs --snapshot-dir "$SNAPSHOT" --cohort all --solver-report "$out/$s.json" --json > "$out/$s-review.json"
  node scripts/planning/recheck-study-schedules.mjs --snapshot-dir "$SNAPSHOT" --cohort all --scenario "$s" > "$out/$s-recheck.json" || changed=1
done
node scripts/planning/render-study-comparison.mjs --cohort all --report "$out/default.json" --math "$out/math.json" --light "$out/light.json" --gentle "$out/gentle.json" --coding "$out/coding.json" --confident "$out/confident.json" --out "$out/comparison.html"
echo "$out"
test "$changed" -eq 0
```

`default` caps terms at 18 credits. `gentle` and `confident` change perceived math and data difficulty in opposite directions. `coding` marks programming harder. `math` limits MATH and STAT to one combined per term. `light` includes PHYSICS and caps terms at 14 credits, so 112 credits is the maximum. It tests how an infeasible scenario is reported. Quantitative stacking sums courses beyond the first MATH, STAT, STATISTICS, PHYSICS or BUSOBA course in each term. Read that metric alongside total quantitative courses and milestone coverage.

`--verify` regrades only. The reopen check also saves, serializes, reloads and solves again. A changed case leaves the final command nonzero. Inspect additions, gaps and changed terms in `*-recheck.json`. Separate changed suggestions under hard limits from invalid placements. Read errors, review flags and manual rules in `*-review.json`. Reaching the credit floor cannot establish graduation. Reservations contribute to workload but never to earned credits. Same-term pairs count against a preferred order. Inspect alternate prerequisite routes separately.

## Refresh

Preserve the old inputs and hashes. Only for a trusted public origin, substitute `--base-url ORIGIN --save-snapshot DIR` for `--snapshot-dir` on the first solve. This enables public GETs. When the catalog changes, check versions, suffixes, terms, credit ranges, availability and exclusions. Create a new batch with fresh hashes. Changing the timestamp alone is insufficient. Run `node scripts/planning/generate-simulated-examples.mjs` and inspect the allowlisted public projection. Exclude all student records, session identifiers and completion states.

### Compare a release candidate

Keep the baseline and candidate in separate directories. Match the snapshot hashes, program version, scenario, seed and node limits. Record additions, dropped coverage, term loads, review reasons, invalid placements and replay changes separately for every major. Use both nine locked entries and a six-entry control to distinguish reproducing a choice from discovering it. Check an isolated process with five warmups and 30 trials. Report p50 and p95 for successful solves, timeouts and memory independently. A feasible section combination proves nothing about later terms. A changed recommendation still requires investigation even if the placements are legal.
