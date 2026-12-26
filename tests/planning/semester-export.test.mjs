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

test("the exported campus uses an explicit semester selection but never overwrites the transcript", () => {
  const { plan } = student();
  plan.schedule.campuses = { Autumn2026: "COL", Spring2028: "LMA" };
  record({ plan }, "ARTS 3200", "completed", "Spring2028", 3);
  const rows = semesterExport(plan, "en", true).terms.flatMap((t) => t.courses);
  assert.equal(rows.find((c) => c.code === "PAST 1110").campus, "MNS");
  assert.equal(rows.find((c) => c.code === "ARTS 3200").campus, "LMA");
});

test("study export reuses a matching public title for every term, even without the completed-course option", () => {
  const input = student(),
    doc = studyExportV2(input, solveReference(input), "zh");
  const row = doc.terms[0].courses.find((c) => c.code === "TEST 2100");
  row.title = null;
  assert.equal(row.campus, "MNS");
  const preview = scheduleForStudy(doc, undefined, (q) => {
    if (
      q.subject === "TEST" &&
      q.number === "2100" &&
      q.campus === "MNS" &&
      q.term === "1272"
    )
      return { course: { title: "Public technology" } };
  });
  assert.equal(
    preview.terms[0].courses.find((c) => c.code === "TEST 2100").title,
    "Public technology",
  );
  assert.equal(row.title, null);
});

test("all JSON schedules identify the site and accept only the fixed optional host when parsing old files", async () => {
  const { studyExport } =
    await import("../../src/lib/planning/study-export.ts");
  const { parseStudyExport } =
    await import("../../src/lib/planning/study-export-schema.ts");
  const { checkedSchedule } =
    await import("../../src/lib/planning/semester-export.ts");
  const input = student(),
    preview = solveReference(input);
  for (const [doc, parse] of [
    [semesterExport(input.plan, "en", true), checkedSchedule],
    [studyExport(input, preview, "zh"), parseStudyExport],
    [studyExportV2(input, preview, "en"), parseStudyExport],
  ]) {
    const { website, ...legacy } = doc;
    assert.equal(website, "osu-course.kjch.net");
    assert.deepEqual(parse(legacy), legacy);
    assert.throws(() => parse({ ...doc, website: "private.invalid" }));
  }
});

test("catalog title requests are scoped, bounded, cancellable and never disclose a list of courses", async () => {
  const { fillExportTitles } =
    await import("../../src/lib/planning/export-titles.ts");
  const { plan } = student();
  record({ plan }, "ARTS 1120", "planned", "Autumn2028", null);
  record({ plan }, "ARTS 1100", "planned", "Autumn2028", null);
  record({ plan }, "ARTS 1120", "planned", "Spring2029", null, {
    repeated: true,
  });
  const doc = semesterExport(plan, "en", true);
  const requests = [];
  const fetcher = async (url, init) => {
    const api = new URL(url, "https://example.net/");
    requests.push([
      api.searchParams.toString(),
      init.credentials,
      init.referrerPolicy,
    ]);
    const { campus, term } = Object.fromEntries(api.searchParams);
    if (term === "1272") throw Error("failed");
    return Response.json({
      campus: term === "1292" ? "MNS" : campus,
      term,
      observedTerm: term === "1288" ? "1268" : term,
      titles: [
        ["PAST 1110", "First Class"],
        ["ARTS 1120", "Drawing"],
        ["ARTS 1100", "Sculpture"],
      ],
    });
  };
  await fillExportTitles(doc.terms, new AbortController().signal, fetcher);
  assert.equal(requests.length, 4);
  for (const [query, credentials, referrer] of requests) {
    assert.match(query, /^campus=(MNS|COL)&term=\d{4}$/);
    assert.equal(credentials, "omit");
    assert.equal(referrer, "no-referrer");
  }
  assert.equal(doc.terms[0].courses[0].title, "First Class");
  assert.equal(doc.terms[1].courses[0].title, null);
  assert.equal(
    doc.terms[2].courses.find((c) => c.code === "ARTS 1120").title,
    "Drawing",
  );
  assert.equal(
    doc.terms[2].courses.find((c) => c.code === "ARTS 1120").titleTerm,
    "1268",
  );
  assert.equal(
    doc.terms[2].courses.find((c) => c.code === "ARTS 1100").title,
    "Sculpture",
  );
  assert.equal(doc.terms[3].courses[0].title, null);
  assert.doesNotMatch(JSON.stringify(doc), /PRIVATE_|private-title/);
  await assert.rejects(
    fillExportTitles(doc.terms, AbortSignal.abort(), fetcher),
    { name: "AbortError" },
  );
});

test("a future existing course may reuse its own campus title only if the saved attempt is planned", async () => {
  const { fillExportTitles } =
    await import("../../src/lib/planning/export-titles.ts");
  const course = (campus, status) => ({
    code: "ARTS 1120",
    status,
    campus,
    title: null,
  });
  const terms = [
    {
      term: "1288",
      courses: [course("MNS", "existing"), course("COL", "existing")],
    },
  ];
  const planned = [
    {
      term: "1288",
      courses: [course("MNS", "planned"), course("COL", "in-progress")],
    },
  ];
  const read = async (url) =>
    Response.json({
      campus: new URL(url, "https://example.net").searchParams.get("campus"),
      term: "1288",
      observedTerm: "1268",
      titles: [["ARTS 1120", "Drawing"]],
    });
  await fillExportTitles(terms, new AbortController().signal, read, planned);
  assert.deepEqual(
    terms[0].courses.map((c) => [c.status, c.title, c.titleTerm]),
    [
      ["existing", "Drawing", "1268"],
      ["existing", null, undefined],
    ],
  );
});

test("download timestamps are local, fixed-width and follow the last page/version suffix", async () => {
  const { downloadFilename, archiveFilename } =
    await import("../../src/lib/timetable/export-name.ts");
  assert.equal(
    downloadFilename(
      "WahO-Study-Plan-1.png",
      new Date(2026, 11, 23, 10, 20, 33),
    ),
    "WahO-Study-Plan-1_20261223102033.png",
  );
  assert.equal(
    downloadFilename("WahO-Plan-v2.json", new Date(2026, 1, 8, 0, 7, 3)),
    "WahO-Plan-v2_20260208000703.json",
  );
  assert.equal(
    archiveFilename(
      "course-atlas-plan.json",
      new Date(2026, 11, 23, 10, 20, 33),
    ),
    "course-atlas-plan-osu-course.kjch.net_20261223102033.json",
  );
});
