import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, record } from "./reference-fixtures.mjs";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { simulateSchedule } from "../../src/lib/planning/simulation.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { compareStudy } from "../../src/lib/planning/study-portfolio.ts";
import { scenarioId } from "../../src/lib/planning/study-session.ts";
import {
  checkStudySections,
  sectionPortfolio,
  recheckStudySections,
} from "../../src/lib/planning/study-section-bridge.ts";
const request = { kind: "onsite", days: [0, 1, 2, 3, 4], minimum: 2 };
const A = "ART 1000",
  B = "BIOLOGY 1000",
  C = "CHEM 1000";
const day = "2027-01-12T12:00:00.000Z";
function setup(campus = "COL") {
  const f = fixture(
    { children: [{ options: [A, B] }, C] },
    { terms: ["1272"], campus },
  );
  if (campus !== "COL") {
    f.tree.program.campuses.push(campus);
    f.plan.schedule.campuses = { Spring2027: campus, Autumn2027: "COL" };
  }
  f.plan = projectReference(f.plan, f.tree);
  record(f, C, "planned", "Spring2027", 3, {
    documentId: f.plan.documents[0].id,
  });
  f.plan.schedule.sectionChoices = { Spring2027: { [C]: ["12002"] } };
  const courses = new Map();
  for (const [i, row] of f.catalog.offerings.entries()) {
    row.courseId = String(4100 + i);
    const [subject, catalogNumber] = row.code.split(" ");
    const identity = {
      courseId: row.courseId,
      termCode: "1272",
      campusCode: campus,
    };
    courses.set(row.code, {
      ...identity,
      publication: f.catalog.publication,
      subject,
      catalogNumber,
      academicCareer: "Undergraduate",
      creditsMin: 3,
      creditsMax: 3,
      sectionsPartial: false,
      sections: [
        {
          ...identity,
          id: String(i),
          courseOfferingNumber: "1",
          classNumber: String(12000 + i),
          section: "0010",
          component: "Lecture",
          sessionCode: "1",
          session: "Full",
          instructionMode: "P",
          meetings: [
            {
              days: [i === 1 ? 2 : 1],
              startDate: "2027-01-11",
              endDate: "2027-04-20",
              startTime: "10:00",
              endTime: "11:00",
              location: "Hall",
            },
          ],
        },
      ],
    });
  }
  const calls = [],
    controller = new AbortController();
  const live = {
    source: "official-availability",
    fetchedAt: day,
    isOpen: true,
    enrollmentStatus: "Open",
    enrollmentCapacity: 10,
    enrollmentTotal: 9,
    availableSeats: 1,
    waitlistCapacity: 0,
    waitlistTotal: 0,
  };
  const services = {
    signal: controller.signal,
    now: () => Date.parse(day),
    reader: {
      async read(query) {
        calls.push(query);
        const course = courses.get(query.subject + " " + query.number);
        if (!course) throw Error("unavailable");
        return { course };
      },
    },
    availability: {
      async read() {
        return { ...live };
      },
    },
    simulate: async (...args) => simulateSchedule(...args.slice(0, 3)),
  };
  f.options.count = 1;
  const preview = solveReference(f);
  const check = (p = preview, r = request, portfolio) =>
    checkStudySections(f, p, "1272", r, services, portfolio);
  const recheck = (value) => recheckStudySections(f, preview, value, services);
  return {
    f,
    services,
    preview,
    check,
    recheck,
    calls,
    courses,
    live,
    controller,
  };
}
test("published scope only, existing class stays locked and a conflict is snapshot-local", async () => {
  const f = setup();
  assert.deepEqual(
    f.preview.picks.map((p) => p.code),
    [A],
  );
  await assert.rejects(
    checkStudySections(f.f, f.preview, "1288", request, f.services),
    /unpublished/,
  );
  assert.equal(f.calls.length, 0);
  const result = await f.check();
  assert.equal(result.attempts[0].status, "conflict");
  assert.deepEqual(new Set(result.attempts[0].codes), new Set([A, C]));
  assert.equal(result.exclusions[0].publication, "test-1");
  const pool = compareStudy(f.f, f.preview);
  assert.equal(pool.options.length, 2);
  f.calls.length = 0;
  const checked = await f.check(f.preview, request, pool);
  assert.equal(checked.status, "review");
  assert.equal(checked.alternatives[0].status, "confirmed");
  assert.equal(checked.attempts.length, 2);
  assert.equal(f.calls.length, 3);
  assert(checked.alternatives[0].classes.some((s) => s.startsWith(B)));
  assert.equal(f.preview.picks[0].code, A);
  f.courses.get(A).sections[0].meetings[0].days = [0];
  const updated = await f.check();
  assert.equal(updated.status, "confirmed");
  assert.equal(updated.sections.length, 2);
  assert.deepEqual(updated.freeDays, [2, 3, 4]);
  assert.equal(updated.seatAsOf, day);
  assert.equal(updated.scenarioId, scenarioId(f.preview));
  await f.recheck(updated);
  f.f.plan.schedule.sectionChoices.Spring2027[C] = ["12333"];
  await assert.rejects(f.recheck(updated), /changed/);
});
test("rank work-compatible time before seats and revalidate identity, meetings and freshness", async () => {
  const f = setup("MNS"),
    a = f.courses.get(A).sections;
  a[0].meetings[0].days = [3];
  a.push({ ...structuredClone(a[0]), id: "51", classNumber: "12251" });
  a[1].meetings[0].days = [2];
  const v = await f.check(f.preview, { ...request, fixed: [3, 4] });
  assert.equal(v.status, "confirmed");
  assert(v.sections.some((s) => s.classNumber === "12251"));
  assert(
    f.calls.every((q) => q.campus === "MNS" && q.career === "Undergraduate"),
  );
  for (const [obj, key, val] of [
    [a[1].meetings[0], "startTime", "10:30"],
    [a[1], "courseOfferingNumber", "2"],
    [f.courses.get(C), "publication", undefined],
    [f.courses.get(C), "campusCode", "COL"],
    [f.live, "availableSeats", 2],
    [f.live, "fetchedAt", "2027-01-12T11:59:00.000Z"],
  ]) {
    const old = obj[key];
    obj[key] = val;
    await assert.rejects(f.recheck(v), /changed/);
    obj[key] = old;
  }
  await f.recheck(v);
  for (const c of f.courses.values()) c.publication = "wrong-but-consistent";
  await assert.rejects(f.recheck(v), /changed/);
  for (const c of f.courses.values()) c.publication = f.f.catalog.publication;
  f.services.now = () => Date.parse(day) + 300001;
  await assert.rejects(f.recheck(v), /changed/);
  const stale = await f.check();
  assert.equal(stale.attempts[0].seat, "stale");
  assert.equal(stale.work.status, "meets");
  assert.equal(stale.status, "review");
});
test("24 alternatives stop at 48 shared reads and target evidence cannot color other semesters", async () => {
  const f = setup();
  const c = f.courses.get(A);
  const first = c.sections[0];
  c.sections = Array.from({ length: 60 }, (_, i) => ({
    ...structuredClone(first),
    classNumber: String(22300 + i),
    id: String(i + 600),
    meetings: [{ ...first.meetings[0], days: [2] }],
  }));
  let reads = 0;
  f.services.availability.read = async () => {
    reads++;
    return { ...f.live, availableSeats: 0 };
  };
  const value = await f.check();
  assert.equal(value.status, "review");
  assert.equal(value.limited, true);
  assert.equal(value.limits.seatReads, reads);
  assert(reads <= 48 && reads >= 24);
  assert.equal(value.exclusions.length, 0);
  const option = {
    scenarioId: value.scenarioId,
    preview: f.preview,
    metrics: { workdays: null },
    objectives: [],
  };
  const portfolio = { options: [option] };
  assert.equal(
    sectionPortfolio(portfolio, value).options[0].metrics.workdays,
    null,
  );
  f.services.availability.read = async () => f.live;
  const valid = await f.check();
  const annotated = sectionPortfolio(portfolio, valid);
  assert.equal(annotated.options[0].metrics.workTerm, "1272");
  assert.equal(annotated.options[0].metrics.workdays, 2);
  assert.equal(option.metrics.workdays, null);
  assert(!option.objectives.length);
});
test("A11 | a valid course plan cannot certify missing labs, full classes, unknown seats or times", async () => {
  for (const key of ["component", "full", "unknown", "time"]) {
    const f = setup();
    const detail = f.courses.get(A);
    const section = detail.sections[0];
    section.meetings[0].days = [3];
    assert.equal(f.preview.report.proof, "witness");
    assert.equal((await f.check()).status, "confirmed");
    if (key === "component") detail.sectionsPartial = true;
    if (key === "full")
      Object.assign(f.live, {
        isOpen: false,
        availableSeats: 0,
        enrollmentTotal: 10,
        enrollmentStatus: "Closed",
      });
    if (key === "unknown") f.services.availability.read = async () => null;
    if (key === "time") section.meetings = [];
    const check = await f.check();
    assert.equal(check.status, "review", key);
    assert.equal(check.exclusions.length, 0, key);
    assert.equal(f.preview.report.proof, "witness");
  }
});

test("TBA, missing ranges, unsupported linkage, hard work conflict, read failure never confirm or prune", async () => {
  const f = setup(),
    c = f.courses.get(A),
    s = c.sections[0];
  s.meetings[0].days = [3];
  for (const [obj, key, val] of [
    [s, "meetings", []],
    [s.meetings[0], "endDate", null],
    [c, "sectionsPartial", true],
    [s, "courseId", "other"],
    [
      c,
      "sections",
      [s, { ...s, classNumber: "12920", component: "Laboratory" }],
    ],
    [f.live, "availableSeats", 0],
    [
      f.services.reader,
      "read",
      async () => {
        throw Error("private detail");
      },
    ],
  ]) {
    const old = obj[key];
    obj[key] = val;
    const v = await f.check();
    assert.equal(v.status, "review", key);
    assert.equal(v.exclusions.length, 0, key);
    assert(!JSON.stringify(v).includes("private detail"));
    obj[key] = old;
  }
  const x = await f.check(f.preview, { ...request, fixed: [3, 4] });
  assert.equal(x.attempts[0].reason, "work");
  assert.equal(x.status, "review");
  f.controller.abort();
  await assert.rejects(f.check(), { name: "AbortError" });
});
