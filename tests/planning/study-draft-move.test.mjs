import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fixture, record, clause, course } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import {
  previewStudy,
  replayDraftMove,
} from "../../src/lib/planning/study-draft-move.ts";
import {
  courseCampus,
  semesterCampus,
} from "../../src/lib/planning/schedule.ts";
import { setSemesterCampuses } from "../../src/lib/planning/schedule.ts";
import { studyRouteConflicts } from "../../src/lib/planning/study-settings.ts";
import { campusFeasibility } from "../../src/lib/planning/campus-feasibility.ts";
import { planShareSnapshot } from "../../src/lib/planning/share-snapshot.ts";

const intro = "CSE 1223",
  stat = "STAT 1430.02",
  business = "BUSOBA 2320";
function transfer(campus = "MNS", local = [], mainOnly = []) {
  const f = fixture(
    { children: [intro, stat, business, "CSE 2123", ...local, ...mainOnly] },
    {
      terms: ["1268", "1272"],
      [business]: { rules: [clause(course(stat))] },
      "CSE 2123": { rules: [clause(course(intro))] },
    },
  );
  Object.assign(f.tree.program, {
    category: "major",
    degree: "Bachelor of Science",
    campuses: [campus, "COL"],
  });
  const main = f.catalog;
  f.catalogs = [main];
  f.catalog = {
    ...main,
    campus,
    offerings: main.offerings
      .filter(
        (o) =>
          ((o.code === stat || local.includes(o.code)) && o.term === "1268") ||
          (o.code === business && o.term === "1272"),
      )
      .map((o) => ({ ...o, campus })),
  };
  main.offerings = main.offerings.filter((o) => !local.includes(o.code));
  Object.assign(f.options, {
    start: "1278",
    count: 4,
    limit: 18,
    forecast: true,
    campuses: { 1288: "COL", 1292: "COL" },
    degree: {
      entry: "1268",
      graduation: "1292",
      admission: "pending",
      education: "auto",
      complete: true,
    },
  });
  f.plan.schedule.campuses = { Autumn2027: campus, Spring2028: campus };
  record(f, intro, "planned", "Autumn2027", null);
  record(f, business, "planned", "Spring2028", null);
  return f;
}
for (const campus of ["MNS", "LMA", "MRN", "NWK", "WST"]) {
  test(
    "a missing " +
      campus +
      " forecast can move to Columbus without losing a later prerequisite",
    async () => {
      const f = transfer(campus),
        original = structuredClone(f.plan);
      const strict = solveReference(f);
      assert.equal(strict.blockedByExisting, true);
      assert.equal(strict.picks.length, 0);
      const job = await previewStudy(f, solveReference);
      assert.equal(job.preview.blockedByExisting, undefined);
      assert.deepEqual(job.move, { code: intro, from: "1278", to: "1288" });
      assert.deepEqual(
        job.preview.picks.map((p) => [p.term, p.code]),
        [
          ["1278", stat],
          ["1292", "CSE 2123"],
        ],
      );
      assert.equal(job.preview.budget.projected, 12);
      assert.deepEqual(
        job.preview.terms.map((t) => t.load),
        [3, 3, 3, 3],
      );
      assert.deepEqual(
        job.preview.terms.map((t) => t.knownCredits),
        [0, 0, 0, 0],
      );
      assert.deepEqual(f.plan, original);
      const restored = replayDraftMove(f, job.move);
      assert.deepEqual(restored.plan, job.input.plan);
      const next = applyReferenceSchedule(restored, job.preview, randomUUID, {
        acknowledge: true,
        drafts: true,
      });
      assert.deepEqual(f.plan, original);
      assert.equal(
        next.schedule.placements.find((p) => p.courseId === "course-1").term,
        "Autumn2028",
      );
      assert.equal(next.semesters[0].courses[0].credits, null);
      const again = solveReference({ ...f, plan: next });
      assert.equal(again.blockedByExisting, undefined);
      assert.equal(again.budget.projected, 12);
      assert.equal(again.picks.length, 0);
    },
  );
}
test("protected records, stale evidence and out-of-route destinations cannot be replayed", async () => {
  const move = { code: intro, from: "1278", to: "1288" };
  for (const mutate of [
    (f, c) => (c.status = "in-progress"),
    (f, c) => (c.status = "completed"),
    (f, c) => (c.userStatus = "registered"),
    (f, c) => (c.section = "0010"),
    (f, c) => (c.personalResult = { term: "Autumn2027", hours: 3, grade: "A" }),
    (f) =>
      (f.plan.schedule.sectionChoices = { Autumn2027: { [intro]: ["12345"] } }),
    (f, c) =>
      f.plan.allocations.push({
        courseId: c.id,
        confirmed: true,
        requirementId: "protected",
      }),
    (f, c) =>
      (f.plan.schedule.groups = [{ kind: "alternatives", courseIds: [c.id] }]),
    (f) => (f.options.forecast = false),
    (f) =>
      (f.catalogs[0].offerings = f.catalogs[0].offerings.filter(
        (o) => o.code !== intro,
      )),
    (f) => (f.options.campuses = {}),
    (f) => record(f, intro, "completed", "Autumn2026", 3),
  ]) {
    const f = transfer();
    mutate(f, f.plan.semesters[0].courses[0]);
    assert.throws(() => replayDraftMove(f, move));
  }
  assert.throws(() => replayDraftMove(transfer(), { ...move, to: "1302" }));
  assert.throws(() => replayDraftMove(transfer(), { ...move, from: "1282" }));
});
test("a failed repair keeps the original diagnostic and a normal schedule runs only once", async () => {
  const f = transfer();
  f.options.limit = 2;
  const failed = await previewStudy(f, solveReference);
  assert.equal(failed.move, undefined);
  assert.equal(failed.preview.blockedByExisting, true);
  assert.equal(failed.input, f);
  let runs = 0;
  const ok = await previewStudy(fixture("ART 1000"), (i) => {
    runs++;
    return solveReference(i);
  });
  assert.equal(runs, 1);
  assert.equal(ok.move, undefined);
});

function secondYear(campus = "MNS", local = []) {
  const f = transfer(campus, local);
  record(f, "HIST 1100", "completed", "Autumn2026", 15);
  record(f, "HIST 1101", "in-progress", "Spring2027", 15);
  Object.assign(
    f.catalog.offerings.find((o) => o.code === stat),
    { min: 4, max: 4, credits: 4 },
  );
  return f;
}
for (const campus of ["MNS", "LMA", "MRN", "NWK", "WST"]) {
  test(
    campus +
      " can retain a regional home and preview a single Columbus draft from year two",
    async () => {
      const f = secondYear(campus),
        original = structuredClone(f.plan);
      const job = await previewStudy(f, solveReference);
      assert.deepEqual(job.move, {
        code: intro,
        from: "1278",
        to: "1278",
        visit: true,
      });
      const term = "Autumn2027";
      assert.deepEqual(f.plan, original);
      assert.equal(job.preview.terms[0].load, 7);
      const review = campusFeasibility(job.input, job.preview);
      assert.equal(review.transition.applyTerm, "1272");
      assert.equal(review.selected.find((s) => s.code === intro).campus, "COL");
      assert.equal(
        review.selected.find((s) => s.code === intro).state,
        "forecast",
      );
      assert.deepEqual(review.crossCampus[0].campuses, ["COL"]);
      const saved = applyReferenceSchedule(
        replayDraftMove(f, job.move),
        job.preview,
        randomUUID,
        { acknowledge: true, drafts: true },
      );
      assert.equal(semesterCampus(saved, term), campus);
      const c = saved.semesters[0].courses[0];
      assert.equal(courseCampus(saved, c, term), "COL");
      assert.equal(c.credits, null);
      assert.equal(c.catalogPlacement, undefined);
      assert.deepEqual(
        studyRouteConflicts(saved, {
          entry: "1268",
          start: "1278",
          graduation: "1292",
          summer: false,
          campus,
          move: "1288",
        }),
        [],
      );
      const shared = planShareSnapshot(saved, "Test", [term]).semesters[0];
      assert.equal(shared.campus, campus);
      assert.equal(
        shared.courses.find((c) => c.subject === "CSE").campus,
        "COL",
      );
      const again = solveReference({ ...f, plan: saved });
      assert.equal(again.blockedByExisting, undefined);
      assert.equal(again.picks.length, 0);
      assert.equal(again.budget.projected, job.preview.budget.projected);
      const later = await previewStudy(f, solveReference, f.plan, "later");
      assert.equal(later.move.to, "1288");
    },
  );
}
test("trying an unavailable later term keeps the legal visit and its credit estimate", async () => {
  const f = secondYear();
  // The only later years are still at the regional campus, which lacks this course.
  f.options.campuses = {};
  const normal = await previewStudy(f, solveReference);
  assert.equal(normal.move?.visit, true);
  const later = await previewStudy(f, solveReference, f.plan, "later");
  assert.equal(later.move?.visit, true);
  assert.equal(later.preview.budget.projected, normal.preview.budget.projected);
  assert.ok(!later.preview.blockedByExisting);
});
test("a visit never bypasses the entry year, prior credit evidence, home majority or load limit", async () => {
  for (const change of [
    (f) => (f.options.degree.entry = "1272"),
    (f) =>
      Object.assign(f.plan.semesters[2], { term: null, creditOrigin: "exam" }),
    (f) =>
      Object.assign(f.plan.semesters[2], {
        term: null,
        creditOrigin: "transfer",
      }),
    (f) => (f.plan.semesters[2].creditOrigin = "unknown"),
    (f) => (f.plan.semesters[2].courses[0].credits = 14),
    (f) =>
      Object.assign(
        f.catalog.offerings.find((o) => o.code === stat),
        { min: 3, max: 3, credits: 3 },
      ),
    (f) => (f.options.limit = 6),
  ]) {
    const f = secondYear();
    f.options.priorCredits = 90;
    change(f);
    const job = await previewStudy(f, solveReference);
    assert.equal(job.move?.to, "1288", String(change));
  }
});
test("delaying a visit wins when the home term has scarce required courses", async () => {
  const f = secondYear("MNS", ["ART 1100", "ART 1200", "ART 1300", "ART 1400"]);
  const visit = replayDraftMove(f, {
    code: intro,
    from: "1278",
    to: "1278",
    visit: true,
  });
  assert.ok(solveReference(visit).gaps.some((g) => g.kind === "capacity"));
  const job = await previewStudy(f, solveReference);
  assert.equal(job.move.to, "1288");
  assert.equal(job.preview.gaps.length, 0);
});
test("a saved visit is checked again in the preview when prior credits change", async () => {
  const f = secondYear();
  const job = await previewStudy(f, solveReference);
  job.input.plan.semesters[2].courses[0].credits = 14;
  const next = solveReference(job.input);
  assert.ok(next.blockedByExisting);
  assert.ok(next.gaps.some((g) => g.kind === "campus" && g.title === intro));
  assert.throws(
    () =>
      applyReferenceSchedule(
        job.input,
        { ...next, blockedByExisting: false },
        randomUUID,
        { acknowledge: true, drafts: true },
      ),
    /invalid_placement/,
  );
});
test("imported non-null draft hours survive a visit without becoming catalog evidence", async () => {
  const f = secondYear();
  f.plan.semesters[0].courses[0].credits = 3;
  const job = await previewStudy(f, solveReference);
  assert.equal(job.move.visit, true);
  const next = applyReferenceSchedule(job.input, job.preview, randomUUID, {
    acknowledge: true,
    drafts: true,
  });
  const c = next.semesters[0].courses[0];
  assert.equal(c.credits, 3);
  assert.equal(c.catalogPlacement, undefined);
  assert.equal(c.draftCampus.campus, "COL");
});

function repeatedReports(f, undated = false) {
  const semester = f.plan.semesters[0];
  const c = semester.courses[0];
  c.credits = 3;
  const sources = ["student-plan", "standard-audit", "expanded-audit"];
  for (const [i, source] of sources.entries()) {
    const id = "import-" + i;
    f.plan.documents.push({
      id,
      source,
      pdfOrigin: "export",
      auditMode: "planned",
      catalogTerm: null,
    });
    if (!i) semester.documentId = id;
    else {
      record(f, intro, "planned", undated && i === 2 ? null : "Autumn2027", 3);
      f.plan.semesters.at(-1).documentId = id;
    }
  }
  return f;
}
// An audit repeats a scheduled attempt under several requirements. One
// requirement can also list it as an option, even when its link is confirmed.
function withAuditLinks(f) {
  const p = f.plan;
  for (const semester of p.semesters) {
    const documentId = semester.documentId;
    if (
      !p.documents.find((d) => d.id === documentId)?.source.endsWith("-audit")
    )
      continue;
    const programId = "program-" + documentId;
    p.programs.push({
      id: programId,
      documentId,
      code: null,
      title: "Audit",
      declaration: "unknown",
      appliedVersion: null,
      catalogTerm: null,
      remainingCredits: null,
    });
    const c = semester.courses[0];
    c.term = semester.term;
    semester.term = null;
    for (const role of ["observation", "option"]) {
      const id = documentId + "-" + role;
      p.requirements.push({
        id,
        documentId,
        programId,
        parentId: null,
        title: "Degree category",
        hierarchyReviewed: true,
        kind: "courses",
        minimumCredits: null,
        minimumCourses: 1,
        alternatives: [
          { subject: c.subject, number: c.number, evidenceRole: role },
        ],
        page: null,
      });
      p.allocations.push({
        courseId: c.id,
        requirementId: id,
        confirmed: true,
      });
    }
  }
  return f;
}
test("a date-specific or unrelated audit link remains protected", () => {
  for (const mutate of [
    (r) => (r.reportedTerm = "Autumn2027"),
    (r) => (r.reportedStatus = "completed"),
    (r) => (r.documentId = "other"),
    (r) => (r.alternatives[0].number = "1101"),
    (r) => (r.alternatives[0].evidenceRole = "option"),
  ]) {
    const f = withAuditLinks(repeatedReports(secondYear()));
    mutate(f.plan.requirements[0]);
    assert.throws(
      () => replayDraftMove(f, { code: intro, from: "1278", to: "1288" }),
      /changed/,
      String(mutate),
    );
  }
});
test("a second report with a conflicting term, status or lock still blocks a draft change", () => {
  for (const mutate of [
    (c, s) => (s.term = "Spring2028"),
    (c) => (c.status = "completed"),
    (c) => (c.status = "in-progress"),
    (c) => (c.repeated = true),
    (c) => (c.userStatus = "registered"),
    (c) => (c.section = "0010"),
    (c) => (c.credits = 4),
    (c) => (c.bdpGrade = "A"),
    (c) => (c.personalResult = { term: "Autumn2027", hours: 3, grade: "A" }),
    (c, s, p) =>
      p.allocations.push({
        courseId: c.id,
        requirementId: "locked",
        confirmed: true,
      }),
    (c, s, p) =>
      (p.schedule.groups = [{ kind: "alternatives", courseIds: [c.id] }]),
  ]) {
    const f = repeatedReports(secondYear());
    const semester = f.plan.semesters.at(-1);
    mutate(semester.courses[0], semester, f.plan);
    for (const move of [{ to: "1278", visit: true }, { to: "1288" }])
      assert.throws(
        () => replayDraftMove(f, { code: intro, from: "1278", ...move }),
        /changed/,
        String(mutate),
      );
  }
});
test("an undated planned audit echo keeps its original data and never gets a new placement", async () => {
  const f = repeatedReports(secondYear(), true),
    undated = f.plan.semesters.at(-1);
  const job = await previewStudy(f, solveReference, f.plan, "later");
  assert.equal(job.move?.to, "1288");
  assert.deepEqual(job.input.plan.semesters.at(-1), undated);
  assert.equal(job.input.plan.schedule.placements.length, 2);
  assert.equal(
    job.preview.reservations.filter((r) => r.code === intro).length,
    1,
  );
});
// Artificial course pool and prior credit split, independent of any student
// record. The narrow spring leaves no room for the four-hour prerequisite.
test("a seven-term degree preview recovers from 65.5 of 121 without dropping a lock", async () => {
  const more = Array.from({ length: 16 }, (_, i) => "TEST " + (3100 + i));
  const f = transfer("MNS", [], more);
  Object.assign(f.options, {
    start: "1272",
    count: 7,
    priorCredits: 45,
    campuses: { 1288: "COL", 1292: "COL", 1298: "COL", 1302: "COL" },
  });
  Object.assign(f.options.degree, { target: 121, graduation: "1302" });
  f.plan.schedule.campuses.Spring2027 = "MNS";
  record(f, "TEST 1000", "completed", "Autumn2026", 15);
  record(f, "TEST 1001", "in-progress", "Spring2027", 16);
  record(f, "BUSOBA 2321", "planned", "Spring2028", null);
  Object.assign(
    f.catalog.offerings.find((o) => o.code === stat),
    { credits: 4, min: 4, max: 4 },
  );
  f.catalog.offerings.push({
    ...f.catalog.offerings.find((o) => o.code === business),
    code: "BUSOBA 2321",
    courseId: "BUSOBA 2321",
    rules: [],
    min: 1.5,
    max: 1.5,
    credits: 1.5,
  });
  for (const o of f.catalogs[0].offerings)
    if (o.code === more.at(-1))
      Object.assign(o, { min: 0.5, max: 0.5, credits: 0.5 });
  withAuditLinks(repeatedReports(f));
  const board = setSemesterCampuses(f.plan, {
    Autumn2027: "COL",
    Spring2028: "COL",
  });
  const original = structuredClone(board);
  f.plan = setSemesterCampuses(board, { Autumn2027: "MNS", Spring2028: "MNS" });
  const strict = solveReference(f);
  assert.equal(strict.budget.projected, 65.5);
  assert.equal(strict.picks.length, 0);
  for (const visit of [true, false]) {
    const job = await previewStudy(
      f,
      solveReference,
      board,
      visit ? "auto" : "later",
    );
    const { preview } = job;
    assert.equal(job.move?.to, visit ? "1278" : "1288");
    assert.ok(job.originalPrerequisites.includes(business));
    assert.equal(preview.budget.projected, 121);
    assert.equal(preview.budget.remaining, 0);
    assert.deepEqual(preview.gaps, []);
    assert.ok(preview.terms.every((t) => t.load <= 18));
    assert.equal(preview.picks.find((p) => p.code === stat).term, "1278");
    const saved = applyReferenceSchedule(job.input, preview, randomUUID, {
      acknowledge: true,
      drafts: true,
    });
    assert.deepEqual(board, original);
    for (const link of original.allocations)
      assert.ok(
        saved.allocations.some(
          (a) =>
            a.courseId === link.courseId &&
            a.requirementId === link.requirementId &&
            a.confirmed,
        ),
      );
    assert.deepEqual(replayDraftMove(f, job.move, board).plan, job.input.plan);
    const copies = saved.semesters
      .flatMap((s) => s.courses)
      .filter((c) => c.subject === "CSE" && c.number === "1223");
    assert.equal(copies.length, 3);
    assert.ok(copies.every((c) => c.credits === 3));
    assert.ok(
      copies.every((c) =>
        visit
          ? c.draftCampus?.campus === "COL"
          : saved.schedule.placements.some(
              (r) => r.courseId === c.id && r.term === "Autumn2028",
            ),
      ),
    );
    const again = solveReference({ ...f, plan: saved });
    assert.equal(again.budget.projected, 121);
    assert.equal(again.picks.length, 0);
  }
});
test("A05 | no teaching campus and unknown travel keep the original draft until explicit unlock", async () => {
  for (const visitMode of ["no_col", "no_travel"]) {
    const f = secondYear(),
      before = structuredClone(f.plan);
    f.options.visitMode = visitMode;
    const p = await previewStudy(f, solveReference);
    assert.equal(p.move, undefined);
    assert.equal(p.preview.blockedByExisting, true);
    assert.deepEqual(f.plan, before);
    assert.throws(
      () =>
        replayDraftMove(f, {
          from: "1278",
          to: "1278",
          visit: true,
          code: intro,
        }),
      /changed/,
    );
    const later = await previewStudy(f, solveReference, f.plan, "later");
    assert.ok(later.move.to > "1278");
    assert.ok(!later.move.visit);
    assert.deepEqual(f.plan, before);
  }
});
