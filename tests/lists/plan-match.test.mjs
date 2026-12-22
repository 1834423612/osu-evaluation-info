import test from "node:test";
import assert from "node:assert/strict";
import {
  materialize,
  readPathway,
} from "../../scripts/planning/pathway-fixture.mjs";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { periodLabel } from "../../src/lib/planning/degree-policy.ts";
import { comparePlan } from "../../src/lib/lists/plan-match.ts";
import { compareSchedules } from "../../src/lib/lists/pathway-comparison.ts";

const fall = "Autumn2026",
  spring = "Spring2027";

function slot(code, options = {}) {
  return {
    code,
    original: code,
    title: code,
    options: [],
    credits: 3,
    transfer: false,
    reserved: false,
    tags: [],
    rules: [],
    observed: "",
    ...options,
  };
}
function term(key, ...items) {
  return {
    key,
    term: periodLabel(key),
    items,
    load: items.reduce((sum, i) => sum + i.credits, 0),
  };
}
function plan(...attempts) {
  return planSchema.parse({
    ...emptyPlan(),
    documents: [
      {
        id: "manual",
        source: "manual",
        auditMode: "planned",
        pdfOrigin: "export",
        catalogTerm: null,
      },
    ],
    semesters: attempts.map(
      ([code, at, options = {}, creditOrigin = "institutional"], i) => {
        const [subject, number] = code.split(" ");
        return {
          documentId: "manual",
          term: at,
          creditOrigin,
          reportedCredits: null,
          courses: [
            {
              id: "c" + i,
              subject,
              number,
              status: "planned",
              evidenceRole: "observation",
              kind: "course",
              page: null,
              credits: null,
              ...options,
            },
          ],
        };
      },
    ),
  });
}

test("moved courses appear once, with actual status and unverified hours kept separate", () => {
  const target = [
    term("1268", slot("CSE 1223"), slot("MATH 1151"), slot("HISTORY 2003")),
    term("1272", slot("CSE 2123")),
  ];
  const mine = plan(
    [
      "CSE 1223",
      fall,
      { credits: 3, catalogPlacement: { term: fall, hours: 3, campus: "COL" } },
    ],
    ["MATH 1151", "Spring 2026", { status: "completed", credits: 5 }],
    ["CSE 2123", spring, { status: "in-progress", credits: 4 }],
    ["ENGLISH 1110", fall],
  );
  mine.schedule.terms = [spring];
  mine.schedule.placements = [{ courseId: "c0", term: spring }];
  const snapshot = structuredClone(mine);
  const report = comparePlan(target, planSchema.parse(mine));
  assert.deepEqual(
    report.courses.map((row) => [row.status, row.records[0]?.term, row.moved]),
    [
      ["planned", spring, true],
      ["completed", "Spring2026", true],
      ["missing", undefined, false],
      ["planned", spring, false],
    ],
  );
  assert.deepEqual(
    report.extras.map((c) => c.code),
    ["ENGLISH 1110"],
  );
  assert.deepEqual(
    report.terms.map((t) => [
      t.term,
      t.hours,
      t.unknown,
      t.plannedCount,
      t.actualCount,
    ]),
    [
      ["Spring2026", 5, 0, 0, 1],
      [fall, 0, 1, 3, 1],
      [spring, 4, 1, 1, 2],
    ],
  );
  assert.deepEqual(snapshot, mine);
});

test("failed or dropped courses, suggestions, and unchecked alternatives never complete a slot", () => {
  const courses = ["CSE 1111", "CSE 2222", "CSE 3333", "CSE 4444", "CSE 5555"];
  const personal = plan(
    [courses[0], fall, { status: "failed" }],
    [courses[1], fall, { userStatus: "withdrawn-w" }],
    [courses[2], fall, { evidenceRole: "option" }],
    [courses[3], fall],
    [courses[4], fall],
  );
  personal.schedule.groups = [
    {
      id: "g",
      term: spring,
      kind: "alternatives",
      courseIds: ["c3", "c4"],
      selectedCourseId: "c4",
    },
  ];
  personal.schedule.terms = [spring];
  const { courses: rows } = comparePlan(
    [term("1268", ...courses.map((c) => slot(c)))],
    planSchema.parse(personal),
  );
  assert.deepEqual(
    rows.map((c) => c.status),
    ["missing", "missing", "missing", "missing", "planned"],
  );
  assert.equal(rows[4].records[0].term, spring);
});

test("pending external credit, reserved work, disputed attempts and undated drafts stay unresolved", () => {
  const targets = [
    term(
      "1268",
      slot("CSE 1111"),
      slot("CSE 2222", { transfer: true }),
      slot("@Studio|3", { reserved: true }),
      slot("CSE 3333"),
      slot("CSE 4444"),
    ),
  ];
  const mine = plan(
    ["CSE 1111", null, { status: "completed", credits: 4 }, "exam"],
    ["CSE 3333", fall, { status: "completed", credits: 4 }],
    ["CSE 3333", fall, { status: "completed", credits: 3 }],
    ["CSE 4444", null],
  );
  const r = comparePlan(targets, mine);
  assert.ok(r.courses.every((c) => c.status === "pending"));
  assert.equal(r.terms.length, 1);
  assert.equal(r.terms[0].hours, 0);
  assert.equal(r.terms[0].reserved, 2);
});

test("exact matches take priority globally, repeats cannot cover two slots from one record", () => {
  const credit = { status: "completed", credits: 3 };
  const recommendation = [
    term(
      "1268",
      slot("CSE 1111", { matches: { equivalents: ["CSE 2222"] } }),
      slot("CSE 2222"),
      slot("ART 1000"),
    ),
    term("1272", slot("ART 1000")),
  ];
  const mine = plan(
    ["CSE 2222", spring, credit],
    ["ART 1000", spring, credit],
    ["ART 1000", spring, credit],
  );
  const rows = comparePlan(recommendation, mine).courses;
  assert.deepEqual(
    rows.map((c) => c.status),
    ["missing", "completed", "missing", "completed"],
  );
  const repeated = plan(
    ["ART 1000", spring, { ...credit, repeated: true }],
    ["ART 1000", fall, { ...credit, repeated: true }],
  );
  assert.deepEqual(
    comparePlan(recommendation, repeated)
      .courses.slice(-2)
      .map((c) => c.records[0].term),
    [fall, spring],
  );
});

test("a combination requires all its members, and a suggested substitution cannot certify an award", () => {
  const required = [
    term(
      "1268",
      slot("MATH 1151", {
        matches: { combinations: [["MATH 1148", "MATH 1149"]] },
      }),
      slot("CSE 1111", { matches: { equivalents: ["CSE 1112"] } }),
      slot("HISTORY 2003", { matches: { planning: [["CIVICLL 2120"]] } }),
    ),
  ];
  const done = { status: "completed", credits: 3 };
  const half = comparePlan(required, plan(["MATH 1148", fall, done]));
  assert.equal(half.courses[0].status, "pending");
  assert.deepEqual(half.courses[0].needed, ["MATH 1149"]);
  const report = comparePlan(
    required,
    plan(
      ["MATH 1148", fall, done],
      ["MATH 1149", spring],
      ["CSE 1112", fall, done],
      ["CIVICLL 2120", fall, done],
    ),
  );
  assert.deepEqual(
    report.courses.map((c) => [c.status, c.via]),
    [
      ["planned", "combination"],
      ["completed", "equivalent"],
      ["pending", "option"],
    ],
  );
  assert.equal(report.courses[0].moved, true);
  assert.equal(report.extras.length, 0);
});

test("a shared equivalence stays unresolved unless separate records cover both requirements", () => {
  const one = slot("CSE 1111", { matches: { equivalents: ["CSE 3333"] } });
  const two = slot("CSE 2222", { matches: { equivalents: ["CSE 3333"] } });
  const done = { status: "completed", credits: 3 };
  const target = [term("1268", one, two)];
  const uncertain = comparePlan(target, plan(["CSE 3333", fall, done]));
  assert.deepEqual(
    uncertain.courses.map((row) => row.status),
    ["pending", "pending"],
  );
  assert.ok(uncertain.courses.every((row) => row.records.length === 0));
  one.matches.equivalents.push("CSE 4444");
  const both = comparePlan(
    target,
    plan(["CSE 3333", fall, done], ["CSE 4444", fall, done]),
  );
  assert.deepEqual(
    both.courses.map((row) => row.records[0].code),
    ["CSE 4444", "CSE 3333"],
  );
});

test("an Animal Sciences Survey needs both halves or a full replacement", () => {
  const data = readPathway("ANIMSC-BS");
  const parts = materialize(data, "standard").flatMap((t) =>
    t.items.filter((item) => item.survey),
  );
  assert.deepEqual(
    parts.map((item) => item.credits),
    [0.5, 0.5],
  );
  parts[0].matches = { survey: ["BUSADM 1100"] };
  const required = [term("1268", ...parts)];
  const done = { status: "completed", credits: 0.5 };
  const half = comparePlan(required, plan(["FAES 1100", fall, done]));
  assert.equal(half.courses.length, 1);
  assert.equal(half.courses[0].status, "pending");
  assert.deepEqual(half.courses[0].needed, ["ANIMSCI 1100"]);
  const full = comparePlan(
    required,
    plan(["BUSADM 1100", spring, { status: "completed", credits: 1 }]),
  );
  assert.equal(full.courses[0].status, "planned");
  assert.equal(full.courses[0].via, "survey");
  assert.equal(full.extras.length, 0);
  const both = comparePlan(
    required,
    plan(["FAES 1100", fall, done], ["ANIMSCI 1100", spring, done]),
  );
  assert.equal(both.courses[0].status, "completed");
  assert.equal(both.courses[0].records.length, 2);
  assert.equal(both.courses[0].moved, true);
  const single = [
    term(
      "1268",
      slot("BUSADM 1100", {
        survey: true,
        matches: {
          survey: ["BUSADM 1100"],
          planning: [["FAES 1100", "ANIMSCI 1100"]],
        },
      }),
    ),
  ];
  const pair = comparePlan(
    single,
    plan(["FAES 1100", fall, done], ["ANIMSCI 1100", spring, done]),
  );
  assert.equal(pair.courses[0].status, "planned");
  assert.equal(pair.courses[0].via, "survey");
  const partial = comparePlan(single, plan(["FAES 1100", fall, done]));
  assert.equal(partial.courses[0].status, "pending");
});

test("the selected Survey fills the planning slot without claiming college recognition", () => {
  const required = [
    term("1268", slot("BUSADM 1100", { matches: { survey: ["ART 1100"] } })),
  ];
  const matched = comparePlan(
    required,
    plan(["ART 1100", fall, { status: "completed", credits: 1 }]),
  );
  assert.equal(matched.courses[0].status, "planned");
  assert.equal(matched.courses[0].via, "survey");
  const mine = plan(["BUSADM 1100", fall], ["ENGR 1100", fall]);
  mine.schedule.groups = [
    {
      id: "survey",
      title: "University Survey",
      kind: "alternatives",
      courseIds: ["c0", "c1"],
      selectedCourseId: "c1",
      term: spring,
    },
  ];
  mine.schedule.terms = [spring];
  const row = comparePlan(required, planSchema.parse(mine)).courses[0];
  assert.equal(row.via, "survey");
  assert.equal(row.records[0].code, "ENGR 1100");
  assert.equal(row.moved, true);
});

test("version comparison keeps both members of one combination, actual swaps, repeated classes and credit changes", () => {
  const combo = { original: "MATH 1151", group: "MATH 1151" };
  const before = [
    term(
      "1268",
      slot("MATH 1148", combo),
      slot("MATH 1149", combo),
      slot("ART 2100"),
      slot("CSE 1111", { original: "CSE 1000" }),
    ),
    term("1272", slot("ART 2100")),
  ];
  const after = [
    term(
      "1268",
      slot("MATH 1149", combo),
      slot("CSE 1111", { original: "CSE 1000", credits: 4 }),
    ),
    term("1272", slot("ART 2100"), slot("MATH 1148", combo)),
  ];
  const result = compareSchedules(before, after);
  assert.deepEqual(
    result.terms.map((t) => t.countDelta),
    [-2, 1],
  );
  assert.deepEqual(
    result.changes.map((c) => [c.from.code, c.to?.code, c.moved]),
    [
      ["MATH 1148", "MATH 1148", true],
      ["ART 2100", undefined, false],
      ["CSE 1111", "CSE 1111", false],
    ],
  );
  assert.equal(result.changes[2].to.credits, 4);
});
