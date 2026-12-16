import test from "node:test";
import assert from "node:assert/strict";
import { fixture, rule, record } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
const choice = (num, all = false) =>
  rule("anyxof", num, "children", { comparison: all ? "all" : "at_least" });
const conditional = (text, comparison = "allow_only") =>
  rule("programdependentanyxof", null, "children_in_context", {
    family: "other_programs",
    comparison,
    wording: text,
  });
const only = "only the following subrequirements can be used: ";
function example(children) {
  const f = fixture({ children });
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    college: "Arts and Sciences",
    category: "major",
  });
  f.options.degree = {
    entry: "1268",
    graduation: "1288",
    education: "legacy",
    admission: "admitted",
  };
  return f;
}
test("an otherwise clear Honors split can be previewed without discarding checks or granting credit", () => {
  const f = example([
    {
      title: "Major Requirements",
      review: true,
      rules: [
        choice(2, true),
        conditional(
          "For students without Honors-ASCtagany of the following subrequirements can be used except Honors Courses Completed",
          "except",
        ),
      ],
      children: [
        { title: "Major Core", review: true, children: ["TEST 2100"] },
        { title: "Honors Courses Completed", options: ["TEST 2200"] },
      ],
    },
  ]);
  const tree = JSON.stringify(f.tree);
  const normal = solveReference(f);
  assert.deepEqual(
    normal.picks.map((p) => p.code),
    ["TEST 2100"],
  );
  assert.ok(normal.picks[0].conditional);
  assert.ok(
    normal.checks.some(
      (c) => c.title === "Major Requirements" && c.kind === "condition",
    ),
  );
  assert.equal(JSON.stringify(f.tree), tree);
  assert.throws(
    () => applyReferenceSchedule(f, normal, () => "new", { acknowledge: true }),
    /no_exact_placements/,
  );
  f.options.honors = true;
  assert.equal(solveReference(f).picks.length, 2);
  delete f.options.degree;
  assert.deepEqual(solveReference(f).picks, []);
});
test("select one track across its prerequisites, core and electives and preserve generic checks", () => {
  const tracks = ["A - Synthetic", "B - Synthetic"];
  const f = example([
    {
      title: "Prerequisites",
      review: true,
      rules: [
        choice(2, true),
        ...tracks.map((t, i) =>
          conditional(
            "For plans with Synthetic - BS - TEST-BS program " +
              t +
              " concentrations, " +
              only +
              (i ? "B" : "A") +
              " preparation",
          ),
        ),
      ],
      children: tracks.map((t, i) => ({
        title: (i ? "B" : "A") + " preparation",
        review: true,
        children: [i ? "TEST 2122" : "TEST 2121"],
      })),
    },
    {
      title: "Specialization",
      concentration: true,
      rules: [choice(1)],
      children: tracks.map((t, i) => ({
        title: t,
        options: [i ? "TEST 3122" : "TEST 3121"],
      })),
    },
  ]);
  f.options.degree.tracks = { 0.000002: "0.000002.000002" };
  assert.deepEqual(
    solveReference(f)
      .picks.map((p) => p.code)
      .sort(),
    ["TEST 2122", "TEST 3122"],
  );
  f.options.degree.tracks = { 0.000002: "0.000002.000003" };
  assert.throws(() => solveReference(f), /invalid_track/);
});
test("a track may not erase a linked choice, unresolved wording stays visible, and manual leaves are not selectable", () => {
  const f = example([
    {
      title: "Unknown",
      review: true,
      rules: [
        choice(1),
        conditional("For selected plans, " + only + "Invisible"),
      ],
      children: ["TEST 1234"],
    },
    {
      title: "Advisor",
      rules: [rule("staticonly", 1, "courses", { manual: true })],
      options: ["TEST 4400"],
    },
  ]);
  const res = solveReference(f);
  assert.equal(res.picks.length, 0);
  assert.deepEqual(
    res.gaps.map((g) => g.title),
    ["Unknown", "Advisor"],
  );
});
test("initial survey attribute is matched to the college. An existing Exploration survey supersedes it", () => {
  const f = example([
    {
      title: "College Survey",
      rules: [
        rule("xfromcourseset", 1, "courses", {
          wording:
            "Course with an attribute University Survey Course - University Survey Course",
        }),
      ],
    },
    "TEST 1123",
  ]);
  for (const code of ["ARTSSCI 1100.01", "BUSADM 1100"])
    f.catalog.offerings.push({
      ...f.catalog.offerings[0],
      courseId: code,
      code,
      credits: 1,
      min: 1,
      max: 1,
      title: "College Survey",
    });
  const r = solveReference(f);
  assert.equal(
    r.degree.find((d) => d.key === "survey")?.codes[0],
    "ARTSSCI 1100.01",
  );
  assert.ok(!r.picks.some((p) => p.code === "BUSADM 1100"));
  record(f, "EXP 1100.01", "completed", "Autumn2026", 1);
  const s = solveReference(f);
  assert.equal(s.picks.length, 1);
  assert.ok(!s.gaps.some((g) => g.title === "College Survey"));
  assert.equal(s.degree.find((d) => d.key === "survey").state, "completed");
});
test("a mixed restriction cannot expand a whole subject. A literal range honors exclusions and its unit floor", () => {
  const f = example([
    {
      title: "Advanced elective",
      rules: [
        rule("xfromcourseset", 3, "credits", {
          wording:
            "Take at least 3.0 units that match the following:\nCourse within one of these ranges: TEST 5000~-TEST 5999~",
        }),
      ],
      excluded: ["TEST 5010"],
    },
    {
      title: "Other",
      rules: [
        rule("xfromcourseset", 1, "courses", {
          wording:
            "Course within one of these ranges: TEST 3000~-TEST 3999~\nCourse with one of these enrollment tags: approval",
        }),
      ],
    },
  ]);
  for (const code of [
    "TEST 5010",
    "TEST 5030",
    "TEST 3000",
    "TEST 6010",
    "OTHER 5050",
  ]) {
    const sub = fixture(code);
    f.catalog.offerings.push(...sub.catalog.offerings);
  }
  const result = solveReference(f);
  assert.deepEqual(
    result.picks.map((p) => p.code),
    ["TEST 5030"],
  );
  assert.equal(result.picks[0].conditional, true);
  assert.equal(result.gaps[0]?.title, "Other");
});

test("explicit cross-requirement sharing may reuse one course but may not multiply its hours", () => {
  const share = rule("dc", null, "courses", {
    family: "sharing",
    comparison: "unlimited_in_scope",
    wording:
      "Courses may double count without any limit with other requirements",
  });
  const f = example([
    {
      title: "College",
      rules: [share, choice(1, true)],
      children: ["MATH 1151"],
    },
    { title: "Major", options: ["MATH 1151", "MATH 1156"] },
  ]);
  const before = structuredClone(f);
  const r = solveReference(f);
  assert.deepEqual(
    r.picks.map((p) => p.code),
    ["MATH 1151"],
  );
  assert.equal(
    r.terms.reduce((a, t) => a + t.load, 0),
    3,
  );
  assert.ok(r.checks.some((c) => c.detail === "MATH 1151"));
  let seq = 0;
  const plan = applyReferenceSchedule(f, r, () => `share-${++seq}`, {
    acknowledge: true,
  });
  const check = solveReference({ ...f, plan });
  assert.deepEqual(check.picks, []);
  assert.equal(check.gaps.length, 0);
  assert.equal(
    check.terms.reduce((a, t) => a + t.load, 0),
    3,
  );
  assert.ok(check.checks.some((c) => c.detail === "MATH 1151"));
  f.tree.nodes[0].rules.push(rule("minxunits", 6, "credits"));
  const other = solveReference(f);
  assert.ok(other.picks.length === 2 || other.gaps.length);
  const higher = solveReference({ ...f, plan });
  assert.ok(
    higher.picks.some((p) => p.code === "MATH 1156") || higher.gaps.length,
  );
  before.tree.nodes[1].rules.shift();
  assert.equal(solveReference(before).picks.length, 2);
});
test("a participation tag is not an open range. Positive lists with multiple ranges and upper caps remain provisional", () => {
  const f = example([
    {
      title: "Options",
      rules: [
        rule("xfromcourseset", 3, "credits", {
          wording:
            "Take at least 3.0 units that match the following:\nPSYCH 5501 \nCourse within one of these ranges: TEST 3000~-TEST 3999~, OTHER 3000~-OTHER 3999~",
        }),
        rule("xfromcourseset", 1, "credits", {
          comparison: "at_most",
          wording:
            "Take at most 1.0 units that match the following:\nOTHER 3141",
        }),
      ],
    },
  ]);
  for (const code of ["OTHER 3141", "TEST 3420"])
    f.catalog.offerings.push(...fixture(code).catalog.offerings);
  const r = solveReference(f);
  assert.deepEqual(
    r.picks.map((p) => p.code),
    ["TEST 3420"],
  );
  assert.ok(r.picks[0].conditional);
});

test("a single track with an unmet credit floor keeps its viable requirements in the preview", () => {
  const f = example([
    {
      title: "Track",
      concentration: true,
      rules: [choice(1), rule("minxunits", 30, "credits")],
      children: [
        {
          title: "General - Synthetic",
          children: [
            "TEST 1111",
            "TEST 1112",
            {
              title: "Advisor project",
              rules: [rule("staticonly", 1, "courses", { manual: true })],
            },
          ],
        },
      ],
    },
  ]);
  const r = solveReference(f);
  assert.deepEqual(r.picks.map((p) => p.code).sort(), [
    "TEST 1111",
    "TEST 1112",
  ]);
  assert.ok(r.gaps.some((g) => g.title === "Advisor project"));
  assert.ok(r.gaps.some((g) => g.title === "Track"));
});

test("read only the positive list and ignore a hidden historical number; never add a participation tag", () => {
  const f = example([
    {
      title: "Open electives",
      rules: [
        rule("xfromcourseset", 3, "credits", {
          wording:
            "Take at least 3.0 units that match the following:\nTEST 3120, TEST 3340 \nTEST 2110 (hidden from the student unless taken)",
        }),
      ],
    },
  ]);
  for (const code of ["TEST 2110", "TEST 3340"])
    f.catalog.offerings.push(...fixture(code).catalog.offerings);
  const picks = solveReference(f).picks;
  assert.deepEqual(
    picks.map((p) => p.code),
    ["TEST 3340"],
  );
  assert.ok(picks[0].conditional);
});
test("prefers the standard option when the alternate requires a minor the student did not declare", () => {
  const f = example([
    {
      title: "Specialization",
      rules: [choice(1)],
      children: [
        {
          title: "With Minor, Double Major, or Dual Degree",
          children: [
            {
              title: "Complete Any Undergraduate Minor",
              rules: [rule("program", 1, "courses", { manual: true })],
            },
          ],
        },
        {
          title:
            "Standard Requirement (Without Completing a Minor, Double Major, or Dual Degree)",
          children: ["TEST 2665", "TEST 3778"],
        },
      ],
    },
  ]);
  const picks = solveReference(f).picks;
  assert.deepEqual(picks.map((p) => p.code).sort(), ["TEST 2665", "TEST 3778"]);
});

test("a named additional check is a non-consuming suggestion and cannot occupy two seats or become proof", () => {
  const f = example([
    "TEST 3451",
    {
      title: "Major Prerequisite",
      check: true,
      rules: [
        rule("xfromcourseset", 1, "courses", {
          wording:
            "Take at least 1.0 course that matches the following:\nTEST 1100, TEST 1101",
        }),
      ],
    },
  ]);
  f.catalog.offerings.push(...fixture("TEST 1100").catalog.offerings);
  const r = solveReference(f);
  assert.equal(r.picks.length, 2);
  assert.ok(r.picks.find((c) => c.code === "TEST 1100").conditional);
  assert.ok(r.checks.some((i) => i.title === "Major Prerequisite"));
  record(f, "TEST 1100", "completed", "Autumn2026");
  assert.equal(solveReference(f).picks.length, 1);
});
test("an approved optional list supplies a parent's credit shortfall without displacing required courses", () => {
  const f = example([
    {
      title: "Major Requirements",
      rules: [choice(2, true), rule("minxunits", 9, "credits")],
      children: [
        "TEST 3000",
        {
          title: "Other courses that can count towards the major",
          rules: [
            rule("xfromcourseset", 0, "credits", {
              comparison: "only_matches",
              wording:
                "Count courses only from the given course set:\nTEST 3000, TEST 3201, TEST 3301, TEST 4401",
            }),
          ],
        },
      ],
    },
  ]);
  for (const c of ["TEST 3201", "TEST 3301", "TEST 4401", "TEST 3322"])
    f.catalog.offerings.push(...fixture(c).catalog.offerings);
  const r = solveReference(f);
  assert.equal(r.picks.length, 3);
  assert.equal(r.picks.filter((c) => c.conditional).length, 2);
  assert.ok(r.picks.some((c) => c.code === "TEST 3000"));
  assert.ok(!r.picks.some((c) => c.code === "TEST 3322"));
  assert.ok(r.checks.some((c) => c.kind === "condition"));
});
test("a named check must be active, cannot absorb unrelated courses or select the other track", () => {
  const f = example([
    {
      title: "Choice",
      concentration: true,
      rules: [choice(1)],
      children: [
        {
          title: "General",
          children: [
            "TEST 2550",
            {
              title: "Advisor approval",
              check: true,
              rules: [rule("staticonly", 1, "courses", { manual: true })],
            },
          ],
        },
        {
          title: "Other",
          children: [
            {
              title: "Major Prerequisite",
              check: true,
              rules: [
                rule("xfromcourseset", 1, "courses", {
                  wording:
                    "Take at least 1.0 course that matches the following:\nTEST 1100, TEST 1101",
                }),
              ],
            },
          ],
        },
      ],
    },
  ]);
  f.catalog.offerings.push(...fixture("TEST 1100").catalog.offerings);
  assert.deepEqual(
    solveReference(f).picks.map((c) => c.code),
    ["TEST 2550"],
  );
});

test("an explicit alternative list selects its prerequisite branch, tolerating spacing around the program suffix", () => {
  const track = "Plan B- Synthetic";
  const f = example([
    {
      title: "Prerequisites",
      review: true,
      rules: [
        choice(2, true),
        conditional(
          "For plans with Synthetic - BS - TEST-BS program Plan A - Synthetic or Plan B - Synthetic concentrations, " +
            only +
            "Science preparation",
        ),
        conditional(
          "For plans with Synthetic - BS - TEST-BS program Bridge - Synthetic concentrations, " +
            only +
            "Bridge preparation",
        ),
        conditional(
          "For plans with Synthetic - PRE - TEST-PRE program Plan B - Synthetic concentrations, " +
            only +
            "Bridge preparation",
        ),
      ],
      children: [
        { title: "Science preparation", children: ["TEST 2210"] },
        { title: "Bridge preparation", children: ["TEST 2280"] },
      ],
    },
    {
      title: "Specialization",
      concentration: true,
      rules: [choice(1)],
      children: ["Plan A - Synthetic", track, "Bridge - Synthetic"].map(
        (title, i) => ({ title, options: ["TEST 319" + i] }),
      ),
    },
  ]);
  f.options.degree.tracks = { 0.000002: "0.000002.000002" };
  const result = solveReference(f);
  assert.deepEqual(result.picks.map((c) => c.code).sort(), [
    "TEST 2210",
    "TEST 3191",
  ]);
  assert.ok(
    result.checks.some(
      (c) => c.title === "Prerequisites" && c.kind === "condition",
    ),
  );
  f.options.degree.tracks = { 0.000002: "0.000002.000003" };
  assert.deepEqual(
    solveReference(f)
      .picks.map((c) => c.code)
      .sort(),
    ["TEST 2280", "TEST 3192"],
  );
});
test("a Survey attribute under the Knowlton college heading still recognizes prior institutional credit", () => {
  const f = example([
    {
      title: "Knowlton School of Architecture Requirements",
      options: ["KNOW 1100"],
      rules: [
        rule("xfromcourseset", 1, "courses", {
          wording:
            "KNOW 1100\nCourse with an attribute University Survey Course - University Survey Course",
        }),
      ],
    },
    "TEST 1281",
  ]);
  Object.assign(f.tree.program, { college: "Architecture", code: "ARCH-BS" });
  record(f, "EXP 1100.02", "completed", "Autumn2026", 1);
  const r = solveReference(f);
  assert.ok(!r.picks.some((c) => c.code === "KNOW 1100"));
  assert.equal(r.degree.find((d) => d.key === "survey").state, "completed");
});
