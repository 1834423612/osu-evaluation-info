import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runComparison } from "../../scripts/planning/run-study-comparison.mjs";
import {
  measure,
  summarize,
} from "../../scripts/planning/study-comparison.mjs";
import { referenceEdition } from "../../src/lib/planning/reference-model.ts";
import { planningHorizon } from "../../src/lib/planning/degree-policy.ts";
import { fixture } from "./reference-fixtures.mjs";

const origin = "https://example.invalid";
const online = ["--base-url", origin];
const periods = planningHorizon("1268", 8, false);
const major = "MATH 1148";

async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), "study-comparison-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function synthetic() {
  const f = fixture(
    { children: [major] },
    {
      terms: ["1268", "1272"],
      [major]: { tags: [], min: 3, max: 3 },
    },
  );
  Object.assign(f.tree.program, {
    category: "major",
    career: "UGRD",
    college: "Arts and Sciences",
    degree: "Bachelor of Science",
  });
  const example = (id, sample) => ({
    id,
    sample,
    code: "TEST" + id + "-BS",
    title: "Synthetic",
    college: "Arts and Sciences",
    version: 100 + id,
    versionLabel: f.tree.version.label,
    scenario: {
      tracks: {},
      language: "FRENCH",
      target: 999,
      interests: ["SECRET"],
    },
    minimum: 145,
    terms: periods.map((_, i) => (i ? [] : [major])),
    units: periods.map((_, i) => (i ? [] : [3])),
    milestones: [[major, 1]],
    edges: [],
  });
  const corpus = {
    edition: referenceEdition,
    publication: f.catalog.publication,
    publishedAt: f.catalog.publishedAt,
    cases: [
      example(1, "development"),
      example(2, "development"),
      example(3, "holdout"),
    ],
  };
  const calls = [],
    inputs = [];
  const runtime = {
    request: async (url, init) => {
      calls.push({ url, init });
      const q = new URL(url).searchParams;
      const id = Number(q.get("program"));
      if (q.get("view") === "tree") {
        const tree = structuredClone(f.tree);
        Object.assign(tree.program, { id, code: example(id).code });
        Object.assign(tree.version, {
          id: 100 + id,
          treeId: 100 + id + ".11111222223333344444",
        });
        return Response.json(tree);
      }
      if (q.get("view") === "catalog")
        return Response.json({
          ...f.catalog,
          programId: id,
          versionId: 100 + id,
        });
      const term = q.get("term");
      return Response.json({
        publication: f.catalog.publication,
        edition: referenceEdition,
        campus: "COL",
        career: "UGRD",
        term,
        offerings: f.catalog.offerings.filter((r) => r.term === term),
      });
    },
    solve(input) {
      inputs.push(input);
      return {
        publication: f.catalog.publication,
        terms: periods.map((term, i) => ({ term, load: i ? 0 : 3, locked: 0 })),
        picks: [{ code: major, term: periods[0], review: [], credits: 3 }],
        gaps: [],
        degree: [],
        limited: false,
      };
    },
  };
  return { f, corpus, runtime, calls, inputs };
}

test("default development run sends only public identifiers, reuses workloads and isolates grading data", async () => {
  const { corpus, runtime, calls, inputs } = synthetic();
  Object.defineProperty(corpus.cases[2], "terms", {
    get: () => assert.fail("read excluded schedule"),
  });
  const report = await runComparison(online, corpus, runtime);
  assert.equal(report.summary.programs, 2);
  assert.equal(report.summary.onTime, 2);
  assert.equal(report.summary.deficit, 284);
  assert.equal(calls.length, 6);
  assert.equal(
    calls.filter((c) => String(c.url).includes("view=workload")).length,
    2,
  );
  for (const { url, init } of calls) {
    assert.match(
      String(url),
      /^https:\/\/example\.invalid\/api\/planning\/reference\?view=(?:tree|catalog|workload)&/,
    );
    assert.doesNotMatch(String(url), /FRENCH|SECRET|1148|program=3/);
    assert.equal(init.method, "GET");
    assert.equal(init.credentials, "omit");
    assert.equal(init.referrerPolicy, "no-referrer");
    assert.equal(init.redirect, "error");
  }
  assert.equal(inputs.length, 2);
  assert.deepEqual(Object.keys(inputs[0]).sort(), [
    "catalog",
    "options",
    "plan",
    "tree",
  ]);
  assert.deepEqual(inputs[0].options, {
    start: "1268",
    count: 8,
    forecast: true,
    summer: false,
    limit: 18,
    sensitive: [],
    heavyLimit: 20,
    honors: false,
    priorCredits: 0,
    degree: {
      entry: "1268",
      graduation: "1302",
      admission: "1268",
      education: "auto",
      entryReady: true,
      complete: true,
      target: 121,
      tracks: {},
      language: "FRENCH",
    },
  });
});

test("holdout and non-default loads require explicit choices", async () => {
  for (const [cohort, n, scenario, limit, sensitive] of [
    ["holdout", 1, "math", 18, ["MATH", "STAT"]],
    ["all", 3, "light", 14, ["MATH", "STAT", "PHYSICS"]],
  ]) {
    const { corpus, runtime, inputs } = synthetic();
    const report = await runComparison(
      [...online, "--cohort", cohort, "--scenario", scenario],
      corpus,
      runtime,
    );
    assert.equal(report.summary.programs, n);
    assert.equal(inputs[0].options.limit, limit);
    assert.equal(inputs[0].options.heavyLimit, 1);
    assert.deepEqual(inputs[0].options.sensitive, sensitive);
  }
});

test("student preferences are isolated from subject caps, replay exactly and do not mutate earlier reports", async (t) => {
  const base = synthetic();
  const baseline = await runComparison(online, base.corpus, base.runtime);
  const dir = await temp(t);
  for (const [scenario, pace] of [
    ["gentle", { quantitative: "gentle" }],
    ["coding", { coding: "gentle" }],
    ["confident", { quantitative: "confident" }],
  ]) {
    const { corpus, runtime } = synthetic();
    const file = join(dir, scenario + ".json");
    const args = ["--scenario", scenario];
    const report = await runComparison(
      [...online, ...args, "--report", file],
      corpus,
      runtime,
    );
    for (const [i, r] of report.results.entries()) {
      const options = baseline.results[i].options;
      assert.deepEqual(r.options, {
        ...options,
        degree: { ...options.degree, pace },
      });
      assert(!Object.hasOwn(options.degree, "pace"));
    }
    const replay = await runComparison(["--verify", file, ...args], corpus);
    assert.deepEqual(replay, report);
    await assert.rejects(
      runComparison(["--verify", file, "--scenario", "math"], corpus),
      /identity/,
    );
    delete report.results[0].options.degree.pace;
    await writeFile(file, JSON.stringify(report));
    await assert.rejects(
      runComparison(["--verify", file, ...args], corpus),
      /scenario/i,
    );
  }
});

test("deadlines, overlap and ordered pairs require the complete course code", () => {
  const a = "CSE 1223.01",
    b = "CSE 2231",
    c = "CSE 3231";
  const ex = {
    id: 1,
    code: "TEST",
    minimum: 9,
    terms: periods.map((_, i) => ([a, b, c][i] ? [[a, b, c][i]] : [])),
    units: periods.map((_, i) => (i < 3 ? [3] : [])),
    milestones: [
      [a, 1],
      [b, 2],
      [c, 3],
    ],
    edges: [
      [a, b],
      [b, c],
    ],
  };
  const plan = {
    terms: periods.map((term, i) => ({
      term,
      load: [3, 6][i] ?? 0,
      locked: 0,
    })),
    picks: ["CSE 1223.02", b, c].map((code, i) => ({
      code,
      term: periods[i ? 1 : 0],
      credits: 3,
      review: [],
    })),
    gaps: [],
    limited: true,
  };
  const r = measure(ex, plan);
  assert.equal(r.overlap, 2);
  assert.equal(r.onTime, 2);
  assert.deepEqual(r.changed, [{ code: a, target: 1, at: null }]);
  assert.equal(r.comparable, 1);
  assert.deepEqual(r.reversed, [[b, c]]);
  assert.equal(summarize([r]).orderedPct, 0);
});

test("stack measures placements beyond the first and reserved workload cannot close a credit gap", () => {
  const { corpus } = synthetic();
  const plan = {
    terms: periods.map((term, i) => ({
      term,
      load: i ? 0 : 11,
      reservedHours: i ? undefined : 5,
      locked: 0,
    })),
    picks: ["STAT 1450", "MATH 1151", "PHYSICS 1250"].map((code, i) => ({
      code,
      term: periods[0],
      credits: i === 0 ? 3 : 4,
      review: [],
    })),
    degree: [],
    gaps: [],
    limited: false,
    options: { limit: 14 },
  };
  const row = measure(corpus.cases[0], plan),
    s = summarize([row]);
  assert.equal(s.stacked, 2);
  assert.equal(s.peak, 3);
  assert.equal(s.credits, 11);
  assert.equal(s.deficit, 134);
  assert.equal(row.band, 1);
  assert.equal(row.balanced, 1);
  assert.equal(row.over, 1);
  assert(row.reconcile);
});

test("regrading an explicitly selected synthetic cohort keeps the same scope and real solver output", async (t) => {
  const file = join(await temp(t), "held.json");
  const { corpus, runtime } = synthetic();
  const scope = ["--cohort", "holdout", "--scenario", "light"];
  const original = await runComparison(
    [...online, ...scope, "--report", file],
    corpus,
    { request: runtime.request },
  );
  assert.equal(original.results.length, 1);
  assert.equal(original.results[0].plan.terms.length, 8);
  await assert.rejects(runComparison(["--verify", file], corpus), /identity/);
  await assert.rejects(
    runComparison(["--verify", file, "--cohort", "holdout"], corpus),
    /identity/,
  );
  const verified = await runComparison(["--verify", file, ...scope], corpus);
  assert.deepEqual(verified.rows, original.rows);
  assert.deepEqual(verified.summary, original.summary);
});

test("a public snapshot can be replayed and the report regraded without any network", async (t) => {
  const dir = await temp(t);
  const file = join(dir, "out.json");
  const { corpus, runtime } = synthetic();
  const saved = await runComparison(
    [...online, "--save-snapshot", dir, "--report", file],
    corpus,
    runtime,
  );
  assert.deepEqual((await readdir(dir)).sort(), [
    "catalog-1-101-COL.json",
    "catalog-2-102-COL.json",
    "out.json",
    "tree-1-101.json",
    "tree-2-102.json",
    "workload-COL-1268-UGRD.json",
    "workload-COL-1272-UGRD.json",
  ]);
  const request = () => assert.fail("offline fetch");
  const replay = await runComparison(["--snapshot-dir", dir], corpus, {
    ...runtime,
    request,
  });
  assert.deepEqual(replay, saved);
  const verify = () =>
    runComparison(["--verify", file], corpus, {
      request,
      solve: () => assert.fail("offline solve"),
    });
  assert.deepEqual(await verify(), saved);
  const raw = JSON.parse(await readFile(file, "utf8"));
  await writeFile(file, "null");
  await assert.rejects(verify(), /report identity/i);
  await writeFile(
    file,
    JSON.stringify({ manifest: raw.manifest, results: raw.results }),
  );
  assert.deepEqual(await verify(), saved);
  for (const edit of [
    (r) => r.results.pop(),
    (r) => {
      r.results[1] = r.results[0];
    },
    (r) => {
      r.results[0].version++;
    },
    (r) => {
      r.results[0].sample = "holdout";
    },
    (r) => {
      r.results[0].plan.publication = "other";
    },
    (r) => {
      r.results[0].options.degree.target = 145;
    },
    (r) => {
      r.results[0].plan.terms[0].term = "1302";
    },
    (r) => {
      r.results[0].plan.picks[0].term = "1308";
    },
    (r) => {
      r.results[0].plan.picks[0].credits = "3";
    },
    (r) => {
      // Recorded credits cannot be treated as published in another term.
      r.results[0].plan.picks[0].observedTerm = "1258";
    },
    (r) => {
      Object.assign(r.results[0].plan.picks[0], {
        observedTerm: "1262",
        credits: null,
        estimatedHours: 3,
      });
    },
    (r) => {
      Object.assign(r.results[0].plan.picks[0], {
        observedTerm: "1268",
        credits: null,
        estimatedHours: 3,
      });
    },
    (r) => {
      Object.assign(r.results[0].plan.picks[0], {
        observedTerm: "1268",
        estimatedHours: 3,
      });
    },
    (r) => {
      r.results[0].plan.picks[0].campus = "MNS";
    },
    (r) => {
      r.results[0].plan.gaps = { length: 0 };
    },
    (r) => {
      r.results[0].plan.limited = "false";
    },
    (r) => {
      r.manifest.edition = "other";
    },
    (r) => {
      r.manifest.cohort = "all";
    },
    (r) => {
      r.manifest.publication = "other";
    },
    (r) => {
      r.summary.programs++;
    },
    (r) => {
      r.rows[0].picks++;
    },
  ]) {
    const altered = structuredClone(raw);
    edit(altered);
    await writeFile(file, JSON.stringify(altered));
    await assert.rejects(verify());
  }
});

test("reject wrong program, publication, version or edition before solving", async () => {
  for (const edit of [
    (x) => {
      x.corpus.edition = "old";
    },
    (x) => {
      x.corpus.publication = "other";
    },
    (x) => {
      x.corpus.publishedAt = "2025-01-01T00:00:00Z";
    },
    (x) => {
      x.corpus.cases[0].version++;
    },
    (x) => {
      x.corpus.cases[0].code = "OTHER";
    },
    (x) => {
      x.corpus.cases[0].versionLabel = "old";
    },
    (x) => {
      x.corpus.cases[1].id = 1;
    },
    (x) => {
      x.f.tree.edition = "old";
    },
    (x) => {
      x.f.tree.program.career = "GRAD";
    },
    (x) => {
      x.f.catalog.campus = "MNS";
    },
  ]) {
    const x = synthetic();
    edit(x);
    await assert.rejects(runComparison(online, x.corpus, x.runtime));
    assert.equal(x.inputs.length, 0);
  }
});

test("CLI rejects implicit network, unsafe origins, ambiguous switches and outputs in the checkout", async () => {
  const { corpus, runtime, calls } = synthetic();
  for (const args of [
    [],
    ["--base-url", "https://person:secret@example.invalid"],
    [...online, "--cohort", "other"],
    [...online, "--scenario", "other"],
    [...online, "--snapshot-dir", "."],
    [...online, "--verify", "file.json"],
    ["--snapshot-dir", ".", "--save-snapshot", "."],
    [...online, "--report", "package.json"],
    [...online, "--save-snapshot", "."],
  ])
    await assert.rejects(runComparison(args, corpus, runtime));
  assert.equal(calls.length, 0);
});
