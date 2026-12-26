import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
import {
  semesterExport,
  scheduleForStudy,
} from "../../src/lib/planning/semester-export.ts";
import { createPlanningCatalog } from "../../src/lib/planning/course-catalog.ts";

function student() {
  const input = fixture(
    { children: ["TEST 2100", "TEST 2200"] },
    { options: { count: 7, forecast: true } },
  );
  for (let copy = 0; copy < 2; copy++) {
    record(input, "PAST 1110", "completed", "Autumn2026", 3, {
      title: "PRIVATE_TITLE",
      grade: "PRIVATE_GRADE",
      documentId: "PRIVATE_STUDENT",
    });
    input.plan.semesters.at(-1).campus = "MNS";
  }
  record(input, "TRNS 1200", "completed", null, 5);
  input.plan.semesters.at(-1).creditOrigin = "transfer";
  record(input, "MISC 1200", "completed", null);
  record(input, "DROP 1000", "withdrawn", "Autumn2026");
  record(input, "FAIL 1000", "failed", "Autumn2026");
  record(input, "OPTN 1000", "planned", "Autumn2026", 3, {
    evidenceRole: "option",
  });
  record(input, "TEST 2100", "in-progress", "Spring2027", 1.5);
  input.plan.semesters.at(-1).campus = "MNS";
  return input;
}

test("study schedule adds only dated records once, with original campuses and no private fields", () => {
  const input = student();
  const preview = solveReference(input);
  const original = structuredClone(input);
  const doc = studyExportV2(input, preview, "zh");
  const result = scheduleForStudy(doc, input);
  const c = result.terms.flatMap((t) => t.courses);
  assert.deepEqual(
    result.terms.map((r) => r.term),
    ["1268", ...preview.terms.map((r) => r.term)],
  );
  assert.equal(result.terms[0].label, "2026 秋季");
  assert.equal(result.terms[0].totalLoad, 3);
  assert.equal(result.terms[0].homeCampus, "MNS");
  assert.deepEqual(
    c
      .filter((c) => c.code === "PAST 1110")
      .map((c) => [c.status, c.campus, c.title]),
    [["completed", "MNS", null]],
  );
  assert.deepEqual(
    c.filter((c) => c.code === "TEST 2100").map((c) => c.status),
    ["in-progress"],
  );
  assert.doesNotMatch(
    JSON.stringify(result),
    /PRIVATE_|TRNS|MISC|DROP|FAIL|OPTN|course-|documentId|grade|sourceId/,
  );
  assert.equal(result.omittedUndated, 2);
  assert.deepEqual(input, original);
  assert.doesNotMatch(JSON.stringify(scheduleForStudy(doc)), /PAST/);
});

test("semester export distinguishes planned from complete, preserves explicit attempts and leaves undated records off the timeline", () => {
  const { plan } = student();
  record({ plan }, "ARTS 3100", "planned", "Autumn2027", null, {
    pathwayEstimate: {
      code: "ARTS 3100",
      campus: "COL",
      term: "Autumn2027",
      hours: 3,
    },
  });
  record({ plan }, "ARTS 3200", "planned", "Spring2028", null);
  const doc = semesterExport(plan, "en", false);
  assert.deepEqual(
    doc.terms.map((t) => t.term),
    ["1272", "1278", "1282"],
  );
  assert.equal(doc.terms[0].totalLoad, 1.5);
  assert.equal(doc.terms[1].totalLoad, 3);
  assert.equal(doc.terms[1].knownCredits, 0);
  assert.equal(doc.terms[2].totalLoad, null);
  assert.doesNotMatch(
    JSON.stringify(doc),
    /PRIVATE_|TRNS|MISC|DROP|FAIL|OPTN|PAST/,
  );
  record({ plan }, "PAST 1110", "completed", "Spring2028", 2, {
    repeated: true,
  });
  const full = semesterExport(plan, "zh", true);
  assert.deepEqual(
    full.terms.map((t) => t.term),
    ["1268", "1272", "1278", "1282"],
  );
  assert.deepEqual(
    full.terms
      .flatMap((t) => t.courses)
      .filter((c) => c.code === "PAST 1110")
      .map((c) => c.credits),
    [3, 2],
  );
  assert.equal(
    full.terms.at(-1).courses.find((c) => c.code === "PAST 1110").campus,
    null,
  );
  assert.equal(full.omittedUndated, 2);
  assert.doesNotMatch(
    JSON.stringify(full),
    /PRIVATE_|TRNS|MISC|DROP|FAIL|OPTN|course-|documentId|grade|sourceId/,
  );
});

test("conflicting reports never grant a precise total or transplant a moved estimate", () => {
  const { plan } = student();
  plan.semesters[1].courses[0].credits = 4;
  record({ plan }, "ARTS 3100", "planned", "Spring2028", null, {
    pathwayEstimate: {
      code: "ARTS 3100",
      campus: "COL",
      term: "Autumn2027",
      hours: 3,
    },
  });
  const doc = semesterExport(plan, "en", true);
  assert.equal(doc.terms[0].courses[0].credits, null);
  assert.equal(doc.terms[0].totalLoad, null);
  assert.equal(doc.terms.at(-1).totalLoad, null);
});

test("compact documents reject unexpected embedded fields and distinguish a dated campus change", () => {
  const { plan } = student();
  record({ plan }, "TEST 2000", "in-progress", "Autumn2027", 3);
  plan.semesters.at(-1).campus = "COL";
  const full = semesterExport(plan, "en", true);
  assert.deepEqual(
    full.notes.map((n) => n.kind),
    ["campus"],
  );
  assert.match(full.notes[0].detail, /Autumn 2027\s+MNS → COL/);
  plan.semesters.at(-1).campus = { hidden: "PRIVATE_STUDENT" };
  assert.throws(
    () => semesterExport(plan, "en", true),
    /invalid_schedule_export/,
  );
});

test("semester exports reuse only an already viewed exact offering and never request private courses", async (t) => {
  const { plan } = student();
  const query = {
    subject: "ARTS",
    number: "3100",
    term: "1278",
    campus: "COL",
  };
  let calls = 0;
  const catalog = createPlanningCatalog(async () => {
    calls++;
    return Response.json({
      course: {
        subject: "ARTS",
        catalogNumber: "3100",
        termCode: "1278",
        campusCode: "COL",
        title: "Public drawing class",
        creditsMin: 2,
        creditsMax: 2,
        academicCareer: "Undergraduate",
        sections: [
          {
            academicCareer: "Undergraduate",
            campusCode: "COL",
            termCode: "1278",
          },
        ],
      },
    });
  });
  record({ plan }, "ARTS 3100", "planned", "Autumn2027", null, {
    title: "PRIVATE_TITLE",
  });
  assert.equal(catalog.peek(query), undefined);
  await catalog.read(query, new AbortController().signal);
  assert.equal(catalog.peek({ ...query, campus: "MNS" }), undefined);
  const c = semesterExport(plan, "en", true, catalog.peek).terms.at(-1)
    .courses[0];
  assert.equal(c.title, "Public drawing class");
  assert.equal(c.credits, 2);
  assert.equal(catalog.peek({ ...query, career: "GRAD" }), undefined);
  const stale = Date.now() + 11 * 60_000;
  t.mock.method(Date, "now", () => stale);
  assert.equal(catalog.peek(query), undefined);
  assert.equal(calls, 1);
});
