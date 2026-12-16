// Reproducible benchmark for public degree scenarios. Only grading reads example schedules.
import assert from "node:assert/strict";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { planningHorizon } from "../../src/lib/planning/degree-policy.ts";
import { degreeTarget } from "../../src/lib/planning/degree-targets.ts";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import {
  referenceEdition,
  referenceUrl,
} from "../../src/lib/planning/reference-model.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { loadStudyCatalog } from "../../src/lib/planning/study-catalog.ts";
import { measure, summarize } from "./study-comparison.mjs";

// The pace arms change one preference only. Math and light are the original
// hard limits and remain separately replayable.
const pace = {
  gentle: { quantitative: "gentle" },
  coding: { coding: "gentle" },
  confident: { quantitative: "confident" },
};
export const studyScenarios = [
  "default",
  "math",
  "light",
  ...Object.keys(pace),
];

const usage = `node scripts/planning/run-study-comparison.mjs
  (--snapshot-dir DIR | --base-url ORIGIN [--save-snapshot DIR] | --verify REPORT.json)
  [--cohort development|holdout|all] [--scenario ${studyScenarios.join("|")}] [--report FILE.json]

Defaults to development and default. Only --base-url enables public GETs.
Use existing output directories outside the checkout. Files are never overwritten.
--verify regrades saved results with the same cohort and scenario, without solving.`;
const periods = planningHorizon("1268", 8, false);
const json = async (file) => JSON.parse(await readFile(file, "utf8"));
const repo = fileURLToPath(new URL("../../", import.meta.url));

async function external(dir) {
  const path = await realpath(dir);
  const diff = relative(repo, path);
  assert(
    diff === ".." || diff.startsWith(".." + sep),
    "Output must be outside the checkout",
  );
  return path;
}

async function settings(args) {
  const { values: v } = parseArgs({
    args,
    options: Object.fromEntries(
      [
        "snapshot-dir",
        "base-url",
        "save-snapshot",
        "verify",
        "cohort",
        "scenario",
        "report",
      ].map((k) => [k, { type: "string" }]),
    ),
  });
  const { cohort = "development", scenario = "default", verify, report } = v;
  const snapshot = v["snapshot-dir"],
    base = v["base-url"],
    save = v["save-snapshot"];
  assert(
    Object.values(v).every(Boolean) &&
      [snapshot, base, verify].filter(Boolean).length === 1,
    usage,
  );
  assert(
    ["development", "holdout", "all"].includes(cohort) &&
      studyScenarios.includes(scenario),
    usage,
  );
  assert((!save || base) && !(verify && report), usage);
  const origin = base && new URL(base);
  if (origin)
    assert(
      ["http:", "https:"].includes(origin.protocol) &&
        origin.href === origin.origin + "/",
      "Expected a public origin without credentials, path or parameters",
    );
  return {
    cohort,
    scenario,
    snapshot,
    origin,
    verify,
    save: save && (await external(save)),
    report:
      report &&
      join(await external(dirname(resolve(report))), basename(report)),
  };
}

// Cache only this run's public semester responses. The loader checks the
// edition, publication, scope, rules and projected program rows on every use.
function publicSource(config, publication, request) {
  const cache = new Map(),
    pending = new Map();
  async function transport(path, init) {
    const url = new URL(path, config.origin || "https://offline.invalid");
    const q = url.searchParams,
      view = q.get("view");
    const name =
      view === "workload"
        ? `workload-${q.get("campus")}-${q.get("term")}-${q.get("career")}.json`
        : `${view}-${q.get("program")}-${q.get("version")}${view === "catalog" ? "-COL" : ""}.json`;
    const key = publication + path;
    if (cache.has(key)) return new Response(cache.get(key));
    let body;
    if (config.snapshot) body = await readFile(join(config.snapshot, name));
    else {
      const response = await request(url, init);
      assert(
        response.status === 200 && !response.redirected,
        "Unavailable public response for " + name,
      );
      body = await response.text();
    }
    if (view === "workload") cache.set(key, body);
    if (config.save) pending.set(name, body);
    return new Response(body);
  }
  async function save() {
    for (const [name, data] of pending)
      await writeFile(join(config.save, name), data, { flag: "wx" });
    pending.clear();
  }
  return { transport, save };
}

function identity({ id, code, title, college, version, versionLabel, sample }) {
  return { id, code, title, college, version, versionLabel, sample };
}

// No course lists, milestones, award statistics, reference credits or
// suggested placement may cross this boundary into the solver.
function question(example) {
  const { tracks, language } = example.scenario;
  const path = /^0(?:\.\d{6})*$/;
  assert(
    Object.entries(tracks).every(
      ([group, choice]) =>
        path.test(group) &&
        typeof choice === "string" &&
        path.test(choice) &&
        choice.startsWith(group + "."),
    ),
    "Invalid track",
  );
  assert(
    language === undefined ||
      (typeof language === "string" &&
        /^(?:[A-Z][A-Z& ]{1,11}|proficiency)$/.test(language)),
    "Invalid language",
  );
  return { ...identity(example), tracks: { ...tracks }, language };
}

function options({ tracks, language, versionLabel }, program, scenario) {
  const light = scenario === "light",
    math = scenario === "math";
  return {
    start: "1268",
    count: 8,
    forecast: true,
    summer: false,
    limit: light ? 14 : 18,
    sensitive: light
      ? ["MATH", "STAT", "PHYSICS"]
      : math
        ? ["MATH", "STAT"]
        : [],
    heavyLimit: light || math ? 1 : 20,
    honors: false,
    priorCredits: 0,
    degree: {
      entry: "1268",
      graduation: "1302",
      admission: "1268",
      education: "auto",
      entryReady: true,
      complete: true,
      target: degreeTarget(program, "1268", versionLabel).hours,
      ...(pace[scenario] && { pace: { ...pace[scenario] } }),
      tracks,
      ...(language && { language }),
    },
  };
}

function validateProgram(item, program) {
  const { id, code, title, college, career, category, degree, hold } = program;
  assert.deepEqual(
    [id, code, title, college, career, category, hold],
    [item.id, item.code, item.title, item.college, "UGRD", "major", false],
    "Program mismatch for " + item.id,
  );
  assert(typeof degree === "string" && degree.length, "Missing degree");
  return { id, code, title, college, career, category, degree, hold };
}

async function solveCases(questions, manifest, source, solve) {
  const results = [];
  let terms;
  for (const item of questions) {
    const signal = AbortSignal.timeout(60000);
    const response = await source.transport(
      referenceUrl({ view: "tree", program: item.id, version: item.version }),
      {
        method: "GET",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        cache: "no-store",
        signal,
      },
    );
    const tree = await response.json();
    const program = validateProgram(item, tree.program);
    assert(
      tree.edition === manifest.edition &&
        tree.version.id === item.version &&
        tree.version.label === item.versionLabel &&
        tree.program.campuses.includes("COL"),
      "Tree mismatch for " + item.id,
    );
    const { catalog } = await loadStudyCatalog(
      tree,
      "COL",
      [],
      signal,
      source.transport,
    );
    assert(
      catalog.publication === manifest.publication &&
        catalog.publishedAt === manifest.publishedAt,
      "Publication mismatch for " + item.id,
    );
    terms ??= catalog.terms;
    assert.deepEqual(catalog.terms, terms, "Published terms changed");
    await source.save();
    const input = {
      tree,
      catalog,
      plan: emptyPlan(),
      options: options(item, tree.program, manifest.scenario),
    };
    const plan = solve(input);
    results.push({ ...identity(item), program, options: input.options, plan });
  }
  return results;
}

// A practicum is an unresolved workload reservation. It must not enter
// the credited picks or silently turn into an ordinary booked course.
function validateReservations({ code, versionLabel, plan }) {
  const paths = new Set();
  for (const t of plan.terms) {
    if (t.reservedHours === undefined && t.practicum === undefined) continue;
    const r = t.practicum;
    const seminar = t.term.endsWith("8")
      ? "SOCWORK 4188.01"
      : "SOCWORK 4188.02";
    assert(
      code === "SOCWORK-BS" &&
        versionLabel === "AU2024" &&
        r?.code === "SOCWORK 4189" &&
        r.hours === 5 &&
        t.reservedHours === r.hours &&
        r.seminar === seminar &&
        typeof r.path === "string" &&
        r.path &&
        !paths.has(r.path) &&
        plan.picks.some(
          (p) =>
            p.term === t.term && p.code === seminar && p.conditional === true,
        ) &&
        !plan.picks.some((p) => p.code === r.code) &&
        plan.gaps.some(
          (g) =>
            g.kind === "practicum" && g.path === r.path && g.title === r.code,
        ),
      "Invalid practicum reservation for " + code + " " + t.term,
    );
    paths.add(r.path);
  }
  assert.equal(
    plan.gaps.filter((g) => g.kind === "practicum").length,
    paths.size,
    "Missing or duplicate practicum reservation for " + code,
  );
}

// Regrading has no catalog. Reject contradictory provenance when it was
// recorded. Older results with no observation are labelled separately in
// the viewer. The independent snapshot audit also verifies availability.
function validObservation({ term, observedTerm, credits, estimatedHours }) {
  if (credits != null && estimatedHours !== undefined) return false;
  if (observedTerm === undefined) return true;
  if (typeof observedTerm !== "string" || !/^1\d{2}[28]$/.test(observedTerm))
    return false;
  return credits == null
    ? observedTerm < term && observedTerm[3] === term[3]
    : observedTerm === term;
}

function grade(examples, manifest, results) {
  assert(
    Array.isArray(results) && results.length === examples.length,
    "Wrong cohort size",
  );
  const rows = examples.map((example, i) => {
    const r = results[i],
      plan = r.plan;
    assert.deepEqual(
      identity(r),
      identity(example),
      "Wrong program, version or cohort order",
    );
    validateProgram(example, r.program);
    assert.deepEqual(
      r.options,
      options(question(example), r.program, manifest.scenario),
      "Scenario mismatch",
    );
    assert.equal(
      plan.publication,
      manifest.publication,
      "Wrong plan publication",
    );
    assert(
      typeof plan.limited === "boolean" &&
        [plan.terms, plan.picks, plan.gaps, plan.degree ?? []].every(
          Array.isArray,
        ),
      "Malformed study result",
    );
    // A bounded search can return no placements. Keep the failed case in
    // the denominator, but never score an arbitrary subset of terms.
    if (
      plan.terms.length ||
      plan.picks.length ||
      !plan.limited ||
      !plan.gaps.length
    )
      assert.deepEqual(
        plan.terms.map((t) => t.term),
        periods,
        "Wrong planning horizon",
      );
    assert(
      plan.terms.every(
        (t) => Number.isFinite(t.load) && t.load >= 0 && t.locked === 0,
      ),
      "Invalid term load",
    );
    assert(
      plan.picks.every(
        (p) =>
          periods.includes(p.term) &&
          typeof p.code === "string" &&
          Array.isArray(p.review) &&
          (p.campus === undefined || p.campus === manifest.campus) &&
          validObservation(p) &&
          Number.isFinite(p.credits ?? p.estimatedHours) &&
          (p.credits ?? p.estimatedHours) >= 0,
      ),
      "Invalid placement",
    );
    validateReservations(r);
    return measure(example, { ...plan, options: r.options });
  });
  return { manifest, results, rows, summary: summarize(rows) };
}

export async function runComparison(
  args,
  corpus,
  { request = fetch, solve = solveReference } = {},
) {
  const config = await settings(args);
  const { edition, publication, publishedAt, cases } = corpus;
  assert(
    edition === referenceEdition &&
      typeof publication === "string" &&
      publication.trim() &&
      Number.isFinite(Date.parse(publishedAt)),
    "Invalid comparison publication",
  );
  const ids = new Set();
  for (const item of cases) {
    assert(
      ["development", "holdout"].includes(item.sample) &&
        !ids.has(item.id) &&
        [item.id, item.version].every(
          (n) => Number.isInteger(n) && n > 0 && n <= 999999999,
        ),
      "Invalid cohort membership",
    );
    ids.add(item.id);
  }
  const examples = cases.filter(
    (c) => config.cohort === "all" || c.sample === config.cohort,
  );
  assert(examples.length, "Empty cohort");
  const manifest = {
    format: 1,
    edition,
    publication,
    publishedAt,
    cohort: config.cohort,
    scenario: config.scenario,
    campus: "COL",
    career: "UGRD",
  };
  const saved = config.verify && (await json(config.verify));
  if (config.verify)
    assert.deepEqual(saved?.manifest, manifest, "Incompatible report identity");
  const results = config.verify
    ? saved.results
    : await solveCases(
        examples.map(question),
        manifest,
        publicSource(config, publication, request),
        solve,
      );
  const report = grade(examples, manifest, results);
  if (saved && Object.hasOwn(saved, "rows"))
    assert.deepEqual(saved.rows, report.rows, "Recorded metrics disagree");
  if (saved && Object.hasOwn(saved, "summary"))
    assert.deepEqual(
      saved.summary,
      report.summary,
      "Recorded summary disagrees",
    );
  if (config.report)
    await writeFile(config.report, JSON.stringify(report) + "\n", {
      flag: "wx",
    });
  return report;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.includes("--help")) console.log(usage);
  else
    try {
      const corpus = await json(
        new URL("../../tests/planning/study-examples.json", import.meta.url),
      );
      const { manifest, summary } = await runComparison(args, corpus);
      console.log(JSON.stringify({ manifest, summary }, null, 2));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
}
