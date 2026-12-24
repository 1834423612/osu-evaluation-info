import assert from "node:assert/strict";
import test from "node:test";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import {
  emptyPlan,
  planSchema,
  planUploadSchema,
} from "../../src/lib/planning/model.ts";
import * as scheduling from "../../src/lib/planning/schedule.ts";
import { pinnedCampuses } from "../../src/lib/planning/academic-evidence.ts";
import { importPlanningFiles } from "../../src/lib/planning/batch-import.ts";

const line = (text) => ({ page: 1, text });
const row = (...columns) => ({
  page: 1,
  text: columns.map(([, text]) => text).join(" "),
  cells: columns.map(([x, text]) => ({ x, text })),
});
const term = "Autumn2026",
  next = "Spring2027";
const header = (campus) =>
  row([40, "Level:"], [128, "Undergraduate"], [316, "Campus:"], [404, campus]);
const student = (...start) =>
  parsePlanLines(
    [
      ...start,
      line("Autumn 2026"),
      line("TEST 1201 Sample 3 credits planned"),
      line("Spring 2027"),
      line("TEST 1202 Sample 3 credits planned"),
    ],
    "student-plan",
  ).plan;
const batch = async (existing, incoming) =>
  importPlanningFiles([{ name: "sample.pdf", size: 10 }], {
    existing,
    replace: false,
    signal: new AbortController().signal,
    extract: async () => incoming,
  });
const { semesterCampus, setSemesterCampus } = scheduling;

test("BDP header campus guides the board and occupied semester routing without inventing a transcript location", () => {
  const sample = student(line("Name: Private Student"), header("Mansfield"));
  assert.equal(sample.documents[0].profileCampus, "MNS");
  assert.equal(sample.semesters[0].campus, undefined);
  const p = planUploadSchema.parse(JSON.parse(JSON.stringify(sample)));
  assert.equal(semesterCampus(p, term), "MNS");
  assert.equal(semesterCampus(p, next), "MNS");
  assert.equal(semesterCampus(p, "unassigned"), "COL");
  assert.equal(pinnedCampuses(p)(term), "MNS");
  assert.equal(pinnedCampuses(p)("Spring2030"), undefined);
  assert.doesNotMatch(
    JSON.stringify(p),
    /Private Student|Undergraduate|Mansfield/,
  );
});

test("Expanded and Standard profile columns use the aligned value only on the same page", () => {
  const label = row(
    [40, "Student ID"],
    [92, "Level"],
    [133, "Campus"],
    [168, "Program"],
  );
  const value = row(
    [40, "123456789"],
    [92, "Undergraduate"],
    [133, "Newark"],
    [168, "Private Program"],
  );
  for (const [source, padding] of [
    ["expanded-audit", []],
    ["standard-audit", [line("AUDIT REPORT"), line("Date"), line("Other")]],
    ["compact-audit", []],
  ]) {
    const read = (data) =>
      parsePlanLines([label, ...padding, data], source).plan.documents[0]
        .profileCampus;
    assert.equal(read(value), "NWK");
    assert.equal(read({ ...value, page: 2 }), undefined);
    assert.equal(read(row([168, "Mansfield"])), undefined);
  }
});

test("Term campus wins over profile, including an inline header or a separate line after a table heading", () => {
  const p = parsePlanLines(
    [
      header("Wooster"),
      line("Autumn 2026 - 4 hours · Campus: Newark"),
      line("TEST 1201 Sample 4 credits planned"),
      line("Spring 2027"),
      row([40, "Course or Activity"], [315, "Hours"], [400, "Status"]),
      line("Campus: LMA"),
      row([40, "TEST 1202 Sample"], [315, "3"], [400, "Planned"]),
    ],
    "student-plan",
  ).plan;
  assert.deepEqual(
    p.semesters.map((s) => s.campus),
    ["NWK", "LMA"],
  );
  assert.equal(semesterCampus(p, term), "NWK");
  assert.equal(semesterCampus(p, next), "LMA");
  assert.equal(semesterCampus(p, "Autumn2027"), "WST");
});

test("Unknown and conflicting campus data stay pending, course titles are never campus evidence", () => {
  const p = student(
    line("Advisor: Taylor Lima"),
    line("TEST 1200 Explore Campus: Newark 3 credits planned"),
  );
  assert.equal(p.documents[0].profileCampus, undefined);
  assert.equal(scheduling.semesterCampusInfo(p, term).source, "default");
  const a = student(header("Lima")),
    b = student(header("Newark"));
  a.documents.push({ ...b.documents[0], id: "other" });
  assert.equal(scheduling.semesterCampusInfo(a, term).source, "conflict");
  assert.equal(scheduling.semesterCampusInfo(a, term).campus, "COL");
  const q = student(header("Mansfield"));
  q.semesters[0].campus = "MNS";
  q.semesters.push({ ...q.semesters[0], campus: "COL", courses: [] });
  assert.equal(scheduling.semesterCampusInfo(q, term).source, "conflict");
});

test("A profile-only correction upgrades an existing report, while a manual campus survives refresh and a partial report", async () => {
  const old = student(),
    newer = student(header("Mansfield"));
  const r = await batch(old, newer);
  assert.equal(r.imported, 1);
  assert.equal(r.plan.documents.length, 1);
  assert.equal(semesterCampus(r.plan, next), "MNS");
  const confirmed = setSemesterCampus(r.plan, term, "COL");
  const updated = await batch(confirmed, student(header("Marion")));
  assert.equal(semesterCampus(updated.plan, term), "COL");
  assert.equal(semesterCampus(updated.plan, next), "MRN");
  const partial = await batch(updated.plan, student());
  assert.equal(semesterCampus(partial.plan, next), "MRN");
  assert.equal(
    (await batch(updated.plan, student(header("Marion")))).unchanged,
    1,
  );
});

test("Batch confirm persists an explicit Columbus selection without wiping same-campus section choices", () => {
  const p = student();
  p.schedule.sectionChoices = {
    [term]: { "TEST 1201": ["333"] },
    [next]: { "TEST 1202": ["345"] },
  };
  const confirmed = scheduling.setSemesterCampuses(p, {
    [term]: "COL",
    [next]: "MNS",
  });
  assert.equal(confirmed.schedule.campuses[term], "COL");
  assert.equal(semesterCampus(confirmed, next), "MNS");
  assert.deepEqual(confirmed.schedule.sectionChoices, {
    [term]: { "TEST 1201": ["333"] },
  });
  assert.equal(confirmed.semesters[0].courses[0].credits, 3);
  assert.equal(setSemesterCampus(confirmed, term, "COL"), confirmed);
  assert.throws(() => scheduling.setSemesterCampuses(p, { [term]: "bad" }));
  assert.equal(planSchema.parse(p).schedule.campuses, undefined);
  assert.equal(semesterCampus(emptyPlan(), term), "COL");
});

test("An inferred profile change does not silently move a term with selected sections or explicit course placements", async () => {
  const old = student();
  old.schedule.sectionChoices = { [term]: { "TEST 1201": ["333"] } };
  const r = await batch(old, student(header("Mansfield")));
  assert.equal(semesterCampus(r.plan, term), "COL");
  assert.deepEqual(r.plan.schedule.sectionChoices, old.schedule.sectionChoices);
  assert.equal(semesterCampus(r.plan, next), "MNS");
});

test("A detached Campus label can resolve a value on the following line without borrowing a later semester", () => {
  assert.equal(
    student(line("Campus:"), line("Mansfield")).documents[0].profileCampus,
    "MNS",
  );
  assert.equal(
    student(line("Campus:"), line("Other"), line("Mansfield")).documents[0]
      .profileCampus,
    undefined,
  );
  assert.equal(
    student(line("Campus: Lima (LMA)")).documents[0].profileCampus,
    "LMA",
  );
});

test("Contradictory labels in one Student Plan term require confirmation, including after backup and reimport", async () => {
  const make = (...campuses) =>
    parsePlanLines(
      [
        header("Mansfield"),
        line("Autumn 2026"),
        ...campuses.map((c) => line("Campus: " + c)),
        line("TEST 1201 Sample 3 credits planned"),
        line("Spring 2027"),
        line("TEST 1202 Sample 3 credits planned"),
      ],
      "student-plan",
    ).plan;
  const before = make();
  const incoming = make("Newark", "Lima", "Newark");
  const changed = await batch(before, incoming);
  assert.equal(changed.imported, 1);
  const plan = planUploadSchema.parse(JSON.parse(JSON.stringify(changed.plan)));
  assert.equal(plan.semesters[0].campus, undefined);
  assert.equal(scheduling.semesterCampusInfo(plan, term).source, "conflict");
  assert.equal(scheduling.semesterCampusInfo(plan, term).suggested, undefined);
  assert.equal(scheduling.recordedSemesterCampus(plan, term), undefined);
  assert.equal(semesterCampus(plan, next), "MNS");
  assert.equal((await batch(plan, incoming)).unchanged, 1);
  assert.equal(
    semesterCampus(setSemesterCampus(plan, term, "LMA"), term),
    "LMA",
  );
  const corrected = await batch(plan, make("Newark", "Newark"));
  assert.equal(semesterCampus(corrected.plan, term), "NWK");
});
