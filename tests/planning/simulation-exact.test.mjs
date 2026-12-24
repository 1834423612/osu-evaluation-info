import { test } from "node:test";
import assert from "node:assert/strict";
import {
  simulateSchedule as solve,
  hasScheduleWitness,
} from "../../src/lib/planning/simulation.ts";
import {
  check,
  course,
  examples,
  oracle,
  preferences as p,
  fingerprint,
} from "./oracle/sections.mjs";

test("independent oracle distinguishes missing evidence, locks, gaps, ties and contradictions", () => {
  const c = course(1, [[0], [0]]),
    d = course(2, [[1], [0]]);
  assert.equal(oracle([c, d]).legal.size, 2);
  assert.equal(oracle([c, d], { "TEST 1": ["101"] }).legal.size, 1);
  assert.equal(oracle([c, d], { "TEST 2": ["202"] }).legal.size, 0);
  assert.equal(oracle([c, course(3, [])]).partial, true);
  assert.equal(oracle([course(1, [[]])]).partial, true);
  const good = solve([c, d], {}, p);
  assert.equal(check([c, d], { ...good, choices: [] }), "miss");
  assert.equal(
    check([c, d], {
      ...good,
      report: { result: "feasible" },
      alternatives: [good, good],
    }),
    "invalid-alternative",
  );
});
const A = course(1, [...Array(48).fill([0]), [1]]),
  B = course(2, [[0]]);
const X = course(3, [...Array(6).fill([0]), [2]]),
  Y = course(4, [...Array(6).fill([1]), [3]]),
  Z = course(5, [[0, 1]]);
test("S1 never drops section 49 or the 49th pair before a later constraint", () => {
  for (const cs of [
    [A, B],
    [B, A],
    [{ ...A, sections: A.sections.toReversed() }, B],
    [X, Y, Z],
    [Y, X, Z],
    [Z, X, Y],
    [Z, Y, X],
    [X, Z, Y],
    [Y, Z, X],
  ]) {
    const result = solve(cs, {}, p);
    assert.equal(
      check(cs, result),
      null,
      cs.map((x) => x.catalogNumber).join(""),
    );
  }
});
test("the exact stream preserves seed 20261223 and witnesses 275 and 564", () => {
  const cases = new Map([
    [275, [[2, 2, 2, 0, 1], [1, 4, 2, 3, 1], [0, 0, 0, 4, 4], [2]]],
    [564, [[1, 1, 1, 2, 3], [2, 3, 2, 3, 4], [4, 0, 3, 1, 4], [1]]],
  ]);
  let feasible = 0;
  const problems = [];
  for (const { i, courses: cs } of examples(20261223, 1000)) {
    if (cases.has(i))
      assert.deepEqual(
        cs.map((c) => c.sections.map((s) => s.meetings[0].days[0])),
        cases.get(i),
      );
    const truth = oracle(cs);
    if (truth.legal.size) feasible++;
    const forward = solve(cs, {}, p),
      reversed = solve(cs.toReversed(), {}, p);
    for (const [input, result] of [
      [cs, forward],
      [cs.toReversed(), reversed],
    ]) {
      const error = check(input, result, truth);
      if (error) problems.push([i, error]);
    }
    if (
      truth.legal.size &&
      fingerprint(forward.choices) !== fingerprint(reversed.choices)
    )
      problems.push([i, "ordering"]);
  }
  assert.equal(feasible, 996);
  assert.deepEqual(problems.slice(0, 10), []);
});
test("a conflicting diagnostic is never an alternative, and pairwise support is insufficient", () => {
  const cs = [1, 2, 3].map((i) => course(i, [[0], [1]]));
  const result = solve(cs, {}, p);
  assert.equal(result.alternatives.length, 0);
  assert.ok(result.diagnosticFallback.conflicts.length);
  assert.equal(result.report.result, "infeasible");
  assert.equal(result.report.proof, "exhaustive");
  assert.equal(
    solve([{ ...cs[0], sectionsPartial: true }, ...cs.slice(1)], {}, p).report
      .result,
    "unknown",
  );
});
test("display, search, cancellation, missing classes and contradictory pins are distinct", () => {
  const c = course(1, Array(50).fill([1]));
  const shown = solve([c], {}, p);
  assert.equal(shown.report?.outputTruncated, true);
  assert.equal(shown.report.optimal, true);
  assert.deepEqual(shown.report.limitedBy, []);
  assert.equal(shown.report.evidence.seat, "unknown");
  assert.equal(
    solve([c], { "TEST 1": ["101", "102"] }, p).report.result,
    "invalid_input",
  );
  assert.equal(
    solve([c, { ...c, campusCode: "MNS" }], { "TEST 1": ["101"] }, p).report
      .result,
    "invalid_input",
  );
  assert.equal(solve([course(1, [])], {}, p).report.result, "unknown");
  assert.equal(solve([c], {}, p, { maxNodes: 0 }).report.result, "unknown");
  assert.equal(
    solve([c], {}, p, { signal: AbortSignal.abort() }).report.result,
    "cancelled",
  );
  assert.equal(solve([c], {}, p, { deadline: 0 }).report.result, "unknown");
  const budget = solve([c], {}, p, { maxNodes: 2 });
  assert.equal(budget.report.result, "feasible");
  assert.equal(budget.report.optimal, false);
  assert.ok(budget.report.limitedBy.includes("nodes"));
});
test("linked components require a permitted pair when published, unknown links stay conditional", () => {
  const c = course(1, [[0], [1], [1], [2]]);
  c.sections.slice(2).forEach((s) => (s.component = "Lab"));
  assert.equal(solve([c], {}, p).report?.evidence.linkage, "unknown");
  const ctx = {
    components: {
      "TEST 1": {
        required: ["Lecture", "Lab"],
        allowed: [
          ["101", "104"],
          ["102", "103"],
        ],
      },
    },
  };
  const r = solve([c], {}, p, ctx);
  assert.deepEqual(
    r.alternatives.map((a) =>
      a.choices[0].sections.map((s) => s.classNumber).sort(),
    ),
    [["101", "104"]],
  );
  assert.equal(r.report.evidence.linkage, "verified");
  assert.equal(
    solve([{ ...c, sections: c.sections.slice(0, 2) }], {}, p, ctx).report
      .result,
    "unknown",
  );
});
test("S2 compactness counts the seven 120 minute gaps hidden by another session", () => {
  const cs = [
    ["09:00", "10:00"],
    ["12:00", "13:00"],
    ["11:00", "11:30"],
  ].map(([startTime, endTime], j) => {
    const c = course(j + 1, [[0]]);
    Object.assign(c.sections[0].meetings[0], {
      startTime,
      endTime,
      startDate: j === 2 ? "2027-03-01" : "2027-01-11",
      endDate: j === 2 ? "2027-04-26" : "2027-02-22",
    });
    return c;
  });
  assert.equal([...oracle(cs).legal.values()][0].gaps, 840);
  const metrics = solve(cs, {}, p).metrics;
  assert.equal(metrics?.gaps, 840);
  assert.deepEqual(
    metrics.daily.map((d) => d.gap),
    [...Array(7).fill(120), ...Array(9).fill(0)],
  );
  assert.equal(solve(cs, {}, p, { closed: ["2027-01-18"] }).metrics.gaps, 720);
  const c = course(4, [[0]]);
  Object.assign(c.sections[0].meetings[0], {
    startTime: "09:00",
    endTime: "10:00",
    startDate: "2027-01-18",
    endDate: "2027-01-18",
  });
  assert.equal(
    solve([cs[0], c], {}, p, { closed: ["2027-01-18"] }).conflicts.length,
    0,
  );
});
test("a weekly preview cannot authorize either calendar or section writes", () => {
  const a = course(1, [[0]]),
    b = course(2, [[2]]);
  assert.equal(hasScheduleWitness(solve([a, b], {}, p)), false);
  for (const item of [a, b])
    Object.assign(item.sections[0].meetings[0], {
      startDate: "2027-01-11",
      endDate: "2027-01-17",
    });
  assert.equal(hasScheduleWitness(solve([a, b], {}, p)), true);
});
test("mixed date coverage cannot prove a dated conflict or a negative result", () => {
  const a = course(1, [[0]]),
    b = course(2, [[0]]);
  Object.assign(b.sections[0].meetings[0], {
    startDate: "2027-01-11",
    endDate: "2027-01-11",
  });
  const r = solve([a, b], {}, p);
  assert.equal(r.report.result, "unknown");
  assert.equal(r.conflicts[0]?.date, undefined);
});
test("weekday must occur in the source window before closures", () => {
  const a = course(1, [[0]]);
  Object.assign(a.sections[0].meetings[0], {
    startDate: "2027-01-12",
    endDate: "2027-01-13",
  });
  assert.equal(solve([a], {}, p).report.result, "unknown");
});
test("synchronous online meetings use time between two campus visits", () => {
  const cs = [10, 11, 12].map((hour, i) => {
    const c = course(i + 1, [[0]]),
      s = c.sections[0];
    s.instructionMode = i === 1 ? "DL" : "P";
    Object.assign(s.meetings[0], {
      startDate: "2027-01-11",
      endDate: "2027-01-11",
      startTime: hour + ":00",
      endTime: hour + ":40",
      location: ["A", "Online", "C"][i],
    });
    return c;
  });
  const travel = { source: "test", version: "1", minutes: { A: { C: 60 } } };
  assert.equal(solve(cs, {}, p, { travel }).report.result, "infeasible");
  assert.equal(
    solve([cs[0], cs[2]], {}, p, { travel }).report.result,
    "feasible",
  );
});
test("strict seat policies reject stale observations and saturated waitlists", () => {
  const c = course(1, [[0]]),
    s = c.sections[0];
  s.availabilityState = "ready";
  s.availability = {
    source: "official-availability",
    fetchedAt: "2020-01-01T00:00:00Z",
    isOpen: true,
    enrollmentStatus: "Open",
    enrollmentCapacity: 10,
    enrollmentTotal: 9,
    availableSeats: 1,
    waitlistCapacity: 1,
    waitlistTotal: 1,
  };
  const status = (seatPolicy) =>
    solve([c], {}, p, { seatPolicy }).report.result;
  assert.equal(status("open"), "unknown");
  s.availability.fetchedAt = new Date().toISOString();
  assert.equal(status("open"), "feasible");
  Object.assign(s.availability, {
    enrollmentStatus: "Waitlist",
    isOpen: false,
    availableSeats: 0,
  });
  assert.equal(status("waitlist"), "infeasible");
  s.availability.waitlistTotal = 0;
  assert.equal(status("waitlist"), "feasible");
});
test("S3 an unposted DL meeting is not evidence of asynchronous delivery", () => {
  const c = course(1, [[1]]),
    s = c.sections[0];
  s.instructionMode = "DL";
  s.meetings[0].startTime = s.meetings[0].endTime = null;
  for (const meetings of [s.meetings, []]) {
    s.meetings = meetings;
    const r = solve([c], {}, p);
    assert.deepEqual(r.unknown, ["TEST 1"]);
    assert.equal(r.report.result, "unknown");
    assert.equal(r.alternatives.length, 0);
  }
  s.instructionMode = "Asynchronous online";
  assert.equal(solve([c], {}, p).report.result, "feasible");
});

test("buffer equality is legal, a minute less is a conflict, and blocked intervals have no travel margin", () => {
  const a = course(1, [[0]]),
    b = course(2, [[0]]);
  const m = b.sections[0].meetings[0];
  m.startTime = "11:10";
  m.endTime = "12:10";
  assert.equal(solve([a, b], {}, p).report.result, "feasible");
  assert.equal(solve([b, a], {}, p).report.result, "feasible");
  m.startTime = "11:09";
  assert.equal(solve([a, b], {}, p).report.result, "infeasible");
  assert.equal(
    solve([a], {}, { ...p, blocked: [{ days: [0], start: 660, end: 680 }] })
      .report.result,
    "feasible",
  );
});
test("online classes block synchronous work, not campus-free weekdays; half-baked dates do not create proofs", () => {
  const c = course(1, [[0, 1, 2, 3, 4]]),
    s = c.sections[0];
  s.instructionMode = "DL";
  assert.equal(
    solve([c], {}, p, { minFreeWeekdays: 2 }).report.result,
    "feasible",
  );
  assert.equal(
    solve([c], {}, { ...p, blocked: [{ days: [1], start: 0, end: 1440 }] })
      .report.result,
    "infeasible",
  );
  s.instructionMode = "P";
  assert.equal(
    solve([c], {}, p, { minFreeWeekdays: 2 }).report.result,
    "infeasible",
  );
  for (const [startDate, endDate] of [
    ["2027-02-29", "2027-03-08"],
    ["2027-02-20", "2027-01-01"],
  ]) {
    Object.assign(s.meetings[0], { startDate, endDate });
    assert.equal(solve([c], {}, p).report.result, "unknown");
  }
});
test("bounded fallback cannot turn its own truncation into a proof", () => {
  const r = solve([A, B], {}, p, { engine: "bounded" });
  assert.equal(r.report.result, "unknown");
  assert.equal(r.report.proof, "none");
  assert.ok(r.report.limitedBy.includes("component"));
});
test("course identity is scoped to class, offering, campus and publication without folding suffixes", () => {
  const c = course(1, [[0], [1]]);
  c.sections[0].courseOfferingNumber = "1";
  c.sections[1].courseOfferingNumber = "2";
  c.sections[1].component = "Laboratory";
  assert.equal(solve([c], {}, p).report.result, "invalid_input");
  const distinct = ["1101.01", "1101.02", "1101H"].map((catalogNumber, i) => ({
    ...course(i + 1, [[i]]),
    catalogNumber,
  }));
  assert.equal(solve(distinct, {}, p).choices.length, 3);
  assert.equal(
    solve(
      distinct.map((c, i) => ({ ...c, publication: i ? "a" : "b" })),
      {},
      p,
    ).report.result,
    "invalid_input",
  );
});
test("a limited memory budget stops large component products and never proves emptiness", () => {
  const huge = course(
    1,
    Array.from({ length: 300 }, (_, i) => [Math.floor(i / 15) % 5]),
  );
  huge.sections.forEach((s, i) => (s.component = "part" + Math.floor(i / 15)));
  const result = solve([huge], {}, p, { maxValues: 4, maxWork: 2000 });
  assert.ok(result.report.limitedBy.includes("memory"));
  assert.equal(result.report.result, "unknown");
});
test("schedule comparisons count distinct repairable sections, never multiply shared locked lectures", () => {
  const c = course(1, [[0], [1], [2]]);
  c.sections.slice(1).forEach((s) => (s.component = "Lab"));
  const result = solve([c], { "TEST 1": ["101"] }, p);
  const repair = result.alternatives[0].repair;
  assert.equal(repair?.replaceable, 1);
  assert.equal(repair.locked, 1);
  assert.equal(repair.sample, 2);
  assert.equal(repair.lowerBound, false);
  assert.ok(result.alternatives.every((a) => a.nondominated));
});
test("only adjacent in-person trips use the versioned travel table; online time is still occupied", () => {
  const cs = [1, 2, 3].map((i) => course(i, [[0]]));
  for (const [i, c] of cs.entries()) {
    Object.assign(c.sections[0].meetings[0], {
      location: ["A", "B", "C"][i],
      startTime: 10 + i + ":00",
      endTime: 10 + i + ":40",
    });
  }
  const travel = {
    source: "synthetic",
    version: "1",
    minutes: { A: { B: 15, C: 120 }, B: { C: 15 } },
  };
  assert.equal(solve(cs, {}, p, { travel }).report.result, "feasible");
  cs[1].sections[0].instructionMode = "DL";
  assert.equal(solve(cs, {}, p, { travel }).report.result, "infeasible");
  assert.equal(
    solve(cs, {}, p, { travel: { ...travel, minutes: {} } }).metrics
      .travelUnknown,
    true,
  );
});
