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
  const moved = previewTransfer(base, {
    from: "alt",
    to: null,
    scope: { kind: "term", term: autumn },
    cleanup: "moved",
  });
  const remaining = scenarioPlan(moved.after, "alt");
  assert.deepEqual(remaining.schedule.groups, []);
  assert(
    !remaining.semesters
      .flatMap((s) => s.courses)
      .some((c) => ids.includes(c.id)),
  );
  assert.deepEqual(confirmTransfer(moved, moved.after, true), base);
});

test("remove only rows actually added, retaining conflicts, reports, other terms and protected records", () => {
  const base = setup(),
    alt = base.scenarios[0].plan;
  base.semesters[0].courses[0].number = "2221";
  const expected = structuredClone(base);
  const review = previewTransfer(base, {
    from: "alt",
    to: null,
    scope: { kind: "year", year: 2026 },
    cleanup: "moved",
  });
  const result = confirmTransfer(review, base);
  const source = scenarioPlan(result, "alt");
  assert.deepEqual(
    codes(source)
      .map(([n]) => n)
      .sort(),
    ["1151", "2221", "2321"],
  );
  assert.deepEqual(source.documents, alt.documents);
  assert.equal(
    source.schedule.sectionChoices?.[autumn]?.["CSE 1223"],
    undefined,
  );
  assert.deepEqual(result.schedule.sectionChoices[autumn]["CSE 1223"], [
    "55123",
  ]);
  assert.deepEqual(base, expected);
  assert.deepEqual(confirmTransfer(review, result, true), base);
});
test("a moved placeholder named like a conflicting course leaves the original section choice in the source", () => {
  const base = setup();
  base.semesters[0].courses[0].number = "1223";
  const source = base.scenarios[0].plan;
  const term = source.semesters[0];
  term.courses.push({
    documentId: term.documentId,
    id: "placeholder",
    title: "CSE 1223",
    subject: null,
    number: null,
    status: "planned",
    kind: "placeholder",
    page: null,
    credits: null,
  });
  const review = previewTransfer(base, {
    from: "alt",
    to: null,
    scope: { kind: "term", term: autumn },
    cleanup: "moved",
  });
  assert.equal(review.movedCount, 1);
  assert.deepEqual(
    review.after.scenarios[0].plan.schedule.sectionChoices[autumn]["CSE 1223"],
    ["55123"],
  );
});
test("source removal is opt-in, requires a real transfer, and a cleared default keeps calendars and siblings", () => {
  const base = setup();
  for (const scope of [{ kind: "term", term: autumn }, { kind: "all" }]) {
    const review = previewTransfer(base, {
      from: "alt",
      to: null,
      scope,
      cleanup: "all",
    });
    assert.deepEqual(
      review.after.scenarios.map((x) => x.id),
      ["other"],
    );
    assert.deepEqual(confirmTransfer(review, review.after, true), base);
    assert.equal(move(base, scope).after.scenarios.length, 2);
  }
  const clear = previewTransfer(base, {
    from: null,
    to: "alt",
    scope: { kind: "all" },
    cleanup: "all",
  });
  assert.deepEqual(clear.after.documents, []);
  assert.equal(clear.after.scenarios.length, 2);
  assert.deepEqual(
    clear.after.schedule.officialCalendarPresentation,
    base.schedule.officialCalendarPresentation,
  );
  assert.deepEqual(clear.after.scenarios[0].plan.documents, base.documents);
  const nothing = previewTransfer(base, {
    from: "alt",
    to: null,
    scope: { kind: "term", term: "Spring2030" },
    cleanup: "all",
  });
  assert.equal(nothing.changed, false);
  assert.deepEqual(nothing.after, base);
  assert.throws(
    () =>
      previewTransfer(base, {
        from: "alt",
        to: null,
        scope: { kind: "all" },
        cleanup: "moved",
      }),
    /transfer_invalid/,
  );
  assert.throws(
    () =>
      previewTransfer(base, {
        from: "alt",
        to: null,
        scope: { kind: "schedule" },
        cleanup: "unknown",
      }),
    /transfer_invalid/,
  );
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

const recoveryLib = () => import("../../src/lib/planning/plan-recovery.ts");
test("trash records only affected plans, restores deleted plans in order and never overwrites newer work", async () => {
  const { recoveryRecord, restoreRecovery } = await recoveryLib();
  const before = setup(),
    after = structuredClone(before);
  after.scenarios.shift();
  const item = recoveryRecord(before, after, false, "a", 100);
  assert.equal(item.kind, "plan");
  assert.equal(item.parts.length, 1);
  assert(!JSON.stringify(item).includes("doc-home"));
  assert.deepEqual(restoreRecovery(after, item, 101), before);
  const latest = structuredClone(after);
  latest.scenarios[0].title = "Changed";
  const restored = restoreRecovery(latest, item, 102);
  assert.equal(restored.scenarios[1].title, "Changed");
  assert.throws(() => restoreRecovery(restored, item, 102), /stale/);
  const copy = restoreRecovery(restored, item, 103, () => ({
    id: "copy",
    title: "Recovered",
  }));
  assert.equal(copy.scenarios[2].title, "Recovered");
  assert.deepEqual(copy.scenarios[2].plan, before.scenarios[0].plan);
  assert.equal(recoveryRecord(after, latest, false, "b", 101), null);
  const grouped = structuredClone(after);
  grouped.schedule.groups = [
    { id: "grp", kind: "alternatives", term: autumn, courseIds: [] },
  ];
  const truncated = recoveryRecord(grouped, after, false, "g", 100);
  assert.deepEqual(restoreRecovery(after, truncated, 101), grouped);
});
test("closed transfers undo source and destination together or restore as copies on conflict", async () => {
  const { recoveryRecord, restoreRecovery } = await recoveryLib();
  const base = setup();
  const { before, after } = previewTransfer(base, {
    from: "alt",
    to: null,
    scope: { kind: "term", term: autumn },
    cleanup: "all",
  });
  const item = recoveryRecord(before, after, true, "a", 100);
  assert.equal(item.kind, "transfer");
  assert.equal(item.parts.length, 2);
  assert.deepEqual(restoreRecovery(after, item, 101), before);
  const edited = structuredClone(after);
  edited.semesters[0].courses[0].title = "Later work";
  assert.throws(() => restoreRecovery(edited, item, 102), /stale/);
  let i = 0;
  const copy = restoreRecovery(edited, item, 103, () => ({
    id: "copy" + ++i,
    title: "Recovered " + i,
  }));
  assert.equal(copy.scenarios.length, 3);
  assert.deepEqual(copy.semesters, edited.semesters);
  assert.deepEqual(
    copy.scenarios.find((s) => s.id === "copy1").plan.documents,
    before.documents,
  );
  assert.deepEqual(
    copy.scenarios.find((s) => s.id === "copy2").plan.documents,
    before.scenarios[0].plan.documents,
  );
  assert.deepEqual(
    copy.schedule.officialCalendarPresentation,
    before.schedule.officialCalendarPresentation,
  );
});
test("course, source, group, semester and year deletions are undoable, adding a plan is not a deletion", async () => {
  const { recoveryRecord, restoreRecovery } = await recoveryLib();
  const initial = setup();
  assert.equal(recoveryRecord(emptyPlan(), initial, false, "none", 100), null);
  for (const edit of [
    (p) => p.semesters[0].courses.pop(),
    (p) => p.schedule.terms.pop(),
    (p) => (p.schedule.removedYears = { 2030: [] }),
    (p) => p.scenarios[0].plan.semesters[1].courses.pop(),
    (p) => p.semesters.pop(),
  ]) {
    const after = structuredClone(initial);
    edit(after);
    const item = recoveryRecord(initial, after, false, "a", 100);
    assert(item);
    assert.deepEqual(restoreRecovery(after, item, 101), initial);
  }
});
test("page-only fallback keeps consecutive deletes independent, bounded, and expiring", async () => {
  const {
    temporaryRecoveries,
    recoveryRecord,
    restoreRecovery,
    retentionMs,
    recoveryLimit,
  } = await recoveryLib();
  const initial = setup(),
    one = structuredClone(initial);
  one.scenarios.pop();
  const both = structuredClone(one);
  both.scenarios.pop();
  const a = recoveryRecord(initial, one, false, "first", 100);
  const b = recoveryRecord(one, both, false, "second", 101);
  let entries = temporaryRecoveries([], a, 100);
  entries = temporaryRecoveries(entries, b, 101);
  assert.deepEqual(
    entries.map((i) => i.id),
    ["second", "first"],
  );
  assert.deepEqual(
    restoreRecovery(restoreRecovery(both, entries[0], 102), entries[1], 102),
    initial,
  );
  assert.deepEqual(temporaryRecoveries(entries, undefined, 100 + retentionMs), [
    b,
  ]);
  assert.deepEqual(
    temporaryRecoveries(entries, undefined, 101 + retentionMs),
    [],
  );
  for (let i = 0; i < recoveryLimit; i++)
    entries = temporaryRecoveries(entries, { ...a, id: "n" + i }, 102);
  assert.equal(entries.length, recoveryLimit);
  assert.deepEqual(
    entries.map((i) => i.id),
    Array.from(
      { length: recoveryLimit },
      (_, i) => "n" + (recoveryLimit - i - 1),
    ),
  );

  // Two large snapshots exceed the combined memory budget even below the item cap.
  const heavy = structuredClone(a);
  const plan = heavy.parts[0].before;
  const term = plan.semesters[0];
  const row = { ...term.courses[0], id: undefined, title: "A".repeat(390) };
  plan.semesters = Array.from({ length: 40 }, () => ({
    ...term,
    courses: Array(80).fill(row),
  }));
  const latest = { ...heavy, id: "latest" };
  assert.deepEqual(temporaryRecoveries([heavy], latest, 102), [latest]);
});

test("recycle bin expires items, isolates users, caps size and handles invalid storage", async () => {
  const { recoveryRecord, restoreRecovery, recoveryStore, retentionMs } =
    await recoveryLib();
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  const before = setup(),
    after = structuredClone(before);
  after.scenarios.shift();
  const bin = recoveryStore("a", storage);
  const issued = bin.add(
    recoveryRecord(before, after, false, "first", 100),
    110,
  );
  assert.equal(
    JSON.stringify(issued),
    JSON.stringify(bin.read(110)),
    "toast and persisted recovery point must be byte-identical",
  );
  let attempts = 0;
  const limited = recoveryStore("a", {
    ...storage,
    setItem(k, v) {
      attempts++;
      if (JSON.parse(v).length > 1)
        throw new DOMException("quota", "QuotaExceededError");
      storage.setItem(k, v);
    },
  });
  limited.add(recoveryRecord(before, after, false, "new", 102), 110);
  assert.equal(attempts, 2);
  assert.deepEqual(
    bin.read(110).map((r) => r.id),
    ["new"],
  );
  let blockedAttempts = 0;
  const blocked = recoveryStore("a", {
    ...storage,
    setItem() {
      blockedAttempts++;
      throw Error("denied");
    },
  });
  assert.throws(
    () =>
      blocked.add(recoveryRecord(before, after, false, "failure", 104), 110),
    /denied/,
  );
  assert.equal(blockedAttempts, 1);
  assert.deepEqual(
    bin.read(110).map((r) => r.id),
    ["new"],
  );
  for (let n = 0; n < 10; n++)
    bin.add(recoveryRecord(before, after, false, "x" + n, 100 + n), 110);
  assert.equal(bin.read(110).length, 8);
  assert.equal(recoveryStore(null, storage).read(110).length, 0);
  assert.equal(recoveryStore("b", storage).read(110).length, 0);
  const newest = bin.read(110)[0];
  assert.equal(newest.id, "x9");
  assert.equal(bin.read(109 + retentionMs).length, 0);
  assert.equal(bin.prune(109 + retentionMs).length, 0);
  assert.equal(storage.getItem(bin.key), null);
  assert.throws(
    () => restoreRecovery(after, newest, 109 + retentionMs),
    /expired/,
  );
  bin.add(newest, 110);
  bin.remove(newest.id, 110);
  assert.equal(bin.read(110).length, 0);
  storage.setItem(bin.key, "[] malformed");
  assert.deepEqual(bin.read(110), []);
  storage.setItem(
    bin.key,
    JSON.stringify([{ ...newest, at: 120 }, { bad: true }]),
  );
  assert.deepEqual(bin.read(110), []);
});
