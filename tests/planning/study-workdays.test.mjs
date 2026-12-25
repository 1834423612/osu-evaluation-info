import test from "node:test";
import assert from "node:assert/strict";
import { explicitAsync } from "../../src/lib/planning/meeting-calendar.ts";
const onsite = { kind: "onsite", minimum: 2 };
const sync = { kind: "sync", minimum: 2 };
function choice(key, days, changes = {}, fields = {}) {
  return {
    key,
    sections: [
      {
        classNumber: key,
        component: "Lecture",
        instructionMode: "P",
        campusCode: "COL",
        session: "Full",
        meetings: [
          {
            days,
            startTime: "09:00",
            endTime: "10:00",
            startDate: "2027-03-08",
            endDate: "2027-03-28",
            location: "Hall",
            ...changes,
          },
        ],
        ...fields,
      },
    ],
  };
}
const asyncChoice = (key) =>
  choice(key, [], {}, { instructionMode: "Asynchronous online", meetings: [] });
const remote = (key, days, overrides = {}) =>
  choice(
    key,
    days,
    { location: "Online", ...overrides },
    { instructionMode: "DL" },
  );
function regular() {
  const science = choice("SCI 1000", [0], {}, { component: "Lab" });
  science.sections.push(...choice("SCI 1000-L", [2]).sections);
  return [
    science,
    choice("ECON 1000", [0, 2], { startTime: "10:00", endTime: "11:00" }),
    choice("SEMINAR 1000", [1]),
    ...["A", "B", "C"].map(asyncChoice),
  ];
}
test("WD01 | mixed delivery and explicit negation do not prove absence of meetings", () => {
  for (const instructionMode of [
    "DL",
    "Online",
    "Not asynchronous",
    "Synchronous + asynchronous",
    "Hybrid asynchronous",
  ])
    assert.equal(
      explicitAsync({ instructionMode, meetings: [] }),
      false,
      instructionMode,
    );
  assert.equal(explicitAsync(asyncChoice("A").sections[0]), true);
});
import {
  workEvidence,
  compareWork,
} from "../../src/lib/planning/study-workdays.ts";

test("WD02 | weekly campus-free days and synchronous-free days differ, a single exam changes one week", () => {
  const rows = regular();
  const original = structuredClone(rows);
  const base = workEvidence(rows, onsite);
  assert.equal(base.status, "meets");
  assert.equal(base.peakCampusDays, 3);
  assert.equal(base.minimumFreeDays, 2);
  assert.deepEqual(base.freeDays, [3, 4]);
  assert.equal(base.exceptionsComplete, false);
  assert.deepEqual(
    base.attendanceDaysByWeek.map((w) => w.week),
    ["2027-03-08", "2027-03-15", "2027-03-22"],
  );
  assert.deepEqual(rows, original);
  const plus = [...rows, remote("ONLINE", [3])];
  assert.equal(workEvidence(plus, onsite).status, "meets");
  const live = workEvidence(plus, sync);
  assert.deepEqual(live.freeDays, [4]);
  assert.equal(live.status, "conflict");
  const exam = choice(
    "EXAM",
    [4],
    { startDate: "2027-03-19", endDate: "2027-03-19" },
    { component: "Final Exam" },
  );
  const once = workEvidence(plus, onsite, {
    exceptions: [exam],
    exceptionsComplete: true,
  });
  assert.equal(once.regularStatus, "meets");
  assert.equal(once.status, "conflict");
  assert.deepEqual(
    once.attendanceDaysByWeek.map((w) => w.free),
    [[3, 4], [3], [3, 4]],
  );
  assert.deepEqual(once.exceptions, [
    { date: "2027-03-19", kind: "exam", key: "EXAM" },
  ]);
  assert.equal(once.exceptionsComplete, true);
  const onCampus = workEvidence(plus, onsite, {
    onlineOnCampus: { ONLINE: "COL" },
  });
  assert.equal(onCampus.status, "conflict");
});

test("WD03 | alternate weekday pairs suffice only for a flexible weekly rule", () => {
  const early = choice("A", [0, 1, 2], { endDate: "2027-03-14" });
  const late = choice(
    "B",
    [2, 3, 4],
    { startDate: "2027-03-15" },
    { session: "Session 2" },
  );
  const rows = [early, late];
  const flexible = workEvidence(rows, sync);
  assert.equal(flexible.status, "meets");
  assert.deepEqual(flexible.freeDays, []);
  assert.equal(flexible.minimumFreeDays, 2);
  assert.ok(flexible.exceptions.some((x) => x.kind === "session2"));
  assert.equal(
    workEvidence(rows, { ...sync, sameDays: true }).status,
    "conflict",
  );
  assert.equal(
    workEvidence(rows, { ...sync, fixed: [3, 4] }).status,
    "conflict",
  );
  assert.equal(
    workEvidence([early], { ...sync, days: [0, 3, 4], fixed: [3, 4] }).status,
    "meets",
  );
  assert.equal(
    workEvidence([choice("X", [0, 1, 2, 3, 4])], onsite).status,
    "conflict",
  );
  for (const bad of [
    { days: [5, 6] },
    { days: [0, 0] },
    { days: [1, 4], fixed: [3] },
    { minimum: -1 },
    { travelMinutes: NaN },
  ])
    assert.throws(
      () => workEvidence(rows, { ...sync, ...bad }),
      /invalid_work_request/,
    );
});

test("WD04 | dates, missing components, unknown locations and TBA never yield inferred witnesses", () => {
  for (const item of [
    remote("T", [], { startTime: null, endTime: null }),
    choice("T", [0], { startDate: null }),
    choice("T", [1], { startDate: "2027-02-29" }),
    choice("T", [2], { startDate: "2027-03-15", endDate: "2027-03-10" }),
    choice("T", [0], { endTime: "TBA" }),
    choice("T", [], {}, { meetings: [] }),
    { key: "T", sections: [] },
  ]) {
    const result = workEvidence([item], sync);
    assert.equal(result.status, "unknown");
    assert.equal(result.minimumFreeDays, null);
    assert.deepEqual(result.freeDays, []);
    assert.ok(result.unknown.includes("T"));
  }
  const missing = workEvidence([choice("Q", [1])], sync, {
    required: { Q: ["Lecture", "Lab"] },
  });
  assert.equal(missing.status, "unknown");
  const ambiguous = choice(
    "T",
    [2],
    { location: "TBA" },
    { instructionMode: "Hybrid" },
  );
  assert.equal(workEvidence([ambiguous], onsite).status, "unknown");
  assert.deepEqual(workEvidence([ambiguous], sync).freeDays, [0, 1, 3, 4]);
  const closed = new Set(["2027-03-08", "2027-03-15", "2027-03-22"]);
  assert.equal(
    workEvidence([choice("T", [0])], { ...sync, minimum: 5 }, { closed })
      .status,
    "meets",
  );
});

test("WD05 | actual dates disambiguate two sessions and all same-day overlaps are hard conflicts", () => {
  const first = choice("EARLY", [0], { endDate: "2027-03-14" });
  const last = choice("LATE", [0], { startDate: "2027-03-15" });
  assert.equal(workEvidence([first, last], sync).status, "meets");
  last.sections[0].meetings[0].startDate = "2027-03-08";
  assert.equal(workEvidence([first, last], sync).status, "conflict");
  const clear = workEvidence([first, last], sync, {
    closed: new Set(["2027-03-08"]),
  });
  assert.equal(clear.status, "meets");
  const once = choice("ONCE", [0], {
    startDate: "2027-04-05",
    endDate: "2027-04-05",
  });
  assert.equal(workEvidence([once], sync).exceptions[0].kind, "single");
});

test("WD06 | cross-campus travel is date-specific, excludes online time, and treats an unknown route as a warning", () => {
  const left = choice("L", [0], { location: "North" }, { campusCode: "MNS" });
  const right = choice("R", [0], {
    startTime: "11:00",
    endTime: "12:00",
    location: "South",
  });
  const rows = [left, right];
  const undecided = workEvidence(rows, onsite);
  assert.notEqual(undecided.status, "conflict");
  assert.ok(
    undecided.travelIssues.some(
      (i) => i.kind === "campus" && i.required === null && !i.conflict,
    ),
  );
  const request = { ...onsite, travelMinutes: 60 };
  assert.equal(workEvidence(rows, request).status, "meets");
  assert.equal(
    workEvidence(rows, { ...request, travelMinutes: 61 }).status,
    "conflict",
  );
  const occupied = workEvidence(
    [...rows, remote("SYNC", [0], { startTime: "10:15", endTime: "10:45" })],
    request,
  );
  assert.equal(occupied.status, "conflict");
  assert.equal(occupied.travelIssues[0].available, 30);
  const travel = {
    source: "sample",
    version: "1",
    minutes: { North: { South: 61 } },
  };
  left.sections[0].campusCode = "COL";
  const building = workEvidence(rows, request, { travel });
  assert.ok(
    building.travelIssues.some((i) => i.kind === "building" && i.conflict),
  );
  assert.notEqual(workEvidence(rows, request).status, "conflict");
});

test("WD07 | heavy peak counts distinct courses by overlapping weeks, no date means only a coarse count", () => {
  const x = choice("A", [0], { endDate: "2027-03-14" }),
    y = choice("B", [2], { startDate: "2027-03-15" });
  x.sections.push(
    ...choice("Lab", [1], { endDate: "2027-03-14" }, { component: "Lab" })
      .sections,
  );
  const prefs = { ...onsite, heavyLimit: 1 };
  const ctx = { heavy: ["A", "A", "B"] };
  const exact = workEvidence([x, y], prefs, ctx);
  assert.equal(exact.heavyCount, 2);
  assert.equal(exact.peakHeavy, 1);
  assert.equal(exact.status, "meets");
  const late = structuredClone(y);
  late.sections[0].meetings[0].startDate = "2027-03-10";
  assert.equal(workEvidence([x, late], prefs, ctx).status, "conflict");
  const unknown = workEvidence([x, asyncChoice("B")], prefs, ctx);
  assert.equal(unknown.peakHeavy, null);
  assert.equal(unknown.heavyCount, 2);
  assert.equal(unknown.status, "unknown");
});

test("WD08 | hard feasibility precedes comparable quality and changing presentation order cannot alter the result", () => {
  const rows = regular();
  const a = workEvidence(rows, onsite);
  const b = workEvidence([...rows, choice("X", [3])], onsite);
  assert.ok(compareWork(a, b) < 0);
  assert.ok(compareWork(b, a) > 0);
  assert.deepEqual(workEvidence(rows.toReversed(), onsite), a);
  assert.equal(compareWork(a, a), 0);
  const evening = workEvidence(
    [choice("Late", [0], { startTime: "18:00", endTime: "20:00" })],
    onsite,
  );
  const early = workEvidence([choice("Early", [0])], onsite);
  assert.equal(evening.eveningMinutes, 360);
  assert.equal(evening.longestContinuous, 120);
  assert.ok(compareWork(early, evening) < 0);
  assert.equal(
    compareWork(early, workEvidence([choice("Early", [0])], sync)),
    0,
  );
});

test("WD09 | independent enumeration of all 1024 pairs of weekday masks over two teaching weeks including a DST change", () => {
  const all = [0, 1, 2, 3, 4];
  const weekdays = (mask) => all.filter((day) => mask & (1 << day));
  const observed = (key, mask, first) =>
    mask
      ? choice(
          key,
          weekdays(mask),
          first
            ? { endDate: "2027-03-14" }
            : { startDate: "2027-03-15", endDate: "2027-03-21" },
        )
      : asyncChoice(key);
  const period = { from: "2027-03-08", to: "2027-03-21" };
  for (let early = 0; early < 32; early++)
    for (let late = 0; late < 32; late++) {
      const rows = [
        observed("first", early, true),
        observed("second", late, false),
      ];
      const everyWeek = weekdays(~(early | late));
      const free = Math.min(weekdays(~early).length, weekdays(~late).length);
      for (const request of [
        onsite,
        { ...onsite, sameDays: true },
        { ...onsite, fixed: [3, 4] },
      ]) {
        const result = workEvidence(rows, request, period);
        const possible = request.fixed
          ? ((early | late) & 24) === 0
          : request.sameDays
            ? everyWeek.length >= 2
            : free >= 2;
        assert.equal(result.status, possible ? "meets" : "conflict");
        assert.deepEqual(result.freeDays, everyWeek);
        assert.equal(result.minimumFreeDays, free);
      }
    }
});
test("WD10 | omitted required choices and missing component multiplicities cannot establish a free day", () => {
  const only = choice("ONE", [1]);
  const none = workEvidence([], onsite, { required: { MISSING: ["Lab"] } });
  assert.equal(none.status, "unknown");
  assert.deepEqual(none.unknown, ["MISSING"]);
  const duplicate = workEvidence([only], onsite, {
    required: { ONE: ["Lecture", "Lecture"] },
  });
  assert.equal(duplicate.status, "unknown");
  assert.equal(workEvidence([], sync).status, "unknown");
});
test("WD11 | comparable routes prefer less documented travel before evening load", () => {
  const rows = [
    choice("ONE", [0], { location: "A" }),
    choice("TWO", [0], { location: "B", startTime: "11:00", endTime: "12:00" }),
  ];
  const opts = {
    travel: {
      source: "synthetic",
      version: "v1",
      minutes: { A: { B: 30, C: 5 } },
    },
  };
  const long = workEvidence(rows, sync, opts);
  rows[1].sections[0].meetings[0].location = "C";
  const short = workEvidence(rows, sync, opts);
  assert.ok(compareWork(short, long) < 0);
  assert.equal(compareWork(short, workEvidence(rows, sync)), 0);
});
