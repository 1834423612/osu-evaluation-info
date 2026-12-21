import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture, clause, course } from "./reference-fixtures.mjs";
import {
  auditSolverPlan,
  solverSummary,
} from "../../scripts/planning/check-study-solver.mjs";
import {
  checkExample,
  checkExamples,
} from "../../scripts/planning/check-study-examples.mjs";

const early = "CSE 1223",
  late = "CSE 2231",
  other = "MATH 1151";
const terms = ["1268", "1272"];
const row = (code, term, rules = [], extra = {}) => ({
  code,
  term,
  rules,
  status: "fixed",
  credits: 3,
  min: 3,
  max: 3,
  verifiedRules: true,
  ...extra,
});
function hand(placements) {
  const entries = Array.from({ length: 8 }, (_, i) => placements[i] ?? []);
  return {
    id: 44,
    version: 102,
    code: "TEST-BS",
    sample: "development",
    minimum: 0,
    terms: entries,
    units: entries.map((l) => l.map(() => 3)),
    milestones: [],
    edges: [],
  };
}
function inspect(placements, rules, custom = {}) {
  const offerings = terms.flatMap((term) => [
    row(early, term),
    row(other, term),
    row(late, term, rules, custom),
  ]);
  return checkExample(hand(placements), { terms, offerings }).findings.filter(
    (i) => i.code === late,
  );
}
const has = (result, kind, severity) =>
  result.some((i) => i.kind === kind && i.severity === severity);
const errors = (result) => result.filter((i) => i.severity === "error");

test("strict prereqs, concurrent alternatives and same-term clauses have distinct time windows", () => {
  const before = clause(course(early));
  const by = clause(course(early), "prerequisite_or_concurrent");
  const together = clause(course(early), "concurrent");
  for (const [placement, counts] of [
    [
      [[early], [late]],
      [0, 0, 1],
    ],
    [[[late, early]], [1, 0, 0]],
    [
      [[late], [early]],
      [1, 1, 1],
    ],
  ])
    assert.deepEqual(
      [before, by, together].map(
        (rule) => errors(inspect(placement, [rule])).length,
      ),
      counts,
    );
  const expression = {
    op: "all",
    args: [
      course(early),
      { op: "any", args: [course(other), course("CSE 1100")] },
    ],
  };
  assert.equal(
    errors(inspect([[early, other], [late]], [clause(expression)])).length,
    0,
  );
  assert(
    has(
      inspect([[early], [late]], [clause(expression)]),
      "prerequisite",
      "error",
    ),
  );
  assert.equal(
    errors(
      inspect(
        [[early, other], [late]],
        [clause({ op: "any", args: [course(other), { op: "permission" }] })],
      ),
    ).length,
    0,
  );
});

test("unverified dependencies, family numbers, grades, permissions, prose and linked alternatives cannot prove eligibility", () => {
  for (const rule of [
    clause({ op: "any", args: [course(early), { op: "permission" }] }),
    clause({ op: "minimum_grade", grade: "C-", arg: course(other) }),
    clause({ op: "course_or_above", arg: course(early) }),
    clause({ op: "pattern", code: "CSE 1223.XX" }),
    clause(null, "prerequisite", { parse: "mentions_only", mentions: [other] }),
    clause(course(early), "prerequisite", { parse: "reference_expression" }),
  ]) {
    const findings = inspect([[other], [late]], [rule]);
    assert(findings.length > 0);
    assert.equal(errors(findings).length, 0);
  }
  for (const start of [
    "Prereq: 1223; or",
    "Prereq: 1223; and",
    "Prereq: 1223.\nIf Engineering:",
  ]) {
    const linked = inspect(
      [[other], [late]],
      [
        clause(course(early), "prerequisite", { text: start }),
        clause(course(other), "concurrent"),
      ],
    );
    assert.equal(errors(linked).length, 0);
    assert(linked.some((x) => x.kind === "split_rule"));
  }
  const family = checkExample(hand([["CSE 1223.01"], [late]]), {
    terms,
    offerings: [
      row("CSE 1223.01", "1268"),
      row(late, "1272", [clause(course(early))]),
    ],
  }).findings;
  assert(has(family, "prerequisite", "review"));
  assert.equal(errors(family).length, 0);
  assert(
    has(
      inspect([[late]], [], { verifiedRules: false }),
      "unverified_rules",
      "manual",
    ),
  );
});

test("course codes cannot settle embedded grades, GPA or section-specific restrictions", () => {
  for (const rule of [
    clause({ ...course(early), grade: "C-" }),
    clause({ op: "all", args: [course(early), course(other)], grade: "B" }),
    clause(course(early), "prerequisite", {
      text: "Prereq: 1223 with a C- or better.",
    }),
    clause(course(early), "prerequisite", {
      text: "Prereq: CSE 1223; minimum GPA of 3.0.",
    }),
    clause(course(early), "prerequisite", {
      text: "For section 001 only, prereq: CSE 1223.",
    }),
    clause(
      { op: "any", args: [course(early), { op: "permission" }] },
      "prerequisite",
      {
        parse: "conditional_expression",
        text: "Prereq: 1223 or permission of instructor. Minimum GPA of 2.5.",
      },
    ),
  ]) {
    for (const placed of [[[early, other], [late]], [[late]]]) {
      const items = inspect(placed, [rule]);
      assert(items.length > 0, rule.text);
      assert.equal(errors(items).length, 0, rule.text);
    }
  }
  // A literal alternative still works when no grade is required on that branch.
  assert.deepEqual(
    inspect(
      [[early], [late]],
      [
        clause({
          op: "any",
          args: [{ ...course(other), grade: "B" }, course(early)],
        }),
      ],
    ),
    [],
  );
});

test("different concrete suffixes cannot prove either a prerequisite or an exclusion", () => {
  const required = "CSE 1223.01",
    chosen = "CSE 1223.02";
  const audit = checkExample(hand([[chosen], [late]]), {
    terms,
    offerings: [
      row(chosen, "1268"),
      row(late, "1272", [
        clause(course(required)),
        clause(null, "exclusion", {
          parse: "mentions_only",
          mentions: [required],
          text: "Not open to students with credit for CSE 1223.01.",
        }),
      ]),
    ],
  });
  assert(has(audit.findings, "prerequisite", "error"));
  assert(!has(audit.findings, "exclusion", "error"));
});

test("unsupported expressions and unspecified slots cannot prove a missing course or a pass", () => {
  for (const rule of [
    clause({ op: "minimum_grade", arg: course(early), grade: "C-" }),
    clause({ op: "all", args: [course(early), { op: "standing" }] }),
    clause({ op: "pattern" }),
  ]) {
    const observations = inspect([[late]], [rule]);
    assert.equal(errors(observations).length, 0);
    assert(observations.length > 0);
  }
  const result = inspect(
    [["@Unspecified elective|3"], [late]],
    [clause(course(early))],
  );
  assert(has(result, "prerequisite", "review"));
});

test("prior-credit exclusions are directional and qualified or same-term evidence needs review", () => {
  const exclude = clause(null, "exclusion", {
    parse: "mentions_only",
    mentions: [early],
    text: "Not open to students with credit for CSE 1223.",
  });
  assert(has(inspect([[early], [late]], [exclude]), "exclusion", "error"));
  assert.equal(errors(inspect([[late], [early]], [exclude])).length, 0);
  assert(has(inspect([[late, early]], [exclude]), "exclusion", "review"));
  for (const text of [
    "Not open to students with credit for CSE 1223 before fall 2020.",
    "Not open to students with credit for CSE 1223 and 1224.",
  ]) {
    const ambiguous = inspect([[early], [late]], [{ ...exclude, text }]);
    assert.equal(errors(ambiguous).length, 0);
    assert(has(ambiguous, "exclusion", "review"));
  }
});

test("an explicit course range in an exclusion surfaces earlier candidates without inventing equivalence", () => {
  const rule = clause(null, "exclusion", {
    parse: "mentions_only",
    mentions: ["CSE 1200"],
    text: "Not open to students with credit for 1100, or for CSE courses numbered 1200 (100) or above.",
  });
  const observed = inspect([[early], [late]], [rule]);
  assert(has(observed, "exclusion_range", "review"));
  assert.deepEqual(observed.find((x) => x.kind === "exclusion_range").related, [
    early,
  ]);
  assert.equal(errors(observed).length, 0);
  assert(!has(inspect([[late], [early]], [rule]), "exclusion_range", "review"));
  assert(!has(inspect([[other], [late]], [rule]), "exclusion_range", "review"));
  const legacy = {
    ...rule,
    text: "Not open to students with credit for quarter-system CSE courses numbered 1200 or above.",
  };
  assert(
    !has(inspect([[early], [late]], [legacy]), "exclusion_range", "review"),
  );
});

test("unknown alternatives remain manual while an uncovered course or timing error is surfaced", () => {
  const alternative = (op) =>
    clause({ op: "any", args: [course(early), { op }] }, "prerequisite", {
      parse: "conditional_expression",
    });
  for (const op of ["placement", "program_condition"])
    assert(has(inspect([[late]], [alternative(op)]), "prerequisite", "manual"));
  assert(
    has(
      inspect([[late]], [alternative("permission")]),
      "prerequisite",
      "review",
    ),
  );
  const grade = clause(
    {
      op: "any",
      args: [
        course(other),
        { op: "minimum_grade", arg: course(early), grade: "C-" },
      ],
    },
    "prerequisite",
    { parse: "conditional_expression" },
  );
  assert(has(inspect([[early], [late]], [grade]), "prerequisite", "manual"));
  const expressions = [
    clause(course(other), "prerequisite"),
    clause({ op: "scope_header", arg: course(early) }, "concurrent", {
      parse: "conditional_expression",
    }),
  ];
  const result = inspect([[early], [late]], expressions);
  assert.equal(errors(result).length, 0);
  assert(has(result, "split_rule", "review"));
  const weak = checkExample(hand([[early], [late]]), {
    terms,
    offerings: [
      row(early, "1268", [], { verifiedRules: false }),
      row(late, "1272", [clause(course(early))]),
    ],
  }).findings;
  assert(has(weak, "unverified_rules", "manual"));
  assert(has(weak, "prerequisite", "review"));
});

test("forecasts use the latest matching season only, and fixed hours and variable bounds are checked", () => {
  const offering = [
    row(early, "1258"),
    row(early, "1272"),
    row(late, "1268", [], {
      status: "variable",
      credits: null,
      min: 1,
      max: 2,
    }),
  ];
  const catalog = { terms: ["1258", ...terms], offerings: offering };
  const result = checkExample(
    hand([[early], [], [early, late]]),
    catalog,
  ).findings;
  assert(has(result, "not_offered", "error"));
  assert(has(result, "forecast_unavailable", "review"));
  assert(has(result, "credit_range", "error"));
  assert(has(result, "repeat", "review"));
  const actual = hand([[late, late]]);
  actual.units[0][0] = 1;
  assert(
    has(
      checkExample(actual, { terms, offerings: [row(late, "1268")] }).findings,
      "credit_mismatch",
      "error",
    ),
  );
  assert(
    has(
      checkExample(actual, { terms, offerings: [row(late, "1268")] }).findings,
      "duplicate",
      "error",
    ),
  );
  const gap = checkExample(hand([[early]]), {
    terms: ["1272"],
    offerings: [row(early, "1272")],
  }).findings;
  assert(has(gap, "unpublished_term", "review"));
  assert.equal(errors(gap).length, 0);
  const ambiguous = checkExample(hand([[early]]), {
    terms,
    offerings: [row(early, "1268"), row(early, "1268")],
  }).findings;
  assert(has(ambiguous, "uncertain_identity", "review"));
});

test("practicum placeholders are hours to review and never proof of concurrency", () => {
  const practice = "SOCWORK 4189";
  const example = hand([[late, "@SOCWORK 4189 field practicum|3"]]);
  const catalog = {
    terms,
    offerings: [
      row(practice, "1268", [], {
        status: "variable",
        credits: null,
        min: 1,
        max: 10,
      }),
      row(late, "1268", [clause(course(practice), "concurrent")]),
    ],
  };
  const findings = checkExample(example, catalog).findings;
  assert(has(findings, "concurrent", "review"));
  assert(has(findings, "placeholder", "review"));
  assert.equal(errors(findings).length, 0);
  example.units[0][1] = 4;
  assert(
    has(
      checkExample(example, catalog).findings,
      "placeholder_credits",
      "error",
    ),
  );
});

test("inconsistent manual labels, limits and totals are audited independently of the solver", () => {
  const ex = hand([[early], [late]]);
  ex.edges = [[late, early]];
  ex.milestones = [[late, 1]];
  ex.minimum = 120;
  ex.units[0] = [20];
  const { findings } = checkExample(ex, {
    terms,
    offerings: [row(early, "1268"), row(late, "1272")],
  });
  for (const k of ["edge", "milestone", "overload", "credit_floor"])
    assert(has(findings, k, "error"), k);
  ex.units[0] = [];
  assert(
    has(
      checkExample(ex, { terms, offerings: [] }).findings,
      "structure",
      "error",
    ),
  );
  assert(
    has(
      checkExample({ ...hand([]), edges: null }, { terms, offerings: [] })
        .findings,
      "structure",
      "error",
    ),
  );
});

test("a custom horizon audits summer against summer without weakening the eight-term benchmark", () => {
  const codes = ["1268", "1272", "1274"];
  const ex = {
    ...hand([]),
    terms: [[early], [other], [late]],
    units: [[3], [3], [3]],
    milestones: [[late, 3]],
  };
  const catalog = {
    terms: ["1264", ...terms],
    offerings: [
      row(early, "1268"),
      row(other, "1272"),
      row(late, "1264", [clause(course(early))]),
    ],
  };
  assert(has(checkExample(ex, catalog).findings, "structure", "error"));
  const audit = () => checkExample(ex, catalog, { horizon: codes });
  assert.deepEqual(audit().loads, [3, 3, 3]);
  assert.deepEqual(
    audit().findings.map((f) => f.term),
    ["1268", "1272"],
  );
  for (const horizon of [
    ["1268", "1272", "1272"],
    ["1268", "1272", "1273"],
    ["1268", "1272", "1264"],
    ["1268", "1272", 1274],
  ]) {
    assert(
      has(
        checkExample(ex, catalog, { horizon }).findings,
        "structure",
        "error",
      ),
    );
  }
  ex.milestones[0][1] = 4;
  assert(has(audit().findings, "milestone", "error"));
  catalog.offerings[2].rules = [clause(course("MATH 1152"))];
  const problem = audit().findings.find((f) => f.kind === "prerequisite");
  assert.equal(problem.term, "1274");
  assert.equal(problem.observed, "1264");
});

test("duplicated benchmark labels are flagged before they can add weight to one course or pair", () => {
  const ex = hand([[early], [late]]);
  ex.milestones = [
    [early, 1],
    [early, 2],
  ];
  ex.edges = [
    [early, late],
    [early, late],
  ];
  const { findings } = checkExample(ex, {
    terms,
    offerings: [row(early, "1268"), row(late, "1272")],
  });
  assert(has(findings, "duplicate_milestone", "error"));
  assert(has(findings, "duplicate_edge", "error"));
});

async function setupOffline(t, rules = []) {
  t.mock.method(globalThis, "fetch", () => assert.fail("No network"));
  const dir = await mkdtemp(join(tmpdir(), "check-study-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const f = fixture(
    { children: [early, late] },
    {
      terms,
      [early]: { tags: [], min: 3, max: 3 },
      [late]: { tags: [], min: 3, max: 3, rules },
    },
  );
  Object.assign(f.tree.program, {
    category: "major",
    college: "Arts and Sciences",
    degree: "Bachelor of Science",
  });
  const corpus = {
    edition: f.tree.edition,
    publication: f.catalog.publication,
    publishedAt: f.catalog.publishedAt,
    cases: [
      {
        ...hand([[early]]),
        title: f.tree.program.title,
        college: f.tree.program.college,
        versionLabel: f.tree.version.label,
      },
      {
        id: 99,
        version: 10,
        sample: "holdout",
        get terms() {
          assert.fail("excluded schedule");
        },
      },
    ],
  };
  const sums = [];
  async function save(name, value) {
    const body = JSON.stringify(value);
    await writeFile(join(dir, name), body);
    sums.push(createHash("sha256").update(body).digest("hex") + "  " + name);
  }
  await save("tree-44-102.json", f.tree);
  await save("catalog-44-102-COL.json", f.catalog);
  for (const term of terms)
    await save("workload-COL-" + term + "-UGRD.json", {
      edition: corpus.edition,
      campus: "COL",
      term,
      career: "UGRD",
      publication: corpus.publication,
      offerings: f.catalog.offerings.filter((r) => r.term === term),
    });
  await writeFile(join(dir, "SHA256SUMS"), sums.join("\n") + "\n");
  return { corpus, dir, f };
}

test("the offline reader checks scope and hashes and never opens excluded schedules", async (t) => {
  const { corpus, dir } = await setupOffline(t);
  const verified = await checkExamples(corpus, dir);
  assert.equal(verified.programs.length, 1);
  assert.equal(
    verified.sampleSha256,
    createHash("sha256")
      .update(JSON.stringify([corpus.cases[0]]))
      .digest("hex"),
  );
  assert.equal(verified.publishedAt, corpus.publishedAt);
  await assert.rejects(
    checkExamples({ ...corpus, publication: "wrong" }, dir),
    /publication/i,
  );
  await assert.rejects(
    checkExamples(
      {
        ...corpus,
        cases: [corpus.cases[0], { id: 44, sample: "holdout", version: 10 }],
      },
      dir,
    ),
    /sample/i,
  );
  await writeFile(join(dir, "workload-COL-1272-UGRD.json"), "{}");
  await assert.rejects(checkExamples(corpus, dir), /SHA256.*workload/);
  await writeFile(join(dir, "tree-44-102.json"), "{}");
  await assert.rejects(checkExamples(corpus, dir), /SHA256/);
});

async function solverFixture(t, rules = []) {
  const { corpus, dir, f } = await setupOffline(t, rules);
  const identity = {
    id: 44,
    code: "TEST-BS",
    title: f.tree.program.title,
    college: f.tree.program.college,
    version: 102,
    versionLabel: f.tree.version.label,
    sample: "development",
  };
  const item = { ...identity, scenario: { tracks: {} } };
  for (const key of ["terms", "units", "minimum", "edges", "milestones"])
    Object.defineProperty(item, key, {
      enumerable: true,
      get: () => assert.fail("opened a manual label " + key),
    });
  corpus.cases[0] = item;
  const options = {
    start: "1268",
    count: 8,
    forecast: true,
    summer: false,
    limit: 18,
    sensitive: [],
    heavyLimit: 20,
    honors: false,
    priorCredits: 0,
    degree: {
      entry: "1268",
      admission: "1268",
      graduation: "1302",
      education: "auto",
      entryReady: true,
      complete: true,
      target: 121,
      tracks: {},
    },
  };
  const periods = [
    "1268",
    "1272",
    "1278",
    "1282",
    "1288",
    "1292",
    "1298",
    "1302",
  ];
  const plan = {
    publication: corpus.publication,
    limited: true,
    priorCredits: 0,
    terms: periods.map((term, i) => ({
      term,
      load: i === 0 || i === 3 ? 3 : 0,
      knownCredits: i === 0 ? 3 : 0,
      locked: 0,
    })),
    picks: [
      {
        term: "1268",
        observedTerm: "1268",
        code: early,
        credits: 3,
        review: [],
        prerequisites: [],
      },
      {
        term: "1282",
        observedTerm: "1272",
        code: late,
        credits: null,
        estimatedHours: 3,
        review: ["Confirm restrictions"],
        conditional: true,
        prerequisites: [early],
      },
    ],
    gaps: [{ kind: "manual", path: "0", title: "Admission" }],
    checks: [{ kind: "condition", path: "0", title: "Permission" }],
  };
  const { id, code, title, college, career, category, degree, hold } =
    f.tree.program;
  const result = {
    ...identity,
    program: { id, code, title, college, career, category, degree, hold },
    options,
    plan,
  };
  const report = {
    manifest: {
      format: 1,
      edition: corpus.edition,
      publication: corpus.publication,
      publishedAt: corpus.publishedAt,
      cohort: "development",
      scenario: "default",
      campus: "COL",
      career: "UGRD",
    },
    results: [result],
    get rows() {
      assert.fail("opened grades");
    },
    get summary() {
      assert.fail("opened summary");
    },
  };
  const check = () => checkExamples(corpus, dir, "development", report);
  return { report, result, plan, check };
}

test("a saved solver report audits only public questions and raw picks, with forecast and solver remarks separated", async (t) => {
  const { check } = await solverFixture(t, [clause(course(early))]);
  const audit = await check();
  assert.equal(audit.mode, "solver");
  assert.equal(audit.scenario, "default");
  assert.equal(audit.counts.error, 0);
  assert.equal(audit.solver.published, 1);
  assert.equal(audit.solver.forecast, 1);
  assert.equal(audit.solver.publishedHours, 3);
  assert.equal(audit.solver.estimatedHours, 3);
  assert.equal(audit.solver.conditional, 1);
  assert.equal(audit.solver.reviewed, 1);
  assert.deepEqual(audit.solver.gaps, { manual: 1 });
  assert.deepEqual(audit.solver.checks, { condition: 1 });
  assert.equal(audit.byKind.review.target_gap, 1);
  assert.equal(audit.programs[0].solver.terms[3].observed, "1272");
  assert.equal(audit.programs[0].solver.reviews[0].code, late);
  assert.equal(audit.programs[0].solver.limited, true);
});

test("independent checks catch missing prerequisites, same-term requirements and directional exclusions even if solver metadata claims success", async (t) => {
  const exclude = clause(null, "exclusion", {
    parse: "mentions_only",
    text: "Not open to students with credit for CSE 1223.",
    mentions: [early],
  });
  const { check, plan } = await solverFixture(t, [
    clause(course(other)),
    clause(course(early), "concurrent"),
    exclude,
  ]);
  plan.picks[1].review = [];
  plan.picks[1].prerequisites = [other];
  const audit = await check();
  for (const kind of [
    "prerequisite",
    "concurrent",
    "exclusion",
    "unsupported_dependency",
  ]) {
    const f = audit.programs[0].findings.find((f) => f.kind === kind);
    assert.equal(f?.severity, "error", kind);
    assert.equal(f.term, "1282");
    assert.equal(f.code, late);
    assert.equal(audit.byKind.error[kind], 1);
  }
  const exclusion = audit.programs[0].findings.find(
    (f) => f.kind === "exclusion",
  );
  assert.deepEqual(exclusion.relatedPlacements, [
    { code: early, term: "1268" },
  ]);
  assert.equal(exclusion.verbatimReview, false);
});

test("reported terms, credit provenance, acquired standing and totals must be coherent", async (t) => {
  const { plan, check } = await solverFixture(t);
  Object.assign(plan.picks[1], {
    credits: 4,
    observedTerm: "1268",
    minimumPrior: 30,
  });
  plan.terms[0].knownCredits = 0;
  const audit = await check();
  for (const key of [
    "wrong_observation",
    "forecast_credits",
    "term_load",
    "known_credits",
    "credit_mismatch",
    "standing",
  ])
    assert(audit.byKind.error[key], key);
});

test("the independent audit catches placements in blocked terms and blocked previews", async (t) => {
  const { plan, check } = await solverFixture(t);
  plan.terms[0].blocked = true;
  plan.terms[5].blocked = true;
  const periods = await check();
  assert.equal(periods.byKind.error.blocked_term, 1);
  assert.deepEqual(
    periods.programs[0].findings.find((x) => x.kind === "blocked_term").related,
    [early],
  );
  plan.blockedByExisting = true;
  delete plan.terms[0].blocked;
  assert.equal((await check()).byKind.error.blocked_plan, 1);
});

test("solver report identity, cohort, scenario and scope must match before reading placements", async (t) => {
  const { report, result, plan, check } = await solverFixture(t);
  for (const [obj, key, value] of [
    [report.manifest, "cohort", "holdout"],
    [report.manifest, "publication", "other"],
    [report.manifest, "scenario", "light"],
    [report, "results", []],
    [result, "version", 991],
    [result.program, "degree", "Other"],
    [result.options.degree, "tracks", { 0: "0.000001" }],
    [plan, "publication", "earlier"],
    [plan, "matches", [{ code: early, status: "completed" }]],
    [plan, "reservations", [{ code: early, term: "1282" }]],
    [plan, "terms", plan.terms.slice(1)],
    [plan.picks[0], "campus", "NWR"],
    [plan.picks[0], "credits", 123],
    [plan.picks[0], "code", "@CSE 1223|3"],
  ]) {
    const previous = obj[key];
    obj[key] = value;
    await assert.rejects(check());
    if (previous === undefined) delete obj[key];
    else obj[key] = previous;
  }
  report.manifest.cohort = "holdout";
  Object.defineProperty(report, "results", {
    get: () => assert.fail("opened excluded result"),
  });
  await assert.rejects(check(), /manifest|cohort/i);
});

test("bounded empty results are explicitly reported without inventing eight empty terms", async (t) => {
  const { plan, check } = await solverFixture(t);
  Object.assign(plan, { picks: [], terms: [] });
  const audit = await check();
  assert.equal(audit.byKind.review.no_plan, 1);
  assert.equal(audit.byKind.review.low_load, undefined);
  assert.equal(audit.programs.length, 1);
  assert.equal(audit.solver.forecast, 0);
  plan.gaps[0].kind = "practicum";
  await assert.rejects(check(), /practicum/i);
  plan.gaps[0].kind = "manual";
  plan.limited = false;
  await assert.rejects(check());
});

test("light scenarios enforce the reduced cap and each forecast needs matching seasonal evidence", async (t) => {
  const { plan, result, report, check } = await solverFixture(t);
  report.manifest.scenario = "light";
  Object.assign(result.options, {
    limit: 14,
    sensitive: ["MATH", "STAT", "PHYSICS"],
    heavyLimit: 1,
  });
  // The semester has evidence for early/late but no row for this third course.
  plan.picks.push({
    term: "1282",
    observedTerm: "1272",
    code: other,
    credits: null,
    estimatedHours: 12,
    review: [],
  });
  plan.terms[3].load = 15;
  const audit = await check();
  assert.equal(audit.scenario, "light");
  assert.equal(audit.byKind.error.overload, 1);
  assert.equal(audit.byKind.error.forecast_unavailable, 1);
  assert.equal(audit.byKind.error.term_load, undefined);
});

test("preference scenarios require the matching degree pace with no hard subject cap", async (t) => {
  const { report, result, check } = await solverFixture(t);
  for (const [scenario, pace] of [
    ["gentle", { quantitative: "gentle" }],
    ["coding", { coding: "gentle" }],
    ["confident", { quantitative: "confident" }],
  ]) {
    report.manifest.scenario = scenario;
    await assert.rejects(check(), /scenario/i);
    result.options.degree.pace = pace;
    assert.equal((await check()).scenario, scenario);
  }
});

test("BSSW workload requires reciprocal catalog support, a matching tree and a retained practicum gap", async (t) => {
  const { plan, result } = await solverFixture(t);
  const field = "SOCWORK 4189",
    seminar = "SOCWORK 4188.01";
  const concurrent = (code) =>
    clause(course(code), "concurrent", { mentions: [code] });
  const { tree, catalog } = fixture(
    { title: "Autumn Year 4", children: [seminar, field] },
    {
      terms,
      [field]: {
        tags: [],
        status: "variable",
        credits: null,
        min: 1,
        max: 10,
        rules: [concurrent(seminar)],
      },
      [seminar]: {
        tags: [],
        credits: 1,
        min: 1,
        max: 1,
        rules: [concurrent(field)],
      },
    },
  );
  Object.assign(result.program, { code: "SOCWORK-BS", college: "Social Work" });
  Object.assign(result, { code: result.program.code, versionLabel: "AU2024" });
  result.options.degree.target = 120;
  const horizon = plan.terms.map((t) => t.term);
  const row = plan.terms[6];
  Object.assign(row, {
    load: 1,
    reservedHours: 5,
    practicum: {
      code: field,
      hours: 5,
      seminar,
      path: tree.nodes[2].path,
      other: "discarded",
    },
  });
  plan.terms[0].load = plan.terms[0].knownCredits = plan.terms[3].load = 0;
  plan.gaps = [{ kind: "practicum", path: row.practicum.path, title: field }];
  plan.picks = [
    {
      code: seminar,
      path: tree.nodes[1].path,
      term: row.term,
      observedTerm: "1268",
      credits: null,
      estimatedHours: 1,
      conditional: true,
      review: [],
    },
  ];
  const check = () =>
    auditSolverPlan(
      result,
      "default",
      { tracks: {} },
      {
        tree,
        program: result.program,
        catalog,
        horizon,
        target: 120,
        checkExample,
      },
    );
  const qa = check();
  assert.equal(qa.hours, 1);
  assert.equal(qa.solver.terms[6].reserved, 5);
  assert.equal(qa.solver.terms[6].field.other, undefined);
  assert.equal(solverSummary([qa]).reservedHours, 5);
  assert(has(qa.findings, "concurrent", "review"));
  assert(has(qa.findings, "variable_credit", "review"));
  assert.equal(errors(qa.findings).length, 0);
  for (const [obj, key, value] of [
    [row, "reservedHours", 6],
    [row.practicum, "path", "bad"],
    [plan, "gaps", []],
    [plan.picks[0], "conditional", false],
    [plan, "gaps", [...plan.gaps, ...plan.gaps]],
    [
      plan,
      "terms",
      plan.terms.map((t) =>
        t === row
          ? { ...t, practicum: undefined, reservedHours: undefined }
          : t,
      ),
    ],
    [tree.nodes[2], "options", ["SOCWORK 1200"]],
    [
      catalog.offerings.find((o) => o.code === seminar && o.term === "1268"),
      "rules",
      [],
    ],
  ]) {
    const old = obj[key];
    obj[key] = value;
    assert.throws(check, /field|practicum/i);
    obj[key] = old;
  }
});

test("a hard subject cap cannot be bypassed by dropping or clearing saved heavy flags", async (t) => {
  const { plan, result } = await solverFixture(t);
  const subjects = ["MATH 1151", "STAT 1450.01"];
  const offerings = subjects.map((code) => row(code, "1268"));
  Object.assign(result.options, { sensitive: ["MATH", "STAT"], heavyLimit: 1 });
  const horizon = plan.terms.map((t) => t.term);
  plan.terms[3].load = 0;
  Object.assign(plan.terms[0], { load: 6, knownCredits: 6, heavy: 0 });
  for (const heavy of [false, undefined]) {
    plan.picks = subjects.map((code) => ({
      code,
      term: "1268",
      observedTerm: "1268",
      credits: 3,
      review: [],
      heavy,
    }));
    const audit = auditSolverPlan(
      result,
      "math",
      { tracks: {} },
      {
        program: result.program,
        catalog: { publication: plan.publication, terms, offerings },
        horizon,
        target: 121,
        checkExample,
      },
    );
    assert(has(audit.findings, "heavy_limit", "error"));
    assert(has(audit.findings, "heavy_count", "error"));
  }
});

test("a math scenario distinguishes the recorded heavy-course limit from the ordinary credit cap", async (t) => {
  const { report, plan, result, check } = await solverFixture(t);
  report.manifest.scenario = "math";
  Object.assign(result.options, { sensitive: ["MATH", "STAT"], heavyLimit: 1 });
  plan.picks[0].heavy = true;
  plan.picks.push({
    code: late,
    term: "1268",
    observedTerm: "1268",
    credits: 3,
    review: [],
    heavy: true,
  });
  Object.assign(plan.terms[0], { load: 6, knownCredits: 6, heavy: 1 });
  const audit = await check();
  assert.equal(audit.byKind.error.heavy_count, 1);
  assert.equal(audit.byKind.error.heavy_limit, 1);
  assert.equal(audit.byKind.error.repeat, 1);
  assert.equal(audit.byKind.error.overload, undefined);
});
