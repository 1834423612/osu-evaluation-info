import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { simulateSchedule } from "../../src/lib/planning/simulation.ts";
import {
  checkStudySections,
  recheckStudySections,
} from "../../src/lib/planning/study-section-bridge.ts";

const term = "1272",
  now = "2027-01-12T12:00:00Z",
  work = { kind: "sync", minimum: 2 };
function sample() {
  const input = fixture(
    { children: ["ART 1300", "TEST 2200"] },
    { terms: [term], options: { count: 1 } },
  );
  const courses = input.catalog.offerings.map((row, n) => {
    row.courseId = String(5100 + n);
    const [subject, catalogNumber] = row.code.split(" ");
    const identity = {
      termCode: term,
      campusCode: "COL",
      courseId: row.courseId,
    };
    return {
      ...identity,
      subject,
      catalogNumber,
      publication: input.catalog.publication,
      academicCareer: "Undergraduate",
      creditsMin: 3,
      creditsMax: 3,
      sectionsPartial: false,
      sections: [
        {
          ...identity,
          id: String(n),
          component: "Lecture",
          section: "0010",
          classNumber: String(12001 + n),
          session: "Full",
          sessionCode: "1",
          instructionMode: "P",
          courseOfferingNumber: "1",
          meetings: [
            {
              days: [n],
              startDate: "2027-01-11",
              endDate: "2027-04-21",
              startTime: "10:00",
              endTime: "11:00",
              location: "Hall",
            },
          ],
        },
      ],
    };
  });
  const preview = solveReference(input);
  assert.equal(preview.picks.length, 2);
  const seats = [];
  const services = {
    signal: new AbortController().signal,
    now: () => Date.parse(now),
    reader: {
      async read(q) {
        return { course: courses.find((c) => c.subject === q.subject) };
      },
    },
    availability: {
      async read(q) {
        seats.push(q);
        return {
          source: "official-availability",
          fetchedAt: now,
          isOpen: true,
          enrollmentStatus: "Open",
          enrollmentCapacity: 2,
          enrollmentTotal: 1,
          availableSeats: 1,
          waitlistTotal: 0,
          waitlistCapacity: 0,
        };
      },
    },
    simulate: async (rows, pins, prefs) => simulateSchedule(rows, pins, prefs),
  };
  return {
    services,
    courses,
    seats,
    rows: courses.map((c) => c.sections[0]),
    check: () => checkStudySections(input, preview, term, work, services),
    recheck: (old) => recheckStudySections(input, preview, old, services),
  };
}
test("SW01 | overlapping weekday patterns without any effective dates are not a certified time exclusion", async () => {
  const f = sample();
  for (const s of f.rows)
    Object.assign(s.meetings[0], { days: [0], startDate: null, endDate: null });
  const v = await f.check();
  assert.equal(v.status, "review");
  assert.equal(v.exclusions.length, 0);
  assert.notEqual(v.attempts[0].status, "conflict");
  assert.equal(f.seats.length, 0);
});
test("SW02 | missing component evidence must be reviewed before a seat can be confirmed", async () => {
  const f = sample();
  f.rows[0].component = "";
  const v = await f.check();
  assert.equal(v.status, "review");
  assert.equal(v.exclusions.length, 0);
});
test("SW03 | recheck binds the official seat lookup section, even when the old class number is reused", async () => {
  const f = sample();
  const initial = await f.check();
  assert.equal(initial.status, "confirmed");
  assert.ok(f.seats.some((q) => q.classSection === "0010"));
  f.rows[0].section = "0011";
  await assert.rejects(f.recheck(initial), /changed/);
});
test("SW04 | schedule exclusion evidence changes when the session identity changes", async () => {
  const f = sample();
  f.rows[0].meetings[0].days = [1];
  const first = await f.check();
  assert.equal(first.exclusions.length, 1);
  f.rows[0].sessionCode = "2";
  const next = await f.check();
  assert.equal(next.exclusions.length, 1);
  assert.notEqual(first.exclusions[0].version, next.exclusions[0].version);
});
test("SW05 | a late worker result cannot confirm a different lecture than the freshly loaded catalog", async () => {
  const f = sample();
  const known = await f.check();
  assert.equal(known.status, "confirmed");
  const run = f.services.simulate;
  f.services.simulate = async (...args) => {
    const result = structuredClone(await run(...args));
    for (const a of result.alternatives)
      a.choices[0].sections[0].component = "Laboratory";
    return result;
  };
  const next = await f.check();
  assert.equal(next.status, "review");
  assert.equal(next.exclusions.length, 0);
});

test("SW06 | identical times in disjoint periods can be witnessed, one shared meeting date invalidates that witness", async () => {
  const f = sample();
  const [x, y] = f.rows.map((s) => s.meetings[0]);
  x.endDate = "2027-03-07";
  y.days = [0];
  y.startDate = "2027-03-08";
  const valid = await f.check();
  assert.equal(valid.status, "confirmed");
  assert.equal(valid.exclusions.length, 0);
  x.endDate = "2027-03-08";
  const conflict = await f.check();
  assert.equal(conflict.status, "review");
  assert.equal(conflict.exclusions.length, 1);
  await assert.rejects(f.recheck(valid), /changed/);
});
test("SW07 | an earlier worker answer with fresh-looking seats is not a new seat check", async () => {
  const f = sample();
  const run = f.services.simulate;
  let last;
  f.services.simulate = async (...args) => {
    const result = await run(...args);
    last = structuredClone(result);
    return result;
  };
  const initial = await f.check();
  assert.equal(initial.status, "confirmed");
  assert.ok(f.seats.length > 0);
  const read = f.services.availability.read;
  f.services.availability.read = async (q) => ({
    ...(await read(q)),
    availableSeats: 0,
    isOpen: false,
    enrollmentStatus: "Full",
  });
  f.services.simulate = async () => structuredClone(last);
  const stale = await f.check();
  assert.equal(stale.status, "review");
  assert.equal(stale.exclusions.length, 0);
  await assert.rejects(f.recheck(initial), /changed/);
});
test("SW08 | duplicated asynchronous sections cannot stand in for a missing course", async () => {
  const f = sample();
  Object.assign(f.rows[0], {
    instructionMode: "Asynchronous online",
    meetings: [],
  });
  const valid = await f.check();
  assert.equal(valid.status, "confirmed");
  const run = f.services.simulate;
  f.services.simulate = async (...args) => {
    const result = structuredClone(await run(...args));
    for (const a of result.alternatives)
      a.choices[1] = structuredClone(a.choices[0]);
    return result;
  };
  const duplicate = await f.check();
  assert.equal(duplicate.status, "review");
  assert.equal(duplicate.exclusions.length, 0);
});
