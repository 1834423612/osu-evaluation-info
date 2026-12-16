import test from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  rule,
  record,
  clause,
  course,
} from "./reference-fixtures.mjs";
import { planSchema, serializePlan } from "../../src/lib/planning/model.ts";
import {
  solveReference,
  studyProblems,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { prepareStudy } from "../../src/lib/planning/reference-profile.ts";
function major(children, options = {}) {
  const f = fixture({ children }, options);
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    college: "Arts and Sciences",
    category: "major",
  });
  Object.assign(f.options, {
    limit: 16,
    degree: {
      entry: "1268",
      graduation: "1288",
      education: "legacy",
      admission: "admitted",
    },
  });
  return f;
}
const picked = (f) =>
  solveReference(f)
    .picks.map((p) => p.code)
    .sort();
const all = (n = 2) => rule("anyxof", n, "children", { comparison: "all" });
const floor = (n) => rule("minxunits", n, "credits");
const set = (selector, n = 1, metric = "courses", comparison = "at_least") =>
  rule("xfromcourseset", n, metric, {
    comparison,
    wording: "Take courses matching the following:\n" + selector,
  });
function add(f, ...codes) {
  for (const c of codes)
    f.catalog.offerings.push(...fixture(c).catalog.offerings);
}
test("choose a regular engineering route when a shorter route presupposes another credential", () => {
  for (const extra of [
    "Research Distinction",
    "Approved Minor, Double Major, Dual Degree",
  ]) {
    const f = major([
      {
        title: "Technical Electives",
        rules: [rule("anyxof", 1)],
        children: [
          {
            title:
              extra === "Research Distinction"
                ? "Technical Electives"
                : "Standard Requirements",
            children: ["TEST 3101", "TEST 3150"],
          },
          {
            title: "Requirements if Completing " + extra,
            children: ["TEST 1101"],
          },
        ],
      },
    ]);
    assert.deepEqual(picked(f), ["TEST 3101", "TEST 3150"]);
    assert.equal(f.tree.nodes.length, 7);
  }
});
test("an advanced world language requirement continues the chosen sequence, including an existing language", () => {
  const f = major([
    {
      title:
        "World Language 2000 level or its equivalent with 1103 as prerequisite",
      options: ["HINDI 2104", "FRENCH 2101.01"],
    },
  ]);
  f.options.degree.language = "FRENCH";
  assert.deepEqual(picked(f), ["FRENCH 2101.01"]);
  f.options.degree.language = "HINDI";
  assert.deepEqual(picked(f), ["HINDI 2104"]);
  record(f, "FRENCH 2101.01", "completed", "Autumn2026");
  assert.deepEqual(picked(f), []);
});
test("resolve annotated, selected pools while preserving a positive cap on one subset and fractional ranges", () => {
  const f = major([
    {
      title: "Major Requirements",
      rules: [all(), floor(9)],
      children: [
        "TEST 2000",
        {
          title: "Technical Electives",
          rules: [rule("anyxof", 0, "children", { comparison: "if_needed" })],
          children: [
            {
              title: "Technical Electives",
              review: true,
              rules: [
                set(
                  "Course within one of these ranges: TEST 3000~-TEST 5999~",
                  0,
                  "courses",
                  "only_matches",
                ),
                set("TEST 3660, TEST 3661", 1, "courses", "at_most"),
                rule("notcountcourseset", null, "courses", {
                  comparison: "exclude_in_scope",
                  wording:
                    "Following courses may not count: Courses within one of these ranges: ** 4193~-** 4193~, TEST 5797.01~-TEST 5797.10~\nCourses within this set of courses: TEST 5550",
                }),
              ],
            },
          ],
        },
      ],
    },
  ]);
  add(
    f,
    "TEST 3660",
    "TEST 3661",
    "TEST 5797.05",
    "TEST 5797.11",
    "TEST 5550",
    "TEST 4193.01",
  );
  const p = prepareStudy(f);
  assert.deepEqual(p.projection.tree.nodes.at(-1).options.sort(), [
    "TEST 3660",
    "TEST 3661",
    "TEST 5797.11",
  ]);
  const r = solveReference(f);
  const additional = r.picks.filter((p) => p.conditional);
  assert.equal(additional.length, 2);
  assert.ok(additional.some((p) => p.code === "TEST 5797.11"));
  let seq = 0;
  const plan = planSchema.parse(
    JSON.parse(
      serializePlan(
        applyReferenceSchedule(f, r, () => "draft-" + ++seq, {
          acknowledge: true,
          drafts: true,
        }),
      ),
    ),
  );
  const replay = solveReference({ ...f, plan });
  assert.deepEqual(replay.gaps, []);
  assert.deepEqual(replay.picks, []);
  assert.equal(
    replay.matches.some((m) => additional.some((a) => a.code === m.code)),
    false,
  );
  const drafts = plan.semesters
    .flatMap((s) => s.courses)
    .filter((c) => c.studySuggestion);
  assert.equal(drafts.length, 2);
  for (const c of drafts) {
    assert.equal(c.credits, null);
    assert.equal(
      plan.allocations.some((a) => a.courseId === c.id),
      false,
    );
    assert.equal(c.studySuggestion.intent.path, additional[0].path);
  }
  for (const wrong of [
    { versionId: 999 },
    { edition: "20010101-r01" },
    { programId: 123 },
    { path: "0.000001.000001" },
  ]) {
    const invalid = structuredClone(plan);
    for (const c of invalid.semesters.flatMap((s) => s.courses))
      if (c.studySuggestion) Object.assign(c.studySuggestion.intent, wrong);
    const next = solveReference({ ...f, plan: planSchema.parse(invalid) });
    assert.ok(next.gaps.length || next.picks.length);
  }
  assert.equal(r.gaps.length, 0);
});
test("a hidden or unknown selector cannot silently open a broad catalog pool", () => {
  const f = major([
    {
      title: "Electives",
      rules: [
        set(
          "TEST 3201, TEST 3202 (hidden from the student unless taken)\nCourse that match one of these patterns: TEST 3150~",
        ),
      ],
    },
  ]);
  add(f, "TEST 3150.02", "TEST 3201", "TEST 3202");
  assert.deepEqual(picked(f), ["TEST 3150.02"]);
  f.tree.nodes[1].rules.push(
    rule("notcountcourseset", null, "courses", {
      comparison: "exclude_in_scope",
      wording: "Following courses may not count: special permission",
    }),
  );
  assert.deepEqual(picked(f), []);
});
test("a cap on credit in a department pool does not imply 0 when a single course fits", () => {
  const f = major([
    {
      title: "Technical Electives",
      rules: [
        set("TEST 3001, TEST 3002"),
        set("TEST 3001, TEST 3002", 3, "credits", "at_most"),
      ],
    },
  ]);
  add(f, "TEST 3001");
  assert.deepEqual(picked(f), ["TEST 3001"]);
});

test("swap within approved lists for a joint 3000-level floor and a 2000-level ceiling, respecting pinned records", () => {
  const choices = [
    ["TEST 2110", "TEST 3110"],
    ["TEST 2210", "TEST 3210"],
    ["TEST 2310", "TEST 3310"],
  ];
  const f = major([
    {
      title: "Major",
      rules: [
        all(4),
        floor(9),
        set(
          "Course within one of these ranges: ** 3000~-** 5999~",
          6,
          "credits",
        ),
        set(
          "Course within one of these ranges: ** 2000~-** 2999~",
          3,
          "credits",
          "at_most",
        ),
      ],
      children: [
        ...choices.map((options) => ({ options })),
        {
          title: "Upper-division check",
          check: true,
          rules: [
            rule("checkfromreference", null, "courses", {
              comparison: "recheck",
              wording:
                "All of the courses counting toward the parent requirement will be considered for this requirement.",
            }),
            set(
              "Course within one of these ranges: TEST 3000~-TEST 5999~",
              0,
              "courses",
              "only_matches",
            ),
            floor(6),
          ],
        },
      ],
    },
  ]);
  record(f, "TEST 2110", "completed", "Autumn2026");
  const r = solveReference(f);
  assert.deepEqual(r.picks.map((p) => p.code).sort(), [
    "TEST 3210",
    "TEST 3310",
  ]);
  assert.deepEqual(r.gaps, []);
  assert.equal(r.matched[0].code, "TEST 2110");
  const snapshot = JSON.stringify(f.tree);
  record(f, "TEST 2210", "registered", "Spring2027", 3, {
    status: "planned",
    userStatus: "registered",
  });
  // No upper-level alternative for either recorded seat is available.
  f.catalog.offerings = f.catalog.offerings.filter(
    (c) => !["TEST 3110", "TEST 3210"].includes(c.code),
  );
  const short = solveReference(f);
  assert.equal(JSON.stringify(f.tree), snapshot);
  assert.ok(
    short.gaps.some(
      (g) => g.distribution?.actual === 3 && g.distribution?.target === 6,
    ),
  );
  assert.ok(
    short.gaps.some(
      (g) =>
        g.distribution?.comparison === "at_most" && g.distribution.actual === 6,
    ),
  );
});
test("a recheck can only draw from the selected scope, excluding GE and filler seats even in the same department", () => {
  const f = major([
    "BIOL 3440",
    {
      title: "Major",
      children: [
        "BIOL 2111",
        "TEST 3200",
        {
          title: "Department courses",
          check: true,
          rules: [
            rule("checkfromreference", null, "courses", {
              comparison: "recheck",
              wording:
                "All of the courses counting toward the parent requirement will be considered for this requirement.",
            }),
            rule("xfromdepts", 0, "courses", {
              comparison: "only_matches",
              wording:
                "Count courses only from the following subject codes: BIOL.",
            }),
            floor(6),
          ],
        },
      ],
    },
  ]);
  assert.deepEqual(
    solveReference(f).gaps.map((g) => [g.title, g.distribution?.actual]),
    [["Department courses", 3]],
  );
});
test("an aggregate major counter with explicitly unlimited sharing is not a second copy of the degree", () => {
  const f = major([
    {
      title: "Major",
      rules: [all(3), floor(6)],
      children: [
        {
          title: "Total Major Hours Required: 6",
          rules: [
            set(
              "Course within one of these ranges: TEST 2000~-TEST 5999~",
              6,
              "credits",
            ),
            rule("dc", null, "courses", {
              comparison: "unlimited_in_scope",
              wording:
                "Courses may double count without any limit with other requirements",
            }),
          ],
        },
        "TEST 3110",
        "TEST 3300",
      ],
    },
  ]);
  add(f, "TEST 2200", "TEST 2300");
  assert.deepEqual(picked(f), ["TEST 3110", "TEST 3300"]);
});
test("a narrow route beam cannot drop one seat from an overlapping pool when a disjoint replacement exists", () => {
  const pool = Array.from({ length: 17 }, (_, i) => "TEST " + (3000 + i));
  const f = major([
    {
      options: pool.slice(0, 12),
      rules: [rule("xfromcourseset", 12, "courses")],
    },
    { options: pool, rules: [rule("xfromcourseset", 2, "courses")] },
  ]);
  const { choices } = studyProblems(f);
  assert.ok(choices.length > 0);
  assert.ok(
    choices.some(
      (c) =>
        c.route.needs.length === 14 &&
        new Set(c.route.needs.map((n) => n.code)).size === 14 &&
        !c.route.gaps.length,
    ),
  );
});
test("an exclusion from a required core is detected in either direction and repaired before placement", () => {
  const choices = Array.from({ length: 16 }, (_, i) => "TEST " + (4000 + i));
  for (const reverse of [true, false]) {
    const core = "TEST 3888",
      excluded = choices.slice(0, -1);
    const ban = (mentions) =>
      clause(course(mentions[0]), "exclusion", {
        text: "Not open to students with credit for " + mentions.join(", "),
        mentions,
      });
    const opts = reverse
      ? { [core]: { rules: [ban(excluded)] } }
      : Object.fromEntries(excluded.map((c) => [c, { rules: [ban([core])] }]));
    const f = major([core, { options: choices }], opts);
    assert.deepEqual(picked(f), [core, "TEST 4015"]);
  }
});
test("do not fabricate feasibility when the optimizer cannot place the high-level hours, or satisfy a residency tag without evidence", () => {
  const f = major([
    {
      title: "Major",
      rules: [
        all(2),
        set(
          "Course within one of these ranges: ** 3000~-** 5999~",
          6,
          "credits",
        ),
        set(
          "Course with one of these enrollment tags: residency_credit",
          6,
          "credits",
        ),
      ],
      children: ["TEST 3000", "TEST 3100"],
    },
  ]);
  f.options.count = 1;
  f.options.limit = 3;
  const r = solveReference(f);
  assert.equal(r.picks.length, 1);
  const gaps = r.gaps.filter((g) => g.distribution);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].distribution.actual, 3);
  assert.ok(r.checks.some((g) => g.title === "Major"));
});

test("a shared subset with its own floor is a constraint, not a veto on the whole positive list", () => {
  const f = major([
    {
      title: "Major electives",
      rules: [
        set(
          "Course within one of these ranges: TEST 2000~-TEST 5999~",
          9,
          "credits",
        ),
        set(
          "Course within one of these ranges: TEST 4000-TEST 5999",
          3,
          "credits",
        ),
      ],
    },
  ]);
  add(f, "TEST 2110", "TEST 2120", "TEST 2125", "TEST 4010", "TEST 6060");
  const r = solveReference(f);
  assert.equal(r.picks.length, 3);
  assert.ok(r.picks.some((p) => p.code === "TEST 4010"));
  assert.equal(r.gaps.length, 0);
});
test("do not assume two unrelated positive lists are one broad requirement", () => {
  const f = major([
    {
      title: "Major electives",
      rules: [set("TEST 2100, TEST 2200"), set("TEST 3100, TEST 3200")],
    },
  ]);
  add(f, "TEST 2100", "TEST 3100");
  assert.deepEqual(picked(f), []);
});
test("a generic credit token cannot remove named concrete courses or add transfer placeholders", () => {
  const f = major([
    {
      title: "Social Work Electives",
      rules: [
        set(
          "Course within one of these ranges: SOCWORK 2000~-SOCWORK 5999~\nCourse that match one of these patterns: SOCWORK S~, SOCWORK T~",
        ),
      ],
    },
  ]);
  add(f, "SOCWORK 2100", "SOCWORK T");
  assert.deepEqual(picked(f), ["SOCWORK 2100"]);
});
test("a single GE attribute mapped to the exact published term is provisional, without losing old-number exclusions", () => {
  const f = major([
    {
      title: "General Education Foundation",
      rules: [
        set(
          "Course with an attribute General Education - New - GEN Foundation: Writing and Information Literacy \nCourse that match one of these patterns: ENGLISH 1110~ (Taken before summer 2021) (hidden from the student unless taken)",
        ),
      ],
    },
  ]);
  add(f, "ENGLISH 1110.01", "TEST 2120");
  for (const r of f.catalog.offerings)
    r.tags = r.code.startsWith("ENGLISH") ? ["F1"] : ["F2"];
  f.options.degree.education = "new";
  const proposed = solveReference(f);
  assert.ok(
    proposed.picks.some(
      (p) =>
        p.path.startsWith("0.") &&
        p.code === "ENGLISH 1110.01" &&
        p.conditional,
    ),
  );
  assert.equal(
    proposed.picks.filter((p) => p.code === "ENGLISH 1110.01").length,
    1,
  );
});
test("Junior or senior standing has a 60-credit floor; an alternative permission path stays review-only", () => {
  const text = "Prereq: Jr or Sr standing, and enrollment in degree major.";
  const statement = clause(
    { op: "all", args: [{ op: "standing" }, { op: "program_condition" }] },
    "prerequisite",
    { text },
  );
  const f = major(["TEST 3100"], { "TEST 3100": { rules: [statement] } });
  assert.equal(picked(f).length, 0);
  f.options.priorCredits = 60;
  assert.equal(solveReference(f).picks[0].minimumPrior, 60);
  f.options.priorCredits = 0;
  statement.text = text.slice(0, -1) + ", or permission of instructor.";
  assert.deepEqual(picked(f), ["TEST 3100"]);
});
test("honor an explicit F8 sequence before an advanced language course unless a student chose proficiency", () => {
  const f = major(
    [
      {
        title: "World Language at 2000 level with 1103 as prerequisite",
        options: ["FRENCH 2101.01"],
      },
    ],
    {
      "FRENCH 2101.01": {
        rules: [
          clause(null, "prerequisite", {
            text: "Prereq: 1103.01 or permission of instructor.",
            mentions: ["FRENCH 1103.01"],
            parse: "mentions_only",
          }),
        ],
      },
    },
  );
  f.options.degree.language = "FRENCH";
  f.options.degree.education = "new";
  add(f, "FRENCH 1101.01", "FRENCH 1102.01", "FRENCH 1103.01");
  for (const r of f.catalog.offerings)
    if (r.code.includes(" 110")) r.tags = ["F8"];
  const r = solveReference(f);
  assert.equal(r.picks.length, 4);
  assert.deepEqual(
    r.picks.map((p) => p.code),
    ["FRENCH 1101.01", "FRENCH 1102.01", "FRENCH 1103.01", "FRENCH 2101.01"],
  );
  assert.ok(r.picks.at(-1).prerequisites.includes("FRENCH 1103.01"));
  f.options.degree.language = "proficiency";
  assert.deepEqual(picked(f), ["FRENCH 2101.01"]);
});

test("an audit with an explicit range and named exceptions retains both without counting a senior capstone twice", () => {
  const f = major([
    {
      title: "Senior Capstone Design",
      children: [
        { title: "TEST 5911", options: ["TEST 5911"] },
        { title: "TEST 5914", options: ["TEST 5914"] },
      ],
      rules: [rule("anyxof", 1)],
    },
    {
      title: "Technical Electives",
      options: ["OTHER 4100"],
      rules: [
        set(
          "OTHER 4100\nCourse within one of these ranges: TEST 3000~-TEST 5999~",
          6,
          "credits",
        ),
      ],
    },
  ]);
  add(f, "TEST 4530", "TEST 4330");
  const r = solveReference(f);
  assert.equal(r.picks.filter((p) => p.code.startsWith("TEST 59")).length, 1);
  assert.equal(r.picks.length, 3);
  assert.equal(r.gaps.length, 0);
  assert.equal(
    r.picks.filter((p) => p.code.startsWith("TEST 4") && p.conditional).length,
    r.picks.filter((p) => p.code.startsWith("TEST 4")).length,
  );
});
test("a named elective maximum is respected even when the parent needs more than that maximum", () => {
  const f = major([
    {
      title: "Technical work",
      children: [
        {
          title: "In department",
          rules: [set("TEST 3110, TEST 3210, TEST 3310", 3, "credits")],
        },
        {
          title: "Outside - Take at Most 3 Hours",
          rules: [rule("anyxof", 0, "children", { comparison: "if_needed" })],
          children: [
            {
              title: "Technical Electives",
              rules: [
                set(
                  "AWAY 3100, AWAY 3200, AWAY 3300",
                  0,
                  "credits",
                  "only_matches",
                ),
              ],
            },
          ],
        },
      ],
      rules: [all(2), floor(9)],
    },
  ]);
  add(
    f,
    "TEST 3110",
    "TEST 3210",
    "TEST 3310",
    "AWAY 3100",
    "AWAY 3200",
    "AWAY 3300",
  );
  const r = solveReference(f);
  assert.ok(r.picks.filter((p) => p.code.startsWith("AWAY")).length <= 1);
  assert.equal(r.picks.length, 3);
  assert.equal(r.gaps.length, 0);
});
test("a stricter credit requirement on one child can use another option of the same group", () => {
  const f = major([
    {
      title: "Control",
      rules: [all(1), floor(6)],
      children: [
        {
          title: "Take at least one",
          rules: [rule("anyxof", 1), floor(3)],
          children: ["EEE 3511", "EEE 5541", "EEE 5500"],
        },
      ],
    },
  ]);
  const r = solveReference(f);
  assert.equal(r.gaps.length, 0);
  assert.equal(r.picks.length, 2);
  f.tree.nodes[2].rules[0].comparison = "exactly";
  const q = solveReference(f);
  assert.equal(q.picks.length, 1);
  assert.ok(q.gaps.some((g) => g.title === "Control"));
});
test("a department floor favors its own electives, avoiding restricted outside courses", () => {
  const f = major(
    [
      {
        title: "Technical work",
        children: [
          "MECHENG 4100",
          { title: "Elective", options: ["TEST 4000", "MECHENG 4210"] },
          {
            title: "Additional",
            rules: [rule("anyxof", 0, "children", { comparison: "if_needed" })],
            children: [
              {
                title: "Additional course",
                options: ["ISE 2400", "MECHENG 4060", "MECHENG 4567"],
              },
            ],
          },
        ],
        rules: [
          all(3),
          floor(9),
          rule("xfromdepts", 6, "credits", {
            wording:
              "Take at least 6.0 units from the following subject codes: MECHENG, AEROENG.",
          }),
        ],
      },
    ],
    {
      "ISE 2400": {
        rules: [
          clause({ op: "program_condition" }, "prerequisite", {
            text: "Prereq: enrollment in Industrial and Systems Engineering major.",
          }),
        ],
      },
    },
  );
  Object.assign(f.tree.program, {
    college: "Engineering",
    title: "Mechanical Engineering - BSME - MECHENG-BS",
  });
  const r = solveReference(f);
  assert.ok(!r.picks.find((p) => p.code === "ISE 2400"));
  assert.ok(r.picks.filter((p) => p.code.startsWith("MECHENG ")).length >= 2);
  assert.equal(r.gaps.length, 0);
});
test("a broad elective pool never needs a duplicate core identity even if the core has a larger load", () => {
  const codes = Array.from({ length: 19 }, (_, i) => "TEST " + (3000 + i));
  const f = major(
    [
      codes[0],
      codes[1],
      {
        title: "Additional electives",
        options: codes,
        rules: [rule("xfromcourseset", 10, "credits")],
      },
    ],
    { [codes[0]]: { credits: 4 } },
  );
  const r = solveReference(f);
  const extra = r.picks.filter((p) => p.path.endsWith("003"));
  assert.ok(extra.reduce((s, v) => s + v.credits, 0) >= 10);
  assert.equal(r.gaps.length, 0);
});

test("a reachable four-credit elective that uses an existing prerequisite dominates one requiring more courses", () => {
  const electives = Array.from({ length: 16 }, (_, i) => "TEST " + (4100 + i));
  const f = major(
    [
      "TEST 1100",
      { title: "Technical Elective Lab Check", options: electives },
    ],
    Object.fromEntries(
      electives.map((code, i) => [
        code,
        {
          credits: 4,
          rules: [clause(course(i === 15 ? "TEST 1100" : "TEST 2500"))],
        },
      ]),
    ),
  );
  add(f, "TEST 2500");
  assert.deepEqual(picked(f), ["TEST 1100", "TEST 4115"]);
});
test("avoid a second project from a mutually alternative group without banning explicit course requirements", () => {
  const f = major(
    [
      {
        title: "Project",
        rules: [rule("anyxof", 1)],
        children: ["TEST 3901", "TEST 3902"],
      },
      {
        title: "Technical electives",
        options: ["TEST 3901", "TEST 3902", "TEST 4400"],
      },
    ],
    {
      "TEST 3901": { title: "Project: Selected Project A" },
      "TEST 3902": { title: "Project: Selected Project B" },
    },
  );
  const p = picked(f);
  assert.ok(p.includes("TEST 4400"));
  assert.equal(p.length, 2);
});
test("reuse a clean prerequisite in a broad science pool rather than adding a new course solely to take its successor", () => {
  const f = major(
    [
      {
        title: "Science electives",
        options: ["BIOLOGY 1113.01", "CHEM 1210", "PHYSICS 1251"],
        rules: [rule("xfromcourseset", 8, "credits")],
      },
    ],
    {
      "BIOLOGY 1113.01": { credits: 4, rules: [clause(course("CHEM 1210"))] },
      "CHEM 1210": { credits: 5 },
      "PHYSICS 1251": { credits: 5 },
    },
  );
  const ps = solveReference(f);
  assert.equal(ps.picks.length, 2);
  assert.ok(!ps.picks.some((p) => p.path.startsWith("degree/prepare/")));
});

test("an optional approved pool can fill a positive total without forcing permission-only, higher-unit alternatives", () => {
  const f = major(
    [
      {
        title: "Technical hours",
        rules: [all(), floor(8)],
        children: [
          {
            title: "Choose exactly one",
            rules: [set("TEST 2310, TEST 2999", 1, "courses", "exactly")],
            options: ["TEST 2310", "TEST 2999"],
          },
          "TEST 2400",
          {
            title: "Additional technical electives",
            rules: [rule("anyxof", 0, "children", { comparison: "if_needed" })],
            children: [
              {
                title: "Technical electives",
                options: ["TEST 3400"],
                rules: [set("TEST 3400", 0, "courses", "only_matches")],
              },
            ],
          },
        ],
      },
    ],
    {
      "TEST 2999": {
        credits: 5,
        title: "Thesis Research",
        rules: [
          clause({ op: "permission" }, "prerequisite", {
            text: "Prereq: Permission of instructor.",
          }),
        ],
      },
    },
  );
  const r = solveReference(f);
  assert.deepEqual(r.picks.map((p) => p.code).sort(), [
    "TEST 2310",
    "TEST 2400",
    "TEST 3400",
  ]);
  assert.deepEqual(r.gaps, []);
  assert.ok(r.picks.find((p) => p.code === "TEST 3400").conditional);
  f.catalog.offerings = f.catalog.offerings.filter(
    (o) => o.code !== "TEST 3400",
  );
  assert.deepEqual(picked(f), ["TEST 2400", "TEST 2999"]);
});
test("the abbreviation of the home department is considered before a different major or consent", () => {
  const f = major(
    [
      {
        options: ["CHEM 2620", "CBE 4764"],
        rules: [set("CHEM 2620, CBE 4764", 1)],
      },
    ],
    {
      "CHEM 2620": {
        title: "Organic Chemistry for Majors II",
        rules: [
          clause({ op: "program_condition" }, "prerequisite", {
            text: "Prereq: Chemistry or Biochemistry major, or permission of Department.",
          }),
        ],
      },
      "CBE 4764": {
        title: "Process Design",
        rules: [
          clause({ op: "program_condition" }, "prerequisite", {
            text: "Prereq: enrollment in CBE or EngPhysics major.",
          }),
        ],
      },
    },
  );
  Object.assign(f.tree.program, {
    code: "CHEMENG-BS",
    title: "Chemical Engineering",
    college: "Engineering",
  });
  assert.deepEqual(picked(f), ["CBE 4764"]);
});

test("a permission fallback does not win just by saving an elective under a credit floor", () => {
  const pool = Array.from({ length: 19 }, (_, i) => "PROG " + (4100 + i));
  const f = major(
    [
      {
        title: "Technical hours",
        rules: [all(3), floor(10)],
        children: [
          {
            title: "Choose one",
            rules: [set("TEST 2310, TEST 3399", 1, "courses", "exactly")],
            options: ["TEST 2310", "TEST 3399"],
          },
          { options: pool, rules: [set(pool.join(", "), 1)] },
          "TEST 2400",
          {
            title: "Other approved",
            rules: [rule("anyxof", 0, "children", { comparison: "if_needed" })],
            children: [
              {
                title: "Approved electives",
                options: ["TEST 3400"],
                rules: [set("TEST 3400", 0, "courses", "only_matches")],
              },
            ],
          },
        ],
      },
    ],
    {
      "TEST 3399": {
        credits: 4,
        rules: [
          clause(
            { op: "any", args: [course("TEST 3398"), { op: "permission" }] },
            "prerequisite",
            { text: "Prereq: 3398 or permission of instructor." },
          ),
        ],
      },
    },
  );
  const r = solveReference(f);
  assert.deepEqual(r.gaps, []);
  assert.ok(r.picks.some((p) => p.code === "TEST 2310"));
  assert.ok(r.picks.some((p) => p.code === "TEST 3400"));
  assert.ok(!r.picks.some((p) => p.code === "TEST 3399"));
  record(f, "TEST 3398", "completed", "Autumn2026");
  const qualified = solveReference(f);
  assert.deepEqual(qualified.gaps, []);
  assert.ok(qualified.picks.some((p) => p.code === "TEST 3399"));
});

test("an eligible saved literacy credit still counts in the supplemental check without a second allocation", () => {
  const f = major([
    {
      title: "Embedded Literacy - Technology Requirement",
      check: true,
      rules: [set("TEST 3201, TEST 3202")],
    },
    "TEST 2310",
  ]);
  add(f, "TEST 3201", "TEST 3202");
  const first = solveReference(f);
  assert.equal(first.gaps.length, 0);
  assert.equal(first.picks.length, 2);
  let seq = 0;
  const plan = planSchema.parse(
    JSON.parse(
      serializePlan(
        applyReferenceSchedule(f, first, () => "draft-" + ++seq, {
          acknowledge: true,
          drafts: true,
        }),
      ),
    ),
  );
  const check = solveReference({ ...f, plan });
  assert.deepEqual(check.gaps, []);
  assert.deepEqual(check.picks, []);
  assert.equal(plan.allocations.length, 1);
});
