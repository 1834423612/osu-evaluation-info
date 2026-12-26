import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyPlan,
  planSchema,
  serializePlan,
} from "../../src/lib/planning/model.ts";
import {
  initialStudy,
  editedStudyGoal,
  matchBoardRoute,
  studyRouteConflicts,
  studyDates,
  studyRequest,
  suggestedVersion,
  updateDates,
} from "../../src/lib/planning/study-settings.ts";
import {
  auditProgramView,
  inStudyTrack,
} from "../../src/lib/planning/requirement-outline.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { fixture, record, rule } from "./reference-fixtures.mjs";
import {
  rememberStudy,
  recalledStudy,
} from "../../src/lib/planning/study-session.ts";
const now = new Date(2026, 11, 15);
const start = () => initialStudy(emptyPlan(), now);
const pace = { sensitive: [], heavyLimit: 20, interests: [], pace: {} };
test("A05–08 | admissions, specialization and regional comparison are independent and scoped", () => {
  const form = {
    ...start(),
    campus: "MNS",
    entry: "1268",
    move: "1288",
    entryPath: "current_osu",
    admission: "1278",
    specialization: "1288",
    visitMode: "compare",
  };
  const t = tree();
  const opts = (change = {}) =>
    studyRequest(t, { ...form, ...change }, pace, 0, now)?.options;
  assert.equal(
    opts({ specialization: undefined, admission: "admitted" }).specialization,
    "pending",
  );
  const unconfirmed = studyRequest(t, start(), pace, 0, now).options;
  assert.equal(unconfirmed.specialization, "pending");
  assert.equal(unconfirmed.entryPath, undefined);
  assert.equal(unconfirmed.visitMode, undefined);
  for (const visitMode of ["compare", "strict", "no_col", "no_travel"]) {
    const result = opts({ visitMode });
    assert.equal(result.visitMode, visitMode);
    assert.equal(result.degree.campusApproved, false);
    assert.equal(result.entryAsOf, now.toISOString());
    assert.equal(result.entryPath, "current_osu");
    assert.equal(result.degree.admission, "1278");
    assert.equal(result.specialization, "1288");
  }
  for (const specialization of ["pending", "1282", "1292", "admitted"]) {
    const result = opts({ specialization, entryPath: "external_transfer" });
    assert.equal(result.entryPath, "external_transfer");
    assert.equal(result.degree.admission, "1278");
    assert.equal(result.specialization, specialization);
  }
  for (const patch of [
    { visitMode: "approved" },
    { entryPath: "transfer" },
    { specialization: "1284" },
    { specialization: "unsure" },
  ])
    assert.equal(opts(patch), undefined);
  for (const patch of [
    { campus: "COL", move: "" },
    { move: "" },
    { move: form.start },
  ])
    assert.equal(opts(patch).visitMode, undefined);
  const later = updateDates(form, { start: "1288" });
  assert.notEqual(later.visitMode, "compare");
  const earlier = updateDates(form, { graduation: "1282" });
  assert.equal(earlier.specialization, "pending");
  assert.equal(earlier.admission, "1278");
  const board = projectReference(emptyPlan(), t);
  const saved = editedStudyGoal(board, t, opts(), "MNS");
  const restored = initialStudy(
    planSchema.parse(JSON.parse(serializePlan(saved))),
    now,
    t,
  );
  for (const name of ["admission", "entryPath", "specialization", "visitMode"])
    assert.equal(restored[name], form[name], name);
  assert.equal(restored.campusApproved, false);
});
test("An explicit ban on Columbus offerings reports a locked visit before the move", () => {
  const f = fixture("TEST 1111");
  record(f, "TEST 1111", "planned", "Autumn2027", 3, {
    draftCampus: { term: "Autumn2027", campus: "COL", homeCampus: "LMA" },
  });
  f.plan.schedule.campuses = { Autumn2027: "LMA" };
  const route = { ...start(), entry: "1268", campus: "LMA", move: "1288" };
  const before = structuredClone(f.plan);
  assert.deepEqual(studyRouteConflicts(f.plan, route), []);
  assert.deepEqual(
    studyRouteConflicts(f.plan, { ...route, visitMode: "no_col" }),
    [{ term: "1278", expected: "LMA", board: "COL", course: "TEST 1111" }],
  );
  assert.deepEqual(f.plan, before);
});
test("Changing the transcript never transfers identity, approvals, or comparison consent", () => {
  const data = new Map();
  const store = {
    getItem: (k) => data.get(k),
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
  const plan = emptyPlan(),
    t = tree(),
    scope = "course-atlas:study-preview:v1:identity";
  const form = {
    ...start(),
    campus: "MNS",
    move: "1288",
    visitMode: "compare",
    campusApproved: true,
    entryPath: "current_osu",
    admission: "admitted",
    specialization: "1282",
  };
  const draft = {
    form,
    pace: { pace: {}, challenge: "", interests: "", maxHeavy: 20 },
    mode: "auto",
  };
  assert.ok(rememberStudy(scope, plan, t, draft, store));
  assert.deepEqual(recalledStudy(scope, plan, t, store).form, form);
  const next = recalledStudy(
    scope,
    { ...plan, documents: [{ source: "audit", id: "changed" }] },
    t,
    store,
  ).form;
  assert.equal(next.admission, "pending");
  assert.equal(next.campusApproved, false);
  assert.notEqual(next.visitMode, "compare");
  assert.notEqual(next.entryPath, "current_osu");
  assert.notEqual(next.specialization, "1282");
  assert.equal(next.move, "1288");
});
test("A10 | a workload preference survives reopening and never raises a hard cap", () => {
  const form = { ...start(), limit: "18", preferredLimit: "15" };
  const get = (change) => studyRequest(tree(), { ...form, ...change }, pace, 0);
  assert.equal(get({}).options.preferredLimit, 15);
  assert.equal(get({}).options.limit, 18);
  assert.equal(get({ preferredLimit: "" }).options.preferredLimit, undefined);
  assert.equal(
    get({ preferredLimit: undefined }).options.preferredLimit,
    undefined,
  );
  assert.equal(get({ preferredLimit: "18" }).options.preferredLimit, 18);
  assert.equal(get({ preferredLimit: "14.5" }).options.preferredLimit, 14.5);
  for (const preferredLimit of ["0", "18.5", "14.2", "Infinity", "bad"])
    assert.equal(get({ preferredLimit }), null);
  assert.equal(get({ limit: "14" }), null);
  assert.equal(
    get({ preferredLimit: "", incompleteCredits: ["preferredLimit"] }),
    null,
  );
  const storage = new Map(),
    store = {
      getItem: (k) => storage.get(k),
      setItem: (k, v) => storage.set(k, v),
      removeItem: (k) => storage.delete(k),
    };
  const key = "course-atlas:study-preview:v1:local";
  const plan = emptyPlan(),
    program = tree();
  const draft = {
    form,
    pace: { pace: {}, challenge: "", interests: "", maxHeavy: 20 },
    mode: "auto",
  };
  assert.ok(rememberStudy(key, plan, program, draft, store));
  const restored = recalledStudy(key, plan, program, store);
  assert.equal(restored.form.preferredLimit, "15");
  assert.equal(restored.form.limit, "18");
  assert.equal(restored.mode, "auto");
});
function tree() {
  const t = fixture("TEST 1101").tree;
  Object.assign(t.program, {
    category: "major",
    career: "UGRD",
    degree: "B Sci Business Administration",
    college: "Business",
  });
  return t;
}
test("start after entry, with previously recorded credits and independent graduation", () => {
  const initial = start();
  assert.equal(initial.start, "1272");
  const dates = studyDates(initial, now);
  assert.ok(dates.entry.includes("1268") && dates.start.includes("1268"));
  const form = updateDates(initial, { entry: "1268" });
  assert.equal(form.start, "1272");
  assert.equal(form.graduation, "1302");
  const { options } = studyRequest(tree(), form, pace, 12);
  assert.equal(options.degree.entry, "1268");
  assert.equal(options.start, "1272");
  assert.equal(options.count, 7);
  assert.equal(options.priorCredits, 12);
  assert.equal(options.degree.complete, true);
  assert.equal(options.degree.admission, "pending");
  assert.equal(options.limit, 18);
  assert.ok(!options.degree.entryReady);
  assert.equal(updateDates(form, { start: "1278" }).graduation, "1302");
  assert.equal(updateDates(form, { entry: "1288" }).start, "1288");
  assert.equal(
    studyRequest(tree(), { ...form, summer: true }, pace, 12).options.count,
    10,
  );
});
test("a regional route is opt-in by term. Comparison-only catalogs never authorize additional campuses", () => {
  const settings = {
    ...start(),
    campus: "MNS",
    entry: "1268",
    graduation: "1302",
    regional: ["MNS", "NWK"],
  };
  const stay = studyRequest(tree(), settings, pace, 0);
  assert.deepEqual(stay.compare, ["COL"]);
  assert.deepEqual(stay.options.regional, []);
  assert.deepEqual(stay.options.campuses, {});
  const going = { ...settings, move: "1278", regionalFrom: "1282" };
  const change = studyRequest(
    tree(),
    going,
    { ...pace, pace: { quantitative: "gentle" } },
    0,
  );
  assert.equal(change.options.campuses["1272"], undefined);
  assert.equal(change.options.campuses["1278"], "COL");
  assert.deepEqual(change.options.regional, ["MNS", "NWK"]);
  assert.equal(change.options.regionalFrom, "1282");
  assert.deepEqual(change.compare, ["COL", "NWK"]);
  assert.equal(change.options.degree.pace.quantitative, "gentle");
  const short = updateDates(going, { graduation: "1272" });
  assert.equal(short.move, "");
  assert.deepEqual(short.regional, []);
  assert.equal(short.regionalFrom, "");
  const col = updateDates(going, { campus: "COL" });
  assert.equal(col.move, "");
  assert.deepEqual(col.regional, []);
  assert.equal(studyRequest(tree(), { ...going, move: "1408" }, pace, 0), null);
});
test("out-of-range, fractional caps, summer and stale conditional answers", () => {
  const initial = start();
  for (const invalid of [
    { limit: "0" },
    { target: "-1" },
    { earned: "-2" },
    { entry: "1322" },
    { limit: "17.25" },
    { graduation: "1402" },
    { admission: "1118" },
  ]) {
    assert.equal(
      studyRequest(tree(), { ...initial, ...invalid }, pace, 0),
      null,
    );
  }
  const form = updateDates(
    { ...initial, summer: true, graduation: "1304", civicExempt: true },
    { summer: false },
  );
  assert.ok(studyDates(form, now).graduation.includes(form.graduation));
  const early = studyRequest(
    tree(),
    {
      ...initial,
      graduation: "1298",
      civicExempt: true,
      language: "SPANISH",
      limit: "16.5",
    },
    pace,
    0,
  );
  assert.equal(early.options.limit, 16.5);
  assert.ok(
    !early.options.degree.civicExempt && !early.options.degree.language,
  );
  assert.equal(studyRequest(tree(), initial, null, 0), null);
});
test("preserve exact academic audit version even when only its label was captured", () => {
  const p = {
    id: 54,
    code: "DEMO-BS",
    versions: [
      { id: 80, label: "AU2026", treeId: "a" },
      { id: 72, label: "AU2022", treeId: null },
    ],
  };
  const a = { code: p.code, appliedVersion: "AU2022" };
  assert.equal(suggestedVersion(p, [a]).id, 72);
  assert.equal(suggestedVersion(p, [{ ...a, code: "OTHER" }]).id, 80);
  assert.equal(
    suggestedVersion(p, [
      a,
      { ...a, reference: { programId: 54, versionId: 80 } },
    ]).id,
    80,
  );
});
test("removing a summer or shortening a plan can never make the optional regional window start earlier", () => {
  const route = {
    ...start(),
    campus: "MNS",
    entry: "1268",
    start: "1268",
    graduation: "1292",
    summer: true,
    move: "1278",
    regional: ["MNS"],
    regionalFrom: "1284",
  };
  const autumn = updateDates(route, { summer: false });
  assert.equal(autumn.regionalFrom, "1288");
  assert.equal(
    studyRequest(tree(), autumn, pace, 0).options.regionalFrom,
    "1288",
  );
  const short = updateDates(route, { graduation: "1282" });
  assert.deepEqual(short.regional, []);
  assert.equal(short.regionalFrom, "");
  const main = updateDates(
    { ...route, campus: "COL", move: "" },
    { start: "1288" },
  );
  assert.equal(main.regionalFrom, "1288");
});

test("delaying the planning window keeps Columbus as the destination and requests fresh consent", () => {
  const plan = {
    ...start(),
    entry: "1268",
    graduation: "1302",
    campus: "MNS",
    move: "1272",
    regional: ["MNS"],
    regionalFrom: "1272",
    campusApproved: true,
    earned: "16",
    target: "125",
  };
  const next = updateDates(plan, { start: "1278" });
  assert.equal(next.campus, "MNS");
  assert.equal(next.move, "1278");
  assert.equal(next.campusApproved, false);
  assert.deepEqual(next.regional, []);
  assert.equal(next.regionalFrom, "");
  assert.equal(next.earned, "");
  assert.equal(next.target, "125");
  const options = studyRequest(tree(), next, pace, 12).options;
  assert.deepEqual(options.campuses, {
    1278: "COL",
    1282: "COL",
    1288: "COL",
    1292: "COL",
    1298: "COL",
    1302: "COL",
  });
  assert.equal(options.degree.campusApproved, false);
  assert.equal(options.priorCredits, 12);
  assert.equal(updateDates(plan, { entry: "1282" }).move, "1282");
});

test("a later start cannot invent a move or move a future change ahead of the student's date", () => {
  const plan = { ...start(), entry: "1268", campus: "MNS", graduation: "1302" };
  assert.equal(updateDates(plan, { start: "1278" }).move, "");
  // A stale summer selection that never belonged to the old planning window
  // cannot become authorization to plan the next autumn in Columbus.
  assert.equal(
    updateDates({ ...plan, move: "1274" }, { start: "1278" }).move,
    "",
  );
  assert.equal(
    updateDates({ ...plan, move: "1274", summer: true }, { start: "1278" })
      .move,
    "1278",
  );
  const delayed = { ...plan, move: "1288", campusApproved: true };
  const kept = updateDates(delayed, { start: "1278" });
  assert.equal(kept.move, "1288");
  assert.equal(kept.campusApproved, true);
  assert.equal(updateDates(delayed, { graduation: "1278" }).move, "");
  assert.equal(
    updateDates({ ...plan, move: "1274", summer: true }, { summer: false })
      .move,
    "",
  );
  assert.equal(
    updateDates({ ...plan, move: "1272" }, { start: "1278", campus: "LMA" })
      .move,
    "",
  );
  assert.equal(
    updateDates({ ...plan, move: "1272" }, { start: "1278", move: "" }).move,
    "",
  );
});

test("request validation respects the same credit bounds as the form", () => {
  const form = start();
  for (const patch of [
    { target: "0.5" },
    { target: "300.1" },
    { earned: "999.5" },
    { limit: "30.5" },
    { limit: "" },
    { limit: "18.1" },
  ]) {
    assert.equal(
      studyRequest(tree(), { ...form, ...patch }, pace, 0),
      null,
      JSON.stringify(patch),
    );
  }
  for (const patch of [
    { target: "1", earned: "0", limit: "1" },
    { target: "300", earned: "999", limit: "30" },
    { target: "121.5", earned: "2.25", limit: "17.5" },
    { target: "", earned: "" },
  ]) {
    assert.ok(
      studyRequest(tree(), { ...form, ...patch }, pace, 0),
      JSON.stringify(patch),
    );
  }
});

test("an incomplete optional number cannot silently use the default, and resets only with its own dates", () => {
  const form = {
    ...start(),
    entry: "1268",
    incompleteCredits: ["target", "earned"],
  };
  assert.equal(studyRequest(tree(), form, pace, 12), null);
  const moved = updateDates(form, { start: "1278" });
  assert.deepEqual(moved.incompleteCredits, ["target"]);
  assert.equal(studyRequest(tree(), moved, pace, 12), null);
  const revised = updateDates(moved, { entry: "1262" });
  assert.ok(studyRequest(tree(), revised, pace, 12));
});

test("an empty board retains an explicit Spring campus; a current enrollment never forces an Autumn restart", () => {
  const plan = emptyPlan();
  plan.schedule.campuses = { Spring2027: "MNS" };
  const blank = initialStudy(plan, now);
  assert.deepEqual([blank.start, blank.campus], ["1272", "MNS"]);
  for (const status of ["completed", "in-progress"]) {
    const f = fixture("TEST 1000");
    record(f, "TEST 1100", status, "Autumn2026");
    record(f, "TEST 2100", "planned", "Autumn2026", 3, {
      userStatus: "registered",
    });
    f.plan.schedule.campuses = plan.schedule.campuses;
    const s = initialStudy(f.plan, now);
    assert.deepEqual(
      [s.entry, s.start, s.campus, s.graduation],
      ["1268", "1272", "MNS", "1302"],
    );
    assert.equal(updateDates(s, { start: "1268" }).start, "1268");
  }
});

test("plan-only save changes an attached edition without mutating courses, links or transient preferences", () => {
  const t = tree(),
    s = {
      ...start(),
      target: "130",
      earned: "17",
      entry: "1268",
      graduation: "1302",
    };
  const { options } = studyRequest(
    t,
    s,
    {
      ...pace,
      interests: ["ART"],
      sensitive: ["MATH"],
      pace: { quantitative: "gentle" },
    },
    0,
  );
  const f = fixture("TEST 1111");
  record(f, "TEST 1111", "completed", "Autumn2026");
  assert.equal(editedStudyGoal(f.plan, t, options, s.campus), undefined);
  const before = projectReference(f.plan, t);
  const save = editedStudyGoal(before, t, options, s.campus);
  assert.notEqual(before, save);
  assert.equal(before.programs[0].studyGoal, undefined);
  for (const key of [
    "semesters",
    "schedule",
    "allocations",
    "requirements",
    "documents",
  ])
    assert.equal(save[key], before[key], key);
  const clean = planSchema.parse(JSON.parse(serializePlan(save)));
  const goal = clean.programs[0].studyGoal;
  assert.equal(goal.target, 130);
  for (const key of [
    "priorCredits",
    "earned",
    "interests",
    "pace",
    "sensitive",
    "heavyLimit",
    "entryReady",
  ])
    assert.ok(!(key in goal));
  assert.equal(initialStudy(clean, now, t).target, "130");
  assert.equal(editedStudyGoal(clean, t, options, s.campus), undefined);
  assert.equal(
    editedStudyGoal(
      clean,
      { ...t, version: { ...t.version, id: 999 } },
      options,
      s.campus,
    ),
    undefined,
  );
  const update = studyRequest(t, { ...s, target: "133" }, pace, 0);
  assert.equal(
    editedStudyGoal(clean, t, update.options, s.campus).programs[0].studyGoal
      .target,
    133,
  );
});

test("the review and settings compare the full board, clear approval on route changes, and never rewrite a term", () => {
  const t = tree(),
    route = {
      ...start(),
      entry: "1268",
      campus: "MNS",
      move: "1278",
      graduation: "1302",
      campusApproved: true,
      regional: ["MNS"],
      regionalFrom: "1278",
    };
  const plan = projectReference(emptyPlan(), t);
  const { options } = studyRequest(t, route, pace, 0);
  const stored = editedStudyGoal(plan, t, options, "MNS");
  stored.schedule.campuses = {
    Spring2027: "COL",
    Autumn2027: "COL",
    Spring2031: "NWK",
  };
  const conflicts = studyRouteConflicts(stored, stored.programs[0].studyGoal);
  assert.deepEqual(conflicts, [
    { term: "1272", expected: "MNS", board: "COL" },
  ]);
  const reconciled = matchBoardRoute(stored, route);
  assert.equal(reconciled.move, "1272");
  assert.equal(reconciled.campusApproved, false);
  assert.deepEqual(reconciled.regional, []);
  assert.deepEqual(studyRouteConflicts(stored, reconciled), []);
  assert.equal(stored.programs[0].studyGoal.move, "1278");
  assert.equal(
    editedStudyGoal(
      stored,
      t,
      studyRequest(t, { ...route, target: "130" }, pace, 0).options,
      "MNS",
    ),
    undefined,
  );
  stored.schedule.campuses.Spring2028 = "NWK";
  assert.equal(matchBoardRoute(stored, route), undefined);
  assert.deepEqual(
    studyRouteConflicts(stored, route).map((c) => c.term),
    ["1272", "1282"],
  );
});

test("a single scenario track filters only sibling subtrees and keeps audit statuses for all branches", () => {
  const t = fixture({
    children: [
      {
        title: "Select a track",
        concentration: true,
        rules: [rule("anyxof", 1)],
        children: [
          { title: "Sociology", children: ["SOCIOL 1101"] },
          { title: "Methods", children: ["STAT 1450"] },
          { title: "Degree GPA", check: true },
        ],
      },
      "TEST 1000",
    ],
  }).tree;
  Object.assign(t.program, tree().program, { versions: [t.version] });
  const root = t.nodes[1].path,
    chosen = t.nodes.find((n) => n.title === "Methods").path;
  const v = { ...start(), tracks: { [root]: chosen } };
  const plan = projectReference(emptyPlan(), t);
  const snapshot = auditProgramView(plan, plan.programs[0], "en").rules;
  const saved = editedStudyGoal(
    plan,
    t,
    studyRequest(t, v, pace, 0).options,
    v.campus,
  );
  assert.equal(saved.programs[0].declaration, "undeclared");
  const get = () => auditProgramView(saved, saved.programs[0], "en").rules;
  const rules = get();
  assert.deepEqual(
    rules.map((r) => r.status),
    snapshot.map((r) => r.status),
  );
  assert.equal(rules.find((r) => r.title === "Methods").track, "selected");
  assert.equal(rules.find((r) => r.title === "Sociology").track, "alternative");
  assert.deepEqual(
    rules.filter((r) => !inStudyTrack(r)).map((r) => r.title),
    ["Sociology", "SOCIOL 1101"],
  );
  assert.equal(initialStudy(saved, now, t).tracks[root], chosen);
  saved.programs[0].studyGoal.tracks[root] = t.nodes.at(-1).path;
  assert.ok(get().every(inStudyTrack));
  assert.deepEqual(initialStudy(saved, now, t).tracks, {});
  saved.programs[0].studyGoal.tracks[root] = chosen;
  saved.programs[0].reference.edition = "older";
  assert.ok(get().every(inStudyTrack));
});

test("a suggested default track persists only as this plan's choice", () => {
  const t = fixture({
    title: "Choose one",
    concentration: true,
    rules: [rule("anyxof", 1)],
    children: [
      { title: "Special", options: ["TEST 1111"] },
      { title: "General", options: ["TEST 1112"] },
    ],
  }).tree;
  Object.assign(t.program, tree().program, { versions: [t.version] });
  const form = start();
  const saved = editedStudyGoal(
    projectReference(emptyPlan(), t),
    t,
    studyRequest(t, form, pace, 0).options,
    "COL",
  );
  assert.equal(saved.programs[0].studyGoal.tracks["0"], t.nodes[2].path);
  assert.equal(saved.programs[0].declaration, "undeclared");
});
