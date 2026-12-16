import test from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  clause,
  course,
  record,
  rule,
} from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import {
  literalLists,
  stageCost,
} from "../../src/lib/planning/guided-sequence.ts";
const literal = (text, mentions, kind = "prerequisite") =>
  clause(null, kind, { parse: "mentions_only", text, mentions });
function degree(codes, opts = {}) {
  const f = fixture({ children: codes }, opts);
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    college: "Synthetic",
    category: "major",
    code: "TEST-BS",
  });
  f.options.degree = {
    entry: "1272",
    graduation: "1288",
    education: "auto",
    admission: "admitted",
  };
  Object.assign(f.options, { limit: 12, sensitive: [], heavyLimit: 20 });
  return f;
}
const at = (r, code) => r.picks.find((x) => x.code === code)?.term;
test("a backward catalog exclusion cannot invalidate the normal forward calculus sequence", () => {
  const opts = {
    "MATH 1151": {
      rules: [
        literal(
          "Not open to students with credit for 1152 or 152.xx, or above.",
          ["MATH 1152"],
          "exclusion",
        ),
      ],
    },
    "MATH 1152": {
      rules: [
        literal(
          "Prereq: A grade of C- or above in 1114 (114), 1151, 1156, 1161.xx, 152.xx, 161.xx, or 161.01H.",
          ["MATH 1114", "MATH 1151", "MATH 1156"],
        ),
      ],
    },
  };
  const f = degree(["MATH 1151", "MATH 1152"], opts);
  let r = solveReference(f);
  assert.ok(at(r, "MATH 1151") < at(r, "MATH 1152"));
  record(f, "MATH 1152", "completed", "Autumn2026");
  r = solveReference(f);
  assert.ok(!at(r, "MATH 1151"));
});
test("separate current-course lists from approval alternatives, keep grade checks and plan a bridge first", () => {
  const f = degree(["TEST 3100", "MATH 1151"], {
    "TEST 3100": {
      rules: [
        literal(
          "Prereq: 2100 or 2120, and Math 1151; or permission of instructor.",
          ["TEST 2100", "TEST 2120", "MATH 1151"],
        ),
      ],
    },
  });
  f.catalog.offerings.push(...fixture("TEST 2100").catalog.offerings);
  const r = solveReference(f);
  assert.ok(at(r, "TEST 2100") < at(r, "TEST 3100"));
  assert.ok(at(r, "MATH 1151") < at(r, "TEST 3100"));
  assert.ok(r.picks.find((p) => p.code === "TEST 3100")?.review.length);
  assert.ok(
    r.picks.find((p) => p.code === "TEST 2100")?.path.startsWith("degree/"),
  );
});
test("satisfy AND and OR. One viable bridge is sufficient. No pass is ever written", () => {
  const f = degree(["TEST 4100"], {
    "TEST 4100": {
      rules: [
        clause({
          op: "all",
          args: [
            { op: "any", args: [course("TEST 1110"), course("TEST 1120")] },
            course("TEST 3100"),
          ],
        }),
      ],
    },
  });
  for (const c of ["TEST 1110", "TEST 1120", "TEST 3100"])
    f.catalog.offerings.push(...fixture(c).catalog.offerings);
  const r = solveReference(f);
  assert.equal(r.picks.length, 3);
  assert.ok(at(r, "TEST 3100") < at(r, "TEST 4100"));
  assert.ok(!at(r, "TEST 1110") || !at(r, "TEST 1120"));
  let id = 0;
  const plan = applyReferenceSchedule(f, r, () => "test-" + ++id, {
    acknowledge: true,
  });
  assert.equal(plan.allocations.length, 1);
  assert.ok(
    plan.semesters
      .flatMap((s) => s.courses)
      .every((c) => c.status === "planned"),
  );
});
test("a higher numbered regular senior capstone stays late and intro writing is scheduled early", () => {
  const f = degree(["TEST 5911", "ENGLISH 1110.01", "TEST 1100", "TEST 2100"], {
    "TEST 5911": { title: "Capstone Design: Software Applications" },
  });
  const r = solveReference(f);
  assert.equal(at(r, "TEST 5911"), "1288");
  assert.equal(at(r, "ENGLISH 1110.01"), "1272");
});
test("no major option swap on an unresolved conditional requirement or another campus", () => {
  const f = degree(["TEST 3200"], {
    "TEST 3200": { rules: [clause(course("TEST 2200"))] },
  });
  f.catalog.offerings.push(
    ...fixture("TEST 2200", { campus: "MNS" }).catalog.offerings,
  );
  const r = solveReference(f);
  assert.equal(r.picks.length, 0);
  assert.ok(r.gaps.some((g) => g.kind === "prior"));
});

test("Math placement alternatives remain checks, not mandatory remedial courses after college calculus", () => {
  const f = degree(["CSE 1223"], {
    "CSE 1223": {
      rules: [
        clause(
          { op: "any", args: [course("MATH 1148"), { op: "placement" }] },
          "prerequisite",
          { text: "Prereq: Math 1148, or Math Placement Level M." },
        ),
      ],
    },
  });
  record(f, "MATH 1131", "completed", "Autumn2026", 5);
  f.catalog.offerings.push(...fixture("MATH 1148").catalog.offerings);
  const result = solveReference(f);
  assert.deepEqual(
    result.picks.map((p) => p.code),
    ["CSE 1223"],
  );
  assert.ok(result.picks[0].review.length);
});
test("a comma-separated list with equiv cannot require two mutually exclusive calculus sequences", () => {
  const f = degree(["MATH 1172", "STAT 3201"], {
    "STAT 3201": {
      rules: [
        literal(
          "Prereq: Math 1152, 1161.xx, 1172, 1181, or equiv; or permission of instructor.",
          ["MATH 1152", "MATH 1161.XX", "MATH 1172", "MATH 1181"],
        ),
      ],
    },
  });
  f.catalog.offerings.push(...fixture("MATH 1152").catalog.offerings);
  const result = solveReference(f);
  assert.ok(at(result, "MATH 1172") < at(result, "STAT 3201"));
  assert.ok(!at(result, "MATH 1152"));
});
test("the second course of a verified sequence follows the first even with a reverse credit restriction", () => {
  const f = degree(["ENGR 1181.01", "ENGR 1182.01"], {
    "ENGR 1181.01": {
      rules: [
        literal(
          "Not open to students with credit for Engr 1182.01, 1182.02.",
          ["ENGR 1182.01", "ENGR 1182.02"],
          "exclusion",
        ),
      ],
    },
    "ENGR 1182.01": { rules: [clause(course("ENGR 1181.01"))] },
  });
  const r = solveReference(f);
  assert.ok(at(r, "ENGR 1181.01") < at(r, "ENGR 1182.01"));
});

test("a placement alternative in the final clause cannot swallow three earlier chemistry requirements", () => {
  const f = degree(["CHEM 2520", "CHEM 2510", "CHEM 1220", "CHEM 1210"], {
    "CHEM 2520": {
      rules: [
        literal(
          "Prereq: Chem 1208, 1210, or 1250, and Chem 1220, 1620, or 1920H, and Chem 2510, 2610, or 2910H, and Math Placement Level L or M, or above in Math 1148.",
          [
            "CHEM 1208",
            "CHEM 1210",
            "CHEM 1250",
            "CHEM 1220",
            "CHEM 1620",
            "CHEM 1920H",
            "CHEM 2510",
            "CHEM 2610",
            "CHEM 2910H",
            "MATH 1148",
          ],
        ),
      ],
    },
  });
  const c = solveReference(f).picks.find((p) => p.code === "CHEM 2520");
  assert.deepEqual(c.prerequisites.sort(), [
    "CHEM 1210",
    "CHEM 1220",
    "CHEM 2510",
  ]);
  assert.ok(c.review.length);
});
test("a grouped semicolon alternative can use either a single prerequisite or the two-course branch", () => {
  for (const prereqs of [["CSE 2421"], ["CSE 2451", "ECE 2560"]]) {
    const f = degree(["CSE 3461", ...prereqs], {
      "CSE 3461": {
        rules: [
          literal(
            "Prereq: 2421; or 3430; or 2451 and ECE 2560; and enrollment in CIS, CSE or ECE.",
            ["CSE 2421", "CSE 3430", "CSE 2451", "ECE 2560"],
          ),
        ],
      },
    });
    const c = solveReference(f).picks.find((p) => p.code === "CSE 3461");
    assert.deepEqual(c.prerequisites.sort(), prereqs);
  }
});
test("explicit .xx families match the active decimal variant and retain separate and-clauses", () => {
  const f = degree(
    ["BIOLOGY 3501.02", "BIOLOGY 1113.01", "BIOLOGY 1114.01", "CHEM 1220"],
    {
      "BIOLOGY 3501.02": {
        rules: [
          literal(
            "Prereq: 1113.xx, 1113E, or 1113H; and 1114.xx, 1114E, or 1114H; and Chem 1220, 1620, or 1920H; or permission of instructor.",
            [
              "BIOLOGY 1113.XX",
              "BIOLOGY 1113E",
              "BIOLOGY 1114.XX",
              "BIOLOGY 1114H",
              "CHEM 1220",
              "CHEM 1620",
            ],
          ),
        ],
      },
    },
  );
  const c = solveReference(f).picks.find((p) => p.code === "BIOLOGY 3501.02");
  assert.deepEqual(c?.prerequisites.sort(), [
    "BIOLOGY 1113.01",
    "BIOLOGY 1114.01",
    "CHEM 1220",
  ]);
});
test("math placement readiness makes same-term intro possible but still requires an explicit check", () => {
  const f = degree(["MATH 1151", "CSE 1223"], {
    "CSE 1223": {
      rules: [
        clause(
          { op: "any", args: [course("MATH 1151"), { op: "placement" }] },
          "prerequisite",
          { text: "Prereq: Math 1151, or Math Placement Level M." },
        ),
      ],
    },
  });
  f.options.degree.entryReady = true;
  const result = solveReference(f);
  assert.equal(at(result, "CSE 1223"), "1272");
  assert.ok(result.picks.find((p) => p.code === "CSE 1223").review.length);
});
test("a feasible capstone pair follows the real first project even when permission is possible", () => {
  const f = degree(["MECHENG 4901.01", "MECHENG 4901.02"], {
    "MECHENG 4901.01": { title: "Capstone Design I" },
    "MECHENG 4901.02": {
      title: "Capstone Design II",
      rules: [
        clause({
          op: "any",
          args: [course("MECHENG 4901.01"), { op: "permission" }],
        }),
      ],
    },
  });
  const r = solveReference(f);
  assert.ok(at(r, "MECHENG 4901.01") < at(r, "MECHENG 4901.02"));
});

test("the same number under different departments cannot force an additional physics sequence", () => {
  const f = degree(["MATSCEN 2010", "PHYSICS 1250", "CHEM 1210"], {
    "MATSCEN 2010": {
      rules: [
        literal("Prereq: Physics 1250 or 1260; and Chemistry 1210 or 1250.", [
          "CHEM 1210",
          "CHEM 1250",
          "PHYSICS 1250",
          "PHYSICS 1260",
        ]),
      ],
    },
  });
  for (const code of ["CHEM 1250", "PHYSICS 1260"])
    f.catalog.offerings.push(...fixture(code).catalog.offerings);
  const r = solveReference(f);
  assert.equal(r.picks.length, 3);
  assert.deepEqual(
    r.picks.find((p) => p.code === "MATSCEN 2010").prerequisites.sort(),
    ["CHEM 1210", "PHYSICS 1250"],
  );
});
test("a split '; or' catalog clause does not add a departmental permission path to the regular sequence", () => {
  const f = degree(["TEST 1221", "TEST 4221"], {
    "TEST 4221": {
      rules: [
        clause(
          { op: "linked_clause", arg: course("TEST 1221") },
          "prerequisite",
          { text: "Prereq: 1221; or " },
        ),
        clause(
          { op: "all", args: [course("TEST 1222"), { op: "permission" }] },
          "prerequisite_or_concurrent",
          { text: "prereq or concur: 1222 and permission of department." },
        ),
      ],
    },
  });
  const r = solveReference(f);
  assert.ok(at(r, "TEST 1221") < at(r, "TEST 4221"));
  assert.equal(r.gaps.length, 0);
});
test("the career's explicit option is not combined with a second engineering track", () => {
  const f = degree(["ECE 3906", "ECE 3020"], {
    "ECE 3906": {
      rules: [
        literal(
          "Prereq or concur: Option 1 - ECE 3020; and enrollment in Electrical Eng Program of Study (EES subplan) - Option 2 - CSE 2231; and enrollment in Computer Eng Program or Study (CES subplan).",
          ["ECE 3020", "CSE 2231"],
          "prerequisite_or_concurrent",
        ),
      ],
    },
  });
  f.catalog.offerings.push(...fixture("CSE 2231").catalog.offerings);
  assert.ok(!at(solveReference(f), "CSE 2231"));
});

test("the standard path is not bypassed by an ungranted permission for an explicitly planned prerequisite", () => {
  const f = degree(["MATH 2173", "MATH 2174"], {
    "MATH 2173": { terms: ["1278"] },
    "MATH 2174": {
      terms: ["1272", "1282"],
      rules: [
        clause({
          op: "any",
          args: [
            {
              op: "all",
              args: [course("MATH 2173"), { op: "program_condition" }],
            },
            { op: "permission" },
          ],
        }),
      ],
    },
  });
  const r = solveReference(f);
  assert.ok(at(r, "MATH 2173") < at(r, "MATH 2174"));
  assert.deepEqual(r.picks.find((p) => p.code === "MATH 2174").prerequisites, [
    "MATH 2173",
  ]);
  f.catalog.offerings = f.catalog.offerings.filter(
    (r) => r.code !== "MATH 2174" || r.term === "1272",
  );
  assert.ok(!at(solveReference(f), "MATH 2174"));
});
test("a student's prerequisite list names only the branch actually used", () => {
  const f = degree(["TEST 3000", "TEST 2100", "TEST 2102"], {
    "TEST 3000": {
      terms: ["1288"],
      rules: [
        clause({ op: "any", args: [course("TEST 2100"), course("TEST 2102")] }),
      ],
    },
  });
  const r = solveReference(f);
  assert.equal(
    r.picks.find((p) => p.code === "TEST 3000").prerequisites.length,
    1,
  );
});
test("a catalog restriction on a pre-2021 lecture does not block a new same-program lecture and lab", () => {
  const f = degree(["EARTHSC 1121", "EARTHSC 1200"], {
    "EARTHSC 1200": {
      rules: [
        clause(course("EARTHSC 1121"), "prerequisite_or_concurrent"),
        literal(
          "Not open to students with credit for EarthSc 1121 prior to Au 21.",
          ["EARTHSC 1121"],
          "exclusion",
        ),
      ],
    },
  });
  const r = solveReference(f);
  assert.equal(r.picks.length, 2);
  assert.ok(at(r, "EARTHSC 1121") <= at(r, "EARTHSC 1200"));
});

test("flexible electives yield earlier seats to upper division core, without overriding the only published term", () => {
  const pair = [
    { title: "Specialization Electives", options: ["AAA 4300"] },
    { title: "Required Courses", children: ["ZZZ 4300"] },
  ];
  const run = (onlyLast) => {
    const f = degree(pair, onlyLast ? { "ZZZ 4300": { terms: ["1278"] } } : {});
    f.options.count = 2;
    f.options.limit = 3;
    Object.assign(f.options.degree, { entry: "1248", graduation: "1278" });
    return solveReference(f);
  };
  const first = run(false);
  assert.equal(at(first, "ZZZ 4300"), "1272");
  assert.equal(at(first, "AAA 4300"), "1278");
  const forced = run(true);
  assert.equal(at(forced, "ZZZ 4300"), "1278");
  assert.equal(at(forced, "AAA 4300"), "1272");
});

test("a three-course route stays together when a semicolon introduces a single alternative", () => {
  const trio = ["ECE 2020", "ECE 2050", "ECE 2060"];
  const alt = "ECE 2100",
    math = ["MATH 2174", "MATH 2568"];
  const original = literal(
    "Prereq: 2020, 2050, and 2060; or 2100; and Math 2174 or 2568; and enrollment in ECE or EngPhysics major.",
    [...trio, alt, ...math],
  );
  const check = (eligible) =>
    literalLists(
      "ECE 3050",
      original,
      "before",
      new Set([...eligible, ...math]),
    );
  const member = (code) => ({ op: "course", code, order: "before" });
  const all = { op: "all", args: trio.map(member) };
  const one = { op: "any", args: math.map(member) };
  assert.deepEqual(check([...trio, alt]), [
    { op: "any", args: [all, member(alt)] },
    one,
  ]);
  assert.deepEqual(check(trio), [all, one]);
  assert.deepEqual(check([alt, trio[2]]), [member(alt), one]);
});
test("a combined-degree overlap course cannot replace the ordinary bachelor's requirement by default", () => {
  const f = degree([
    {
      title: "TEST 3456",
      rules: [rule("anyxof", 1)],
      children: [
        {
          title:
            "TEST 5456 (BSMS students only if using as part of 9 overlap hours)",
          children: ["TEST 5456"],
        },
        "TEST 3456",
      ],
    },
  ]);
  const solution = solveReference(f);
  assert.ok(at(solution, "TEST 3456"));
  assert.ok(!at(solution, "TEST 5456"));
  f.catalog.offerings = f.catalog.offerings.filter(
    (o) => o.code !== "TEST 3456",
  );
  const regional = solveReference(f);
  assert.ok(!at(regional, "TEST 5456"));
  assert.ok(regional.gaps.length > 0);
});
test("flexibility lowers the delay cost of an independent GE, never a gateway or capstone", () => {
  const f = degree(["TEST 1000"]);
  const terms = ["1272", "1278", "1282", "1288", "1292", "1298"];
  const cost = (code, title, at, flexible) =>
    stageCost(f, { code, title }, at, terms, flexible);
  assert.ok(
    cost("ART 2100", "Photography", 5, true) <
      cost("ART 2100", "Photography", 5, false),
  );
  for (const [code, title, at] of [
    ["MATH 1151", "Calculus", 5],
    ["TEST 4001", "Senior Project", 0],
  ]) {
    assert.equal(cost(code, title, at, true), cost(code, title, at, false));
    assert.ok(cost(code, title, at, true) > 0);
  }
});

test("a bare conjunction stays with its host subject when a later group reuses the number", () => {
  const pool = [
    "TEST 2100",
    "TEST 2110",
    "TEST 2120",
    "TEST 2130",
    "DATA 2100",
  ];
  for (const end of ["2130", "2121H or 2130"]) {
    const text =
      "Prereq: 2100, 2110, 2120, and " +
      end +
      "; and Data 2100; or permission of instructor.";
    const lists = literalLists(
      "TEST 3000",
      literal(text, [...pool, "TEST 2121H"]),
      "before",
      new Set(pool),
    );
    const codes = JSON.stringify(lists).match(/(?:TEST|DATA) \d{4}/g);
    assert.deepEqual(codes, pool);
  }
});

test("a major-specific grade clause orders its choices only for the identified major", () => {
  const prerequisite = "DATA 2300.01",
    other = "DATA 2300.02",
    target = "TS 2400";
  const text =
    "Additional prereq for students enrolled in TS major: a grade of C- or above in Data 2300.01 or 2300.02.";
  const rule = clause(
    {
      op: "scope_header",
      arg: {
        op: "minimum_grade",
        grade: "C-",
        arg: { op: "any", args: [course(prerequisite), course(other)] },
      },
    },
    "scoped_prerequisite",
    { text, parse: "conditional_expression", mentions: [prerequisite, other] },
  );
  const f = degree([target, prerequisite], {
    [target]: { rules: [rule], terms: ["1272"] },
  });
  f.tree.nodes[0].title = "Test and Systems Major Core";
  f.tree.program.title = "Test and Systems";
  assert.ok(!at(solveReference(f), target));
  f.tree.program.title = "Other";
  assert.equal(at(solveReference(f), target), "1272");
  f.tree.program.title = "Test and Systems";
  record(f, prerequisite, "completed", "Autumn2026");
  const p = solveReference(f).picks.find((p) => p.code === target);
  assert.equal(p?.term, "1272");
  assert.ok(p.review.includes(text));
});
