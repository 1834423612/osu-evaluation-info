import test from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  record,
  course,
  clause,
  rule,
} from "./reference-fixtures.mjs";
import {
  planningHorizon,
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import {
  defaultTimeline,
  guideTerms,
  degreePolicy,
  universitySurvey,
} from "../../src/lib/planning/degree-policy.ts";
import { checkDegree } from "../../src/lib/planning/degree-check.ts";
import { emptyPlan } from "../../src/lib/planning/model.ts";

const target = {
  entry: "1268",
  graduation: "1302",
  admission: "pending",
  education: "auto",
};
function degree(spec = "TEST 1101", opts = {}) {
  const f = fixture(spec, opts);
  Object.assign(f.tree.program, {
    category: "major",
    college: "Business",
    career: "UGRD",
    degree: "B Sci Business Administration",
  });
  Object.assign(f.options, { degree: { ...target }, limit: 15 });
  return f;
}
function add(f, code, credits, tags, fields = {}) {
  for (const term of f.catalog.terms)
    f.catalog.offerings.push({
      ...f.catalog.offerings[0],
      term,
      code,
      title: code,
      courseId: code,
      credits,
      min: credits,
      max: credits,
      tags,
      rules: [],
      ...fields,
    });
}
const find = (rows, key) => rows.find((r) => r.key === key);
test("entry and plan dates are independent even after the start of spring", () => {
  const f = degree();
  f.plan.catalogTerm = "Autumn 2026";
  f.plan.schedule.terms = ["Autumn2026", "Spring2027"];
  f.plan.schedule.campuses = { Autumn2026: "MNS", Spring2027: "MNS" };
  record(f, "TEST 1000", "in-progress", "Autumn2026");
  record(f, "TEST 1001", "planned", "Spring2027", 3, {
    userStatus: "registered",
  });
  for (const now of [new Date(2026, 11, 15), new Date(2027, 0, 20)]) {
    const { entry, start, graduation, campus } = defaultTimeline(f.plan, now);
    assert.deepEqual(
      { entry, start, graduation, campus },
      { entry: "1268", start: "1272", graduation: "1302", campus: "MNS" },
    );
    assert.deepEqual(
      guideTerms(start, graduation, false),
      planningHorizon("1272", 7, false),
    );
    assert.equal(guideTerms(start, graduation, true).length, 10);
    assert.deepEqual(guideTerms(start, entry, false), []);
  }
});
test("Civic depends on graduation and GE on entry. Graduate and minor plans do not grow a bachelor's checklist", () => {
  const f = degree(),
    p = f.tree.program;
  const policy = (extra = {}) => degreePolicy(p, { ...target, ...extra });
  assert.equal(policy().civic, true);
  assert.equal(policy({ graduation: "1298" }).civic, false);
  assert.equal(policy({ entry: "1218" }).newGE, false);
  assert.equal(policy({ entry: "1258" }).civic, true);
  assert.equal(policy({ education: "legacy" }).newGE, false);
  p.career = "GRAD";
  assert.deepEqual(checkDegree(f), []);
  p.career = "UGRD";
  p.category = "minor";
  assert.deepEqual(checkDegree(f), []);
});
test("Exploration survey follows the student, GE Launch stays separate, tests and outside transfer are not OSU surveys", () => {
  const f = degree({
    children: [
      { title: "University Survey", options: ["BUSADM 1100"] },
      "TEST 1121",
    ],
  });
  record(f, "EXP 1100.02", "in-progress", "Autumn2026", 1);
  add(f, "GENED 1201", 1, ["S1"]);
  assert.equal(universitySurvey(f.plan)?.code, "EXP 1100.02");
  const r = solveReference(f);
  assert.equal(
    r.gaps.some((g) => g.title === "University Survey"),
    false,
  );
  assert.ok(!r.picks.some((p) => p.code === "BUSADM 1100"));
  assert.equal(find(r.degree, "survey").state, "in-progress");
  assert.ok(r.picks.some((p) => p.code === "GENED 1201"));
  assert.ok(!r.matches.some((m) => m.code === "EXP 1100.02"));
  f.plan.semesters[0].courses[0].status = "completed";
  assert.equal(find(checkDegree(f), "survey").state, "completed");
  f.plan.semesters[0].creditOrigin = "transfer";
  assert.equal(universitySurvey(f.plan), null);
  const none = { plan: emptyPlan() };
  record(none, "GENED 1201", "completed", "Autumn2026", 1);
  record(none, "PSYCH 1100", "completed", "Autumn2026", 3);
  assert.equal(universitySurvey(none.plan), null);
});
test("one approved course can satisfy F4 and CIV with a single seat and cannot count for Citizenship", () => {
  const f = degree();
  add(f, "HISTORY 2003", 3, ["F4", "CIV"]);
  record(f, "HISTORY 2003", "planned", "Spring2027", null, {
    userStatus: "registered",
  });
  const r = solveReference(f);
  for (const tag of ["F4", "CIV"]) {
    const row = find(r.degree, tag);
    assert.equal(row.state, "registered");
    assert.deepEqual(row.codes, ["HISTORY 2003"]);
  }
  assert.equal(find(r.degree, "T1").state, "missing");
  assert.equal(r.terms[0].locked, 3);
  f.tree.program.college = "Arts and Sciences";
  f.tree.program.degree = "Bachelor of Arts";
  assert.equal(find(checkDegree(f), "CIV").state, "review");
});
test("a single foundation is not counted twice and the selected theme uses different subjects or one approved HIP", () => {
  const f = degree();
  for (const [code, tags] of [
    ["ARTS 1234", ["F3", "F7"]],
    ["HLTH 3001", ["T3"]],
    ["HLTH 3002", ["T3"]],
  ]) {
    add(f, code, 3, tags);
    record(f, code, "completed", "Spring2027");
  }
  let rows = checkDegree(f);
  assert.equal(
    rows.filter((r) => ["F3", "F7"].includes(r.key) && r.state === "completed")
      .length,
    1,
  );
  assert.equal(find(rows, "choice").state, "partial");
  add(f, "WELL 2985", 3, ["T3"]);
  add(f, "CIVICS 3100", 4, ["T1"]);
  add(f, "CIVICS 3200", 4, ["T1", "H3"]);
  const r = solveReference(f);
  assert.deepEqual(find(r.degree, "T1").codes, ["CIVICS 3200"]);
  assert.ok(find(r.degree, "choice").codes.includes("WELL 2985"));
  assert.ok(
    !find(r.degree, "choice").codes.includes("HLTH 3001") ||
      !find(r.degree, "choice").codes.includes("HLTH 3002"),
  );
});
test("an approved lab has a real partner. Old exclusion clauses are not blanket exclusions", () => {
  const f = degree();
  add(f, "EARTHSC 1121", 3, ["F5"]);
  add(f, "OTHER 1130", 1, ["F5"]);
  add(f, "EARTHSC 1200", 1, ["F5"], {
    rules: [
      clause(course("EARTHSC 1121"), "prerequisite_or_concurrent"),
      clause(null, "exclusion", {
        mentions: ["EARTHSC 1121"],
        text: "Not open to students with credit for EarthSc 1121 prior to Au 21.",
      }),
    ],
  });
  record(f, "EARTHSC 1121", "completed", "Spring2026");
  assert.equal(find(checkDegree(f), "F5").state, "partial");
  const r = solveReference(f);
  assert.ok(r.picks.some((p) => p.code === "EARTHSC 1200"));
  assert.equal(find(r.degree, "F5").codes.length, 2);
  assert.ok(!r.picks.some((p) => p.code === "OTHER 1130"));
  f.plan.semesters[0].term = "Spring2020";
  assert.ok(!solveReference(f).picks.some((p) => p.code === "EARTHSC 1200"));
});
test("the solver schedules GE on verified paths, revalidates on write, never invents program allocations", () => {
  const f = degree();
  add(f, "GENED 1201", 1, ["S1"]);
  add(f, "HISTORY 2003", 3, ["CIV", "F4"]);
  add(f, "GENED 4001", 1, ["S2"], { rules: [clause(course("GENED 1201"))] });
  add(f, "OTHER 1002", 3, ["F2"], { verifiedRules: false });
  const r = solveReference(f);
  assert.ok(r.picks.some((p) => p.code === "GENED 1201" && p.term === "1272"));
  assert.equal(r.picks.filter((p) => p.code === "HISTORY 2003").length, 1);
  assert.ok(
    !r.picks.some((p) => p.code === "GENED 4001" || p.code === "OTHER 1002"),
  );
  assert.equal(find(r.degree, "S2").state, "missing");
  let pid = 0;
  const plan = applyReferenceSchedule(f, r, () => "guide-" + ++pid, {
    acknowledge: true,
  });
  assert.equal(plan.allocations.length, 1);
  assert.equal(
    plan.semesters
      .flatMap((s) => s.courses)
      .filter((c) => c.subject === "HISTORY").length,
    1,
  );
  assert.ok(
    plan.semesters
      .flatMap((s) => s.courses)
      .every((c) => c.status === "planned"),
  );
  const changed = structuredClone(r);
  changed.picks.find((p) => p.code === "GENED 1201").code = "OTHER 1002";
  assert.throws(
    () =>
      applyReferenceSchedule(f, changed, () => "bad", { acknowledge: true }),
    /invalid|changed/,
  );
});
test("admission gates and a protected subject can change the recommendation without granting permission", () => {
  const f = degree(
    { children: ["BUSMHR 2292", "MATH 1151", "MATH 2153"] },
    {
      "BUSMHR 2292": {
        rules: [
          clause({ op: "program_condition" }, "prerequisite", {
            text: "Prereq: Admission to the Business Administration major.",
          }),
        ],
      },
    },
  );
  f.options.degree.admission = "1282";
  f.options.sensitive = ["MATH"];
  const r = solveReference(f);
  const core = r.picks.find((p) => p.code === "BUSMHR 2292");
  assert.ok(core.term >= "1282");
  assert.ok(core.review.length);
  assert.ok(r.terms.every((t) => t.heavy <= 1));
});

test("a home Survey hidden by transfer credit keeps its own enrollment and load, not a second earned credit", () => {
  const f = degree(
    {
      children: [
        { title: "University Survey", options: ["BUSADM 1100"] },
        "TEST 1111",
      ],
    },
    { "BUSADM 1100": { credits: 1 } },
  );
  record(f, "BUSADM 1100", "completed", null, 3);
  f.plan.semesters[0].creditOrigin = "transfer";
  record(f, "BUSADM 1100", "in-progress", "Spring2027", 1);
  const preview = solveReference(f);
  assert.equal(find(preview.degree, "survey").state, "in-progress");
  assert.equal(preview.terms[0].locked, 1);
  assert.equal(preview.priorCredits, 3);
  assert.equal(preview.budget.placed, 0);
  assert.equal(
    preview.matches.find((m) => m.code === "BUSADM 1100")?.courseId,
    "course-2",
  );
  assert.ok(!preview.picks.some((p) => p.code === "BUSADM 1100"));
});

test("CFAES counts both institutional half Surveys or a single eligible Exploration course, never a lone or outside half", () => {
  const pair = {
    title: "CFAES Survey Courses",
    children: [
      { title: "College component", children: ["FAES 1100"] },
      { title: "Department Survey", children: ["ANIMSCI 1100"] },
    ],
  };
  const either = {
    title: "College and Department Survey",
    rules: [rule("anyxof", 1)],
    children: [
      pair,
      {
        title: "University Survey Course",
        rules: [
          rule("xfromcourseset", 1, "courses", {
            wording: "attribute University Survey Course",
          }),
        ],
      },
    ],
  };
  const demo = () => {
    const f = degree(
      { children: [either, "TEST 1101"] },
      { "ANIMSCI 1100": { credits: 0.5 }, "FAES 1100": { credits: 0.5 } },
    );
    Object.assign(f.tree.program, {
      college: "Agriculture",
      code: "ANIMSC-BS",
      degree: "Bachelor of Science",
    });
    return f;
  };
  const f = demo();
  const preview = solveReference(f);
  const row = find(preview.degree, "survey");
  assert.equal(row.state, "suggested");
  assert.deepEqual(new Set(row.codes), new Set(["FAES 1100", "ANIMSCI 1100"]));
  record(f, "FAES 1100", "completed", "Autumn2026", 0.5, {
    title: "College Survey",
  });
  assert.equal(find(checkDegree(f), "survey").state, "partial");
  assert.ok(solveReference(f).picks.some((p) => p.code === "ANIMSCI 1100"));
  record(f, "ANIMSCI 1100", "in-progress", "Spring2027", 0.5);
  assert.equal(find(checkDegree(f), "survey").state, "in-progress");
  f.plan.semesters[1].courses[0].status = "completed";
  // The autumn component precedes this test catalog, so first review its term.
  assert.equal(find(checkDegree(f), "survey").state, "review");
  f.plan.semesters[0].term = "Spring2027";
  assert.equal(find(checkDegree(f), "survey").state, "completed");
  f.plan.semesters[1].creditOrigin = "transfer";
  assert.equal(find(checkDegree(f), "survey").state, "partial");
  const g = demo();
  record(g, "EXP 1100.02", "completed", "Autumn2026", 1);
  const prior = solveReference(g);
  assert.equal(find(prior.degree, "survey").state, "completed");
  assert.ok(!prior.picks.some((p) => p.code.endsWith(" 1100")));
  assert.ok(!prior.gaps.some((g) => g.title.includes("Survey")));
});

test("Engineering Technology missing a BDP degree label still needs major, GE, Survey and Civic", () => {
  const f = degree();
  Object.assign(f.tree.program, {
    degree: null,
    college: "Engineering",
    code: "ENGTECH-BS",
  });
  const p = degreePolicy(f.tree.program, target);
  assert.equal(p.bachelor, true);
  assert.equal(p.newGE, true);
  assert.ok(find(checkDegree(f), "survey"));
  assert.ok(find(checkDegree(f), "CIV"));
  f.tree.program.code = "ANOTHER";
  assert.equal(degreePolicy(f.tree.program, target).bachelor, false);
});

test("a dual-tag theme course stays available to the only compatible pair regardless of ordering", () => {
  const rows = [
    ["A 3100", ["T1", "T3"]],
    ["B 3101", ["T1"]],
    ["C 3102", ["T1"]],
    ["D 3103", ["T3"]],
  ];
  for (const order of [rows, [...rows].reverse()]) {
    const f = degree();
    for (const [code, tags] of order) {
      add(f, code, 3, tags);
      record(f, code, "completed", "Spring2027");
    }
    add(f, "E 3104", 3, ["T3"]);
    const r = solveReference(f);
    assert.deepEqual(find(r.degree, "T1").codes.sort(), ["B 3101", "C 3102"]);
    assert.deepEqual(find(r.degree, "choice").codes.sort(), [
      "A 3100",
      "D 3103",
    ]);
    assert.ok(!r.picks.some((p) => p.code === "E 3104"));
  }
});
test("an unconfirmed free elective cannot displace a required GE suggestion on reopening", () => {
  const f = degree();
  add(f, "ART 3008", 3, ["T1"]);
  record(f, "ART 3008", "planned", "Spring2027", null, {
    studySuggestion: {
      kind: "elective",
      term: "Spring2027",
      observedTerm: "1272",
    },
  });
  assert.deepEqual(find(checkDegree(f), "T1").codes, []);
});

test("named institutional Surveys survive a change of college when their catalog title omits Survey", () => {
  for (const code of [
    "EHE 1100",
    "EHE 1100H",
    "EXP 1100.01H",
    "KNOW 1100",
    "BIOMSCI 1100",
    "DENTHYG 1100",
    "PHR 1100",
    "PUBAFRS 1100",
    "PUBHLTH 1100",
    "SOCWORK 1100",
  ]) {
    const f = degree(
      { title: "University Survey", options: ["BUSADM 1100"] },
      { "BUSADM 1100": { credits: 1 } },
    );
    record(f, code, "completed", "Autumn2026", 1, {
      title: "Introduction to Ohio State",
    });
    const result = solveReference(f);
    assert.equal(find(result.degree, "survey").state, "completed", code);
    assert.equal(
      result.picks.some((p) => p.code === "BUSADM 1100"),
      false,
      code,
    );
    f.plan.semesters[0].creditOrigin = "transfer";
    assert.notEqual(find(checkDegree(f), "survey").state, "completed", code);
  }
  for (const code of [
    "PSYCH 1100",
    "SCHOLAR 1100.11",
    "COMLDR 1100",
    "EXP 1100.01X",
  ]) {
    const f = degree();
    record(f, code, "completed", "Autumn2026", 1);
    assert.notEqual(find(checkDegree(f), "survey").state, "completed", code);
  }
});
