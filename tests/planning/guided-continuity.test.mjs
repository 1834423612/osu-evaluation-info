import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record, rule, clause } from "./reference-fixtures.mjs";
import { planSchema } from "../../src/lib/planning/model.ts";
import { planShareSnapshot } from "../../src/lib/planning/share-snapshot.ts";
import { projectReference } from "../../src/lib/planning/reference-plan.ts";
import { auditProgramView } from "../../src/lib/planning/requirement-outline.ts";
import {
  initialStudy,
  studyRequest,
} from "../../src/lib/planning/study-settings.ts";
import {
  applyReferenceSchedule,
  solveReference,
} from "../../src/lib/planning/reference-solver.ts";
import { setCourseUserStatus } from "../../src/lib/planning/course-status.ts";
import { placedCatalogEvidence } from "../../src/lib/planning/schedule.ts";

const now = new Date(2026, 11, 15);
const make = () => {
  const f = fixture(
    { children: ["TEST 1210", "TEST 2210"] },
    { terms: ["1272", "1278"] },
  );
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    category: "major",
    college: "Example",
  });
  const ui = {
    ...initialStudy(f.plan, now),
    campus: "MNS",
    move: "1278",
    regional: ["MNS"],
    regionalFrom: "1282",
    entry: "1268",
    graduation: "1302",
    theme: "T4",
    limit: "16.5",
    admission: "1278",
    recentEarthScience: true,
  };
  const prefs = {
    pace: { quantitative: "gentle" },
    sensitive: ["CHEM"],
    heavyLimit: 1,
    interests: ["ART"],
  };
  f.options = studyRequest(f.tree, ui, prefs, 0).options;
  const regional = structuredClone(f.catalog);
  regional.campus = "MNS";
  for (const o of regional.offerings) o.campus = "MNS";
  f.catalogs = [f.catalog];
  f.catalog = regional;
  return f;
};
function save(f) {
  let i = 0;
  return applyReferenceSchedule(f, solveReference(f), () => "cx-" + ++i, {
    acknowledge: true,
    drafts: true,
  });
}
test("resume the exact intake and changing campus path but keep self-assessed abilities out of both saves and shares", () => {
  const f = make();
  const plan = planSchema.parse(JSON.parse(JSON.stringify(save(f))));
  const goal = plan.programs.find((p) => p.reference).studyGoal;
  assert.ok(goal);
  const form = initialStudy(plan, now, f.tree);
  assert.deepEqual(
    [
      form.entry,
      form.start,
      form.graduation,
      form.campus,
      form.move,
      form.regional,
      form.regionalFrom,
      form.theme,
      form.limit,
      form.recentEarthScience,
    ],
    [
      "1268",
      "1272",
      "1302",
      "MNS",
      "1278",
      ["MNS"],
      "1282",
      "T4",
      "16.5",
      true,
    ],
  );
  assert.equal(form.earned, "");
  assert.doesNotMatch(
    JSON.stringify(plan),
    /gentle|quantitative|interests|sensitive|heavyLimit/,
  );
  const share = planShareSnapshot(plan, "Test", ["Spring2027"]);
  assert.doesNotMatch(
    JSON.stringify(share),
    /studyGoal|regionalFrom|recentEarthScience|theme|admission/,
  );
  const stale = structuredClone(f.tree);
  stale.version.treeId = "102.12345111111111111111";
  assert.equal(initialStudy(plan, now, stale).move, "");
  const revised = structuredClone(plan);
  revised.programs.find((p) => p.reference).studyGoal.move = "1398";
  assert.equal(initialStudy(revised, now, f.tree).move, "");
});
test("a different college survey appears next to the public requirement, without a second allocation or a false pass", () => {
  const f = fixture({
    children: [
      { title: "University Survey", options: ["BUSADM 1100", "BUSADM 1100H"] },
    ],
  });
  record(f, "EXP 1100.02", "in-progress", "Autumn2026", 1);
  const board = projectReference(f.plan, f.tree);
  const view = auditProgramView(board, board.programs[0], "en");
  const row = view.rules.find((r) => r.title === "University Survey");
  assert.equal(row.source, "estimate");
  assert.equal(row.status, "in-progress");
  assert.equal(row.assigned, 0);
  assert.ok(
    row.courses.some(
      (o) =>
        o.subject === "EXP" &&
        o.boardState === "in-progress" &&
        !o.assignExisting,
    ),
  );
  assert.deepEqual(row.record.codes, ["EXP 1100.02"]);
  assert.ok(row.record.single);
  assert.match(row.evidence.join(" "), /college/);
  board.semesters[0].courses[0].status = "completed";
  const changed = auditProgramView(board, board.programs[0], "en").rules.at(-1);
  assert.equal(changed.status, "unknown");
  assert.equal(
    changed.courses.find((c) => c.subject === "EXP").boardState,
    "completed",
  );
  assert.equal(board.allocations.length, 0);
  board.semesters[0].courses[0].subject = "PSYCH";
  assert.equal(
    auditProgramView(board, board.programs[0], "en").rules.at(-1).record,
    undefined,
  );
});
test("drafts and published confirmations cannot certify one another", () => {
  const f = make();
  f.options.degree.campusApproved = true;
  const plan = save(f);
  const course = plan.semesters
    .flatMap((s) => s.courses)
    .find((c) => c.catalogPlacement);
  assert.ok(course);
  const proof = course.catalogPlacement;
  course.studySuggestion = {
    kind: "season",
    term: proof.term,
    observedTerm: "1272",
  };
  assert.equal(placedCatalogEvidence(plan).has(course.id), false);
  assert.equal(planSchema.safeParse(plan).success, false);
  delete course.catalogPlacement;
  course.credits = null;
  const next = setCourseUserStatus(plan, course.id, "registered");
  const registered = next.semesters
    .flatMap((s) => s.courses)
    .find((c) => c.id === course.id);
  assert.equal(registered.studySuggestion, undefined);
  assert.equal(registered.credits, null);
  assert.equal(registered.userStatus, "registered");
  assert.ok(course.studySuggestion);
});
test("prospective Columbus transfer never grants a confirmed placement before approval", () => {
  const f = make();
  f.options.degree.graduation = "1278";
  f.options.count = 2;
  f.catalog.offerings = f.catalog.offerings.filter(
    (o) => o.code === "TEST 1210" && o.term === "1272",
  );
  f.catalogs[0].offerings = f.catalogs[0].offerings.filter(
    (o) => o.code === "TEST 2210" && o.term === "1278",
  );
  const result = solveReference(f);
  const col = result.picks.find((p) => p.code === "TEST 2210");
  assert.ok(col?.conditional);
  assert.equal(col.credits, 3);
  const saved = save(f)
    .semesters.flatMap((s) => s.courses)
    .find((c) => c.number === "2210");
  assert.ok(saved.studySuggestion);
  assert.equal(saved.catalogPlacement, undefined);
  assert.equal(saved.credits, null);
  col.conditional = false;
  assert.throws(
    () =>
      applyReferenceSchedule(f, result, () => "fake", { acknowledge: true }),
    /invalid_placement/,
  );
  f.options.degree.campusApproved = true;
  assert.ok(
    !solveReference(f).picks.find((p) => p.code === "TEST 2210").conditional,
  );
});

test("a regional, first-term exploration survey is a conditional option only for an eligible attribute", () => {
  const course = "EXP 1100.01";
  const f = fixture(
    {
      title: "University Survey",
      options: ["BUSADM 1100"],
      rules: [
        rule("xfromcourseset", 1, "courses", {
          wording:
            "Take at least 1.0 course that matches the following:\nBUSADM 1100\nCourse with an attribute University Survey Course - University Survey Course",
        }),
      ],
    },
    {
      campus: "MNS",
      terms: ["1268", "1272"],
      options: {
        start: "1268",
        count: 2,
        degree: {
          entry: "1268",
          graduation: "1272",
          education: "legacy",
          admission: "admitted",
        },
      },
    },
  );
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    category: "major",
    college: "Business",
    campuses: ["MNS", "COL"],
  });
  f.catalog.offerings = fixture(course, {
    campus: "MNS",
    terms: f.catalog.terms,
    [course]: {
      credits: 1,
      title: "University Exploration Survey",
      rules: [
        clause({ op: "permission" }, "prerequisite", {
          text: "Prereq: Permission of instructor.",
        }),
      ],
    },
  }).catalog.offerings;
  const r = solveReference(f);
  assert.equal(r.picks[0]?.code, course);
  assert.equal(r.picks[0]?.term, "1268");
  assert.ok(r.picks[0]?.conditional);
  assert.match(r.picks[0].review.join(" "), /permission/i);
  assert.ok(r.degree.find((x) => x.key === "survey").codes.includes(course));
  assert.ok(!f.tree.nodes[0].options.includes(course));
  f.tree.nodes[0].rules[0].wording = "Take at least 1.0 course: BUSADM 1100";
  assert.equal(solveReference(f).picks.length, 0);
});
test("stale campuses and dates cannot fall back to another campus's same-code placement", () => {
  for (const mark of [
    { draftCampus: { campus: "MNS", homeCampus: "COL", term: "Spring2027" } },
    {
      studySuggestion: {
        term: "Spring2027",
        observedTerm: "1272",
        kind: "choice",
      },
    },
  ]) {
    const f = fixture("TEST 2210", {
      options: {
        degree: {
          entry: "1268",
          graduation: "1288",
          education: "legacy",
          admission: "admitted",
        },
      },
    });
    record(f, "TEST 2210", "planned", "Autumn2027", null, mark);
    const r = solveReference(f);
    assert.equal(r.matches.length, 0);
    assert.equal(r.reservations.length, 0);
    assert.ok(r.gaps.some((g) => g.kind === "load_conflict"));
  }
});
