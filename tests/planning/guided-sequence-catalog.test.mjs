import test from "node:test";
import assert from "node:assert/strict";
import {
  clause,
  course,
  fixture,
  record,
  rule,
} from "./reference-fixtures.mjs";
import {
  applyReferenceSchedule,
  solveReference,
} from "../../src/lib/planning/reference-solver.ts";
import { forwardExclusion } from "../../src/lib/planning/guided-sequence.ts";
import { campusIndex } from "../../src/lib/planning/study-campus.ts";

// Reproduce the public course-level rule shapes from COL AU26/SP27, with
// synthetic plans, sections and terms. No student records or sample schedules.
const any = (...codes) => ({ op: "any", args: codes.map(course) });
const all = (...args) => ({ op: "all", args });
const listed = (text, mentions, kind = "prerequisite") =>
  clause(null, kind, { parse: "mentions_only", text, mentions });
const excludes = (text, mentions) => listed(text, mentions, "exclusion");
const conditional = (
  text,
  mentions,
  expression,
  kind = "prerequisite_or_concurrent",
) =>
  clause(expression, kind, { text, mentions, parse: "conditional_expression" });
const pick = (input, code) =>
  solveReference(input).picks.find((p) => p.code === code);
function major(program, codes, options = {}) {
  const input = fixture({ children: codes }, options);
  Object.assign(input.tree.program, {
    category: "major",
    degree: "Bachelor of Science",
    code: program,
    college: program === "ACCTING-BS" ? "Business" : "Engineering",
  });
  input.options.degree = {
    entry: "1272",
    graduation: "1288",
    education: "auto",
    admission: "admitted",
  };
  Object.assign(input.options, { limit: 18, sensitive: [], heavyLimit: 20 });
  return input;
}
function beforeAll(result, owner, codes) {
  const target = result.picks.find((p) => p.code === owner);
  assert.ok(target, owner);
  assert.deepEqual([...target.prerequisites].sort(), [...codes].sort());
  assert.ok(target.review.length);
  for (const code of codes)
    assert.ok(
      result.picks.find((p) => p.code === code)?.term < target.term,
      code,
    );
}
const mechanical = () =>
  listed(
    "Prereq: 2020, 2030, 2850 and MatScEn 2010; and enrollment as MechEng-BS student; or permission of department.",
    ["MATSCEN 2010", "MECHENG 2020", "MECHENG 2030", "MECHENG 2850"],
  );
function machineElements(choice, program = "MECHENG-BS") {
  return major(
    program,
    ["MECHENG 3670", "MECHENG 2020", "MECHENG 2030", "MATSCEN 2010", choice],
    {
      "MECHENG 3670": { rules: [mechanical()] },
      [choice]: { terms: ["1278"] },
    },
  );
}
test("MECHENG 3670 keeps all four prerequisites, including the Mechanical Engineering core's 2850.01", () => {
  beforeAll(
    solveReference(machineElements("MECHENG 2850.01")),
    "MECHENG 3670",
    ["MECHENG 2020", "MECHENG 2030", "MATSCEN 2010", "MECHENG 2850.01"],
  );
  for (const choice of ["MECHENG 2850.02", "MECHENG 2850.01H", "ISE 2850.01"])
    assert.equal(
      pick(machineElements(choice), "MECHENG 3670"),
      undefined,
      choice,
    );
  assert.equal(
    pick(machineElements("MECHENG 2850.01", "ISE-BS"), "MECHENG 3670"),
    undefined,
  );
});
test("a bare mechanical number outside the reviewed core cannot authorize the suffixed course", () => {
  const input = machineElements("MECHENG 2850.01");
  const node = input.tree.nodes.find((n) => n.title === "MECHENG 2850.01");
  node.check = true;
  assert.equal(pick(input, "MECHENG 3670"), undefined);
});

function microcontroller() {
  const labs = ["ECE 2000.07", "ECE 2017"];
  const programming = [
    "CSE 1221",
    "CSE 1222",
    "ENGR 1281.01H",
    "ENGR 1281.02H",
    "ENGR 1222",
  ];
  return [
    listed("Prereq: 2000, 2001, 2060, or 2061 and", [
      "ECE 2000",
      "ECE 2001",
      "ECE 2060",
      "ECE 2061",
    ]),
    conditional(
      "prereq or concur: 2000.07 or 2017; and CSE 1221, 1222, Engr 1281.01H, 1281.02H, or 1222, and enrollment in ECE, CSE, or EngPhysics major; or",
      [...labs, ...programming],
      {
        op: "linked_clause",
        arg: all(
          any(...labs),
          all(any(...programming), { op: "program_condition" }),
        ),
      },
    ),
    conditional(
      "prereq or concur: 2010 or 2067, and permission of department.",
      ["ECE 2010", "ECE 2067"],
      all(any("ECE 2010", "ECE 2067"), { op: "permission" }),
    ),
    excludes("Not open to students with credit for CSE 2421.", ["CSE 2421"]),
  ];
}
const logicExclusion = () =>
  excludes(
    "Not open to students with credit for 2000, 2000.02, 2000.07, 2001, 2010, or 2017.",
    ["ECE 2000.02", "ECE 2000.07", "ECE 2001", "ECE 2010", "ECE 2017"],
  );
function ece({
  logic = [logicExclusion()],
  rules = microcontroller(),
  programming = "1278",
  digital = "1272",
} = {}) {
  return major("ECENG-BS", ["ECE 2060", "ECE 2560", "CSE 1222"], {
    "ECE 2060": { rules: logic, terms: [digital] },
    "CSE 1222": { terms: [programming] },
    "ECE 2560": { terms: ["1278", "1282"], rules },
  });
}
test("the integrated ECE 2060 path keeps programming by 2560, the prior lecture and the major check", () => {
  const input = ece();
  input.catalog.offerings = input.catalog.offerings.filter(
    (r) => r.code !== "ECE 2560" || r.term === "1278",
  );
  const target = pick(input, "ECE 2560");
  assert.equal(target?.term, "1278");
  assert.deepEqual(target.prerequisites.sort(), ["CSE 1222", "ECE 2060"]);
  assert.ok(target.review.some((text) => /enrollment/i.test(text)));
  assert.equal(pick(ece({ digital: "1278" }), "ECE 2560")?.term, "1282");
  assert.equal(pick(ece({ programming: "1288" }), "ECE 2560"), undefined);
  record(input, "CSE 2421", "completed", "Autumn2026");
  assert.equal(pick(input, "ECE 2560"), undefined);
});
test("a lone, altered, or contradictory piece of a linked ECE clause cannot waive a lab", () => {
  assert.equal(pick(ece({ logic: [] }), "ECE 2560"), undefined);
  const missing = microcontroller();
  missing.splice(2, 1);
  assert.equal(pick(ece({ rules: missing }), "ECE 2560"), undefined);
  const changed = microcontroller();
  changed[1].expression.arg.args[1].args.push(course("ECE 2900"));
  assert.equal(pick(ece({ rules: changed }), "ECE 2560"), undefined);
  const conflict = ece();
  const second = conflict.catalog.offerings.find(
    (r) => r.code === "ECE 2560" && r.term === "1282",
  );
  second.rules = structuredClone(second.rules);
  second.rules[1].expression.arg.args[1].args.push(course("ECE 2900"));
  assert.equal(pick(conflict, "ECE 2560"), undefined);
});
test("the transfer branch keeps its own lab, timing and permission check", () => {
  const input = major("ECENG-BS", ["ECE 2560", "ECE 2067"], {
    "ECE 2560": { rules: microcontroller() },
    "ECE 2067": {
      terms: ["1278"],
      rules: [
        listed("Prereq: 2061, and CPHR 2.00 or above.", ["ECE 2061"]),
        excludes("Not open to students with credit for 2060.", ["ECE 2060"]),
      ],
    },
  });
  assert.equal(pick(input, "ECE 2560"), undefined);
  record(input, "ECE 2061", "completed", "Autumn2026");
  const target = pick(input, "ECE 2560");
  assert.deepEqual(target?.prerequisites.sort(), ["ECE 2061", "ECE 2067"]);
  assert.ok(target.term >= "1278");
  assert.ok(target.review.some((text) => /permission/.test(text)));
});
const learning = () =>
  listed(
    "Prereq: CSE 1222 or Engr 1281.xx; and Math 2568 and Stat 3470; and enrollment in ECE major; or Grad standing in ECE.",
    ["CSE 1222", "ENGR 1281.XX", "MATH 2568", "STAT 3470"],
  );
test("ECE 5307 cannot lose the programming branch or one half of the math/statistics pair", () => {
  const target = "ECE 5307";
  const codes = ["CSE 1222", "MATH 2568", "STAT 3470.02"];
  const setup = (choices) =>
    major("ECENG-BS", [target, ...choices], {
      [target]: { rules: [learning()] },
    });
  beforeAll(solveReference(setup(codes)), target, codes);
  for (const code of codes)
    assert.equal(
      pick(setup(codes.filter((c) => c !== code)), target),
      undefined,
      code,
    );
  assert.equal(
    pick(setup(["CSE 1222", "MATH 2568", "STAT 3470.99"]), target),
    undefined,
  );
});
test("ECE 5307 uses an honors suffix only when the active programming requirement explicitly lists it", () => {
  function honors(code, title = "Computer Programming") {
    const group = {
      title,
      kind: "group",
      children: ["CSE 1222", code],
      rules: [rule("anyxof", 1)],
    };
    const input = major(
      "ECENG-BS",
      ["ECE 5307", group, "MATH 2568", "STAT 3470.01"],
      {
        "ECE 5307": { rules: [learning()] },
        "CSE 1222": { terms: [] },
        options: { honors: true },
      },
    );
    return input;
  }
  beforeAll(solveReference(honors("ENGR 1281.01H")), "ECE 5307", [
    "ENGR 1281.01H",
    "MATH 2568",
    "STAT 3470.01",
  ]);
  assert.equal(
    pick(honors("ENGR 1281.01H", "Engineering I"), "ECE 5307"),
    undefined,
  );
  assert.equal(pick(honors("ENGR 1222.01H"), "ECE 5307"), undefined);
  assert.equal(pick(honors("ENGR 1281.03H"), "ECE 5307"), undefined);
});
test("a trailing comma permission check retains the calculus prerequisite of STAT 3470.01", () => {
  const input = major("ECENG-BS", ["STAT 3470.01", "MATH 1172"], {
    "MATH 1172": { terms: ["1278"] },
    "STAT 3470.01": {
      rules: [
        listed(
          "Prereq: Math 1152, 1161.xx, 1172, 1181H, or equiv, or permission of instructor.",
          ["MATH 1152", "MATH 1161.XX", "MATH 1172", "MATH 1181H"],
        ),
      ],
    },
  });
  beforeAll(solveReference(input), "STAT 3470.01", ["MATH 1172"]);
});

const legal = () =>
  conditional(
    "Prereq or concur: 3500 and BusMHR 2291 (BusAdm 499.01).",
    ["BUSFIN 3500", "BUSMHR 2291"],
    {
      op: "with_parenthetical_numbers",
      arg: all(course("BUSFIN 3500"), course("BUSMHR 2291")),
    },
  );
const legacy = () =>
  excludes("Not open to students with credit for 2291.", ["BUSMHR 2291"]);
function accounting({
  rules = [legacy()],
  program = "ACCTING-BS",
  legalRules = [legal()],
} = {}) {
  return major(program, ["BUSFIN 4510", "BUSFIN 3500", "BUSMHR 2292"], {
    "BUSFIN 4510": { rules: legalRules },
    "BUSMHR 2292": { terms: ["1278"], rules },
    "BUSFIN 3500": { terms: ["1282"] },
  });
}
test("Fisher Accounting uses BUSMHR 2292 before BUSFIN 4510 and still allows 3500 concurrently", () => {
  const input = accounting();
  const offerings = input.catalog.offerings;
  input.catalog.offerings = offerings.filter(
    (r) => r.code !== "BUSFIN 4510" || r.term === "1282",
  );
  const target = pick(input, "BUSFIN 4510");
  assert.equal(target?.term, "1282");
  assert.deepEqual(target.prerequisites.sort(), ["BUSFIN 3500", "BUSMHR 2292"]);
  assert.ok(target.review.some((t) => t.includes("2291")));
  input.catalog.offerings = offerings.filter((r) => r.code !== "BUSMHR 2292");
  input.catalog.offerings.push(
    ...fixture("BUSMHR 2292", {
      "BUSMHR 2292": { terms: ["1282"], rules: [legacy()] },
    }).catalog.offerings,
  );
  assert.equal(pick(input, "BUSFIN 4510")?.term, "1288");
});
test("2292 is not a general alias for 2291, even with mutual exclusions or a changed split rule", () => {
  for (const input of [
    accounting({ rules: [] }),
    accounting({ program: "TEST-BS" }),
    accounting({ legalRules: [legal(), clause(course("BUSMHR 2291"))] }),
  ]) {
    assert.equal(pick(input, "BUSFIN 4510"), undefined);
  }
  const input = accounting();
  const differing = input.catalog.offerings.find(
    (r) => r.code === "BUSFIN 4510" && r.term === "1272",
  );
  differing.rules = [clause(course("BUSMHR 2291"))];
  assert.equal(pick(input, "BUSFIN 4510"), undefined);
});
test("an existing BUSMHR 2291 remains usable as written without also requiring 2292", () => {
  const input = major("ACCTING-BS", ["BUSFIN 4510", "BUSFIN 3500"], {
    "BUSFIN 4510": { rules: [legal()] },
  });
  record(input, "BUSMHR 2291", "completed", "Autumn2026");
  assert.deepEqual(pick(input, "BUSFIN 4510")?.prerequisites.sort(), [
    "BUSFIN 3500",
    "BUSMHR 2291",
  ]);
});

const firstChem = () =>
  excludes(
    "Not open to students with credit for Chem 2520, 2610, 2620, 2910H, or 2920H.",
    ["CHEM 2520", "CHEM 2610", "CHEM 2620", "CHEM 2910H", "CHEM 2920H"],
  );
const secondChem = () =>
  conditional(
    "Prereq: 2510 (252), 2610, or 2910H; and Chemistry or Biochemistry major, or permission of Department.",
    ["CHEM 2510", "CHEM 2610", "CHEM 2910H"],
    all(
      {
        op: "with_parenthetical_numbers",
        arg: any("CHEM 2510", "CHEM 2610", "CHEM 2910H"),
      },
      { op: "any", args: [{ op: "program_condition" }, { op: "permission" }] },
    ),
    "prerequisite",
  );
function chemistry(rules = [secondChem()]) {
  return major("CHEMENG-BS", ["CHEM 2510", "CHEM 2620"], {
    "CHEM 2510": { rules: [firstChem()] },
    "CHEM 2620": { rules },
  });
}
test("a verified CHEM 2510 → 2620 prerequisite remains directed with major or permission review", () => {
  const input = chemistry();
  beforeAll(solveReference(input), "CHEM 2620", ["CHEM 2510"]);
  record(input, "CHEM 2620", "completed", "Autumn2026");
  assert.equal(pick(input, "CHEM 2510"), undefined);
});
test("an exclusion alone, a conflicting clause or an unrelated family cannot reverse a credit rule", () => {
  const exclusion = firstChem();
  const directed = (input) =>
    forwardExclusion(
      "CHEM 2510",
      "CHEM 2620",
      exclusion.text,
      campusIndex(input),
    );
  assert.equal(directed(chemistry([])), false);
  assert.equal(
    directed(
      chemistry([
        secondChem(),
        excludes("Not open to students with credit for 2510.", ["CHEM 2510"]),
      ]),
    ),
    false,
  );
  const input = chemistry();
  const other = input.catalog.offerings.find(
    (r) => r.code === "CHEM 2620" && r.term === "1282",
  );
  other.rules = [clause(course("CHEM 2610"))];
  assert.equal(directed(input), false);
  assert.equal(
    forwardExclusion(
      "CHEM 2510",
      "CHEM 2610",
      exclusion.text,
      campusIndex(chemistry()),
    ),
    false,
  );
});

test("ECE 2067 still requires the transfer lecture even when an old 2560 lecture is recorded", () => {
  const input = major("ECENG-BS", ["ECE 2560", "ECE 2067"], {
    "ECE 2560": { rules: microcontroller() },
    "ECE 2067": {
      rules: [listed("Prereq: 2061, and CPHR 2.00 or above.", ["ECE 2061"])],
    },
  });
  record(input, "ECE 2001", "completed", "Autumn2026");
  assert.equal(pick(input, "ECE 2067"), undefined);
  assert.equal(pick(input, "ECE 2560"), undefined);
});
test("mismatched exclusion text and extracted course mentions do not establish a lab substitution", () => {
  const mismatched = {
    ...logicExclusion(),
    text: "Not open to students with credit for 2010.",
  };
  assert.equal(pick(ece({ logic: [mismatched] }), "ECE 2560"), undefined);
});
test("a superseded or conflicting business course reference cannot be recovered by the 2292 exception", () => {
  const legacyRule = legacy();
  legacyRule.expression = course("BUSMHR 2299");
  assert.equal(
    pick(accounting({ rules: [legacyRule] }), "BUSFIN 4510"),
    undefined,
  );
  const input = accounting();
  const member = input.catalog.offerings.find((r) => r.code === "BUSMHR 2292");
  input.catalog.offerings.push({ ...member, offering: "2" });
  assert.equal(pick(input, "BUSFIN 4510"), undefined);
});
test("rechecking a saved proposal restores the prerequisite even when its label was altered", () => {
  const input = machineElements("MECHENG 2850.01");
  const result = solveReference(input);
  const target = result.picks.find((p) => p.code === "MECHENG 3670");
  target.prerequisites = [];
  target.review = [];
  target.term = target.observedTerm = "1278";
  let seq = 0;
  assert.throws(
    () =>
      applyReferenceSchedule(input, result, () => "r" + ++seq, {
        acknowledge: true,
      }),
    /invalid_placement/,
  );
});

test("a scoped industrial core preserves local economics, statistics and both concurrent courses", () => {
  const courses = ["ISE 2040.02", "STAT 3470.01", "ISE 2400", "MECHENG 2040"];
  const owner = "ISE 3600";
  const input = major("INDENG-BS", [...courses, owner], {
    [owner]: {
      rules: [
        listed(
          "Prereq: 2040 and Stat 3470, and enrollment in ISE or Engineering Physics major; CPHR 3.0 or above for students not enrolled in ISE or Engineering Physics major.",
          ["ISE 2040", "STAT 3470"],
        ),
        listed(
          "Prereq or concur: ISE 2400 and MechEng 2040 for students enrolled in ISE major.",
          ["ISE 2400", "MECHENG 2040"],
          "prerequisite_or_concurrent",
        ),
      ],
    },
  });
  const plan = solveReference(input);
  const p = plan.picks.find((x) => x.code === owner);
  assert.ok(p?.review.length);
  for (const [i, c] of courses.entries()) {
    const start = plan.picks.find((x) => x.code === c)?.term;
    assert.ok(i < 2 ? start < p.term : start <= p.term, c);
    assert.ok(p.prerequisites.includes(c), c);
  }
  input.tree.program.code = "OTHER-BS";
  assert.ok(!pick(input, owner)?.prerequisites.includes("ISE 2040.02"));
});

test("an extra concurrent clause in the same paragraph is scoped to the degree", () => {
  const owner = "ISE 3200";
  const r = listed(
    "Prereq: C- or above in Math 2568 or 2174; and CSE 1224, or 2221, or Engr 1281.01H or 1281.02H; and enrollment in ISE or Engineering Physics major. Additional prereq or concur for students enrolled in ISE major: ISE 2400 and CSE 2112.",
    [
      "CSE 1224",
      "CSE 2112",
      "CSE 2221",
      "ENGR 1281.01H",
      "ENGR 1281.02H",
      "ISE 2400",
      "MATH 2174",
      "MATH 2568",
    ],
  );
  const input = major(
    "INDENG-BS",
    [owner, "MATH 2568", "CSE 1224", "CSE 2112", "ISE 2400"],
    { [owner]: { rules: [r] } },
  );
  const p = pick(input, owner);
  assert.deepEqual(p.prerequisites.slice().sort(), [
    "CSE 1224",
    "CSE 2112",
    "ISE 2400",
    "MATH 2568",
  ]);
  assert.ok(p.review.includes(r.text));
});
