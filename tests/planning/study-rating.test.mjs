import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./next-term-fixture.mjs";
import {
  checkTermSections,
  recheckTermSections,
} from "../../src/lib/planning/next-term-sections.ts";
import { simulateSchedule } from "../../src/lib/planning/simulation.ts";
import * as rating from "../../src/lib/planning/recommendation-rating.ts";
import {
  studentPreferences,
  weeklyChallengePeak,
  challengeChange,
} from "../../src/lib/planning/study-preferences.ts";
import { createMixCost } from "../../src/lib/planning/study-mix.ts";
const target = "Spring2027",
  code = "CSE 1223",
  day = "2026-12-19T13:10:00.000Z";
const metric = (
  score,
  responseCount,
  instrument = "SSLE",
  lastTermSortKey = 20261,
) => ({ instrument, score, responseCount, lastTermSortKey });
function summary() {
  return {
    status: "available",
    methodologyVersion: "response-decay-v1",
    source: {
      mode: "postgres",
      url: "https://osu.bluera.com/osubpi/fbview.aspx",
      importedAt: "2026-08-01T10:00:00.000Z",
    },
    primary: metric(4, 101),
    instructors: [
      {
        name: "Jordan Smith",
        email: "smith.1@osu.edu",
        nameDotNumber: "smith.1",
        match: "exact-email",
        primary: metric(5, 1),
      },
      {
        name: "Jordan Smith",
        email: "smith.2@osu.edu",
        nameDotNumber: "smith.2",
        match: "exact-email",
        primary: metric(4.4, 100),
      },
    ],
  };
}
function setup(data = summary()) {
  const { plan, catalog, tree } = fixture("COL");
  const courses = new Map();
  for (const [i, o] of catalog.offerings.entries()) {
    o.courseId = String(4000 + i);
    o.offering = "1";
    const identity = {
      courseId: o.courseId,
      termCode: o.term,
      campusCode: o.campus,
    };
    const [subject, catalogNumber] = o.code.split(" ");
    courses.set(o.code, {
      ...identity,
      subject,
      catalogNumber,
      academicCareer: o.career,
      creditsMin: 3,
      creditsMax: 3,
      sectionsPartial: false,
      sections: Array.from({ length: i ? 2 : 1 }, (_, k) => ({
        ...identity,
        id: String(i + k),
        courseOfferingNumber: "1",
        classNumber: String(12000 + i + k),
        section: "001" + k,
        sessionCode: "1",
        component: "Lecture",
        instructionMode: "P",
        instructors: [
          { name: "Jordan Smith", email: "smith." + (k + 1) + "@osu.edu" },
        ],
        meetings: [
          {
            days: [i],
            startDate: "2027-01-11",
            endDate: "2027-04-20",
            startTime: "10:00",
            endTime: "11:00",
            location: "Hall",
          },
        ],
      })),
    });
  }
  const options = {
    currentTerm: "Autumn2026",
    targetTerm: target,
    programId: plan.programs[0].id,
    sampleYear: 1,
    maxCredits: 6,
    quantitativeSubjects: [],
    maxQuantitative: 2,
    source: { tree, catalog },
    ratingPriority: true,
    ratings: {
      [code]: rating.courseRating(data, code, "COL", target, Date.parse(day)),
    },
  };
  const services = {
    signal: new AbortController().signal,
    now: () => Date.parse(day),
    reader: {
      async read(q) {
        return { course: courses.get(q.subject + " " + q.number) };
      },
    },
    availability: {
      async read() {
        return {
          source: "official-availability",
          fetchedAt: day,
          isOpen: true,
          enrollmentStatus: "Open",
          enrollmentCapacity: 12,
          enrollmentTotal: 6,
          availableSeats: 6,
          waitlistCapacity: 0,
          waitlistTotal: 0,
        };
      },
    },
    simulate: async (...args) => simulateSchedule(...args.slice(0, 3)),
  };
  return {
    courses,
    plan,
    options,
    services,
    check: () => checkTermSections(plan, options, services),
  };
}
test("SSLE shrinks 5/1 below 4.4/100 only after time, seat and instructor verification", async () => {
  const f = setup();
  const result = await f.check();
  assert.equal(result.status, "confirmed");
  assert.ok(result.classes.includes(code + " 12002"));
  const used = result.evaluations.find((row) => row.code === code);
  assert.equal(used.metric.responses, 100);
  assert.equal(used.metric.instrument, "SSLE");
  assert.equal(used.alternative.responses, 1);
  assert.ok(used.delta > 0);
  assert.deepEqual(
    (await recheckTermSections(f.plan, f.options, f.services, result)).map(
      (c) => c.key,
    ),
    result.selected.items.map((c) => c.key),
  );
  f.courses.get(code).sections[1].instructors[0].email = "smith.3@osu.edu";
  await assert.rejects(
    recheckTermSections(f.plan, f.options, f.services, result),
    /changed_sections/,
  );
});
test("turning evaluations off, an untimed class and a class with conflicts cannot win by score", async () => {
  for (const issue of [
    "off",
    "time",
    "conflict",
    "same_name",
    "mismatch",
    "campus",
    "conditional",
  ]) {
    const f = setup(),
      alt = f.courses.get(code).sections[1];
    if (issue === "off") f.options.ratingPriority = false;
    if (issue === "time") alt.meetings = [];
    if (issue === "conflict") alt.meetings[0].days = [0];
    if (issue === "same_name") alt.instructors[0].email = null;
    if (issue === "mismatch") f.options.ratings[code].course = "MATH 1151";
    if (issue === "campus") f.options.ratings[code].campus = "MNS";
    if (issue === "conditional")
      f.plan.schedule.campuses = { Autumn2026: "MNS", Spring2027: "COL" };
    const result = await f.check();
    assert.ok(
      result.classes?.includes(code + " 12001"),
      issue + " " + result.classes,
    );
    assert.ok(!result.evaluations?.some((x) => x.delta > 0), issue);
  }
});
test("no pooling across instruments, items, time windows, malformed counts, or identities", async () => {
  for (const patch of [
    metric(4.4, 0),
    metric(4.4, -1),
    metric(4.4, 0.1),
    metric(4.4, NaN),
    metric(8, 100),
    metric(4.4, 100, "SEI", 20251),
    metric(4.4, 100, "SSLE", 20271),
    metric(4.4, 100, "SSLE", 20201),
    { ...metric(4.4, 100), item: "different" },
    null,
  ]) {
    const d = summary();
    d.instructors[1].primary = patch;
    const result = await setup(d).check();
    assert.ok(result.classes?.includes(code + " 12001"), JSON.stringify(patch));
    assert.ok(!result.evaluations?.some((x) => x.delta > 0));
  }
  const d = summary();
  d.methodologyVersion = "other";
  assert.equal(
    rating.courseRating(d, code, "COL", target, Date.parse(day)),
    undefined,
  );
  d.methodologyVersion = "response-decay-v1";
  d.source.importedAt = "2026-01-01T00:00:00Z";
  assert.equal(
    rating.courseRating(d, code, "COL", target, Date.parse(day)),
    undefined,
  );
  d.source.importedAt = "2030-01-01T00:00:00Z";
  assert.equal(
    rating.courseRating(d, code, "COL", target, Date.parse(day)),
    undefined,
  );
});
test("one multi-domain class counts once, actual overlapping weeks set the peak; missing dates only estimate", () => {
  const p = studentPreferences({
    degree: { pace: { quantitative: "gentle", coding: "gentle" } },
    sensitive: ["CSE"],
  });
  const weight = p.load("CSE 2000", { title: "Programming for calculus" });
  assert.equal(weight.heavy, 1);
  assert.equal(weight.confidence, "explicit");
  assert.equal(
    p.load("MATH 2000", { title: "Programming for calculus" }).confidence,
    "low",
  );
  const a = { code: "CSE 2000", start: "2029-01-08", end: "2029-03-02" },
    b = { code: "MATH 2000", start: "2029-03-05", end: "2029-04-27" };
  assert.deepEqual(weeklyChallengePeak([a, a, b]), {
    peak: 1,
    estimated: false,
  });
  assert.deepEqual(weeklyChallengePeak([a, { ...b, start: "2029-03-01" }]), {
    peak: 2,
    estimated: false,
  });
  assert.deepEqual(weeklyChallengePeak([a, { code: b.code }]), {
    peak: 2,
    estimated: true,
  });
});
test("peak and back-to-back demanding terms rank below the same work distributed apart", () => {
  const mix = createMixCost({
    base: [{ heavy: 0 }, { heavy: 0 }, { heavy: 0 }],
    existingMix: [],
    variables: ["MATH 2000", "BUSFIN 2000"].map((code) => ({
      code,
      path: "0",
      slots: [],
    })),
  });
  const cost = (at) =>
    mix({ "MATH 2000": { at: 0, heavy: 1 }, "BUSFIN 2000": { at, heavy: 1 } });
  assert.ok(cost(0) > cost(1));
  assert.ok(cost(1) > cost(2));
});
test("a lighter spring can leave fewer downstream candidates without proving a delay", () => {
  const codes = ["MATH 2100", "BUSFIN 2200", "CSE 2100"];
  const before = {
    terms: [
      { term: "1292", heavy: 2 },
      { term: "1298", heavy: 0 },
    ],
    picks: codes.map((code) => ({ term: "1292", code })),
    timing: [
      { code: codes[2], path: "0.1", unlocks: ["CSE 3100"], offerings: 2 },
      { code: "CSE 3100", path: "0.2", unlocks: [], offerings: 2 },
    ],
  };
  const after = structuredClone(before);
  after.picks[2].term = "1298";
  after.terms[0].heavy--;
  after.terms[1].heavy++;
  after.timing[1].offerings--;
  const [spring] = challengeChange(before, after);
  assert.equal(spring.term, "1292");
  assert.deepEqual(spring.removed, ["CSE 2100"]);
  assert.equal(spring.after, 1);
  assert.deepEqual(spring.lost, [{ code: "CSE 3100", before: 2, after: 1 }]);
  assert.deepEqual(challengeChange(before, before), []);
  after.timing[1].path = "different";
  assert.deepEqual(challengeChange(before, after)[0].lost, []);
});
