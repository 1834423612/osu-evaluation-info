import test from "node:test";
import assert from "node:assert/strict";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { fixture, record } from "./reference-fixtures.mjs";
import {
  initialStudy,
  studyRequest,
  updateDates,
} from "../../src/lib/planning/study-settings.ts";
import { resolveStudyCampuses } from "../../src/lib/planning/study-campus-choice.ts";
import {
  rememberStudy,
  openStudySession,
  recalledStudy,
  forgetStudy,
  recentStudy,
  studyScope,
  studyStamp,
  markActiveStudy,
  activeStudy,
} from "../../src/lib/planning/study-session.ts";
import { automaticMatches } from "../../src/lib/planning/study-save.ts";

const tree = fixture("TEST 1101").tree;
const plan = emptyPlan();
const form = initialStudy(plan, new Date(2026, 11, 15));
const defaults = { pace: {}, sensitive: [], interests: [], heavyLimit: 20 };
function setup() {
  const p = emptyPlan();
  p.schedule.campuses = { Spring2027: "MNS", Autumn2027: "LMA" };
  return p;
}
function draftStore() {
  const records = new Map();
  const store = {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: (key) => records.delete(key),
  };
  const scope = studyScope(null, "session");
  const draft = {
    form,
    pace: { pace: {}, challenge: "MATH", interests: "", maxHeavy: 1 },
    mode: "auto",
    optionId: studyStamp([["TEST 1101", "1278", "MNS", 3, null]]),
    adjustments: [
      { kind: "term", code: "TEST 1101", term: "1278" },
      { kind: "campus", code: "TEST 1101", campus: "MNS" },
    ],
  };
  return { records, store, scope, draft };
}
test("explicit destinations override an active preview while presentation preferences do not interrupt a reload", (t) => {
  const { scope, store } = draftStore();
  const previous = {
    location: globalThis.location,
    sessionStorage: globalThis.sessionStorage,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  globalThis.location = {
    search: "?planView=map&progressView=catalog&studyPane=schedule",
  };
  globalThis.sessionStorage = store;
  const program = { id: tree.program.id, version: tree.version.id };
  const close = markActiveStudy(scope, tree);
  for (const search of [
    "?planView=board",
    "?planView=official",
    "?planView=import",
    "?planView=map&progressView=education",
    "?progressView=mine",
    "?term=Spring2027",
  ]) {
    globalThis.location.search = search;
    assert.equal(activeStudy(scope, program), false, search);
  }
  for (const search of [
    "?planView=map&progressView=catalog&studyPane=settings",
    "?studyFormat=json",
    "?studyTab=checks&studyPage=3&studyLanguage=zh",
    "?planView=bad",
    "?planView=board&planView=official",
  ]) {
    globalThis.location.search = search;
    assert.equal(activeStudy(scope, program), true, search);
  }
  close();
  assert.equal(activeStudy(scope), false);
});
test("editing a board evicts that preview before reopening it, without deleting other plan results", async () => {
  const { pruneStudyResults, resultSlot, studyPlanStamp } =
    await import("../../src/lib/planning/study-session.ts");
  const { createScenario } =
    await import("../../src/lib/planning/scenarios.ts");
  const workspace = createScenario(emptyPlan(), "other", "other");
  const first = resultSlot(
    studyScope(null, null),
    studyPlanStamp(workspace),
    tree,
  );
  const second = resultSlot(
    studyScope(null, "other"),
    studyPlanStamp(workspace.scenarios[0].plan),
    tree,
  );
  const records = new Map([
    [first, "a"],
    [second, "b"],
    ["unrelated", "c"],
  ]);
  const storage = {
    get length() {
      return records.size;
    },
    key: (i) => [...records.keys()][i],
    removeItem: (key) => records.delete(key),
  };
  pruneStudyResults(workspace, null, storage);
  assert.equal(records.size, 3);
  workspace.schedule.campuses = { Spring2027: "NWK" };
  pruneStudyResults(workspace, null, storage);
  assert.deepEqual([...records.keys()], [second, "unrelated"]);
  pruneStudyResults(workspace, "different account", storage);
  assert.deepEqual([...records.keys()], ["unrelated"]);
});

test("moving wall time and reconstructed inputs keep the result until the actual rule or season changes", async () => {
  const { resultKey } =
    await import("../../src/lib/planning/study-result-cache.ts");
  const { studySnapshot } =
    await import("../../src/lib/planning/reference-solver.ts");
  const { applicationWindow } =
    await import("../../src/lib/planning/entry-applicability.ts");
  const input = fixture("TEST 1101");
  input.catalog.terms = ["1268", "1272", "1274", "1278"];
  input.options.degree = { admission: "1278" };
  const at = (entryAsOf) => ({
    ...input,
    options: { ...input.options, entryAsOf },
  });
  const now = at("2026-12-15T16:00:00.001Z");
  const { options, ...rest } = now;
  for (const key of [(i) => resultKey(i, []), studySnapshot]) {
    assert.equal(
      key(now),
      key({ options, ...rest }),
      "editing constructs options before the catalog",
    );
    const withEdits = (adjustments) => ({
      ...now,
      options: { ...now.options, adjustments },
    });
    const a = {
      kind: "place",
      code: "TEST 1101",
      from: "1278",
      campus: "COL",
      term: "1272",
    };
    const b = { kind: "term", code: "TEST 2200", term: "1278" };
    assert.equal(
      key(withEdits([a, b])),
      key(withEdits([Object.fromEntries(Object.entries(a).reverse()), b])),
    );
    assert.notEqual(key(withEdits([a, b])), key(withEdits([b, a])));
    assert.equal(
      key(now),
      key(at("2026-12-15T19:02:45.222Z")),
      "an advancing clock does not change the schedule",
    );
    assert.notEqual(
      key(at("2027-04-30T23:59:59.999Z")),
      key(at("2027-05-01T00:00:00.000Z")),
      "summer history cutoff",
    );
    const day = applicationWindow("1278", now.options.entryAsOf).start;
    assert.notEqual(
      key(at(day + "T03:59:59Z")),
      key(at(day + "T05:00:00Z")),
      "New York application date",
    );
  }
});

test("the tab cache restores a solved preview only for identical inputs and never stores the plan, approvals or section choices", async () => {
  const { resultCache, resultKey } =
    await import("../../src/lib/planning/study-result-cache.ts");
  const { studySnapshot } =
    await import("../../src/lib/planning/reference-solver.ts");
  const { records, store, scope } = draftStore();
  const input = fixture("TEST 1101");
  input.plan.documents.push({ id: "private-document", source: "manual" });
  const cache = resultCache(scope, input.tree, "current", store);
  const key = (i = input, preference = "auto") => resultKey(i, [preference]);
  assert.equal(
    resultKey(input, [{ mode: "auto", limit: 15 }]),
    resultKey(input, [{ limit: 15, mode: "auto" }]),
  );
  const preview = {
    key: studySnapshot(input),
    publication: input.catalog.publication,
    picks: [],
    terms: [],
    checks: [],
    gaps: [],
    matched: [],
    matches: [],
  };
  const save = () =>
    cache.write(key(), {
      input,
      preview,
      acknowledge: true,
      sections: { secret: "private-section" },
    });
  save();
  const raw = [...records.values()][0];
  assert.doesNotMatch(
    raw,
    /private-|acknowledge|documents|semesters|catalogs|sections/,
  );
  assert.deepEqual(cache.read(key(), input)?.preview, preview);
  assert.equal(
    resultCache(
      studyScope("other", "session"),
      input.tree,
      "current",
      store,
    ).read(key(), input),
    null,
  );
  for (const change of [
    (i) => i.options.limit--,
    (i) => (i.tree.nodes[0].title += "!"),
    (i) => i.catalog.offerings[0].credits++,
    (i) => (i.plan.schedule.campuses = { Spring2027: "MNS" }),
    (i) => (i.history = { version: "new" }),
    (i) => (i.offeringHistory = { version: "new" }),
    (i) => (i.sequence = { enabled: false }),
  ]) {
    const updated = structuredClone(input);
    change(updated);
    save();
    assert.equal(cache.read(key(updated), updated), null);
    assert.equal(records.size, 0);
  }
  save();
  assert.equal(cache.read(key(input, "later"), input), null);
  for (const invalid of ["{", raw.replace('"terms":[]', '"terms":[{}]')]) {
    save();
    store.setItem([...records.keys()][0], invalid);
    assert.equal(cache.read(key(), input), null);
    assert.equal(records.size, 0);
  }
  save();
  cache.drop();
  assert.equal(records.size, 0);
  // Preserve the chosen preview even if additional comparisons exceed
  // this tab's quota. A new result for a different key cannot survive.
  const limited = resultCache(scope, input.tree, "current", {
    ...store,
    setItem(slot, value) {
      if (value.length > raw.length)
        throw new DOMException("Quota", "QuotaExceededError");
      store.setItem(slot, value);
    },
  });
  limited.write(key(), { preview, portfolio: { options: [{ preview }] } });
  assert.deepEqual(limited.read(key(), input)?.preview, preview);
  assert.equal(limited.read(key(), input)?.portfolio, undefined);
  limited.write(key(), { preview: { ...preview, picks: ["x".repeat(1000)] } });
  assert.equal(limited.read(key(), input), null);
  const broken = resultCache(scope, input.tree, "current", {
    getItem() {
      throw Error();
    },
    setItem() {
      throw Error();
    },
    removeItem() {
      throw Error();
    },
  });
  broken.write(key(), { input, preview });
  assert.equal(broken.read(key(), input), null);
});

test("schema 3 persists separate term and campus locks and the option ID, never assignments, consent or approval to apply", () => {
  const { records, store, scope, draft } = draftStore();
  assert.equal(
    rememberStudy(
      scope,
      plan,
      tree,
      {
        ...draft,
        consent: true,
        acknowledge: true,
        preview: { assignments: ["private"] },
        temporaryPermission: true,
      },
      store,
    ),
    true,
  );
  const [[key, raw]] = records;
  assert.equal(JSON.parse(raw).schema, 3);
  assert.doesNotMatch(
    raw,
    /consent|acknowledge|assignments|private|temporaryPermission/,
  );
  const saved = recalledStudy(scope, plan, tree, store);
  assert.equal(saved.optionId, draft.optionId);
  assert.deepEqual(saved.adjustments, draft.adjustments);
  const replacement = {
    ...plan,
    documents: [{ source: "audit", id: "different" }],
  };
  assert.equal(
    recalledStudy(scope, replacement, tree, store).optionId,
    undefined,
  );
  for (const change of [
    { optionId: "arbitrary personal value" },
    { form: { ...form, admission: "approved by stale record" } },
    {
      adjustments: [
        { kind: "term", code: "name instead of course", term: "1278" },
      ],
    },
    { adjustments: [{ kind: "campus", code: "TEST 1101", campus: "BAD" }] },
    {
      adjustments: [
        { kind: "campus", campus: "COL", code: "TEST 1101", term: "1278" },
      ],
    },
    { adjustments: [{ kind: "term", term: "2026", code: "TEST 1101" }] },
    { adjustments: [{ kind: "unlock", code: "TEST 1101" }] },
  ]) {
    assert.equal(
      rememberStudy(scope, plan, tree, { ...draft, ...change }, store),
      false,
    );
    assert.equal(records.get(key), raw);
  }
  store.setItem(key, JSON.stringify({ ...JSON.parse(raw), schema: 42 }));
  assert.equal(recalledStudy(scope, plan, tree, store), null);
  assert.equal(rememberStudy(scope, plan, tree, draft, store), false);
  assert.equal(JSON.parse(records.get(key)).schema, 42);
});
test("unversioned v2 migrates by allowlist, keeps verified choices and never recovers a computed plan or a new option", () => {
  const { records, store, scope, draft } = draftStore();
  const key = scope.replace("study-preview:v1:", "study-settings:v2:");
  const listed = [{ kind: "draft", code: "TEST 1101", term: "1278" }];
  const row = {
    ...draft,
    adjustments: listed,
    id: tree.program.id,
    version: tree.version.id,
    code: tree.program.code,
    tree: JSON.stringify([
      tree.program.id,
      tree.version.id,
      tree.version.treeId,
    ]),
    source: studyStamp([]),
    preview: { key: "private" },
    consent: true,
    acknowledge: true,
  };
  store.setItem(
    key,
    JSON.stringify({ items: [row], check: studyStamp([row]) }),
  );
  const saved = recalledStudy(scope, plan, tree, store);
  assert.equal(saved.optionId, undefined);
  assert.equal(saved.preview, undefined);
  assert.equal(saved.consent, undefined);
  assert.deepEqual(saved.adjustments, listed);
  assert.ok(rememberStudy(scope, plan, tree, saved, store));
  assert.equal(JSON.parse(records.get(key)).schema, 3);
  assert.doesNotMatch(records.get(key), /private|consent|acknowledge/);
});
test("a stale tab cannot overwrite or delete later edits, while unrelated program drafts merge", async () => {
  const { store, scope, draft } = draftStore();
  const open = (program = tree) =>
    openStudySession(scope, plan, program, store);
  const a = open(),
    b = open(),
    other = open({ ...tree, version: { ...tree.version, id: 216 } });
  assert.equal(a.draft, null);
  assert.equal(await a.remember(plan, draft), "saved");
  assert.ok(!a.changed());
  assert.equal(b.changed(), true);
  assert.equal(other.changed(), false);
  assert.equal(await other.remember(plan, draft), "saved");
  assert.equal(
    await b.remember(plan, { ...draft, optionId: undefined }),
    "conflict",
  );
  assert.equal(await b.forget(), "conflict");
  assert.equal(b.reload(plan).optionId, draft.optionId);
  assert.ok(!b.changed());
  assert.equal(await b.remember(plan, { ...draft, mode: "later" }), "saved");
  assert.equal(await a.forget(), "conflict");
  assert.equal(a.reload(plan).mode, "later");
  assert.equal(await a.forget(), "saved");
  assert.equal(b.changed(), true);
  assert.equal(b.reload(plan), null);
  assert.equal(other.changed(), false);
  assert.equal(recentStudy(scope, plan, store).version, 216);
});
test("a repeated draft after an intervening edit is a new revision, but identical saves are inert", async () => {
  const { scope, draft, store } = draftStore();
  const open = () => openStudySession(scope, plan, tree, store);
  const first = open();
  assert.equal(await first.remember(plan, draft), "saved");
  const other = open();
  assert.equal(await first.remember(plan, draft), "saved");
  assert.equal(other.changed(), false);
  assert.equal(
    await first.remember(plan, { ...draft, mode: "later" }),
    "saved",
  );
  assert.equal(await first.remember(plan, draft), "saved");
  assert.equal(other.changed(), true);
  assert.equal(await other.remember(plan, draft), "conflict");
});
test("a queued write cannot undo explicit reload and storage listeners detach when the builder closes", async (t) => {
  const { store, scope, draft, records } = draftStore();
  const savedWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const savedNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator",
  );
  t.after(() => {
    for (const [key, descriptor] of [
      ["window", savedWindow],
      ["navigator", savedNavigator],
    ]) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  let release;
  const host = new EventTarget();
  Object.defineProperty(globalThis, "window", {
    value: host,
    configurable: true,
  });
  Object.defineProperty(globalThis, "navigator", {
    value: {
      locks: {
        request(key, run) {
          assert.equal(
            key,
            scope.replace("study-preview:v1:", "study-settings:v2:"),
          );
          return new Promise((resolve) => {
            release = () => resolve(run());
          });
        },
      },
    },
    configurable: true,
  });
  const tab = openStudySession(scope, plan, tree, store);
  let changes = 0;
  const unwatch = tab.watch(() => changes++);
  const pending = tab.remember(plan, draft);
  assert.equal(records.size, 0);
  assert.ok(
    rememberStudy(scope, plan, tree, { ...draft, mode: "later" }, store),
  );
  const notify = (key) =>
    host.dispatchEvent(Object.assign(new Event("storage"), { key }));
  notify("unrelated");
  assert.equal(changes, 0);
  notify([...records.keys()][0]);
  assert.equal(changes, 1);
  unwatch();
  notify(null);
  assert.equal(changes, 1);
  assert.equal(tab.reload(plan).mode, "later");
  release();
  assert.equal(await pending, "conflict");
  assert.equal(recalledStudy(scope, plan, tree, store).mode, "later");
});
test("a read-only or blocked settings store cannot prevent using an in-memory preview", async () => {
  const { scope, draft } = draftStore();
  const tab = openStudySession(scope, plan, tree, {
    getItem() {
      throw Error("unavailable");
    },
  });
  assert.equal(tab.draft, null);
  assert.ok(!tab.changed());
  assert.equal(await tab.remember(plan, draft), "unavailable");
  assert.equal(await tab.forget(), "unavailable");
});
test("mismatched terms require a decision, and may each use a different published catalog without mutating the board", () => {
  const p = setup(),
    original = structuredClone(p);
  const attempt = (campusChoices) => {
    const f = { ...form, campusChoices };
    return resolveStudyCampuses(p, f, studyRequest(tree, f, defaults, 0));
  };
  assert.equal(attempt({}).pending, 2);
  assert.equal(attempt({ 1272: "MNS", 1278: "XXX" }).pending, 1);
  const aligned = attempt({ 1272: "MNS", 1278: "LMA" });
  assert.equal(aligned.pending, 0);
  assert.deepEqual(aligned.request.options.campuses, {
    1272: "MNS",
    1278: "LMA",
  });
  assert.deepEqual(aligned.request.compare, ["MNS", "LMA"]);
  assert.equal(aligned.changedBoard, false);
  const split = attempt({ 1272: "MNS", 1278: "COL", 1298: "LMA" });
  assert.equal(split.changedBoard, true);
  assert.equal(split.plan.schedule.campuses.Autumn2027, "COL");
  assert.equal(split.plan.schedule.campuses.Spring2027, "MNS");
  assert.deepEqual(split.request.options.campuses, { 1272: "MNS" });
  assert.deepEqual(p, original);
  assert.equal(
    updateDates({ ...form, campusChoices: { 1272: "MNS" } }, { campus: "LMA" })
      .campusChoices,
    undefined,
  );
});
test("only user inputs persist across board changes, scoped by account, scenario and audit version", () => {
  const map = new Map(),
    store = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    };
  const p = setup();
  p.schedule.calendars = [{ name: "DO NOT CACHE" }];
  const scope = studyScope("test-a", "scenario-a");
  const draft = {
    form,
    pace: { pace: {}, challenge: "MATH", interests: "CSE", maxHeavy: 1 },
    preview: {
      key: "sample",
      publication: "catalog",
      picks: [],
      checks: [],
      matches: [],
      terms: [],
      gaps: [],
      matched: [],
    },
    links: ["c1"],
    drafts: true,
    copy: true,
  };
  assert.ok(rememberStudy(scope, p, tree, draft, store));
  assert.deepEqual(recalledStudy(scope, p, tree, store)?.pace, draft.pace);
  assert.doesNotMatch(
    JSON.stringify([...map]),
    /preview":|publication|sample|catalog"|c1|acknowledge/,
  );
  assert.equal(recentStudy(scope, p, store)?.id, tree.program.id);
  assert.equal(
    recentStudy(
      scope,
      { ...p, scenarios: [{ id: "unrelated", title: "B", plan: emptyPlan() }] },
      store,
    )?.id,
    tree.program.id,
  );
  assert.equal(
    recalledStudy(studyScope("test-b", "scenario-a"), p, tree, store),
    null,
  );
  assert.equal(recalledStudy(studyScope("test-a", null), p, tree, store), null);
  assert.deepEqual(recalledStudy(scope, emptyPlan(), tree, store)?.form, form);
  assert.equal(
    recalledStudy(scope, emptyPlan(), tree, store)?.preview,
    undefined,
  );
  assert.equal(
    recalledStudy(
      scope,
      p,
      { ...tree, version: { ...tree.version, treeId: "another" } },
      store,
    ),
    null,
  );
  assert.doesNotMatch(JSON.stringify([...map]), /DO NOT CACHE|acknowledge/);
  assert.equal(
    rememberStudy(scope, p, tree, draft, {
      ...store,
      setItem() {
        throw Error("quota");
      },
    }),
    false,
  );
  forgetStudy(scope, tree, store);
  assert.equal(recalledStudy(scope, p, tree, store), null);
  assert.equal(recentStudy(scope, p, store), null);
  assert.ok(rememberStudy(scope, p, tree, draft, store));
  for (const k of map.keys()) map.set(k, "invalid");
  assert.equal(recalledStudy(scope, p, tree, store), null);
  assert.equal(recentStudy(scope, p, store), null);
});

test("replacing a report preserves preferences but clears report-specific decisions", () => {
  const map = new Map(),
    store = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    };
  const scope = studyScope(null, null),
    p = setup();
  p.documents = [{ id: "source-a", source: "student-plan" }];
  const draft = {
    adjustments: [
      { kind: "pool", path: "0.1", codes: ["TEST 2121", "TEST 2122"] },
      {
        kind: "place",
        code: "TEST 2122",
        term: "1282",
        campus: "COL",
        from: "1288",
      },
    ],
    form: {
      ...form,
      campusChoices: { 1278: "COL" },
      earned: "45",
      campusApproved: true,
      admission: "admitted",
      limit: "17",
    },
    pace: { pace: {}, challenge: "MATH", interests: "", maxHeavy: 1 },
  };
  assert.ok(rememberStudy(scope, p, tree, draft, store));
  assert.deepEqual(
    recalledStudy(scope, p, tree, store).adjustments,
    draft.adjustments,
  );
  assert.equal(
    recalledStudy(scope, { ...p, reviewed: true }, tree, store).form.earned,
    "45",
  );
  for (const next of [
    emptyPlan(),
    { ...p, documents: [{ id: "source-b", source: "student-plan" }] },
  ]) {
    const saved = recalledStudy(scope, next, tree, store);
    assert.equal(saved.adjustments, undefined);
    assert.equal(saved.form.earned, "");
    assert.equal(saved.form.campusApproved, false);
    assert.equal(saved.form.admission, "pending");
    assert.equal(saved.form.campusChoices, undefined);
    assert.equal(saved.pace.challenge, "MATH");
    assert.equal(saved.form.limit, "17");
  }
});
test("a v1 blocked preview migrates only settings and cannot come back after reset", () => {
  const map = new Map(),
    store = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    };
  const scope = studyScope(null, "demo"),
    id = tree.program.id,
    version = tree.version.id;
  const items = [
    {
      form: { ...form, limit: "17", notes: "hidden" },
      pace: { pace: {}, challenge: "MATH", interests: "", maxHeavy: 1 },
      id,
      version,
      code: tree.program.code,
      tree: JSON.stringify([tree.edition, id, version, tree.version.treeId]),
      preview: {
        key: "stale",
        budget: { projected: 65.5 },
        blockedByExisting: true,
      },
      links: ["personal"],
      board: "old",
    },
  ];
  store.setItem(scope, JSON.stringify({ items, check: studyStamp(items) }));
  const controls = recalledStudy(scope, plan, tree, store);
  assert.equal(controls.mode, "auto");
  assert.equal(controls.form.limit, "17");
  assert.equal(controls.pace.challenge, "MATH");
  assert.equal(controls.preview, undefined);
  assert.ok(rememberStudy(scope, plan, tree, controls, store));
  const key = [...map.keys()][0];
  const previous = JSON.parse(map.get(key)).items;
  previous[0].mode = "original";
  map.set(
    key,
    JSON.stringify({ items: previous, check: studyStamp(previous) }),
  );
  const reopened = recalledStudy(scope, plan, tree, store);
  assert.equal(reopened.mode, "auto");
  assert.equal(reopened.form.limit, "17");
  assert.equal(reopened.pace.challenge, "MATH");
  assert.doesNotMatch(JSON.stringify([...map]), /65\.5|hidden|personal|stale/);
  for (let i = 1; i <= 6; i++)
    assert.ok(
      rememberStudy(
        scope,
        plan,
        { ...tree, version: { ...tree.version, id: version + i } },
        controls,
        store,
      ),
    );
  assert.ok(recalledStudy(scope, plan, tree, store));
  assert.ok(forgetStudy(scope, tree, store));
  assert.equal(recalledStudy(scope, plan, tree, store), null);
  assert.ok(
    recalledStudy(
      scope,
      plan,
      { ...tree, version: { ...tree.version, id: version + 1 } },
      store,
    ),
  );
});
test("only unambiguous posted courses are preselected for the degree checklist", () => {
  const t = fixture({
    children: ["TEST 1234", "TEST 1235", "TEST 1235", "TEST 1236", "TEST 1237"],
  }).tree;
  const matches = t.nodes.slice(1).map((node, i) => ({
    courseId: "id" + i,
    code: node.options[0],
    path: node.path,
    status: i === 3 ? "planned" : i === 4 ? "in-progress" : "completed",
    linked: false,
  }));
  assert.deepEqual(automaticMatches(matches, t), ["id0", "id4"]);
  matches[0].linked = true;
  assert.deepEqual(automaticMatches(matches, t), ["id4"]);
});

test("a Columbus board exception enables the requested visiting course before a later or absent move", () => {
  const plan = emptyPlan();
  plan.schedule.campuses = { Spring2027: "COL" };
  for (const move of ["", "1278"]) {
    const f = {
      ...form,
      campus: "MNS",
      move,
      campusChoices: { 1272: "COL" },
      regional: ["LMA"],
      regionalFrom: "1272",
    };
    const result = resolveStudyCampuses(
      plan,
      f,
      studyRequest(tree, f, defaults, 0),
    );
    assert.equal(result.pending, 0);
    assert.deepEqual(result.request?.options.regional, ["LMA"]);
    assert.equal(result.request.options.regionalFrom, "1272");
    assert.deepEqual(result.request.compare, ["COL", "LMA"]);
  }
});

test("a visiting section or forecast in a retained Columbus term requires explicit permission", () => {
  for (const type of ["draftCampus", "catalogPlacement"]) {
    const plan = emptyPlan();
    plan.schedule.campuses = { Spring2027: "COL" };
    record({ plan }, "TEST 1101", "planned", "Spring2027", 3, {
      [type]: {
        term: "Spring2027",
        homeCampus: "COL",
        campus: "LMA",
        ...(type === "catalogPlacement" ? { hours: 3, career: "UGRD" } : {}),
      },
    });
    const chosen = { ...form, campus: "MNS", campusChoices: { 1272: "COL" } };
    const resolve = (f) =>
      resolveStudyCampuses(plan, f, studyRequest(tree, f, defaults, 0));
    assert.equal(resolve(chosen).pending, 1, type);
    const allowed = resolve({
      ...chosen,
      regional: ["LMA"],
      regionalFrom: "1272",
    });
    assert.equal(allowed.pending, 0, type);
    assert.equal(allowed.request.options.campuses["1272"], "COL");
    assert.deepEqual(allowed.request.compare, ["COL", "LMA"]);
  }
});
