import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture, record } from "./reference-fixtures.mjs";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { simulateSchedule } from "../../src/lib/planning/simulation.ts";
import {
  applyRecommendationBundle,
  recommendCourses,
  ratingRequest,
} from "../../src/lib/planning/recommendation.ts";
import {
  checkTermSections,
  recheckTermSections,
} from "../../src/lib/planning/next-term-sections.ts";
const A = "ART 1000",
  B = "BIOLOGY 1000",
  C = "CHEM 1000";
const day = "2027-01-12T12:00:00.000Z";
function setup(campus = "COL", more = []) {
  const f = fixture(
    { children: [{ options: [A, B, ...more] }, C] },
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
  const options = {
    currentTerm: "Autumn2026",
    targetTerm: "Spring2027",
    programId: f.plan.programs[0].id,
    sampleYear: 1,
    maxCredits: 6,
    quantitativeSubjects: [],
    maxQuantitative: 2,
    source: { catalog: f.catalog, tree: f.tree },
  };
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
  const check = () => checkTermSections(f.plan, options, services);
  return { ...f, options, services, calls, courses, live, controller, check };
}
test("R06 a locked Tuesday leaves the Wednesday alternative; no duplicate course lookups", async () => {
  const f = setup();
  assert.equal(recommendCourses(f.plan, f.options).bundle[0].key, A);
  const before = structuredClone(f.plan);
  const result = await f.check();
  assert.equal(result.status, "confirmed");
  assert.equal(result.selected.items[0].key, B);
  assert.deepEqual(
    result.attempts.map((a) => a.status),
    ["conflict", "confirmed"],
  );
  assert.equal(new Set(f.calls.map((q) => q.subject)).size, f.calls.length);
  assert.equal(f.calls.length, 3);
  assert.deepEqual(f.plan, before);
  const verified = await recheckTermSections(
    f.plan,
    f.options,
    f.services,
    result,
  );
  const next = applyRecommendationBundle(
    f.plan,
    verified,
    "Spring2027",
    randomUUID,
    f.options,
  );
  assert.deepEqual(
    next.schedule.sectionChoices,
    before.schedule.sectionChoices,
  );
  assert(
    next.semesters.some((s) => s.courses.some((c) => c.subject === "BIOLOGY")),
  );
  assert.deepEqual(f.plan, before);
  assert.throws(() =>
    applyRecommendationBundle(
      next,
      verified,
      "Spring2027",
      randomUUID,
      f.options,
    ),
  );
});
test("R06 large offerings only refresh sections in feasible schedules, including on save", async () => {
  const f = setup();
  for (const key of [A, C]) {
    const course = f.courses.get(key);
    for (let i = 0; i < 100; i++) {
      course.sections.push({
        ...structuredClone(course.sections[0]),
        id: key + i,
        classNumber: String((key === A ? 13000 : 14000) + i),
        section: String(1000 + i),
      });
    }
  }
  // Only the last section of the first proposed course fits the locked class.
  f.courses.get(A).sections.at(-1).meetings[0].days = [2];
  const reads = [];
  f.services.availability.read = async (q) => {
    reads.push(q.courseId + "/" + q.classSection);
    return { ...f.live };
  };
  const preview = await f.check();
  assert.equal(preview.status, "confirmed");
  assert.equal(preview.selected.items[0].key, A);
  const expected = ["4100/1099", "4102/0010"];
  assert.deepEqual(reads.sort(), expected);
  reads.length = 0;
  await recheckTermSections(f.plan, f.options, f.services, preview);
  assert.deepEqual(reads.sort(), expected);
});
test("R09 a full first page can reveal a later open class within the shared seat budget", async () => {
  const f = setup();
  const course = f.courses.get(B);
  for (let i = 0; i < 65; i++) {
    course.sections.push({
      ...structuredClone(course.sections[0]),
      id: "extra-" + i,
      classNumber: String(13000 + i),
      section: String(1000 + i),
      availabilityState: "ready",
      availability: { ...f.live },
    });
  }
  for (const open of [true, false]) {
    const reads = [];
    f.services.availability.read = async (q) => {
      reads.push(q.courseId + "/" + q.classSection);
      if (q.courseId === "4102" || (open && q.classSection === "1023"))
        return { ...f.live };
      return { ...f.live, availableSeats: 0, isOpen: false };
    };
    const preview = await f.check();
    assert.equal(preview.status, open ? "confirmed" : "review");
    if (open) assert(preview.classes.includes("BIOLOGY 1000 13023"));
    assert.equal(preview.limited, true);
    assert.equal(reads.length, new Set(reads).size);
    assert(reads.length <= 48);
  }
  assert.equal(course.sections.at(-1).availabilityState, "ready");
});
test("R06 one conflicting section never vetoes a second possible section of the same course", async () => {
  const f = setup();
  const course = f.courses.get(A);
  const free = structuredClone(course.sections[0]);
  free.classNumber = "12003";
  free.section = "0020";
  free.meetings[0].days = [2];
  course.sections.push(free);
  assert.equal((await f.check()).selected.items[0].key, A);
});
test("R09 a missing, stale, full or waitlisted seat never confirms the checked preview", async () => {
  for (const [status, patch] of [
    ["stale", { fetchedAt: "2026-01-01T10:00:00Z" }],
    ["unknown", { source: "missing" }],
    ["full", { availableSeats: 0 }],
    ["waitlist", { enrollmentStatus: "Waitlist", isOpen: false }],
  ]) {
    const f = setup();
    const original = await f.check();
    Object.assign(f.live, patch);
    const result = await f.check();
    assert.equal(result.status, "review");
    assert.equal(result.attempts.at(-1).seat, status);
    await assert.rejects(
      recheckTermSections(f.plan, f.options, f.services, original),
    );
  }
  const f = setup(),
    original = await f.check();
  f.courses.get(C).sections[0].classNumber = "99000";
  assert.equal((await f.check()).status, "review");
  await assert.rejects(
    recheckTermSections(f.plan, f.options, f.services, original),
  );
  assert.deepEqual(f.plan.schedule.sectionChoices.Spring2027[C], ["12002"]);
});
test("R09 publication, meeting and plan changes invalidate the same course preview", async () => {
  for (const mutate of [
    (f) => {
      f.catalog.publication = "other";
    },
    (f) => {
      f.courses.get(B).sections[0].meetings[0].startTime = "10:01";
    },
    (f) => {
      f.plan.schedule.simulationPreferences = {
        Spring2027: { compact: true, buffer: 5, blocked: [] },
      };
    },
  ]) {
    const f = setup(),
      original = await f.check();
    mutate(f);
    await assert.rejects(
      recheckTermSections(f.plan, f.options, f.services, original),
    );
  }
});
test("R10 cancellation stops queued lookups and ignores a late reader", async () => {
  const f = setup(),
    reader = f.services.reader;
  f.services.reader = {
    async read(query) {
      const data = await reader.read(query);
      f.controller.abort();
      return data;
    },
  };
  await assert.rejects(f.check(), { name: "AbortError" });
  assert(f.calls.length <= 2);
});
test("R12 identity drift and missing pages are unresolved, never a conflict proof", async () => {
  for (const mutate of [
    (c) => (c.sections[0].courseOfferingNumber = "9"),
    (c) => (c.courseId = "999"),
    (c) => (c.academicCareer = "Graduate"),
    (c) => (c.campusCode = "MNS"),
    (c) => (c.catalogNumber += ".01"),
    (c) => (c.sectionsPartial = true),
  ]) {
    const f = setup();
    mutate(f.courses.get(A));
    const result = await f.check();
    assert.equal(result.attempts[0].status, "review");
    assert.equal(result.selected.items[0].key, B);
  }
});

test("K10 only a deliberate, current, matching section workload may reorder equally eligible options", async () => {
  const f = setup();
  const bio = f.courses.get(B);
  const lighter = structuredClone(bio.sections[0]);
  lighter.classNumber = "12003";
  lighter.section = "0020";
  bio.sections.push(lighter);
  const claims = [
    {
      kind: "workload",
      status: "approved",
      classNumber: "12001",
      weeklyHours: 8,
      term: "SP2027",
    },
    {
      kind: "workload",
      status: "approved",
      classNumber: "12003",
      weeklyHours: 2,
      term: "SP2027",
    },
    { kind: "conflict", status: "review", course: C },
  ].map((item, i) => ({
    ...item,
    claim: String(i + 1).repeat(64),
    course: item.course ?? B,
    source: "https://arts.osu.edu/guide",
    from: "AU2026",
    untilExclusive: "AU2027",
  }));
  const data = {
    referenceEdition: f.tree.edition,
    catalogPublication: f.catalog.publication,
    knowledgeRelease: "a".repeat(64),
    scope: {
      program: "TEST-BS",
      version: "102",
      track: "all",
      career: "UGRD",
      campus: "COL",
      requirementTerm: "AU2022",
      population: "all",
    },
    term: "SP2027",
    items: claims,
  };
  let active = data;
  const reads = [];
  f.services.readKnowledge = async (url) => {
    reads.push(url);
    return active;
  };
  const original = await f.check();
  assert.equal(reads.length, 0);
  assert(original.classes.includes(B + " 12001"));
  const baseline = recommendCourses(f.plan, f.options);
  f.options.preferVerifiedWorkload = true;
  const current = await f.check();
  assert(current.classes.includes(B + " 12003"));
  assert.deepEqual(current.knowledge.before, original.classes);
  assert.equal(current.knowledge.conflicts[0].course, C);
  assert.equal(current.knowledge.coverage.known, 1);
  assert.equal(current.knowledge.coverage.total, 2);
  assert.equal(current.knowledge.release, data.knowledgeRelease);
  assert.deepEqual(
    recommendCourses(f.plan, f.options).candidates,
    baseline.candidates,
  );
  assert(
    reads.every(
      (url) => !/(ART|BIOLOGY|CHEM|document|grade|personal|course=)/i.test(url),
    ),
  );
  active = { ...data, items: claims.map((row) => ({ ...row, course: B })) };
  const conflict = await f.check();
  assert.deepEqual(conflict.classes, original.classes);
  assert.equal(conflict.knowledge.conflicts[0].course, B);
  active = { ...data, knowledgeRelease: "b".repeat(64) };
  await assert.rejects(
    recheckTermSections(f.plan, f.options, f.services, current),
  );
  for (const delta of [
    { referenceEdition: "other" },
    { catalogPublication: "other" },
    { term: "AU2026" },
    { scope: { ...data.scope, campus: "MNS" } },
  ]) {
    active = { ...data, ...delta };
    const limited = await f.check();
    assert.deepEqual(limited.classes, original.classes);
    assert.equal(limited.knowledge.status, "review");
  }
  f.services.readKnowledge = async () => {
    throw Error("unavailable");
  };
  const degraded = await f.check();
  assert.deepEqual(degraded.classes, original.classes);
  assert.equal(degraded.knowledge.status, "review");
});

test("R12 manual catalog refresh refuses a different offering with the same hours and text", async () => {
  const { verifyManualOfferings, manualOfferingIdentity } =
    await import("../../src/lib/planning/next-term-sections.ts");
  const f = setup();
  const selected = f.courses.get(A);
  selected.description = "Introduction.";
  f.courses.get(C).description = "Overview.";
  const manual = {
    ...f.options,
    source: undefined,
    programId: "",
    manualCatalog: { campus: "COL", career: "UGRD", subjects: [] },
    catalogCredits: Object.fromEntries(
      [A, C].map((key) => [
        key,
        {
          min: 3,
          max: 3,
          description: f.courses.get(key).description,
          identity: manualOfferingIdentity(f.courses.get(key)),
        },
      ]),
    ),
  };
  const items = [{ key: A, subject: "ART", number: "1000" }];
  await verifyManualOfferings(f.plan, manual, items, f.services);
  selected.sections[0].courseOfferingNumber = "2";
  await assert.rejects(
    verifyManualOfferings(f.plan, manual, items, f.services),
    /changed_offering/,
  );
});

for (const campus of ["COL", "LMA", "MNS", "MRN", "NWK", "WST"]) {
  test(
    "R12 " +
      campus +
      " uses the home semester for discovery, ratings, timetable and placement",
    async () => {
      const f = setup(campus);
      const other = campus === "COL" ? "NWK" : "COL";
      const local = f.courses.get(B);
      const foreign = {
        ...structuredClone(local),
        campusCode: other,
        creditsMin: 1,
        creditsMax: 1,
      };
      foreign.sections[0].campusCode = other;
      const initial = recommendCourses(f.plan, f.options);
      const ratings = ratingRequest(initial.candidates, campus);
      assert.equal(ratings.courses.length, 2);
      assert(ratings.courses.every((row) => row.campusCode === campus));
      const preview = await f.check();
      assert.equal(preview.status, "confirmed");
      assert(f.calls.length === 3 && f.calls.every((q) => q.campus === campus));
      const verified = await recheckTermSections(
        f.plan,
        f.options,
        f.services,
        preview,
      );
      const next = applyRecommendationBundle(
        f.plan,
        verified,
        "Spring2027",
        randomUUID,
        f.options,
      );
      const added = next.semesters
        .flatMap((s) => s.courses)
        .find((c) => c.subject === "BIOLOGY");
      assert.equal(added.catalogPlacement.campus, campus);
      assert.equal(next.schedule.campuses.Spring2027, campus);
      if (campus !== "COL")
        assert.equal(next.schedule.campuses.Autumn2027, "COL");
      f.courses.set(B, foreign);
      assert.equal((await f.check()).status, "review");
      await assert.rejects(
        recheckTermSections(f.plan, f.options, f.services, preview),
      );
      const otherPublication = structuredClone(f.options);
      otherPublication.source.catalog.campus = other;
      assert.throws(
        () => recommendCourses(f.plan, otherPublication),
        /reference_mismatch/,
      );
      const { termCatalogOptions } =
        await import("../../src/lib/planning/next-term-sections.ts");
      const scope = { campus, career: "Undergraduate", term: "1272" };
      assert.deepEqual(termCatalogOptions([foreign], scope), []);
      assert.deepEqual(
        termCatalogOptions(
          [foreign, local, { ...local, termCode: "1278" }],
          scope,
        ),
        [{ subject: "BIOLOGY", number: "1000" }],
      );
    },
  );
}

test("R12 a self-consistent section batch from a different catalog publication never confirms or saves", async () => {
  const f = setup("NWK");
  for (const course of f.courses.values())
    course.publication = f.catalog.publication;
  const current = await f.check();
  assert.equal(current.status, "confirmed");
  for (const course of f.courses.values()) course.publication = "DIFFERENT";
  assert.equal((await f.check()).status, "review");
  await assert.rejects(
    recheckTermSections(f.plan, f.options, f.services, current),
    /changed_sections/,
  );
});
test("R12 a manual class publication is part of the immutable offering identity", async () => {
  const { manualOfferingIdentity } =
    await import("../../src/lib/planning/next-term-sections.ts");
  const course = setup("LMA").courses.get(B);
  assert.notEqual(
    manualOfferingIdentity({ ...course, publication: "r1" }),
    manualOfferingIdentity({ ...course, publication: "r2" }),
  );
});

test("R12 changing the entire batch from a tagged snapshot to an untagged live source requires a new preview", async () => {
  const f = setup("NWK");
  for (const course of f.courses.values())
    course.publication = f.catalog.publication;
  const current = await f.check();
  assert.equal(current.status, "confirmed");
  for (const course of f.courses.values()) delete course.publication;
  await assert.rejects(
    recheckTermSections(f.plan, f.options, f.services, current),
    /changed_sections/,
  );
});

test("R12 conflicting origins require a campus check before a Columbus term", () => {
  const f = setup();
  for (const campus of ["LMA", "MNS"]) {
    f.plan.documents.push({
      id: "profile-" + campus,
      source: "standard-audit",
      pdfOrigin: "export",
      auditMode: "official",
      catalogTerm: null,
      profileCampus: campus,
    });
  }
  const result = recommendCourses(f.plan, f.options);
  assert.equal(result.report.evidence.eligibility, "conditional");
  assert(result.report.reasons.some((row) => row.code === "campus_transfer"));
  f.plan.schedule.campuses = { Autumn2026: "COL" };
  assert.equal(
    recommendCourses(f.plan, f.options).report.evidence.eligibility,
    "confirmed",
  );
});
for (const campus of ["LMA", "MNS", "MRN", "NWK", "WST"]) {
  test(
    "R12 a " +
      campus +
      " transfer to Columbus keeps eligible times separate from admission",
    async () => {
      const f = setup();
      f.plan.schedule.campuses = { Autumn2026: campus, Spring2027: "COL" };
      const result = recommendCourses(f.plan, f.options);
      assert.equal(result.report.evidence.eligibility, "conditional");
      assert(
        result.report.reasons.some((row) => row.code === "campus_transfer"),
      );
      assert(
        result.report.reasons.some((row) => row.code === "program_admission"),
      );
      assert(result.candidates.every((c) => c.eligibility === "conditional"));
      const preview = await f.check();
      assert.equal(preview.status, "confirmed");
      assert.equal(preview.selected.items[0].eligibility, "conditional");
      assert(f.calls.every((q) => q.campus === "COL"));
      delete f.plan.schedule.campuses.Autumn2026;
      f.plan.documents.push({
        id: "profile",
        source: "standard-audit",
        pdfOrigin: "export",
        auditMode: "official",
        catalogTerm: null,
        profileCampus: campus,
      });
      assert.equal(
        recommendCourses(f.plan, f.options).report.evidence.eligibility,
        "conditional",
      );
      f.plan.documents.at(-1).transferTranscript = true;
      assert.equal(
        recommendCourses(f.plan, f.options).report.evidence.eligibility,
        "confirmed",
      );
    },
  );
}

test("R09 the 25th bundle fits after 24 time conflicts; limited is not an infeasibility proof", async () => {
  const f = setup(
    "COL",
    Array.from({ length: 23 }, (_, i) => "ART " + (1001 + i)),
  );
  f.plan.schedule.sectionChoices.Spring2027[C] = [
    f.courses.get(C).sections[0].classNumber,
  ];
  const bundles = recommendCourses(f.plan, f.options).bundles;
  assert.equal(bundles.length, 25);
  assert.equal(bundles.at(-1).items[0].key, B);
  const response = await f.check();
  assert.equal(response.attempts.length, 24);
  assert(response.attempts.every((a) => a.status === "conflict"));
  assert.equal(response.status, "review");
  assert.equal(response.limited, true);
  assert(!f.calls.some((q) => q.subject === "BIOLOGY"));
  const last = structuredClone(f.courses.get(B));
  const lastCourse = f.courses.get(bundles[23].items[0].key);
  lastCourse.sections[0].meetings = last.sections[0].meetings;
  assert.equal((await f.check()).status, "confirmed");
});
test("R09 section lookup identity, component gaps and unknown dates use the same guards in both planners", async () => {
  const f = setup();
  const preview = await f.check();
  f.courses.get(B).sections[0].section = "0011";
  await assert.rejects(
    recheckTermSections(f.plan, f.options, f.services, preview),
    /changed_sections/,
  );
  f.courses.get(B).sections[0].component = "";
  for (const key of [A, C])
    Object.assign(f.courses.get(key).sections[0].meetings[0], {
      startDate: null,
      endDate: null,
    });
  const uncertain = await f.check();
  assert.equal(uncertain.status, "review");
  assert(uncertain.attempts.every((a) => a.status === "review"));
});
