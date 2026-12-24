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
  recalledStudy,
  forgetStudy,
  recentStudy,
  studyScope,
} from "../../src/lib/planning/study-session.ts";

const tree = fixture("TEST 1101").tree;
const plan = emptyPlan();
const form = initialStudy(plan, new Date(2026, 11, 15));
const defaults = { pace: {}, sensitive: [], interests: [], heavyLimit: 20 };
function setup() {
  const p = emptyPlan();
  p.schedule.campuses = { Spring2027: "MNS", Autumn2027: "LMA" };
  return p;
}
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
test("preview recovery is scoped to the account, workspace, degree version and input plan, never to a saved transcript", () => {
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
  assert.deepEqual(
    recalledStudy(scope, p, tree, store)?.preview,
    draft.preview,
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
  assert.equal(recalledStudy(scope, emptyPlan(), tree, store), null);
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
