import test from "node:test";
import assert from "node:assert/strict";
import { fixture, clause, course } from "./reference-fixtures.mjs";
import * as catalog from "../../src/lib/planning/study-catalog.ts";
import {
  initialStudy,
  studyRequest,
} from "../../src/lib/planning/study-settings.ts";
import {
  recalledStudy,
  rememberStudy,
  studyScope,
  openStudySession,
  rememberStudyCopy,
} from "../../src/lib/planning/study-session.ts";
import {
  createScenario,
  scenarioPlan,
} from "../../src/lib/planning/scenarios.ts";
import { probeRisks } from "../../src/lib/planning/study-risk.ts";
import { checkStudySections } from "../../src/lib/planning/study-section-bridge.ts";
import { campusIndex } from "../../src/lib/planning/study-campus.ts";
import { workEvidence } from "../../src/lib/planning/study-workdays.ts";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
import {
  applyReferenceSchedule,
  readyProposal,
  solveReference,
  studySnapshot,
} from "../../src/lib/planning/reference-solver.ts";
import {
  readStudyJob,
  readStudyReply,
  studyJobKey,
} from "../../src/lib/planning/study-job.ts";

const a = "ACCTMIS 2100";
const b = "ACCTMIS 2200";
const pick = (f) => solveReference(f).picks.map((p) => p.code);
function term(code, strm, evidence = "grade_observed", overrides = {}) {
  return {
    campus: "MNS",
    code,
    courseId: code === a ? "30001" : "30002",
    offering: "1",
    career: "UGRD",
    term: strm,
    evidence,
    sources: [
      {
        kind: "grade",
        url: "https://foia.grades.llc/schools/osu/requests/c995479e",
      },
    ],
    ...overrides,
  };
}
function pair(rows) {
  const f = fixture(
    { options: [a, b] },
    {
      campus: "MNS",
      terms: ["1268", "1272"],
      options: {
        start: "1278",
        count: 1,
        forecast: true,
        offeringHistory: true,
      },
      [a]: { courseId: "30001" },
      [b]: { courseId: "30002" },
    },
  );
  f.tree.program.campuses = ["MNS"];
  f.offeringHistory = {
    state: "ready",
    version: "batch-1",
    publication: f.catalog.publication,
    through: "1268",
    rows,
  };
  return f;
}
const strong = [term(b, "1238"), term(b, "1248")];

function summer() {
  const f = pair(
    [
      ["1254", "b857eb39"],
      ["1264", "43eeb95c"],
    ].map(([strm, doc]) =>
      term(b, strm, "grade_observed", {
        sources: [
          {
            kind: "grade",
            url: "https://foia.grades.llc/schools/osu/requests/" + doc,
          },
        ],
      }),
    ),
  );
  f.options.start = "1274";
  f.options.summer = true;
  f.history = {
    state: "ready",
    version: "catalog-v1",
    pages: [
      {
        campus: "MNS",
        career: "UGRD",
        version: "catalog-v1",
        publication: f.catalog.publication,
        asOf: f.catalog.publishedAt,
        page: 0,
        nextPage: null,
        terms: ["1244", "1254", "1264"].map((term) => ({
          term,
          complete: true,
          publishedAt: f.catalog.publishedAt,
        })),
        entries: [],
      },
    ],
  };
  return f;
}
test("the last two strong seasons recover a missing forecast season using only an active curriculum", () => {
  const f = summer();
  f.options.campusPlan = {
    entry: "1268",
    graduation: "1274",
    education: "legacy",
    admission: "admitted",
  };
  const old = structuredClone(f.catalog);
  const result = solveReference(f);
  assert.equal(result.picks.length, 1);
  const [p] = result.picks;
  assert.equal(p.term, "1274");
  assert.equal(p.observedTerm, "1264");
  assert.equal(p.offeringHistory?.curriculumTerm, "1272");
  assert.deepEqual(p.offeringHistory?.strongYears, [2025, 2026]);
  assert.equal(p.credits, null);
  assert.equal(p.estimatedHours, 3);
  assert.equal(p.history?.observed, 2);
  assert.equal(result.terms[0].knownCredits, 0);
  assert.deepEqual(f.catalog, old);
  const doc = studyExportV2(f, result, "en");
  assert.equal(doc.sources[0].kind, "history");
  assert.equal(doc.terms[0].courses[0].history.observed, 2);
  assert.equal(doc.terms[0].courses[0].title, b + " title");
  assert.equal(doc.terms[0].courses[0].observedTerm, "1264");
  const saved = applyReferenceSchedule(f, result, () => "draft", {
    acknowledge: true,
    drafts: true,
  });
  const replay = solveReference({ ...f, plan: saved });
  assert.equal(replay.reservations[0].observedTerm, "1264");
  assert.equal(replay.reservations[0].hours, 3);
  assert.equal(replay.reservations[0].offeringHistory.curriculumTerm, "1272");
  const restored = studyExportV2({ ...f, plan: saved }, replay, "zh").terms[0]
    .courses[0];
  assert.equal(restored.title, b + " title");
  assert.equal(restored.observedTerm, "1264");
});

test("a new plan keeps opt-in locally, recomputes summer load from fresh records and never copies results or edits", () => {
  const f = summer();
  f.options.campusPlan = {
    entry: "1268",
    graduation: "1274",
    education: "legacy",
    admission: "admitted",
  };
  const plan = applyReferenceSchedule(f, solveReference(f), () => "draft", {
    acknowledge: true,
    drafts: true,
  });
  const workspace = createScenario(f.plan, "Summer", "independent", plan);
  const copy = scenarioPlan(workspace, "independent");
  const scope = studyScope("account", "independent");
  const cache = new Map();
  const store = {
    getItem: (k) => cache.get(k) ?? null,
    setItem: (k, v) => cache.set(k, v),
    removeItem: (k) => cache.delete(k),
  };
  const now = new Date("2026-12-25T00:00Z");
  const form = { ...initialStudy(copy, now, f.tree), offeringHistory: true };
  const pace = { pace: {}, challenge: "MATH", interests: "", maxHeavy: 1 };
  const settings = {
    tree: f.tree,
    form,
    pace,
    useSequence: true,
    adjustments: [{ kind: "term", code: b, term: "1274" }],
    optionId: "1-2-3",
    acknowledge: true,
    observations: f.offeringHistory,
  };
  assert.equal(rememberStudyCopy(scope, copy, settings, store), true);
  const draft = openStudySession(scope, copy, f.tree, store).draft;
  const restored = draft?.form ?? initialStudy(copy, now, f.tree);
  const request = studyRequest(
    f.tree,
    restored,
    { pace: {}, heavyLimit: 1, interests: [], sensitive: ["MATH"] },
    0,
    now,
  );
  const fresh = { ...f, plan: copy, options: request.options };
  const replay = solveReference(fresh);
  assert.equal(replay.terms[0].load, 3);
  assert.equal(replay.terms[0].blocked, false);
  assert.equal(replay.reservations[0].observedTerm, "1264");
  assert.equal(draft.mode, "auto");
  assert.equal(draft.useSequence, true);
  assert.equal(draft.pace.challenge, "MATH");
  assert.equal(draft.optionId, undefined);
  assert.equal(draft.adjustments, undefined);
  assert.doesNotMatch(
    JSON.stringify(workspace),
    /offeringHistory|foia|batch-1/,
  );
  assert.doesNotMatch(
    JSON.stringify([...cache]),
    /acknowledge|observations|foia|batch-1|ACCTMIS/,
  );
  assert.equal(
    recalledStudy(studyScope("other", "independent"), copy, f.tree, store),
    null,
  );
  assert.equal(
    recalledStudy(studyScope("account", null), copy, f.tree, store),
    null,
  );
  assert.equal(
    solveReference({ ...fresh, offeringHistory: { state: "unavailable" } })
      .terms[0].blocked,
    true,
  );
  assert.equal(
    rememberStudyCopy(
      scope,
      copy,
      { ...settings, form: { ...form, offeringHistory: false } },
      store,
    ),
    true,
  );
  assert.equal(
    recalledStudy(scope, copy, f.tree, store).form.offeringHistory,
    false,
  );
  assert.equal(
    rememberStudyCopy(scope, copy, settings, {
      ...store,
      setItem() {
        throw Error("blocked");
      },
    }),
    false,
  );
});

test("partial, stale or contradictory evidence cannot manufacture summer sections or bypass the plan", () => {
  for (const mutate of [
    (f) => (f.options.offeringHistory = false),
    (f) => (f.options.forecast = false),
    (f) => (f.options.summer = false),
    (f) => (f.options.limit = 2),
    (f) =>
      (f.options.adjustments = [{ kind: "campus", campus: "COL", code: b }]),
    (f) => f.catalog.terms.push("1274"),
    (f) => f.catalog.terms.push("1264"),
    (f) =>
      (f.catalog.offerings = f.catalog.offerings.filter((r) => r.code !== b)),
    (f) => (f.catalog.offerings.at(-1).verifiedRules = false),
    (f) =>
      f.catalog.offerings.push(
        f.catalog.offerings.find((r) => r.code === b && r.term === "1268"),
      ),
    (f) =>
      f.catalog.offerings.forEach((r) =>
        Object.assign(r, { credits: 0, max: 0, min: 0 }),
      ),
    (f) => (f.catalog.offerings.at(-1).status = "inactive"),
    (f) => (f.catalog.offerings.at(-1).courseId = "99000"),
    (f) => (f.catalog.offerings.at(-1).credits = 5),
    (f) => (f.catalog.offerings.at(-1).title = "Another course"),
    (f) => (f.catalog.offerings.at(-1).rules = [clause(course("MATH 9999"))]),
    (f) => (f.history.state = "unavailable"),
    (f) => (f.history.pages[0].publication = "stale"),
    (f) => (f.offeringHistory.state = "unavailable"),
    (f) => (f.offeringHistory.rows[0].campus = "COL"),
    (f) => (f.offeringHistory.rows[0].term = "1244"),
    (f) => (f.offeringHistory.rows[1].term = "1274"),
    (f) => (f.offeringHistory.rows[1].term = "1254"),
    (f) => (f.offeringHistory.rows[0].inferred = true),
    (f) => (f.offeringHistory.rows[0].career = "GRAD"),
    (f) => (f.offeringHistory.rows[0].offering = "2"),
    ...["unknown", "ambiguous", "absent"].map(
      (state) => (f) =>
        f.history.pages[0].entries.push({
          ...f.catalog.offerings.at(-1),
          term: "1264",
          state,
        }),
    ),
    ...["schedule_only", "listed_zero", "cancelled", "unknown"].map(
      (evidence) => (f) => (f.offeringHistory.rows[0].evidence = evidence),
    ),
  ]) {
    const f = summer();
    mutate(f);
    assert.deepEqual(pick(f), [], String(mutate));
  }
});

test("two eligible forecasts may trade seasons when timing is better supported without changing course choices or loads", () => {
  const f = fixture(
    { children: [a, b] },
    {
      campus: "MNS",
      terms: ["1268", "1272"],
      options: {
        start: "1278",
        count: 2,
        limit: 3,
        forecast: true,
        offeringHistory: true,
      },
      [a]: { courseId: "30001" },
      [b]: { courseId: "30002" },
    },
  );
  f.tree.program.campuses = ["MNS"];
  const baseline = solveReference(f);
  assert.deepEqual(
    baseline.picks.map((p) => p.code),
    [a, b],
  );
  f.offeringHistory = pair([
    term(a, "1252"),
    term(a, "1262"),
    term(b, "1248"),
    term(b, "1258"),
  ]).offeringHistory;
  const result = solveReference(f);
  assert.deepEqual(
    result.picks.map((p) => p.code),
    [b, a],
  );
  assert.deepEqual(result.terms, baseline.terms);
  assert.deepEqual(
    result.picks.map((p) => p.offeringHistory.alternative.term),
    ["1282", "1278"],
  );
  assert.deepEqual(
    result.picks.map((p) => p.credits),
    [null, null],
  );
  f.options.adjustments = [{ kind: "term", term: "1278", code: a }];
  assert.deepEqual(pick(f), [a, b]);
  delete f.options.adjustments;
  f.offeringHistory.rows[0].evidence = "schedule_only";
  assert.deepEqual(pick(f), [a, b]);
});

test("independent, same-campus same-season evidence breaks a genuine forecast tie with the displaced choice", () => {
  const f = pair([]);
  const baseline = solveReference(f);
  assert.deepEqual(pick(f), [a]);
  const before = structuredClone(f.catalog);
  f.offeringHistory.rows = strong;
  const changed = solveReference(f);
  assert.deepEqual(
    changed.picks.map((p) => p.code),
    [b],
  );
  const p = changed.picks[0];
  assert.equal(p.term, "1278");
  assert.equal(p.observedTerm, "1268");
  assert.equal(p.credits, null);
  assert.equal(p.estimatedHours, 3);
  assert.equal(p.offeringHistory.season, "AU");
  assert.equal(p.offeringHistory.latest, "1248");
  assert.equal(p.offeringHistory.risk, "repeated");
  assert.deepEqual(p.offeringHistory.years, [2023, 2024]);
  assert.deepEqual(p.offeringHistory.sources, strong[0].sources);
  assert.deepEqual(p.offeringHistory.alternative, {
    code: a,
    term: "1278",
    campus: "MNS",
    score: 0,
  });
  assert.deepEqual(changed.terms, baseline.terms);
  assert.deepEqual(changed.gaps, []);
  assert.deepEqual(f.catalog, before);
  assert.deepEqual(pick(pair([term(a, "1268"), ...strong])), [a]);
});

test("foreign identities, off-season, unknown, zero, stale and future records have no vote", () => {
  for (const row of [
    term(b, "1278"),
    term(b, "1218"),
    term(b, "1262"),
    term(b, "1264"),
    term(b, "1268", "listed_zero"),
    term(b, "1268", "unknown"),
    ...Object.entries({
      campus: "COL",
      code: "ACCTMIS 2200.02",
      courseId: "1001",
      offering: "2",
      career: "GRAD",
    }).map(([k, v]) => term(b, "1268", "grade_observed", { [k]: v })),
  ])
    assert.deepEqual(pick(pair([row])), [a], JSON.stringify(row));
  const f = pair(strong);
  f.offeringHistory.publication = "retired";
  assert.deepEqual(pick(f), [a]);
});

test("duplicates, corroborating evidence and grade values cannot multiply the vote", () => {
  const observed = term(b, "1268");
  const p = solveReference(pair([observed])).picks[0];
  assert.equal(p.code, b);
  assert.equal(p.offeringHistory.risk, "limited");
  const dupes = [
    observed,
    { ...observed, grades: [9, 1] },
    { ...observed, evidence: "grade_and_enrolled", grades: [1, 9] },
  ];
  assert.deepEqual(solveReference(pair(dupes)).picks, [p]);
  assert.deepEqual(solveReference(pair(dupes.reverse())).picks, [p]);
  const weak = term(b, "1268", "schedule_only");
  assert.equal(
    solveReference(pair([weak])).picks[0].offeringHistory.risk,
    "schedule_only",
  );
  assert.deepEqual(pick(pair([term(a, "1258"), weak])), [a]);
});

test("opt out, outage or published terms preserve the original choices and never populate a missing catalog", () => {
  for (const update of [
    (f) => {
      delete f.options.offeringHistory;
    },
    (f) => {
      f.options.offeringHistory = false;
    },
    (f) => {
      f.offeringHistory.state = "unavailable";
    },
    (f) => {
      f.options.start = "1268";
    },
    (f) => {
      f.options.forecast = false;
    },
    (f) => {
      f.catalog.offerings = f.catalog.offerings.filter((r) => r.code !== b);
    },
    (f) => {
      f.catalog.offerings.push({
        ...f.catalog.offerings.find((r) => r.code === b),
        offering: "2",
      });
    },
    ...[
      { status: "inactive" },
      { status: "variable", min: 1, max: 5, credits: null },
      { verifiedRules: false },
      { career: "Graduate" },
      { rules: [clause(course("MATH 9999"))] },
    ].map(
      (patch) => (f) =>
        f.catalog.offerings
          .filter((r) => r.code === b)
          .forEach((r) => Object.assign(r, patch)),
    ),
  ]) {
    const f = pair(strong);
    update(f);
    const without = { ...f, offeringHistory: undefined };
    assert.deepEqual(
      solveReference(f).picks,
      solveReference(without).picks,
      String(update),
    );
  }
});

test("versions invalidate solve requests, late replies and applying a forecast to a changed history batch", () => {
  const f = pair(strong);
  const task = { type: "solve", input: f };
  const job = {
    ...task,
    jobId: 1,
    key: studyJobKey(task),
    publication: f.catalog.publication,
    remainingMs: 3000,
  };
  const result = solveReference(f);
  const reply = {
    type: "solve",
    jobId: 1,
    key: job.key,
    publication: job.publication,
    ok: true,
    result,
  };
  assert.ok(readStudyJob(job));
  assert.ok(readStudyReply(job, reply));
  f.offeringHistory.version = "batch-2";
  assert.notEqual(studySnapshot(f), result.key);
  assert.equal(readStudyJob(job), undefined);
  assert.equal(readStudyReply(job, reply), undefined);
  assert.throws(
    () =>
      applyReferenceSchedule(f, result, () => "x", {
        acknowledge: true,
        drafts: true,
      }),
    /stale/,
  );
});

test("manual opt-in survives local draft reload, never writing observations, and is ignored without forecast", () => {
  const f = pair(strong);
  const form = initialStudy(f.plan, new Date("2026-12-01"), f.tree);
  const pace = { pace: {}, interests: "", challenge: "", maxHeavy: 5 };
  const request = () =>
    studyRequest(
      f.tree,
      form,
      { ...pace, heavyLimit: 5, interests: [], sensitive: [] },
      0,
    );
  assert.ok(!request().options.offeringHistory);
  form.offeringHistory = true;
  assert.ok(request().options.offeringHistory);
  const cache = new Map();
  const store = {
    getItem: (k) => cache.get(k) ?? null,
    setItem: (k, v) => cache.set(k, v),
    removeItem: (k) => cache.delete(k),
  };
  const scope = "course-atlas:study-preview:v1:draft";
  assert.ok(
    rememberStudy(
      scope,
      f.plan,
      f.tree,
      {
        form,
        pace,
        mode: "auto",
        useSequence: false,
        offeringHistory: f.offeringHistory,
      },
      store,
    ),
  );
  assert.equal(
    recalledStudy(scope, f.plan, f.tree, store).form.offeringHistory,
    true,
  );
  assert.doesNotMatch(JSON.stringify([...cache]), /foia|batch-1/);
  form.forecast = false;
  assert.ok(!request().options.offeringHistory);
});

test("the compact reader sends public audit options alone and never admits unknown identity, private grades or catalog-only extras", async () => {
  const f = pair([]);
  f.plan.semesters.push({
    term: "Spring2026",
    reportedCredits: null,
    courses: [
      {
        id: "PRIVATE",
        subject: "PRIVATE",
        number: "1100",
        personalResult: "A",
      },
    ],
  });
  f.catalog.offerings.push({
    ...f.catalog.offerings[0],
    code: "EXTRA 3300",
    courseId: "1234",
  });
  const requests = [];
  const load = async (identity) =>
    catalog.loadSeasonHistory(
      f,
      new AbortController().signal,
      async (query) => {
        requests.push(query);
        return {
          version: "h1",
          campus: "MNS",
          courses: [
            { code: a, identity: "unknown", observations: [] },
            {
              code: b,
              identity,
              observations: strong.map((r) => ({
                ...r,
                marks: { A: 9 },
                privateField: "PRIVATE",
                inferred: false,
              })),
            },
          ],
        };
      },
    );
  f.offeringHistory = await load("matched");
  assert.deepEqual(
    requests.map((q) => q.codes),
    [[a, b]],
  );
  assert.equal(requests[0].career, "UGRD");
  assert.equal(requests[0].publication, f.catalog.publication);
  assert.equal(requests[0].through, "1268");
  assert.equal(requests[0].from, "1222");
  assert.deepEqual(
    requests[0].identities.map((r) => r.courseId),
    ["30001", "30002"],
  );
  assert.equal(f.offeringHistory.rows.length, 2);
  assert.doesNotMatch(
    JSON.stringify([requests, f.offeringHistory]),
    /PRIVATE|EXTRA|marks/,
  );
  f.plan.semesters = [];
  assert.deepEqual(pick(f), [b]);
  for (const state of ["unknown", "conflict"]) {
    f.offeringHistory = await load(state);
    assert.deepEqual(pick(f), [a]);
  }
});

test("a partial, shifted or cancelled response cannot publish an old or mixed release", async () => {
  const f = pair([]);
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings.map((o) => ({ ...o, campus: "COL" })),
    },
  ];
  const c = new AbortController();
  const get = async ({ campus, codes }) => ({
    campus,
    version: campus,
    courses: codes.map((code) => ({
      code,
      identity: "matched",
      observations: [],
    })),
  });
  for (const transport of [
    get,
    async () => {
      throw Error("offline");
    },
    async () => ({ campus: "MNS", version: "v1", courses: [] }),
  ]) {
    f.offeringHistory = await catalog.loadSeasonHistory(f, c.signal, transport);
    assert.equal(f.offeringHistory.state, "unavailable");
    assert.deepEqual(pick(f), [a]);
  }
  await assert.rejects(
    catalog.loadSeasonHistory(f, c.signal, async (q) => {
      c.abort();
      return get(q);
    }),
    /abort/i,
  );
  let n = 0;
  f.options.offeringHistory = false;
  assert.equal(
    await catalog.loadSeasonHistory(
      f,
      new AbortController().signal,
      async () => n++,
    ),
    undefined,
  );
  assert.equal(n, 0);
});

test("risk checks and replay use the chosen eligible route, with no grade data persisted as credit", () => {
  const f = pair(strong);
  f.options.campusPlan = {
    entry: "1268",
    graduation: "1278",
    education: "legacy",
    admission: "admitted",
  };
  const plan = solveReference(f);
  const rows = probeRisks(f, plan, {
    request: { event: { kind: "missed", code: b, term: "1278" } },
  });
  assert.equal(rows[0].course, b);
  assert.deepEqual(rows[0].validatedTerms, ["1278"]);
  let n = 0;
  const saved = applyReferenceSchedule(f, plan, () => "x" + ++n, {
    acknowledge: true,
    drafts: true,
  });
  assert.doesNotMatch(JSON.stringify(saved), /foia|offeringHistory|batch-1/);
  const draft = saved.semesters
    .flatMap((s) => s.courses)
    .find((c) => c.number === "2200");
  assert.equal(draft.credits, null);
  const restored = solveReference({ ...f, plan: saved });
  assert.equal(restored.reservations[0].hours, 3);
  assert.equal(restored.reservations[0].offeringHistory.latest, "1248");
  assert.doesNotMatch(
    JSON.stringify(studyExportV2(f, plan, "en")),
    /foia|batch-1/,
  );
});

test("requests remain sorted and bounded at 200 identities per batch, with valid start terms for all three cutoffs", async () => {
  for (const [through, from] of [
    ["1262", "1214"],
    ["1264", "1218"],
    ["1268", "1222"],
  ]) {
    const codes = Array.from({ length: 201 }, (_, i) => "TEST " + (2000 + i));
    const f = fixture(
      { options: codes },
      {
        terms: [through],
        options: {
          start: "1278",
          count: 1,
          forecast: true,
          offeringHistory: true,
        },
      },
    );
    f.catalog.offerings.forEach((r, i) => (r.courseId = String(i + 1)));
    const calls = [];
    const result = await catalog.loadSeasonHistory(
      f,
      new AbortController().signal,
      async (q) => {
        calls.push(q);
        return {
          version: "ready",
          campus: q.campus,
          courses: q.codes.map((code) => ({
            code,
            identity: "unknown",
            observations: [],
          })),
        };
      },
    );
    assert.deepEqual(
      calls.map((q) => q.codes.length),
      [200, 1],
    );
    assert.ok(calls.every((q) => q.from === from && q.through === through));
    assert.ok(calls.every((q) => q.publication === f.catalog.publication));
    assert.equal(result.state, "ready");
  }
});

test("explicit catalog support and conflicting careers cannot earn another same-year vote", () => {
  const f = pair([term(b, "1268")]);
  const asOf = f.catalog.publishedAt;
  f.history = {
    state: "ready",
    version: "v1",
    pages: [
      {
        campus: "MNS",
        career: "UGRD",
        publication: f.catalog.publication,
        version: "v1",
        asOf,
        page: 0,
        nextPage: null,
        terms: [{ term: "1268", complete: true, publishedAt: asOf }],
        entries: f.catalog.offerings
          .filter((r) => r.term === "1268")
          .map((r) => ({ ...r, state: "offered" })),
      },
    ],
  };
  assert.deepEqual(pick(f), [a]);
  f.offeringHistory.rows.push(term(b, "1238"));
  assert.deepEqual(pick(f), [b]);
  assert.deepEqual(solveReference(f).picks[0].offeringHistory.years, [2023]);
  f.catalog.offerings.push({
    ...f.catalog.offerings.find((r) => r.code === b),
    career: "Graduate",
  });
  assert.deepEqual(pick(f), [a]);
});

test("a two-day onsite restriction still needs meeting evidence and cannot be verified by a forecast", async () => {
  const policy = { kind: "onsite", minimum: 2, fixed: [0, 2] };
  for (const rows of [[], strong]) {
    const f = pair(rows);
    const p = solveReference(f);
    await assert.rejects(
      checkStudySections(f, p, "1278", policy, {
        signal: new AbortController().signal,
      }),
      /unpublished/,
    );
    const result = workEvidence(
      [
        {
          key: p.picks[0].code,
          sections: [
            {
              meetings: [
                {
                  days: [0, 1, 2],
                  startDate: "2027-09-01",
                  endDate: "2027-12-01",
                  startTime: "10:00",
                  endTime: "11:00",
                  location: "A",
                },
              ],
              instructionMode: "P",
            },
          ],
        },
      ],
      policy,
    );
    assert.equal(result.status, "conflict");
    assert.ok(result.conflicts.includes("fixed_days"));
  }
});

test("Mansfield stays and pending transfers keep the same 12–15 credit limits, prerequisite chain, lock and graduation window", () => {
  const initial = ["TEST 1110", "TEST 1120", "TEST 1130", "TEST 1140"];
  const targets = [b, "TEST 2201", "TEST 2202", "TEST 2203", "TEST 2204"];
  for (const move of [false, true]) {
    const campus = move ? "COL" : "MNS";
    const f = fixture(
      { children: [...initial, ...targets] },
      {
        campus: "MNS",
        terms: ["1268", "1272"],
        options: {
          start: "1278",
          count: 2,
          forecast: true,
          limit: 15,
          preferredLimit: 12,
          adjustments: [{ kind: "term", code: initial[0], term: "1278" }],
          campuses: move ? { 1282: "COL" } : {},
          campusPlan: {
            entry: "1268",
            graduation: "1282",
            education: "legacy",
            admission: "admitted",
            campusApproved: false,
          },
        },
        ...Object.fromEntries(
          initial.map((code) => [code, { terms: ["1268"] }]),
        ),
        ...Object.fromEntries(
          targets.map((code) => [
            code,
            {
              terms: ["1272"],
              courseId: code === b ? "30002" : code,
              rules: [clause(course(initial[0]))],
            },
          ]),
        ),
      },
    );
    f.tree.program.campuses = ["MNS", "COL"];
    if (move) {
      f.catalogs = [
        {
          ...f.catalog,
          campus: "COL",
          offerings: f.catalog.offerings
            .filter((o) => o.term === "1272")
            .map((o) => ({ ...o, campus: "COL" })),
        },
      ];
      f.catalog.offerings = f.catalog.offerings.filter(
        (o) => o.term === "1268",
      );
    }
    const base = solveReference(f);
    f.options.offeringHistory = true;
    f.offeringHistory = pair([
      term(b, "1252", "grade_observed", { campus }),
    ]).offeringHistory;
    const enriched = solveReference(f);
    for (const p of [base, enriched]) {
      assert.equal(p.gaps.length, 0);
      assert.ok(!p.blockedByExisting);
      assert.deepEqual(
        p.terms.map((t) => t.load),
        [12, 15],
      );
      assert.ok(
        p.picks
          .filter((r) => initial.includes(r.code))
          .every((r) => r.term === "1278" && r.campus === "MNS"),
      );
      assert.ok(
        p.picks
          .filter((r) => targets.includes(r.code))
          .every(
            (r) =>
              r.term === "1282" && r.campus === campus && r.credits === null,
          ),
      );
      assert.ok(
        p.picks
          .filter((r) => targets.includes(r.code))
          .every((r) => !readyProposal(r)),
      );
      assert.equal(campusIndex(f).awaitingTransfer("1282"), move);
    }
    assert.deepEqual(base.witness.assignment, enriched.witness.assignment);
    assert.deepEqual(
      enriched.picks.find((p) => p.code === b).offeringHistory.years,
      [2025],
    );
    // Introducing an unavailable prerequisite cannot be repaired by history.
    const stop = (move ? f.catalogs[0] : f.catalog).offerings.find(
      (o) => o.code === b,
    );
    stop.rules = [clause(course("TEST 9999"))];
    const blocked = solveReference(f);
    assert.ok(!blocked.picks.some((p) => p.code === b));
    assert.ok(blocked.gaps.length);
    assert.deepEqual(
      blocked.gaps,
      solveReference({ ...f, offeringHistory: undefined }).gaps,
    );
  }
});

test("a first-year Columbus visit is never authorized by regional history", () => {
  const f = pair([term(b, "1268", "grade_observed", { campus: "COL" })]);
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings.map((o) => ({ ...o, campus: "COL" })),
    },
  ];
  f.options.campusPlan = {
    entry: "1272",
    graduation: "1278",
    education: "legacy",
    admission: "pending",
  };
  f.options.adjustments = [{ kind: "campus", code: b, campus: "COL" }];
  const p = solveReference(f);
  assert.ok(!p.picks.some((r) => r.campus === "COL"));
  assert.deepEqual(
    p.picks,
    solveReference({ ...f, offeringHistory: undefined }).picks,
  );
});

test("a late EARI report, a foreign campus and unsafe citations cannot support a forecast", async () => {
  const f = pair([]);
  const load = async (campus, evidence, sources) => {
    const student = structuredClone(f);
    student.catalog.campus = campus;
    student.catalog.offerings.forEach((r) => (r.campus = campus));
    student.tree.program.campuses = [campus];
    student.offeringHistory = await catalog.loadSeasonHistory(
      student,
      new AbortController().signal,
      async (q) => ({
        version: "v1",
        campus,
        courses: q.codes.map((code) => ({
          code,
          identity: "matched",
          observations:
            code === b
              ? [{ term: "1258", inferred: false, evidence, sources }]
              : [],
        })),
      }),
    );
    return solveReference(student).picks[0];
  };
  const report = (t) => ({
    kind: "eari",
    url:
      "https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=ACCTMIS&YrQtr=20264&strm=" +
      t,
  });
  for (const [campus, evidence, sources] of [
    ["COL", "enrolled", [report("1278")]],
    ["MNS", "enrolled", [report("1268")]],
    [
      "COL",
      "grade_observed",
      [{ kind: "grade", url: "https://example.com/unsupported" }],
    ],
    ["COL", "grade_observed", []],
    [
      "MNS",
      "schedule_only",
      [
        {
          kind: "schedule",
          url: "https://solutions.org.ohio-state.edu/MRN/_Flat/MRN20254.html",
        },
      ],
    ],
  ]) {
    assert.equal((await load(campus, evidence, sources)).code, a);
  }
  const valid = await load("COL", "enrolled", [report("1268")]);
  assert.equal(valid.code, b);
  assert.deepEqual(valid.offeringHistory.sources, [report("1268")]);
  const grade = {
    kind: "grade",
    url: "https://foia.grades.llc/schools/osu/requests/71e861cb",
  };
  const dual = await load("COL", "grade_and_enrolled", [report("1278"), grade]);
  assert.deepEqual(dual.offeringHistory.sources, [grade]);
});

async function datedObservation(campus, term, source) {
  const f = pair([]);
  f.catalog.campus = campus;
  f.catalog.offerings.forEach((o) => (o.campus = campus));
  f.tree.program.campuses = [campus];
  const result = await catalog.loadSeasonHistory(
    f,
    new AbortController().signal,
    async (q) => ({
      version: "h1",
      campus,
      courses: q.codes.map((code) => ({
        code,
        identity: "matched",
        observations:
          code === b
            ? [
                {
                  term,
                  inferred: false,
                  evidence:
                    source.kind === "grade"
                      ? "grade_observed"
                      : "schedule_only",
                  sources: [source],
                },
              ]
            : [],
      })),
    }),
  );
  assert.equal(result.state, "ready");
  return result.rows.length;
}

test("only the actual semesters of each Grades LLC release may support a forecast", async () => {
  const grade = (id) => ({
    kind: "grade",
    url: "https://foia.grades.llc/schools/osu/requests/" + id,
  });
  for (const [id, observed, wrong] of [
    ["c995479e", "1248", "1252"],
    ["2cf72a17", "1252", "1254"],
    ["b857eb39", "1254", "1258"],
    ["71e861cb", "1258", "1262"],
    ["36e4d3bb", "1262", "1264"],
    ["43eeb95c", "1264", "1258"],
  ]) {
    assert.equal(await datedObservation("MNS", observed, grade(id)), 1, id);
    assert.equal(await datedObservation("MNS", wrong, grade(id)), 0, id);
  }
  assert.equal(await datedObservation("MNS", "1258", grade("deadbeef")), 0);
});

test("regional schedules must identify the observed semester, including the Marion and Lima exceptions", async () => {
  for (const [campus, path, observed, wrong] of [
    ["MNS", "MNS20252.html", "1252", "1258"],
    ["MNS", "MNS20253.html", "1254", "1258"],
    ["NWK", "NWK20254.html", "1258", "1248"],
    ["MRN", "MRNFull2022.html", "1228", "1224"],
    ["LMA", "media/1519", "1254", "1258"],
    [
      "LMA",
      "sites/default/files/documents/2023/06/AU_22_15th_Day_Report.pdf",
      "1228",
      "1238",
    ],
    [
      "LMA",
      "sites/default/files/documents/2026/08/15th%20Day%20Report.pdf",
      "1264",
      "1268",
    ],
  ]) {
    const url =
      campus === "LMA"
        ? "https://lima.osu.edu/" + path
        : "https://solutions.org.ohio-state.edu/" + campus + "/_Flat/" + path;
    const source = { kind: "schedule", url };
    assert.equal(await datedObservation(campus, observed, source), 1, path);
    assert.equal(await datedObservation(campus, wrong, source), 0, path);
  }
  for (const file of ["MNS20284.html", "MNSFull2025.html"]) {
    assert.equal(
      await datedObservation("MNS", "1258", {
        kind: "schedule",
        url: "https://solutions.org.ohio-state.edu/MNS/_Flat/" + file,
      }),
      0,
      file,
    );
  }
});

test("a single release cannot stack with its regional timetable and the displaced course keeps its own citations", () => {
  const listed = {
    kind: "schedule",
    url: "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20254.html",
  };
  const grade = {
    kind: "grade",
    url: "https://foia.grades.llc/schools/osu/requests/71e861cb",
  };
  const older = term(a, "1248");
  const current = term(b, "1258", "grade_observed", { sources: [grade] });
  const timetable = term(b, "1258", "schedule_only", { sources: [listed] });
  const p = solveReference(pair([older, current, current, timetable])).picks[0];
  assert.equal(p.code, b);
  assert.equal(p.offeringHistory.score, 24);
  assert.deepEqual(p.offeringHistory.years, [2025]);
  assert.deepEqual(p.offeringHistory.sources, [grade, listed]);
  assert.equal(p.offeringHistory.alternative.score, 12);
  assert.deepEqual(p.offeringHistory.alternative.sources, older.sources);
});
