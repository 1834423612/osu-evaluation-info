import assert from "node:assert/strict";
import test from "node:test";
import { readPlanBackup } from "../../src/lib/planning/backup.ts";
import { planningState } from "../../src/lib/planning/client-sync.ts";
import {
  readPlanningBackup,
  requireCurrentPlanWriter,
} from "../../src/lib/planning/cloud.ts";
import {
  emptyPlan,
  loadPlan,
  PLAN_STORAGE_KEY,
  planFormatHeaders,
  planSchema,
  planUploadSchema,
  serializePlan,
} from "../../src/lib/planning/model.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
import {
  initialStudy,
  savedStudyGoal,
  studyRequest,
} from "../../src/lib/planning/study-settings.ts";
import { fixture } from "./reference-fixtures.mjs";

function sample() {
  const { tree } = fixture("TEST 1210");
  Object.assign(tree.program, {
    degree: "Bachelor of Science",
    college: "Example",
    category: "major",
    career: "UGRD",
  });
  const plan = projectReference(emptyPlan(), tree);
  plan.programs[0].studyGoal = {
    entry: "1268",
    start: "1272",
    graduation: "1302",
    campus: "MNS",
    move: "1278",
    campusApproved: false,
    regional: ["MNS"],
    regionalFrom: "1278",
    summer: false,
    education: "auto",
    admission: "pending",
    tracks: {},
    language: "",
    theme: "",
    connection: false,
    recentEarthScience: false,
    civicExempt: false,
    complete: true,
    forecast: true,
    honors: false,
    limit: 17.5,
    target: 121,
  };
  plan.semesters.push({
    term: "Autumn2027",
    campus: "COL",
    reportedCredits: null,
    courses: [
      {
        id: "draft",
        subject: "TEST",
        number: "1210",
        kind: "course",
        credits: null,
        status: "planned",
        page: null,
        studySuggestion: {
          kind: "season",
          term: "Autumn2027",
          observedTerm: "1268",
        },
        draftCampus: { term: "Autumn2027", homeCampus: "COL", campus: "MNS" },
      },
      {
        id: "direct",
        subject: "TEST",
        number: "1211",
        kind: "course",
        credits: 3,
        status: "planned",
        page: null,
        catalogPlacement: {
          term: "Autumn2027",
          homeCampus: "COL",
          campus: "MNS",
          hours: 3,
          career: "UGRD",
        },
      },
    ],
  });
  return { tree, workspace: createScenario(plan, "Alternate", "alt", plan) };
}

test("an older caller cannot clear or replace a v8 workspace even with the latest revision", () => {
  const { workspace } = sample();
  assert.deepEqual(planFormatHeaders, { "X-Waho-Planning-Format": "8" });
  requireCurrentPlanWriter(new Headers(planFormatHeaders));
  for (const version of ["7", "6", "5", "4", "3", "", "9"]) {
    const old = new Headers();
    if (version) old.set("X-Waho-Planning-Format", version);
    assert.throws(() => requireCurrentPlanWriter(old), {
      code: "planning_upgrade_required",
      status: 409,
    });
  }
  for (const key of ["main", "scenario"]) {
    const stale = structuredClone(workspace);
    const target = key === "main" ? stale : stale.scenarios[0].plan;
    target.schemaVersion = 7;
    delete target.programs[0].studyGoal;
    delete target.semesters[0].courses[0].studySuggestion;
    assert.equal(planUploadSchema.safeParse(stale).success, false);
  }
  assert.deepEqual(planUploadSchema.parse(workspace), workspace);
});

test("legacy browser, conflict, cloud and JSON backups upgrade nested plans without changing the revision", async () => {
  const { workspace } = sample();
  const previous = structuredClone(workspace);
  previous.schemaVersion = 4;
  previous.scenarios[0].plan.schemaVersion = 4;
  for (const item of [previous, previous.scenarios[0].plan]) {
    const goal = item.programs[0].studyGoal;
    goal.pace = { coding: "gentle" };
    goal.interests = ["PRIVATE"];
    goal.sensitive = ["TEST 1210"];
  }
  const raw = JSON.stringify(previous);
  const anon = { getItem: (key) => (key === PLAN_STORAGE_KEY ? raw : null) };
  assert.deepEqual(loadPlan(anon), workspace);
  const legacyState = {
    plan: previous,
    base: previous,
    cloud: previous,
    version: 34,
    conflict: { remote: previous, version: 35, paths: ["programs"] },
  };
  const cached = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key) =>
          key === PLAN_STORAGE_KEY + ":account:fixture"
            ? JSON.stringify(legacyState)
            : null,
      },
    });
    const decoded = planningState("fixture");
    for (const item of [
      decoded.plan,
      decoded.base,
      decoded.cloud,
      decoded.conflict.remote,
    ])
      assert.deepEqual(item, workspace);
    assert.equal(decoded.version, 34);
    assert.equal(decoded.conflict.version, 35);
  } finally {
    if (cached) Object.defineProperty(globalThis, "localStorage", cached);
    else delete globalThis.localStorage;
  }
  const file = { size: Buffer.byteLength(raw), text: async () => raw };
  const imported = await readPlanBackup(file, new AbortController().signal);
  assert.equal(imported.schemaVersion, 8);
  assert.equal(imported.scenarios[0].plan.schemaVersion, 8);
  assert.deepEqual(imported, workspace);
  const db = {
    query: async () => ({
      rows: [{ version: "34", plan: previous, updated_at: null }],
    }),
  };
  const cloud = await readPlanningBackup("fixture", db);
  assert.equal(cloud.version, 34);
  assert.deepEqual(cloud.plan, workspace);
  assert.equal(serializePlan(cloud.plan), serializePlan(workspace));
  assert.equal(JSON.stringify(previous), raw);
  assert.doesNotMatch(serializePlan(cloud.plan), /PRIVATE|gentle|sensitive/);
});

test("old sub-credit targets prompt a correction while retaining dates and campuses", () => {
  const { workspace, tree } = sample();
  const live = workspace.programs[0].studyGoal;
  live.target = 0.5;
  assert.equal(planUploadSchema.safeParse(workspace).success, false);
  workspace.schemaVersion = 4;
  workspace.scenarios[0].plan.schemaVersion = 4;
  workspace.scenarios[0].plan.programs[0].studyGoal.target = 0.75;
  const upgraded = planSchema.parse(workspace);
  const roundTrip = planUploadSchema.parse(JSON.parse(serializePlan(upgraded)));
  const prefs = { pace: {}, interests: [], sensitive: [], heavyLimit: 20 };
  for (const [plan, target] of [
    [roundTrip, "0.5"],
    [roundTrip.scenarios[0].plan, "0.75"],
  ]) {
    const form = initialStudy(plan, new Date(2026, 11, 15), tree);
    assert.equal(form.target, target);
    assert.equal(form.campus, "MNS");
    assert.equal(form.entry, "1268");
    assert.equal(form.move, "1278");
    assert.equal(studyRequest(tree, form, prefs, 0), null);
    const valid = studyRequest(tree, { ...form, target: "121" }, prefs, 0);
    assert.equal(valid.options.degree.target, 121);
    const corrected = savedStudyGoal({
      tree,
      options: valid.options,
      catalog: { campus: "MNS" },
    });
    assert.equal(corrected.target, 121);
    assert.equal(corrected.legacyTarget, undefined);
  }
});

test("private semester results survive scenarios and reject unsupported marks", () => {
  const { workspace } = sample();
  const c = workspace.scenarios[0].plan.semesters[0].courses.at(-1);
  c.personalResult = {
    term: "Autumn2027",
    grade: "B+",
    campus: "MNS",
    hours: 3,
  };
  c.bdpGrade = "A-";
  assert.deepEqual(planUploadSchema.parse(workspace), workspace);
  for (const grade of [
    "A+",
    "D-",
    "F",
    "P",
    "I",
    "K",
    "EM",
    "NG",
    "private text",
  ]) {
    c.personalResult.grade = grade;
    assert.equal(planSchema.safeParse(workspace).success, false, grade);
  }
});
