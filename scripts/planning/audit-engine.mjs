#!/usr/bin/env node
// Only synthetic cases are replayable. Reject arbitrary course records and private attachments.
import { parseArgs } from "node:util";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  realpathSync,
  statSync,
  appendFileSync,
} from "node:fs";
import { dirname, join, resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { z } from "zod";
import { simulateSchedule } from "../../src/lib/planning/simulation.ts";
import {
  examples,
  check,
  course,
  oracle,
  preferences as pref,
} from "../../tests/planning/oracle/sections.mjs";

const root = realpathSync(fileURLToPath(new URL("../../", import.meta.url)));
const sha = (body) => createHash("sha256").update(body).digest("hex");
const suites = z.enum(["exact", "adversarial"]);
const record = z.strictObject({
  suite: suites,
  seed: z.int().min(0).max(4294967295),
  i: z.int().min(0).max(49999),
  fixtureHash: z.string().regex(/^[0-9a-f]{64}$/),
});
function readOptions() {
  const { values: v } = parseArgs({
    options: {
      suite: { type: "string" },
      seed: { type: "string" },
      cases: { type: "string" },
      out: { type: "string" },
      replay: { type: "string" },
      shrink: { type: "boolean" },
    },
  });
  const number = (x, min, max) =>
    z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.int().min(min).max(max))
      .parse(x);
  if (
    !v.out ||
    (v.shrink && !v.replay) ||
    (v.replay && (v.suite || v.seed || v.cases))
  )
    throw Error();
  const out = resolve(v.out);
  const rel = relative(root, realpathSync(dirname(out)));
  if (!isAbsolute(rel) && rel !== ".." && !rel.startsWith("../")) throw Error();
  if (v.replay) {
    if (!statSync(v.replay).isFile() || statSync(v.replay).size > 1024)
      throw Error();
    const input = record.parse(JSON.parse(readFileSync(v.replay, "utf8")));
    return { ...input, out, shrink: v.shrink, count: input.i + 1 };
  }
  const suite = z.enum(["exact", "adversarial", "mutation"]).parse(v.suite);
  if (suite === "mutation" && (v.seed || v.cases)) throw Error();
  return {
    suite,
    out,
    seed: number(v.seed ?? "20261223", 0, 4294967295),
    count: number(v.cases ?? "1000", 1, 50000),
  };
}
function shrink(courses, failed) {
  let minimal = structuredClone(courses);
  for (const target of ["courses", "sections", "meetings"]) {
    let reduced = true;
    while (reduced) {
      reduced = false;
      const sizes =
        target === "courses"
          ? [minimal.length]
          : minimal.map((c) => c.sections.length);
      outer: for (const [j, n] of sizes.entries())
        for (let k = n - 1; k >= 0; k--) {
          if (n === 1 && target !== "meetings") continue;
          const copy = structuredClone(minimal);
          if (target === "courses") copy.splice(k, 1);
          else if (target === "sections") copy[j].sections.splice(k, 1);
          else {
            if (!copy[j].sections[k].meetings.length) continue;
            copy[j].sections[k].meetings.pop();
          }
          if (failed(copy)) {
            minimal = copy;
            reduced = true;
            break outer;
          }
        }
    }
  }
  return minimal;
}
function mutations() {
  const tests = "tests/planning/simulation-exact.test.mjs";
  const run = (hook) =>
    spawnSync(
      process.execPath,
      [
        ...(hook
          ? ["--import", "data:text/javascript," + encodeURIComponent(hook)]
          : []),
        "--test",
        "--test-reporter=tap",
        tests,
      ],
      { cwd: root, encoding: "utf8", timeout: 60000 },
    );
  const baseline = run();
  if (
    baseline.status !== 0 ||
    !/^# pass [1-9]/m.test(baseline.stdout) ||
    !/^# skipped 0$/m.test(baseline.stdout)
  )
    throw Error();
  const changes = [
    [
      "slice48",
      "section-search",
      "options.push(option)",
      "if(options.length===48)return;options.push(option)",
      "S1",
    ],
    [
      "ignore-date",
      "meeting-calendar",
      "sharedDate(a,b,closed)!==false",
      "true",
      "S2",
    ],
    [
      "buffer-equality",
      "meeting-calendar",
      "a.start<b.end+buffer",
      "a.start<=b.end+buffer",
      "buffer equality",
    ],
    [
      "empty-witness",
      "simulation",
      "return{...best,report",
      "return {...best,choices:[],report",
      "S1",
    ],
    [
      "false-proof",
      "simulation",
      'limited.size?"unknown":"infeasible"',
      'limited.size?"infeasible":"infeasible"',
      "display, search",
    ],
  ];
  return changes.map(([id, file, before, after, name]) => {
    const hook = `import {registerHooks} from "node:module";
    registerHooks({load(url,context,next){
       const r=next(url,context)
       if(url.endsWith("/planning/${file}.ts")){
         const source=String(r.source), pattern=/\\S/g
         const compact=source.match(pattern).join("")
         const offset=compact.indexOf(${JSON.stringify(before)})
         if(offset<0)throw Error("missing mutation target")
         let start=-1,end=0,pos=0
         for(const m of source.matchAll(pattern)){
           if(pos===offset)start=m.index
           pos+=m[0].length
           if(pos===offset+${before.length}){end=m.index+m[0].length;break}
         }
         if(start<0||end<=start)throw Error("invalid mutation target")
         r.source=source.slice(0,start)+${JSON.stringify(after)}+source.slice(end)
       }
       return r
    }})`;
    const r = run(hook);
    const killed =
      r.status === 1 &&
      r.stdout.includes("not ok ") &&
      r.stdout
        .split("not ok ")
        .some(
          (line) =>
            /^\d+ - /.test(line) &&
            line.split("\n")[0].includes(name) &&
            line.includes("ERR_ASSERTION"),
        );
    return {
      caseId: id,
      expected: name,
      actual: killed ? "killed" : "survived",
      error: killed ? null : "survived",
    };
  });
}
function audit() {
  const options = readOptions();
  const { out, seed, suite, count } = options;
  mkdirSync(out, { mode: 0o700 });
  mkdirSync(join(out, "failures"));
  function save(name, data) {
    writeFileSync(join(out, name), JSON.stringify(data, null, 2) + "\n", {
      flag: "wx",
    });
  }
  const summary = {
    suite,
    seed,
    total: 0,
    feasible: 0,
    infeasible: 0,
    found: 0,
    miss: 0,
    invalid: 0,
    limited: 0,
    unknown: 0,
    failures: 0,
    orderFlip: 0,
    unsupported: 0,
  };
  const times = [];
  const version = sha(
    [
      "simulation",
      "section-search",
      "solver-budget",
      "meeting-calendar",
      "simulation-availability",
    ]
      .map((name) =>
        readFileSync(join(root, "src/lib/planning", name + ".ts"), "utf8"),
      )
      .join("\n"),
  );
  const manifest = {
    version,
    head: execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
    }).trim(),
    generator: sha(
      readFileSync(join(root, "tests/planning/oracle/sections.mjs")),
    ),
    node: process.version,
    scope: "section",
    suite,
    seed,
    preferences: pref,
  };
  save("manifest.json", manifest);
  function emit(row) {
    summary.total++;
    if (row.error) summary.failures++;
    appendFileSync(join(out, "cases.jsonl"), JSON.stringify(row) + "\n");
  }
  if (suite === "mutation") {
    for (const row of mutations()) emit(row);
    // A known failing input with an irrelevant third course exercises the reducer even when the solver has no misses.
    const original = [
      course(1, [...Array(48).fill([0]), [1]]),
      course(2, [[0]]),
      course(3, [[2]]),
    ];
    const loses = (cs) =>
      oracle(cs).legal.size > 0 &&
      !oracle(cs.map((c) => ({ ...c, sections: c.sections.slice(0, 48) })))
        .legal.size;
    const minimal = shrink(original, loses);
    if (
      !loses(minimal) ||
      minimal.length !== 2 ||
      minimal[0].sections.length !== 49
    )
      throw Error();
    save("shrink.json", { original, minimal });
  } else
    for (const { courses: cs, i, subSeed } of examples(
      seed,
      count,
      suite === "adversarial",
    )) {
      if (options.i !== undefined && i !== options.i) continue;
      const fixtureHash = sha(JSON.stringify(cs)),
        caseId = suite + "-" + seed + "-" + i;
      if (options.fixtureHash && fixtureHash !== options.fixtureHash)
        throw Error();
      const input = { suite, i, seed, fixtureHash };
      const truth = oracle(cs);
      const start = performance.now();
      const result = simulateSchedule(cs, {}, pref);
      times.push(performance.now() - start);
      const reverse = simulateSchedule(cs.toReversed(), {}, pref);
      const failure =
        check(cs, result, truth) ?? check(cs.toReversed(), reverse, truth);
      const flip = result.report.result !== reverse.report.result;
      const error = failure ?? (flip ? "order" : null);
      if (error) {
        save("failures/" + caseId + ".json", input);
        const repeat = (xs) => {
          const expected = oracle(xs);
          return (
            (check(xs, simulateSchedule(xs, {}, pref), expected) ??
              check(
                xs.toReversed(),
                simulateSchedule(xs.toReversed(), {}, pref),
                expected,
              )) === error
          );
        };
        const stable = [0, 1, 2].every(() => repeat(cs));
        save("failures/" + caseId + ".evidence.json", {
          stable,
          original: cs,
          minimal: options.shrink && stable ? shrink(cs, repeat) : undefined,
        });
      }
      if (truth.legal.size) {
        summary.feasible++;
        if (failure === "miss") summary.miss++;
        else if (!failure) summary.found++;
      } else summary.infeasible++;
      if (result.report.limitedBy.length) summary.limited++;
      if (result.report.result === "unknown") summary.unknown++;
      if (flip) summary.orderFlip++;
      if (error === "unsupported") summary.unsupported++;
      if (
        error &&
        ["false-witness", "invalid-alternative", "identity"].includes(error)
      )
        summary.invalid++;
      emit({
        ...input,
        caseId,
        subSeed,
        version,
        scope: "section",
        oracle: truth.legal.size ? "feasible" : "infeasible",
        actual: result.report.result,
        objective: result.alternatives[0]?.score ?? null,
        limits: result.report.limitedBy,
        counters: result.report.counters,
        error,
        firstDivergence: error ? "returned schedule" : null,
        replay:
          "node scripts/planning/audit-engine.mjs --suite " +
          suite +
          " --seed " +
          seed +
          " --cases " +
          (i + 1) +
          " --out NEW_DIRECTORY",
      });
    }
  if (!summary.total) throw Error();
  times.sort((a, b) => a - b);
  save("timings.json", {
    unit: "ms",
    samples: times.length,
    p50: times[Math.floor(times.length * 0.5)],
    p95: times[Math.floor(times.length * 0.95)],
    max: times.at(-1),
  });
  save("skips.json", []);
  save("coverage.json", {
    ...summary,
    denominator: "independent synthetic inputs, permutations not counted",
  });
  save("summary.json", summary);
  writeFileSync(
    join(out, "review.md"),
    "# Section audit\n\n" +
      suite +
      " · " +
      summary.total +
      " synthetic cases · " +
      summary.failures +
      " failed.\n",
  );
  console.log(JSON.stringify(summary));
  if (summary.failures) process.exitCode = 1;
}
try {
  audit();
} catch {
  console.error(
    "Section audit failed. Check arguments, test discovery, synthetic replay and unused external output directory.",
  );
  process.exitCode = 2;
}
