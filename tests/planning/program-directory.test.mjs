import test from "node:test";
import assert from "node:assert/strict";
import { emptyPlan } from "../../src/lib/planning/model.ts";
import { fixture } from "./reference-fixtures.mjs";
import { initialStudy } from "../../src/lib/planning/study-settings.ts";
import {
  openStudySession,
  studyScope,
} from "../../src/lib/planning/study-session.ts";

function storage() {
  const data = new Map();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
}
const scope = studyScope("first", "a");
const second = studyScope("first", "b");
const other = studyScope("second", "a");
const directory = () => import("../../src/lib/planning/program-directory.ts");

test("the chosen requirement tree and browsed audit version are separate for every account and plan", async () => {
  const {
    readProgressId,
    rememberProgressId,
    rememberDirectoryVersion,
    directoryVersions,
  } = await directory();
  const store = storage();
  const plan = emptyPlan();
  plan.programs = [{ id: "program-private" }, { id: "program-b" }];
  rememberProgressId(scope, "program-private", store);
  rememberProgressId(second, "program-b", store);
  assert.equal(readProgressId(scope, plan, store), "program-private");
  assert.equal(readProgressId(second, plan, store), "program-b");
  assert.equal(readProgressId(other, plan, store), undefined);
  assert.equal(readProgressId(scope, emptyPlan(), store), undefined);
  rememberDirectoryVersion(scope, 918, 30392, store);
  rememberDirectoryVersion(second, 918, 27791, store);
  rememberDirectoryVersion(scope, 830, 23461, store);
  assert.deepEqual(directoryVersions(scope, store), [
    [830, 23461],
    [918, 30392],
  ]);
  assert.deepEqual(directoryVersions(second, store), [[918, 27791]]);
  assert.deepEqual(directoryVersions(other, store), []);
  assert.doesNotMatch(
    JSON.stringify([...store.data]),
    /program-private|first|second/,
  );
  for (const k of store.data.keys()) store.setItem(k, "invalid");
  assert.deepEqual(directoryVersions(scope, store), []);
  assert.equal(readProgressId(scope, plan, store), undefined);
  const denied = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("blocked");
    },
  };
  assert.doesNotThrow(() => rememberProgressId(scope, "x", denied));
  assert.doesNotThrow(() =>
    rememberDirectoryVersion(scope, 918, 30392, denied),
  );
  assert.equal(readProgressId(scope, plan, denied), undefined);
});

test("official programs and attached references lead the unfiltered directory without conflating related credentials", async () => {
  const { programPins, versionForDirectory } = await directory();
  const programs = ["TEST-MN", "TEST-PR", "TEST-BS", "TEST-M2", "TEST-CT"].map(
    (code, i) => ({
      code,
      id: i + 1,
      versions: [
        { id: 18, treeId: "visible" },
        { id: 19, treeId: null },
      ],
    }),
  );
  const plan = emptyPlan();
  plan.documents = [
    { id: "audit", source: "standard-audit", auditMode: "official" },
  ];
  plan.programs = [
    {
      id: "aim",
      documentId: "audit",
      code: "TEST-M2",
      declaration: "undeclared",
    },
    {
      id: "major",
      documentId: "audit",
      code: "TEST-BS",
      declaration: "declared",
    },
    {
      id: "minor",
      code: "TEST-MN",
      reference: { programId: 1, versionId: 18 },
    },
    { id: "hide", code: "TEST-CT", reference: { programId: 5, versionId: 18 } },
  ];
  plan.hiddenPrograms = ["TEST-CT"];
  const pins = programPins(programs, plan);
  assert.equal(pins.get(3), "declared");
  assert.equal(pins.get(1), "added");
  assert.equal(pins.get(4), "intended");
  assert.equal(pins.has(2), false);
  assert.equal(pins.has(5), false);
  assert.equal(
    programPins([...programs, { ...programs[2], id: 11 }], plan).has(3),
    false,
  );
  assert.equal(versionForDirectory(programs[0], plan, [[1, 19]], false).id, 19);
  assert.equal(versionForDirectory(programs[0], plan, [[1, 19]], true).id, 18);
  assert.equal(versionForDirectory(programs[0], plan, [[1, 99]], false).id, 18);
});

test("every editable field survives reopening and a refreshed rule tree retains inputs without old branch IDs or locks", async () => {
  const plan = emptyPlan();
  const store = storage();
  const { tree } = fixture("TEST 1101");
  const form = {
    ...initialStudy(plan, new Date(2026, 11, 15)),
    entry: "1268",
    start: "1272",
    graduation: "1302",
    campus: "MNS",
    move: "1288",
    summer: true,
    regional: ["LMA"],
    regionalFrom: "1298",
    campusApproved: true,
    admission: "1288",
    specialization: "1292",
    entryPath: "current_osu",
    visitMode: "compare",
    offeringHistory: true,
    education: "new",
    tracks: { 0: "0.000001" },
    language: "CHINESE",
    theme: "T2",
    connection: true,
    entryReady: true,
    recentEarthScience: true,
    civicExempt: true,
    complete: false,
    forecast: true,
    honors: true,
    earned: "45",
    target: "121",
    limit: "18",
    preferredLimit: "16",
  };
  const draft = {
    form,
    pace: {
      pace: { quantitative: "gentle", reading: "confident" },
      maxHeavy: 2,
      challenge: "MATH, CSE 1223",
      interests: "KOREAN",
    },
    mode: "auto",
    useSequence: true,
    adjustments: [{ kind: "term", code: "TEST 1101", term: "1278" }],
  };
  const session = openStudySession(scope, plan, tree, store);
  assert.equal(await session.remember(plan, draft), "saved");
  assert.deepEqual(openStudySession(scope, plan, tree, store).draft, draft);
  const updated = {
    ...tree,
    version: { ...tree.version, treeId: "102.00000000000000000000" },
  };
  const current = openStudySession(scope, plan, updated, store);
  const restored = current.draft;
  assert.deepEqual(restored?.form, { ...form, tracks: {} });
  assert.deepEqual(restored?.pace, draft.pace);
  assert.equal(restored?.useSequence, true);
  assert.equal(restored?.adjustments, undefined);
  assert.equal(await current.remember(plan, restored), "saved");
  assert.equal(await session.remember(plan, draft), "conflict");
  assert.equal(await current.forget(), "saved");
  assert.equal(openStudySession(scope, plan, updated, store).draft, null);
  assert.equal(openStudySession(scope, plan, tree, store).draft, null);
  assert.equal(await current.remember(plan, restored), "saved");
  assert.equal(openStudySession(second, plan, updated, store).draft, null);
  assert.equal(
    openStudySession(
      scope,
      plan,
      { ...updated, program: { ...tree.program, code: "UNRELATED" } },
      store,
    ).draft,
    null,
  );
});
