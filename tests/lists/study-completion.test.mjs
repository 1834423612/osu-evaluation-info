import assert from "node:assert/strict";
import test from "node:test";
import {
  readPathway,
  pathwayIndex,
  materialize,
} from "../../scripts/planning/pathway-fixture.mjs";
import { createOptionsLoader } from "../../src/lib/lists/course-options-client.ts";
import { studySchema } from "../../src/lib/lists/model.ts";
import { studyFrom, authorPathway } from "../../src/lib/lists/study.ts";
import { surveyPair } from "../../src/lib/lists/pathway-schedule.ts";
import {
  studySelection,
  historicalCourse,
} from "../../src/lib/lists/course-finder.ts";
import {
  completeStudy,
  reservedCode,
} from "../../src/lib/lists/study-completion.ts";

const psych = readPathway("PSYCH-BS");
function manual(program, variantId = "standard") {
  const courses = materialize(program, variantId).flatMap((t) =>
    t.items.map((item) => ({
      code: item.code,
      title: item.title,
      hours: item.credits,
      period: t.key,
      areas: [],
      requirement: "",
      options: [],
      next: [],
      review: true,
    })),
  );
  return {
    program: program.code,
    versionLabel: program.versionLabel,
    campus: "COL",
    track: "",
    minimum: 0,
    assumptions: "",
    sources: [],
    versions: [{ name: "Main plan", note: "", checks: [], gaps: [], courses }],
  };
}
function complete(
  study,
  program = psych,
  variantId = "standard",
  replace = false,
) {
  return completeStudy({
    study,
    program,
    variantId,
    versionIndex: 0,
    locale: "en",
    replace,
  });
}
function read(study, p) {
  const { meta, catalog, transfers } = p;
  return authorPathway(
    p.title,
    studySchema.parse(JSON.parse(JSON.stringify(study))),
    { meta, catalog, transfers },
    p,
  );
}

test("a hand-entered Psychology schedule regains 41 matched rows and all program checks without importing any courses", () => {
  const draft = manual(psych),
    before = structuredClone(draft);
  const result = complete(draft);
  assert.deepEqual(draft, before);
  assert.equal(result.matched, 41);
  assert.equal(result.study.minimum, 121);
  assert.equal(result.study.sources.length, 3);
  assert.equal(result.study.assumptions, psych.assumptions);
  const v = result.study.versions[0],
    history = v.courses.find((c) => c.code === "HISTORY 2003");
  assert.deepEqual(history.areas, ["CIV", "F4"]);
  assert.deepEqual(history.options, [
    "CIVICLL 2120",
    "CLAS 2207",
    "AFAMAST 2006",
  ]);
  assert.equal(v.checks.length, 12);
  assert.equal(v.gaps.length, 2);
  assert.equal(v.courses.find((c) => c.code === "PSYCH 1100").next.length, 5);
  assert.ok(history.review);
  const aligned = complete(result.study, psych, "standard", true).study;
  const projected = read(aligned, psych);
  assert.deepEqual(
    materialize(projected, "standard"),
    materialize(psych, "standard"),
  );
  assert.deepEqual(projected.variants[0].degree, psych.variants[0].degree);
  assert.equal(projected.variants[0].titleZh, psych.variants[0].titleZh);
  assert.deepEqual(
    projected.variants[0].requirements,
    psych.variants[0].requirements,
  );
  assert.deepEqual(complete(aligned, psych, "standard", true).study, aligned);
});

test("fill preserves authored content, ignores a moved term and filters alternatives already in the schedule", () => {
  const draft = manual(psych);
  const v = draft.versions[0];
  const history = v.courses.find((c) => c.code === "HISTORY 2003");
  Object.assign(history, {
    title: "My title",
    hours: 9,
    areas: ["S1"],
    note: "Never replace",
    score: 4,
    requirement: "My own rule",
  });
  v.courses.unshift({ ...v.courses[0], code: "CLAS 2207" });
  v.courses[1].period = "1292";
  v.courses[1].title = "Leave this row";
  v.checks = ["Your own checklist"];
  v.name = "Custom variant";
  v.note = "My note";
  draft.versions.push(structuredClone(v));
  Object.assign(draft, {
    track: "Own",
    minimum: 130,
    sources: ["https://example.org/"],
    assumptions: "Own text",
  });
  const result = complete(draft),
    out = result.study.versions[0];
  const item = out.courses.find((c) => c.code === history.code);
  assert.equal(result.matched, 40);
  assert.deepEqual(item, {
    ...history,
    options: ["CIVICLL 2120", "AFAMAST 2006"],
  });
  assert.deepEqual(out.checks, v.checks);
  assert.equal(out.name, v.name);
  assert.equal(result.study.minimum, 130);
  assert.deepEqual(result.study.sources, draft.sources);
  const aligned = complete(draft, psych, "standard", true).study;
  assert.deepEqual(aligned.versions[1], draft.versions[1]);
  assert.deepEqual(
    aligned.versions[0].courses.slice(0, 2),
    v.courses.slice(0, 2),
  );
  const revised = aligned.versions[0].courses.find(
    (c) => c.code === history.code,
  );
  assert.equal(revised.score, 4);
  assert.equal(revised.note, "Never replace");
  assert.equal(revised.hours, 3);
  assert.equal(aligned.versions[0].note, "My note");
  assert.ok(studySchema.safeParse(aligned).success);
  assert.equal(complete({ ...draft, campus: "MNS" }).matched, 0);
});

test("a transfer uses a distinct reference term and cannot promote a fabricated offering", () => {
  const program = readPathway("FINANCE-BS");
  const filled = complete(
    manual(program, "statistics"),
    program,
    "statistics",
    true,
  ).study;
  const result = read(filled, program);
  assert.equal(result.variants[0].referenceVariant, "statistics");
  assert.equal(result.variants[0].transfer.term, "1274");
  assert.equal(result.variants[0].transfer.referenceTerm, "1272");
  assert.equal(
    materialize(result, "standard")
      .flatMap((t) => t.items)
      .find((i) => i.transfer).observed,
    "1272",
  );
  assert.equal(result.variants[0].publishedHours, 0);
  filled.versionLabel = "Different edition";
  assert.equal(read(filled, program).variants[0].referenceVariant, undefined);
});

test("only a verified co-scheduled survey pair groups, empty embedded requirements remain visible", () => {
  const original = readPathway("ANIMSC-BS");
  const study = studyFrom(original, "en");
  const plan = read(study, original);
  assert.deepEqual(surveyPair(plan, plan.variants[0]), [
    "FAES 1100",
    "ANIMSCI 1100",
  ]);
  study.versions[0].courses.find((c) => c.code === "FAES 1100").hours = 3;
  const changed = read(study, original);
  assert.deepEqual(surveyPair(changed, changed.variants[0]), []);
  const ie = readPathway("INDENG-BS");
  const restored = read(studyFrom(ie, "en"), ie);
  assert.deepEqual(
    restored.variants[0].degree.find((d) => d.key === "embedded")?.codes,
    [],
  );
});

test("reserved titles preserve case and hours, later additions use the chosen variant", () => {
  assert.equal(
    reservedCode("SOCWORK 4189 concurrent practicum I", 5),
    "@SOCWORK 4189 concurrent practicum I|5",
  );
  const draft = complete(manual(psych)).study;
  const selected = draft.versions[0];
  const hit = historicalCourse(
    { campus: "COL", term: "1268", query: "HISTORY 2003" },
    psych,
  );
  const added = studySelection(hit, 3, "1268", draft, psych, selected);
  assert.deepEqual(added.options, [
    "CIVICLL 2120",
    "CLAS 2207",
    "AFAMAST 2006",
  ]);
  assert.deepEqual(added.areas, ["CIV", "F4"]);
  assert.equal(
    studySelection(hit, 3, "1268", draft, psych, {
      ...selected,
      courses: [{ ...added, code: "CLAS 2207" }],
    }).options.includes("CLAS 2207"),
    false,
  );
});

test("switching from the initial standard template fills the chosen version, even after saving", () => {
  let count = 0;
  for (const { code } of pathwayIndex) {
    const program = readPathway(code);
    const versions = studyFrom(program, "en").versions;
    for (const expected of versions) {
      const id = expected.basis.variant;
      const entered = manual(program, id);
      const first = complete(entered, program).study;
      const switched = complete(studySchema.parse(first), program, id).study;
      const actual = switched.versions[0];
      const key = code + " / " + id;
      assert.equal(actual.name, expected.name, key);
      assert.equal(actual.note, expected.note, key);
      assert.deepEqual(actual.checks, expected.checks, key);
      assert.deepEqual(actual.gaps, expected.gaps, key);
      assert.deepEqual(actual.transfer, expected.transfer, key);
      assert.deepEqual(
        actual.courses,
        expected.courses.map((c) => ({ ...c, review: true })),
        key,
      );
      const aligned = complete(switched, program, id, true).study;
      const result = read(aligned, program);
      assert.deepEqual(
        materialize(result, "standard"),
        materialize(program, id),
        key,
      );
      assert.deepEqual(
        result.variants[0].degree,
        program.variants.find((v) => v.id === id).degree,
        key,
      );
      count++;
    }
  }
  assert.equal(count, 189);
});

test("switching variants keeps custom checks, notes and overrides", () => {
  const program = readPathway("FINANCE-BS");
  const first = complete(manual(program, "statistics"), program).study;
  const current = first.versions[0];
  current.checks = ["My degree audit"];
  current.name = "My version";
  current.note = "Hand-written";
  current.courses[0].requirement = "My advisor says";
  current.courses[0].areas = ["F1"];
  const next = complete(first, program, "statistics").study.versions[0];
  assert.equal(next.transfer.code, "STAT 1430.01");
  assert.deepEqual(next.checks, current.checks);
  assert.equal(next.name, current.name);
  assert.equal(next.note, current.note);
  assert.equal(next.courses[0].requirement, current.courses[0].requirement);
  assert.deepEqual(next.courses[0].areas, current.courses[0].areas);
});

test("rapid version changes reuse public option requests but never failed or mismatched releases", async () => {
  let calls = 0,
    now = 0;
  const load = createOptionsLoader(
    async (query) => {
      calls++;
      if (query === "network-failure") throw new Error("Failed");
      return { results: {}, release: "v2" };
    },
    () => now,
  );
  const a = load("a", "v2");
  const b = load("b", "v2");
  assert.equal(a, load("a", "v2"));
  await Promise.all([a, b]);
  await load("a", "v2");
  assert.equal(calls, 2);
  await assert.rejects(load("a", "v1"));
  await assert.rejects(load("a", "v1"));
  await assert.rejects(load("network-failure", "v2"));
  await assert.rejects(load("network-failure", "v2"));
  assert.equal(calls, 6);
  now = 6000;
  await load("a", "v2");
  assert.equal(calls, 7);
});

test("cross-program changes update only unedited library fields and keep the selected presentation", () => {
  const program = readPathway("FINANCE-BS");
  const auto = complete(manual(psych)).study;
  auto.sources = ["https://example.org/advisor"];
  const result = completeStudy({
    study: {
      ...auto,
      presentation: "sections",
      program: program.code,
      versionLabel: program.versionLabel,
    },
    versionIndex: 0,
    previousProgram: psych,
    program,
    variantId: "standard",
    locale: "zh",
  });
  assert.equal(result.study.assumptions, program.assumptionsZh);
  assert.equal(result.study.minimum, program.minimum);
  assert.deepEqual(result.study.sources, auto.sources);
  assert.equal(result.study.presentation, "sections");
});

test("a blank manual row gets its title and credits, but reviewed flags and entered zero-credit activities remain intact", () => {
  const study = manual(psych);
  const [blank, authored] = study.versions[0].courses;
  const original = { ...blank };
  Object.assign(blank, { title: "", hours: 0, review: true });
  Object.assign(authored, {
    title: "My zero-credit activity",
    hours: 0,
    review: false,
  });
  const filled = complete(study).study.versions[0].courses;
  assert.equal(filled[0].title, original.title);
  assert.equal(filled[0].hours, original.hours);
  assert.equal(filled[0].review, true);
  assert.equal(filled[1].title, authored.title);
  assert.equal(filled[1].hours, 0);
  assert.equal(filled[1].review, false);
});
