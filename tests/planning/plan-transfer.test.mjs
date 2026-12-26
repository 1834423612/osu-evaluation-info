import assert from "node:assert/strict";
import test from "node:test";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import {
  createScenario,
  scenarioPlan,
} from "../../src/lib/planning/scenarios.ts";
import { copyPlanShare } from "../../src/lib/planning/share-snapshot.ts";
import { createAlternativeGroup } from "../../src/lib/planning/groups.ts";
import {
  addPlanningCourse,
  boardCourses,
} from "../../src/lib/planning/workspace.ts";
import {
  previewTransfer,
  confirmTransfer,
  planChoice,
  rememberPlanChoice,
} from "../../src/lib/planning/plan-transfer.ts";

const autumn = "Autumn2026",
  spring = "Spring2027",
  summer = "Summer2027";
function build(...rows) {
  let i = 0,
    plan = emptyPlan();
  for (const [number, term] of rows)
    plan = addPlanningCourse(
      plan,
      { subject: "CSE", number },
      term,
      () => "row-" + ++i,
    );
  return plan;
}
function withAudit(plan, name) {
  const id = "doc-" + name;
  plan.documents.push({
    id,
    source: "standard-audit",
    pdfOrigin: "export",
    auditMode: "official",
    catalogTerm: null,
  });
  plan.semesters.push({
    documentId: id,
    term: "Spring2026",
    reportedCredits: 3,
    courses: [
      {
        id: "course-" + name,
        documentId: id,
        subject: "MATH",
        number: "1151",
        kind: "course",
        status: "completed",
        bdpGrade: "A",
        credits: 3,
        page: 1,
      },
    ],
  });
  return plan;
}
const codes = (plan) =>
  boardCourses(plan).map((r) => [r.course.number, r.term]);
function setup() {
  const home = withAudit(build(["1000", spring]), "home");
  home.schedule.officialCalendarPresentation = {
    mode: "original",
    locale: "zh",
  };
  const alt = withAudit(
    build(
      ["1223", autumn],
      ["2221", spring],
      ["2231", summer],
      ["2321", "Autumn2027"],
    ),
    "alt",
  );
  alt.schedule.campuses = { [autumn]: "MNS" };
  alt.schedule.sectionChoices = { [autumn]: { "CSE 1223": ["55123"] } };
  alt.schedule.simulationPreferences = {
    [autumn]: { compact: true, buffer: 15, blocked: [] },
  };
  return createScenario(
    createScenario(home, "Alternative", "alt", alt),
    "Another",
    "other",
    build(["2451", spring]),
  );
}
const move = (base, scope, from = "alt", to = null) =>
  previewTransfer(base, { from, to, scope });
test("whole plan can replace the primary or any peer without deleting the original, changing identity, calendars or siblings", () => {
  const base = setup(),
    original = structuredClone(base);
  for (const [from, to] of [
    ["alt", null],
    [null, "other"],
    ["other", "alt"],
  ]) {
    const review = move(base, { kind: "all" }, from, to);
    const after = confirmTransfer(review, planSchema.parse(base));
    assert.deepEqual(confirmTransfer(review, after, true), base);
    const edited = structuredClone(after);
    edited.scenarios[0].title = "Newer change";
    assert.throws(
      () => confirmTransfer(review, edited, true),
      /transfer_stale/,
    );
    const source = scenarioPlan(base, from);
    assert.deepEqual(codes(scenarioPlan(after, to)), codes(source));
    assert.deepEqual(scenarioPlan(after, to).documents, source.documents);
    assert.deepEqual(
      after.schedule.officialCalendarPresentation,
      base.schedule.officialCalendarPresentation,
    );
    assert.deepEqual(
      after.scenarios.map((s) => s.title),
      ["Alternative", "Another"],
    );
    assert.ok(
      after.scenarios.every(
        (s) =>
          !s.plan.scenarios && !s.plan.schedule.officialCalendarPresentation,
      ),
    );
    for (const sibling of [null, "alt", "other"].filter((id) => id !== to)) {
      assert.deepEqual(
        codes(scenarioPlan(after, sibling)),
        codes(scenarioPlan(base, sibling)),
      );
    }
    assert.deepEqual(base, original);
  }
});
test("timetable merge preserves target BDP, avoids colliding course IDs and only copies planned courses with section, campus and simulation settings", () => {
  const base = setup();
  const review = move(base, { kind: "schedule" });
  const result = confirmTransfer(review, base);
  assert.deepEqual(result.documents, base.documents);
  assert.deepEqual(
    result.semesters.find((s) => s.documentId === "doc-home"),
    base.semesters.find((s) => s.documentId === "doc-home"),
  );
  assert.deepEqual(
    result.schedule.sectionChoices,
    scenarioPlan(base, "alt").schedule.sectionChoices,
  );
  assert.equal(result.schedule.campuses[autumn], "MNS");
  assert.equal(result.schedule.simulationPreferences[autumn].buffer, 15);
  assert.deepEqual(
    codes(result)
      .map(([n]) => n)
      .sort(),
    ["1000", "1151", "1223", "2221", "2231", "2321"],
  );
  assert.deepEqual(result.scenarios, base.scenarios);
  assert.equal(move(result, { kind: "schedule" }).changed, false);
});
test("scopes use OSU academic years including next summer, and show direct term moves from the effective board", () => {
  const base = setup(),
    alt = base.scenarios[0].plan;
  alt.schedule.placements.push({
    courseId: alt.semesters[0].courses[0].id,
    term: spring,
  });
  const term = move(base, { kind: "term", term: spring }, "alt", "other");
  assert.deepEqual(
    codes(scenarioPlan(confirmTransfer(term, base), "other")).sort(),
    [
      ["1223", spring],
      ["2221", spring],
      ["2451", spring],
    ],
  );
  const year = move(base, { kind: "year", year: 2026 });
  const result = confirmTransfer(year, base);
  assert.ok(codes(result).some(([n]) => n === "2231"));
  assert.ok(!codes(result).some(([n]) => n === "2321"));
  assert.ok(!result.schedule.sectionChoices?.[autumn]);
});
function sharedDraft(home = emptyPlan()) {
  let id = 0;
  return copyPlanShare(
    home,
    {
      version: 1,
      title: "Shared",
      semesters: [autumn, spring].map((term) => ({
        term,
        campus: "COL",
        courses: [{ subject: "CSE", number: "1223", credits: null }],
        placeholders: Array.from({ length: term === autumn ? 2 : 1 }, () => ({
          title: "Elective",
          credits: null,
        })),
      })),
    },
    "alt",
    () => "shared-" + ++id,
  );
}
test("independent elective slots survive a partial import and reapplying a scope is idempotent", () => {
  const shared = sharedDraft();
  const term = { kind: "term", term: autumn };
  const partial = confirmTransfer(move(shared, term), shared);
  const slots = (plan) =>
    boardCourses(plan)
      .filter((r) => r.course.kind === "placeholder")
      .map((r) => r.term);
  assert.deepEqual(slots(partial), [autumn, autumn]);
  assert.equal(move(partial, term).changed, false);
  partial.semesters[0].courses.pop();
  const year = { kind: "year", year: 2026 };
  const merged = confirmTransfer(move(partial, year), partial);
  assert.deepEqual(slots(merged), [autumn, autumn, spring]);
  assert.equal(move(merged, year).changed, false);
});
test("explicit repeats stay in their own semesters without bypassing protected records", () => {
  const shared = sharedDraft(),
    scope = { kind: "schedule" };
  const merged = confirmTransfer(move(shared, scope), shared);
  const attempts = boardCourses(merged).filter(
    (r) => r.course.number === "1223",
  );
  assert.deepEqual(
    attempts.map((r) => [r.term, r.course.repeated]),
    [
      [autumn, true],
      [spring, true],
    ],
  );
  assert.equal(move(merged, scope).changed, false);
  const protectedPlan = build(["1223", summer]);
  protectedPlan.semesters[0].courses[0].status = "in-progress";
  const blocked = move(sharedDraft(protectedPlan), scope);
  assert.equal(blocked.items.filter((r) => r.issue === "protected").length, 2);
  assert.deepEqual(
    codes(blocked.after).filter(([n]) => n === "1223"),
    [["1223", summer]],
  );
});
test("conflicting campus, enrollment, other term, and existing choices are never silently replaced", () => {
  const base = setup();
  base.schedule.campuses = { [autumn]: "COL" };
  base.schedule.terms.push(autumn);
  base.semesters[0].courses[0].number = "2231";
  base.semesters[1].courses[0].subject = "CSE";
  base.semesters[1].courses[0].number = "2221";
  const review = move(base, { kind: "schedule" });
  const result = confirmTransfer(review, base);
  assert.equal(result.schedule.campuses[autumn], "COL");
  assert.deepEqual(codes(result).sort(), [
    ["2221", "Spring2026"],
    ["2231", spring],
    ["2321", "Autumn2027"],
  ]);
  assert.ok(review.items.some((r) => r.issue === "campus"));
  assert.ok(review.items.some((r) => r.issue === "existing"));
  assert.ok(review.items.some((r) => r.issue === "protected"));
});
test("timetable transfer remaps selected and hidden alternatives together and keeps cross-campus requests", () => {
  const base = setup(),
    alt = base.scenarios[0].plan;
  const ids = alt.semesters.slice(0, 2).map((s) => s.courses[0].id);
  alt.semesters[0].courses[0].draftCampus = {
    term: autumn,
    homeCampus: "MNS",
    campus: "COL",
  };
  const grouped = createAlternativeGroup(
    alt,
    ids,
    autumn,
    () => "alternatives",
  );
  grouped.schedule.groups[0].selectedCourseId = ids[0];
  base.scenarios[0].plan = grouped;
  const result = confirmTransfer(
    move(base, { kind: "term", term: autumn }),
    base,
  );
  const group = result.schedule.groups[0];
  assert.equal(group.courseIds.length, 2);
  const selected = boardCourses(result).find(
    (r) => r.course.id === group.selectedCourseId,
  );
  assert.equal(selected.course.number, "1223");
  assert.equal(selected.course.draftCampus.campus, "COL");
  assert.ok(!codes(result).some(([n]) => n === "2221"));
  assert.equal(result.allocations.length, 0);
  assert.equal(move(result, { kind: "term", term: autumn }).changed, false);
});
test("stale previews, same plan, invalid scope, missing source and removed destination all fail closed", () => {
  const base = setup(),
    review = move(base, { kind: "all" });
  for (const mutate of [
    (w) => (w.scenarios[0].title = "Changed"),
    (w) => (w.semesters[0].courses[0].title = "Changed"),
    (w) => w.scenarios.pop(),
  ]) {
    const latest = structuredClone(base);
    mutate(latest);
    assert.throws(() => confirmTransfer(review, latest), /transfer_stale/);
  }
  assert.throws(() => confirmTransfer(review, null), /transfer_stale/);
  assert.throws(() => move(base, { kind: "all" }, "alt", "alt"));
  assert.throws(() => move(base, { kind: "all" }, "missing"));
  assert.throws(() => move(base, { kind: "all" }, null, "missing"));
  assert.throws(() => move(base, { kind: "term", term: "unassigned" }));
  assert.throws(() => move(base, { kind: "year", year: 2100 }));
});
test("a capacity failure leaves all original rows intact", () => {
  const base = setup();
  base.schedule.terms = Array.from(
    { length: 24 },
    (_, i) => "Autumn" + (2001 + i),
  );
  const before = structuredClone(base);
  assert.throws(() => move(base, { kind: "schedule" }));
  assert.deepEqual(base, before);
});
test("workspace selection survives a reload per account, while explicit destinations, removed plans and denied storage are safe", () => {
  const base = setup(),
    entries = new Map();
  const store = {
    getItem: (key) => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
  rememberPlanChoice("acc", "other", store);
  const selected = (query, account = "acc", plan = base) =>
    planChoice(plan, account, new URLSearchParams(query), store);
  assert.equal(selected(""), "other");
  assert.equal(selected("plan=alt"), "alt");
  assert.equal(selected("term=Spring2027"), null);
  assert.equal(selected("plan=missing"), null);
  assert.equal(selected("", "guest"), null);
  assert.equal(selected("", null), null);
  assert.equal(selected("", "acc", emptyPlan()), null);
  assert.equal(
    planChoice(base, "acc", new URLSearchParams(), {
      getItem() {
        throw Error("blocked");
      },
    }),
    null,
  );
  rememberPlanChoice("acc", null, store);
  assert.equal(selected(""), null);
});
