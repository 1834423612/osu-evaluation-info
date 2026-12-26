import assert from "node:assert/strict";
import { test } from "node:test";
import {
  simulateSchedule,
  hasScheduleWitness,
} from "../../src/lib/planning/simulation.ts";
import {
  simulationInput,
  readSimulation,
} from "../../src/lib/planning/simulation-protocol.ts";
import { preferences } from "./oracle/sections.mjs";
import { course, section } from "../user-data/fixtures.mjs";

function slot(id, day, hour, queue = null, fields = {}) {
  const open = queue === null;
  const time = (n) => String(n).padStart(2, "0") + ":00";
  return {
    ...section,
    section: id,
    classNumber: id,
    meetings: [
      {
        days: [day],
        startTime: time(hour),
        endTime: time(hour + 1),
        startDate: "2027-01-11",
        endDate: "2027-01-17",
      },
    ],
    availabilityState: "ready",
    availability: {
      source: "official-availability",
      fetchedAt: new Date().toISOString(),
      isOpen: open,
      availableSeats: open ? 1 : 0,
      enrollmentCapacity: 30,
      enrollmentTotal: open ? 29 : 30,
      enrollmentStatus: open ? "Open" : "Wait List",
      waitlistCapacity: 12,
      waitlistTotal: queue ?? 0,
      ...fields,
    },
  };
}
const offering = (...sections) => ({ ...course, sections });
const other = (...sections) => ({
  ...offering(...sections),
  catalogNumber: "1152",
});
const solve = (courses, extra = {}, fixed = {}) =>
  simulateSchedule(courses, fixed, preferences, {
    seatPolicy: "smart",
    ...extra,
  });
const ids = (result) =>
  result.choices.flatMap((c) => c.sections.map((s) => s.classNumber));
const key = "MATH 1151";

test("a verified timetable can still win when an apparent open section has no dates", () => {
  const undated = slot("undated", 0, 10);
  delete undated.meetings[0].startDate;
  const result = solve([offering(undated, slot("dated", 1, 12, 1))]);
  assert.deepEqual(ids(result), ["dated"]);
  assert.ok(hasScheduleWitness(result));
  const old = slot("old", 0, 10, null, { fetchedAt: "2000-01-01T00:00:00Z" });
  const stale = solve([offering(old)]);
  assert.deepEqual(stale.blockedSeats, [key]);
  assert.equal(stale.report.evidence.seat, "unknown");
  assert.equal(stale.seats[0].state, "unknown");
});

test("bounded searches prioritize usable sections even when dozens of lower IDs are closed", () => {
  const closed = Array.from({ length: 60 }, (_, i) =>
    slot("a" + i, 0, 8, 0, { enrollmentStatus: "Closed" }),
  );
  const solution = solve([offering(...closed, slot("last", 1, 10))], {
    engine: "bounded",
  });
  assert.deepEqual(ids(solution), ["last"]);
  assert.equal(solution.report.optimal, false);
});

test("smart ranking agrees with direct enumeration on 180 independent small seat and conflict grids", () => {
  let seed = 20261226;
  const draw = (n) =>
    ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
  for (let i = 0; i < 180; i++) {
    const groups = Array.from({ length: 3 }, (_, g) =>
      Array.from({ length: 3 }, (_, s) => {
        const state = draw(5);
        return slot(
          String(g) + s,
          draw(3),
          8 + draw(5),
          state === 0 ? null : draw(11),
          state === 4 ? { enrollmentStatus: "Closed" } : {},
        );
      }),
    );
    const legal = [];
    for (const a of groups[0])
      for (const b of groups[1])
        for (const c of groups[2]) {
          const components = [a, b, c];
          if (
            components.some((s) => s.availability.enrollmentStatus === "Closed")
          )
            continue;
          const times = components.map((s) => ({
            day: s.meetings[0].days[0],
            hour: Number(s.meetings[0].startTime.slice(0, 2)),
          }));
          if (
            times.some((m, j) =>
              times
                .slice(0, j)
                .some((t) => m.day === t.day && Math.abs(t.hour - m.hour) < 2),
            )
          )
            continue;
          const queue = components
            .filter((s) => !s.availability.isOpen)
            .map((s) => s.availability.waitlistTotal);
          const days = new Set(times.map((t) => t.day));
          let gaps = 0;
          for (const day of days) {
            const hours = times.filter((t) => t.day === day).map((t) => t.hour);
            gaps += Math.max(...hours) - Math.min(...hours) + 1 - hours.length;
          }
          legal.push({
            ids: components.map((s) => s.classNumber),
            score: [
              queue.length,
              Math.max(0, ...queue),
              queue.reduce((n, x) => n + x, 0),
              days.size,
              gaps,
            ],
          });
        }
    legal.sort((a, b) => {
      for (let j = 0; j < a.score.length; j++)
        if (a.score[j] !== b.score[j]) return a.score[j] - b.score[j];
      return a.ids.join().localeCompare(b.ids.join());
    });
    const result = solve(
      groups.map((rows, g) => ({
        ...offering(...rows),
        catalogNumber: String(g),
      })),
    );
    assert.equal(
      result.report.result,
      legal.length ? "feasible" : "infeasible",
      "grid " + i,
    );
    if (!legal.length) continue;
    assert.deepEqual(ids(result), legal[0].ids, "grid " + i);
    const expected = legal.filter(
      (item) => item.score[0] === legal[0].score[0],
    );
    assert.equal(result.alternatives.length, Math.min(24, expected.length));
    for (const option of result.alternatives)
      assert.ok(expected.some((e) => e.ids.join() === ids(option).join()));
  }
});

test("smart picks keep all-open schedules before short queues even when less compact", () => {
  const courses = [
    offering(slot("a", 0, 12, 0), slot("b", 1, 9)),
    other(slot("c", 0, 10)),
  ];
  for (const priority of [
    "balanced",
    "campus",
    "gaps",
    "late",
    "early",
    "changes",
  ]) {
    const result = solve(courses, { priority, previous: { [key]: ["a"] } });
    assert.equal(result.report.result, "feasible");
    assert.deepEqual(result.alternatives.map(ids), [["b", "c"]]);
  }
  assert.equal(
    solve(courses, { seatPolicy: "waitlist" }).alternatives.length,
    2,
    "explicit waitlist mode also keeps nonessential queues",
  );
});

test("queue fallback compares whole feasible schedules, not individually attractive sections", () => {
  const courses = [
    offering(
      slot("a", 0, 10),
      slot("b", 1, 10, 8),
      slot("c", 0, 12, 3),
      slot("d", 0, 14, 1),
    ),
    other(slot("x", 0, 10)),
  ];
  const result = solve(courses);
  assert.deepEqual(result.alternatives.map(ids), [
    ["d", "x"],
    ["c", "x"],
    ["b", "x"],
  ]);
  assert.equal(result.report.evidence.seat, "waitlist");
  assert.equal(hasScheduleWitness(result), true);
  assert.deepEqual(
    ids(solve(courses, { maxNodes: 2 })),
    ["d", "x"],
    "small search budgets try the short queue first",
  );
  const blocked = simulateSchedule(
    courses,
    {},
    { ...preferences, blocked: [{ days: [0], start: 840, end: 900 }] },
    { seatPolicy: "smart" },
  );
  assert.deepEqual(ids(blocked), ["c", "x"]);
  assert.equal(solve(courses, { seatPolicy: "open" }).alternatives.length, 0);
  assert.deepEqual(ids(solve(courses, { seatPolicy: "waitlist" })), ["d", "x"]);
});

test("a full, closed, expired, unverifiable or prohibited waitlist is never an automatic suggestion", () => {
  for (const [fields, expected] of [
    [{ waitlistTotal: 12 }, "infeasible"],
    [{ waitlistCapacity: 0 }, "infeasible"],
    [{ waitlistCapacity: null }, "unknown"],
    [{ waitlistTotal: null }, "unknown"],
    [{ enrollmentStatus: "Closed" }, "infeasible"],
    [{ enrollmentStatus: "Waitlist closed" }, "infeasible"],
    [{ enrollmentStatus: "Waitlist full" }, "infeasible"],
    [{ enrollmentStatus: "No waitlist" }, "infeasible"],
    [{ fetchedAt: "2001-01-01T00:00:00Z" }, "unknown"],
    [{ fetchedAt: "2100-01-01T00:00:00Z" }, "unknown"],
  ]) {
    const result = solve([offering(slot("never", 0, 9, 0, fields))]);
    assert.equal(result.report.result, expected, JSON.stringify(fields));
    assert.equal(result.alternatives.length, 0);
    assert.equal(hasScheduleWitness(result), false);
    assert.ok(result.diagnosticFallback);
  }
  const missing = { ...slot("missing", 0, 9), availabilityState: "error" };
  assert.equal(solve([offering(missing)]).report.result, "unknown");
  assert.deepEqual(ids(solve([offering(missing, slot("known", 0, 13, 3))])), [
    "known",
  ]);
  assert.equal(
    solve([offering(missing)], { seatPolicy: "any" }).report.result,
    "feasible",
    "explicit time-only preview remains available",
  );
});

test("a manual pin cannot bypass closed enrollment, an existing registration may keep its own class only", () => {
  const closed = slot("locked", 0, 9, 0, { enrollmentStatus: "Closed" });
  const lab = { ...slot("lab", 2, 11, 1), component: "Laboratory" };
  const cs = [offering(closed, slot("open", 1, 10), lab)];
  const fixed = { [key]: ["locked"] };
  assert.equal(solve(cs, {}, fixed).alternatives.length, 0);
  assert.equal(solve(cs, { registered: fixed }).report.result, "invalid_input");
  const result = solve(cs, { registered: fixed }, fixed);
  assert.deepEqual(ids(result), ["locked", "lab"]);
  assert.deepEqual(result.linked, [key]);
  assert.equal(result.alternatives[0].repair.locked, 1);
  assert.equal(
    result.report.evidence.seat,
    "full",
    "a retained registration is never labelled open",
  );
  const allowed = {
    [key]: { required: ["Lecture", "Laboratory"], allowed: [["open", "lab"]] },
  };
  assert.equal(
    solve(cs, { registered: fixed, components: allowed }, fixed).alternatives
      .length,
    0,
  );
  assert.deepEqual(ids(solve(cs, { components: allowed })), ["open", "lab"]);
  const badLab = {
    ...lab,
    availability: { ...lab.availability, waitlistCapacity: 0 },
  };
  assert.equal(
    solve([offering(closed, badLab)], { registered: fixed }, fixed).alternatives
      .length,
    0,
  );
});

test("smart comparison preserves meaningful times outside the first 24 equivalent class numbers", () => {
  const same = Array.from({ length: 28 }, (_, i) => slot("a" + i, 0, 9));
  const b = slot("z", 1, 12);
  const c = slot("y", 2, 7);
  const result = solve([offering(...same, b, c)]);
  assert.equal(result.alternatives.length, 24);
  assert.ok(result.report.outputTruncated);
  assert.equal(new Set(result.alternatives.map((r) => ids(r).join())).size, 24);
  assert.ok(result.alternatives.some((r) => ids(r)[0] === "z"));
  assert.ok(result.alternatives.some((r) => ids(r)[0] === "y"));
  assert.equal(
    ids(solve([offering(...same, b, c)], { priority: "late" }))[0],
    "z",
  );
  assert.equal(
    ids(solve([offering(...same, b, c)], { priority: "early" }))[0],
    "y",
  );
  assert.deepEqual(
    result.alternatives.map(ids),
    solve([offering(c, b, ...same.reverse())]).alternatives.map(ids),
  );
});

test("worker rejects forged time-only solutions under the smart seat policy", () => {
  const courses = [
    offering(slot("closed", 0, 10, 0, { enrollmentStatus: "Closed" })),
  ];
  const input = {
    generation: 1,
    fingerprint: "session",
    courses,
    preferences,
    context: { seatPolicy: "smart", priority: "early", registered: {} },
    fixed: {},
  };
  assert.ok(simulationInput.safeParse(input).success);
  assert.ok(readSimulation({ ...input, result: solve(courses) }, input));
  assert.equal(
    readSimulation(
      { ...input, result: solve(courses, { seatPolicy: "any" }) },
      input,
    ),
    null,
  );
});
