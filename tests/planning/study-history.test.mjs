import test from "node:test";
import assert from "node:assert/strict";
import { fixture, clause, course, record } from "./reference-fixtures.mjs";
import { collegeHours } from "../../src/lib/planning/degree-college.ts";
import {
  solveReference,
  applyReferenceSchedule,
  studySnapshot,
} from "../../src/lib/planning/reference-solver.ts";
import {
  summarizeSeasons,
  historyIndex,
} from "../../src/lib/planning/study-offering-evidence.ts";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
const code = "STATS 1101.01H";
const terms = ["1248", "1258", "1268"];
const build = (states, latest = false, key = code) => {
  const f = fixture(key, {
    terms: ["1268", "1272"],
    [key]: { terms: latest ? ["1268", "1272"] : ["1272"] },
    options: { honors: true, start: "1278", count: 1, forecast: true },
  });
  const { publishedAt: asOf, publication } = f.catalog;
  f.history = {
    state: "ready",
    version: "history-v1",
    pages: [
      {
        campus: "COL",
        career: "UGRD",
        version: "history-v1",
        asOf,
        publication,
        page: 0,
        nextPage: null,
        terms: terms.map((term) => ({
          term,
          complete: true,
          publishedAt: asOf,
        })),
        entries: states.map((state, i) => ({
          term: terms[i],
          state,
          code: key,
          courseId: key,
          offering: "1",
          title: key + " title",
          credits: 3,
        })),
      },
    ],
  };
  return f;
};
const O = "offered",
  U = "unknown",
  A = "absent",
  X = "ambiguous";
test("A12 | known denominator, recency preserves missing calendar years", () => {
  for (const [states, observed, known, reason] of [
    [[O, O, O], 3, 3, "regular"],
    [[U, U, O], 1, 1, "limited"],
    [[O, O, A], 2, 3, "recent_absence"],
    [[O, U, U], 1, 1, "old"],
    [[A, A, A], 0, 3, "unavailable"],
    [[U, X, U], 0, 0, "ambiguous"],
  ]) {
    const s = summarizeSeasons(
      "1268",
      states.map((state, i) => ({ term: terms[i], state })),
    );
    assert.equal(s.reason, reason);
    assert.equal(s.known, known);
    assert.equal(s.observed, observed);
    assert.equal(s.coverage, known / 3);
    assert.equal(s.recencySupport === null, known === 0);
  }
  const s = summarizeSeasons("1268", [
    { term: "1248", state: O },
    { term: "1268", state: A },
    { term: "1268", state: A },
  ]);
  assert.equal(s.known, 2);
  assert.ok(Math.abs(s.recencySupport - 0.49 / 1.49) < 1e-9);
  assert.equal(
    summarizeSeasons("1268", [], { ruleSeason: "8" }).reason,
    "rule_season",
  );
});
test("A12 | recent absence enables a lower-confidence simulation with contemporary restrictions only", () => {
  const f = build([O, O, A]);
  const before = structuredClone(f.catalog);
  const p = solveReference(f);
  assert.equal(p.picks.length, 1);
  const a = p.picks[0];
  assert.equal(a.term, "1278");
  assert.equal(a.credits, null);
  assert.equal(a.estimatedHours, 3);
  assert.equal(a.observedTerm, "1258");
  assert.equal(a.history.reason, "recent_absence");
  assert.equal(p.scenarioOnly, true);
  assert.equal(studyExportV2(f, p, "en").review.apply, "scenario_only");
  assert.throws(
    () =>
      applyReferenceSchedule(f, { ...p, scenarioOnly: false }, () => "x", {
        acknowledge: true,
        drafts: true,
      }),
    /invalid_placement|confirm_conditions/,
  );
  assert.deepEqual(f.catalog, before);
  f.catalog.offerings[0].rules = [clause(course("OTHER 1234"))];
  assert.equal(solveReference(f).picks.length, 0);
  f.options.forecast = false;
  assert.equal(solveReference(f).picks.length, 0);
});
test("A12 | absence, identity drift, unaccepted years and missing outcomes never invent a scheduled class", () => {
  for (const change of [
    (f) => (f.options.start = "1268"),
    (f) => (f.options.forecast = false),
    (f) => (f.history.pages[0].career = "GRAD"),
    (f) => (f.history.pages[0].campus = "MNS"),
    (f) => (f.history.pages[0].version = "foreign"),
    (f) => (f.history.pages[0].publication = "old"),
    (f) =>
      f.history.pages[0].terms.forEach(
        (t) => (t.publishedAt = "2030-01-01T00:00:00Z"),
      ),
    (f) => f.history.pages[0].terms.forEach((t) => (t.complete = false)),
    ...["code", "courseId", "offering", "title", "credits"].map(
      (k) => (f) => f.history.pages[0].entries.forEach((r) => (r[k] = "bad")),
    ),
  ]) {
    const f = build([O, O, A]);
    change(f);
    assert.equal(solveReference(f).picks.length, 0, String(change));
  }
  for (const states of [
    [A, A, A],
    [U, X, U],
    [O, U, U],
    [U, U, U],
  ])
    assert.equal(solveReference(build(states)).picks.length, 0);
});
test("A12 | fresh catalog wins, outage falls back and a version change prevents stale apply", () => {
  const f = build([O, O, O], true);
  const p = solveReference(f);
  assert.equal(p.picks[0].history.observed, 3);
  assert.equal(p.picks[0].credits, null);
  f.history.version = "v2";
  assert.notEqual(p.key, studySnapshot(f));
  assert.throws(() => applyReferenceSchedule(f, p, () => "x"), /stale/);
  f.history = { state: "unavailable", pages: [], version: "" };
  assert.equal(solveReference(f).picks[0].observedTerm, "1268");
  f.options.start = "1268";
  assert.equal(solveReference(f).picks[0].credits, 3);
});
test("A12 | incomplete snapshot is unknown, contradictory observations stay ambiguous", () => {
  const f = build([O, O, O], true),
    page = f.history.pages[0];
  page.terms[0].complete = false;
  page.entries.push({ ...page.entries[1], state: A });
  const summary = historyIndex(f).summary(code, "1278", "COL");
  assert.deepEqual(
    summary.observations.map((x) => x.state),
    [U, X, O],
  );
  assert.equal(summary.known, 1);
  assert.equal(historyIndex(f).summary(code, "1278", "MNS"), undefined);
});
test("A12 | a cancelled season has no usable credits and forecast ranking favors repeated evidence", () => {
  const f = build([O, O, A]);
  f.history.pages[0].entries[2].credits = null;
  assert.equal(solveReference(f).picks[0]?.history.reason, "recent_absence");
  const g = fixture(
    { options: ["TEST 1100", "TEST 1101"] },
    {
      terms: ["1268", "1272"],
      options: { start: "1278", count: 1, forecast: true },
    },
  );
  g.history = structuredClone(f.history);
  const page = g.history.pages[0];
  page.entries = g.catalog.offerings
    .filter((r) => r.term === "1268")
    .flatMap((r) =>
      terms.map((term, i) => ({
        code: r.code,
        courseId: r.courseId,
        offering: r.offering,
        title: r.title,
        term,
        credits: 3,
        state: r.code === "TEST 1100" && i < 2 ? U : O,
      })),
    );
  assert.equal(solveReference(g).picks[0].code, "TEST 1101");
});
test("A12 | program catalog metadata out of order cannot resurrect a renamed or conflicting identity", () => {
  const f = build([O, O, A]);
  f.catalog.offerings.push({ ...f.catalog.offerings[0], title: "renamed" });
  for (const dir of [false, true]) {
    if (dir) f.catalog.offerings.reverse();
    assert.equal(solveReference(f).picks.length, 0);
  }
});
test("A12 | v2 describes evidence with bounded states and no raw records, run identifiers or assumptions of registration", () => {
  const f = build([O, O, A]);
  const p = solveReference(f);
  const raw = p.picks[0].history;
  raw.observations[0].raw = "PRIVATE_MARKER";
  raw.observations[0].studentId = "PRIVATE_MARKER";
  const d = studyExportV2(f, p, "zh"),
    course = d.terms[0].courses[0];
  assert.equal(d.sources.find((s) => s.id === course.sourceId).kind, "history");
  assert.deepEqual(
    course.history.observations.map((r) => r.state),
    [O, O, A],
  );
  assert.equal(course.history.known, 3);
  assert.equal(course.history.observed, 2);
  assert.ok(course.history.simulationOnly);
  assert.ok(!/PRIVATE_MARKER|history-v1/.test(JSON.stringify(d)));
  assert.deepEqual(
    course.history,
    studyExportV2(f, p, "en").terms[0].courses[0].history,
  );
});
test("A12 | ambiguous publication is not overridden by previous seasons, full class still counts as offered", () => {
  const f = build([O, O, O], true);
  f.catalog.offerings[0].status = "ambiguous";
  f.options.start = "1268";
  assert.equal(solveReference(f).picks.length, 0);
  f.options.start = "1278";
  assert.equal(solveReference(f).picks.length, 0);
  f.catalog.offerings[0].status = "fixed";
  assert.equal(solveReference(f).picks[0].history.observed, 3);
});
test("A12 | rolling folds never see future corrections or use missing truths to inflate precision", async () => {
  const { rollingBacktest } =
    await import("../../scripts/planning/history-backtest.mjs");
  const identity = {
    campus: "MNS",
    career: "UGRD",
    code,
    courseId: "1",
    offering: "1",
    program: "SYN",
    critical: true,
  };
  const rows = [O, O, A, O, U].map((state, i) => ({
    ...identity,
    term: String(1248 + 10 * i),
    state,
    publishedAt: 2024 + i + "-07-01T00:00:00Z",
  }));
  const testCases = [
    ...rows,
    { ...rows[2], state: O, publishedAt: "2027-09-01T00:00:00Z" },
    { ...rows[2], campus: "COL", state: O },
  ];
  const folds = rollingBacktest(testCases);
  const hit = folds.find((x) => x.term === "1278");
  assert.equal(hit.legacy.missed, 1);
  assert.equal(hit.legacy.criticalMissed, 1);
  assert.equal(hit.history.hit, 1);
  assert.equal(hit.history.knownTruth, 1);
  assert.equal(folds.find((x) => x.term === "1288").history.unknownTruth, 1);
  assert.deepEqual(rollingBacktest([...testCases].reverse()), folds);
});
test("A12 | an unknown latest class record cannot become a seasonal draft from the catalog alone", () => {
  for (const states of [
    [U, U, U],
    [O, O, U],
    [U, X, U],
    [O, O, X],
  ]) {
    const f = build(states, true);
    for (const entry of f.history.pages[0].entries)
      if (entry.state !== O) entry.credits = null;
    assert.equal(solveReference(f).picks.length, 0, states.join());
    f.options.start = "1268";
    assert.equal(solveReference(f).picks[0].credits, 3);
    f.options.start = "1278";
    f.history.pages[0].entries = [];
    assert.equal(solveReference(f).picks[0].observedTerm, "1268");
    f.history = undefined;
    assert.equal(solveReference(f).picks[0].observedTerm, "1268");
  }
});
test("A12 | a catalog-only entry with all sections cancelled cannot supply the observedTerm", () => {
  const f = build([O, O, A], true);
  f.history.pages[0].entries[2].credits = null;
  const p = solveReference(f);
  assert.equal(p.picks[0].observedTerm, "1258");
  assert.equal(p.scenarioOnly, true);
  f.history.pages[0].entries[0].state = U;
  f.history.pages[0].entries[1].state = U;
  assert.equal(solveReference(f).picks.length, 0);
});
test("A12 | historical picks and reservations contribute only to forecast college hours", () => {
  const key = "CSE 2123";
  const f = build([O, O, A], true, key);
  f.history.pages[0].entries[2].credits = null;
  Object.assign(f.tree.program, {
    college: "Arts and Sciences",
    code: "HISTORY-BA",
    degree: "Bachelor of Arts",
    category: "major",
  });
  f.options.degree = {
    entry: "1268",
    graduation: "1278",
    education: "auto",
    admission: "admitted",
    complete: false,
  };
  for (const reserved of [false, true]) {
    if (reserved) record(f, key, "planned", "Autumn2027", null);
    const p = solveReference(f);
    assert.equal((reserved ? p.reservations : p.picks)[0].observedTerm, "1258");
    assert.equal(p.scenarioOnly, true);
    const hours = collegeHours(f, p);
    assert.deepEqual(hours.unknownCodes, []);
    for (const ledger of [hours.upper, hours.approved, hours.regular]) {
      assert.equal(ledger.forecast, 3);
      assert.equal(ledger.earned, 0);
      assert.equal(ledger.planned, 0);
    }
    assert.deepEqual(
      collegeHours(f, { ...p, publication: "old" }).unknownCodes,
      [key],
    );
  }
});
test("A12 | preserve a validated one-season draft across a history outage but invalidate the old preview", () => {
  const f = build([U, U, O], true);
  Object.assign(f.options, {
    degree: {
      entry: "1268",
      graduation: "1278",
      education: "legacy",
      admission: "admitted",
      complete: false,
    },
  });
  const p = solveReference(f);
  assert.equal(p.picks[0].credits, null);
  const plan = applyReferenceSchedule(f, p, () => "draft-id", {
    drafts: true,
    acknowledge: true,
  });
  const re = solveReference({ ...f, plan });
  assert.equal(re.reservations[0].history.observed, 1);
  assert.ok(!re.blockedByExisting);
  f.history = { state: "unavailable", version: "", pages: [] };
  assert.throws(
    () =>
      applyReferenceSchedule(f, p, () => "draft-id", {
        drafts: true,
        acknowledge: true,
      }),
    /stale_preview/,
  );
  assert.equal(
    solveReference({ ...f, plan }).reservations[0].observedTerm,
    "1268",
  );
});
