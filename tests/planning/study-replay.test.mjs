import test from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  rule,
  clause,
  course,
  record,
} from "./reference-fixtures.mjs";
import { recheck } from "../../scripts/planning/recheck-study-schedules.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { planSchema, serializePlan } from "../../src/lib/planning/model.ts";

function limited() {
  const terms = ["1272", "1278"];
  const input = fixture(
    { children: ["TEST 2100"] },
    {
      terms,
      options: {
        start: "1272",
        count: 2,
        sensitive: [],
        heavyLimit: 20,
        limit: 5,
        degree: {
          entry: "1268",
          graduation: "1278",
          admission: "admitted",
          education: "auto",
          target: 12,
          complete: true,
        },
      },
    },
  );
  Object.assign(input.tree.program, {
    degree: "Bachelor of Science",
    college: "Example",
    category: "major",
  });
  for (const [code, credits] of [
    ["ENR 3311", 3],
    ["MUSIC 3312", 3],
    ["HISTORY 2212", 2],
  ])
    input.catalog.offerings.push(
      ...fixture(code, { terms, [code]: { credits } }).catalog.offerings,
    );
  return input;
}
function fragmented() {
  const input = limited();
  input.options.degree.target = 14;
  for (const code of ["HISTORY 3500", "HISTORY 3501", "HISTORY 3502"]) {
    input.catalog.offerings.push(
      ...fixture(code, {
        terms: ["1272", "1278"],
        [code]: { credits: 2 },
      }).catalog.offerings,
    );
  }
  return input;
}

test("R residual search packs both two-credit vacancies before a round trip", () => {
  const input = fragmented();
  const before = structuredClone(input);
  const p = solveReference(input);
  assert.equal(p.budget.projected, 10);
  assert.equal(p.budget.remaining, 4);
  assert.deepEqual(
    p.terms.map((t) => t.load),
    [5, 5],
  );
  assert.equal(
    p.picks.filter((x) => x.credits === 2 && x.conditional).length,
    2,
  );
  assert.equal(p.picks.filter((x) => x.code === "TEST 2100").length, 1);
  assert.equal(recheck(input, p).state, "stable");
  assert.deepEqual(before, input);
  assert.equal(save(input, p, { drafts: false }).allocations.length, 1);
  for (const nodes of [0, 10, 33, 36, 50, 300]) {
    const q = solveReference(input, { nodes });
    assert.ok(q.expanded <= nodes);
    assert.equal(q.report.counters.expanded, q.expanded);
  }
});

test("R residual witness cannot be substituted or extended beyond its compiled passes", () => {
  const input = fragmented();
  const p = solveReference(input);
  assert.equal(p.witness.refinement.length, 1);
  for (const change of [
    (r) => (r[0].original = "different"),
    (r) => (r[0].residual = "different"),
    (r) => r[0].retained.pop(),
    (r) => r[0].retained.push("TEST 9999"),
    (r) => (r[0].width = 49),
    (r) => r.push(r[0], r[0]),
  ]) {
    const tampered = structuredClone(p);
    change(tampered.witness.refinement);
    assert.throws(() => save(input, tampered), /invalid_placement/);
  }
  assert.ok(input.plan.semesters.length === 0);
});

test("R locked diagnostics preserve manual and distribution evidence while resolving the branch still open", async () => {
  const { lockedIssues } =
    await import("../../src/lib/planning/study-refinement.ts");
  const manual = { path: "0.1.2", kind: "manual", title: "Advisor" };
  const minimum = {
    path: "0.2",
    kind: "distribution",
    title: "Minimum",
    distribution: { target: 4, actual: 3 },
  };
  const blocked = { path: "0.1.1", kind: "prior", title: "TEST 3100" };
  const other = { ...blocked, title: "TEST 3200" };
  const unavailable = { path: "0.2", kind: "unavailable", title: "Minimum" };
  const issues = lockedIssues([manual, minimum, blocked], [other, unavailable]);
  assert.ok(issues.includes(manual));
  assert.ok(issues.includes(minimum));
  assert.ok(issues.includes(unavailable));
  assert.ok(
    issues.some(
      (g) => g.title === other.title && g.options.includes(blocked.title),
    ),
  );
  assert.equal(issues.filter((g) => g.path === "0.1.1").length, 1);
});

test("R successive projections cannot renew the total breadth allowance", () => {
  for (const credits of [2, 3]) {
    const f = limited();
    const terms = ["1272", "1278", "1282", "1288", "1292", "1298"];
    f.options.count = terms.length;
    f.options.limit = 15;
    f.options.degree.target = 120;
    f.options.degree.graduation = terms.at(-1);
    f.catalog.terms = terms;
    for (let c = 0; c < 40; c++) {
      const code = ["MUSIC", "ENR", "HISTORY"][c % 3] + " " + (3100 + c);
      f.catalog.offerings.push(
        ...fixture(code, { terms, [code]: { credits } }).catalog.offerings,
      );
    }
    const p = solveReference(f);
    const elective = p.picks.filter((c) =>
      c.path.startsWith("degree/elective/"),
    );
    assert.ok(elective.length >= 15);
    assert.ok(elective.length <= 20, String(elective.length));
    assert.ok(p.budget.breadth <= 54, String(p.budget.breadth));
    const reopened = solveReference({ ...f, plan: save(f, p) });
    assert.ok(p.budget.breadth + reopened.budget.breadth <= 54);
    assert.ok(
      elective.length +
        reopened.picks.filter((c) => c.path.startsWith("degree/elective/"))
          .length <=
        20,
    );
  }
});

test("R expiry during a residual pass returns the validated first assignment and discloses time", (t) => {
  const f = fragmented();
  let now = 0,
    calls = 0,
    cutoff;
  t.mock.method(performance, "now", () => {
    if (new Error().stack.includes("at refineSchedule ") && ++calls >= cutoff)
      now = 1000;
    return now;
  });
  for (cutoff of [2, 4]) {
    now = 0;
    calls = 0;
    const p = solveReference(f, { deadline: 100 });
    assert.ok(calls >= cutoff);
    assert.ok(p.limited);
    assert.ok(p.report.limitedBy.includes("time"));
    assert.ok(p.report.reasons.some((r) => r.code === "time"));
    assert.ok(!p.report.optimal);
    assert.ok(p.budget.projected <= 10);
    assert.doesNotThrow(() => save(f, p));
  }
});

function save(input, preview, options = {}) {
  let id = 0;
  const applied = applyReferenceSchedule(
    input,
    preview,
    () => "record-" + ++id,
    { acknowledge: true, drafts: true, ...options },
  );
  return planSchema.parse(JSON.parse(serializePlan(applied)));
}
test("R replay retains the same unresolved elective requirement across a full save", () => {
  const unavailable = { rules: [clause(course("TEST 9999"))] };
  const input = fixture(
    {
      options: ["TEST 1001", "TEST 1002", "TEST 1003"],
      rules: [rule("xfromcourseset", 2, "courses")],
    },
    {
      terms: ["1272"],
      options: {
        start: "1272",
        count: 1,
        limit: 8,
        sensitive: ["TEST"],
        heavyLimit: 1,
        degree: {
          entry: "1272",
          graduation: "1272",
          admission: "pending",
          education: "legacy",
        },
      },
      "TEST 1001": unavailable,
      "TEST 1002": unavailable,
    },
  );
  const preview = solveReference(input);
  assert.deepEqual(
    preview.picks.map((c) => c.code),
    ["TEST 1003"],
  );
  assert.equal(preview.gaps.length, 1);
  assert.equal(preview.gaps[0].kind, "prior");
  assert.equal(preview.gaps[0].detail, "TEST 9999");
  assert.equal(recheck(input, preview).state, "stable");
});
test("R full heavy-course slots preserve the better supported elective gap on reopen", () => {
  const input = fixture(
    {
      children: [
        {
          options: ["TEST 1001", "TEST 1002", "TEST 1003"],
          rules: [rule("xfromcourseset", 2, "courses")],
        },
        "TEST 1004",
      ],
    },
    {
      terms: ["1272", "1278"],
      options: {
        count: 2,
        sensitive: ["TEST"],
        heavyLimit: 1,
        degree: {
          entry: "1272",
          graduation: "1278",
          admission: "pending",
          education: "legacy",
          complete: true,
        },
      },
      "TEST 1001": {
        terms: ["1278"],
        rules: [
          clause({
            op: "any",
            args: [course("TEST 9999"), { op: "permission" }],
          }),
        ],
      },
      "TEST 1002": {
        terms: ["1278"],
        rules: [
          clause({
            op: "minimum_grade",
            grade: "C",
            arg: {
              op: "any",
              args: [course("TEST 1003"), course("TEST 9998")],
            },
          }),
        ],
      },
      "TEST 1003": { terms: ["1272"] },
      "TEST 1004": { terms: ["1278"] },
    },
  );
  const preview = solveReference(input);
  assert.deepEqual(
    preview.picks.map((p) => p.code),
    ["TEST 1003", "TEST 1004"],
  );
  assert.deepEqual(
    preview.gaps.map((g) => [g.kind, g.title]),
    [["prior", "TEST 1002"]],
  );
  const plan = save(input, preview);
  const reopened = solveReference({ ...input, plan });
  assert.deepEqual(reopened.picks, []);
  assert.deepEqual(reopened.gaps, preview.gaps);
  assert.equal(recheck(input, preview).state, "stable");
  input.options.heavyLimit = 2;
  const unlocked = solveReference({ ...input, plan });
  assert.deepEqual(
    unlocked.picks.map((p) => [p.code, p.conditional]),
    [["TEST 1002", true]],
  );
});
test("R replay considers a smaller elective before presenting a capped two-term plan", () => {
  const input = limited();
  const before = structuredClone(input);
  const preview = solveReference(input);
  assert.ok(preview.picks.some((p) => p.code === "HISTORY 2212"));
  assert.equal(preview.picks.length, 3);
  assert.equal(preview.budget.projected, 8);
  assert.equal(preview.budget.remaining, 4);
  assert.equal(preview.budget.earned, 0);
  assert.equal(preview.budget.placed, 0);
  assert.ok(preview.terms.every((t) => t.load <= 5 && t.locked === 0));
  assert.equal(
    preview.terms.reduce((s, t) => s + t.load, 0),
    8,
  );
  assert.equal(recheck(input, preview).state, "stable");
  assert.deepEqual(input, before);
  const saved = save(input, preview);
  assert.equal(saved.allocations.length, 1);
  assert.equal(
    saved.semesters
      .flatMap((t) => t.courses)
      .filter((c) => c.studySuggestion && c.credits === null).length,
    2,
  );
  const partial = save(input, preview, { drafts: false });
  assert.deepEqual(
    partial.semesters.flatMap((t) => t.courses).map((c) => c.subject),
    ["TEST"],
  );
});
test("R replay leaves user locks untouched and still responds to a newly available course", () => {
  const input = limited();
  input.catalog.offerings = input.catalog.offerings.filter(
    (row) => row.code !== "HISTORY 2212",
  );
  const preview = solveReference(input);
  const plan = save(input, preview);
  const before = structuredClone(plan);
  const updated = { ...limited(), plan };
  updated.catalog.publication = "new-release";
  const next = solveReference(updated);
  assert.deepEqual(
    next.picks.map((p) => p.code),
    ["HISTORY 2212"],
  );
  assert.equal(next.budget.projected, 8);
  assert.deepEqual(plan, before);
  assert.throws(() => save(updated, preview), /stale_preview/);
});
test("R replay respects a manual fixed enrollment and tight search budgets", () => {
  const input = limited();
  record(input, "TEST 2100", "planned", "Spring2027", 3);
  const p = solveReference(input);
  assert.ok(!p.blockedByExisting);
  assert.ok(p.picks.length > 0);
  assert.ok(p.picks.every((c) => c.code !== "TEST 2100"));
  assert.equal(p.terms[0].locked, 3);
  for (const nodes of [0, 1, 3, 15, 80]) {
    const r = solveReference(limited(), { nodes });
    assert.ok(r.expanded <= nodes);
    if (nodes === 0) assert.equal(r.picks.length, 0);
  }
  const expired = solveReference(limited(), { deadline: 0 });
  assert.equal(expired.picks.length, 0);
  assert.ok(expired.report.limitedBy.includes("time"));
});

test("R replay revalidates the extended route and its optional slot on every save", () => {
  const input = limited();
  const preview = solveReference(input);
  const small = preview.picks.find((p) => p.code === "HISTORY 2212");
  assert.ok(small?.conditional);
  assert.throws(
    () =>
      save(input, {
        ...preview,
        witness: { ...preview.witness, route: "other" },
      }),
    /invalid_placement/,
  );
  const moved = structuredClone(preview);
  moved.picks.find((p) => p.code === "HISTORY 2212").credits = 0;
  assert.throws(() => save(input, moved), /invalid_placement/);
  assert.throws(
    () => save(input, preview, { acknowledge: false }),
    /confirm_conditions/,
  );
  const changed = structuredClone(input);
  changed.catalog.offerings.find(
    (o) => o.code === small.code && o.term === small.term,
  ).verifiedRules = false;
  assert.throws(() => save(changed, preview), /stale_preview/);
});
test("R replay leaves uncertain electives and courses with missing prerequisites out", () => {
  for (const change of [
    { verifiedRules: false },
    { rules: [clause(course("TEST 9999"))] },
    { status: "variable", min: 1, max: 2 },
  ]) {
    const input = limited();
    for (const row of input.catalog.offerings)
      if (row.code === "HISTORY 2212") Object.assign(row, change);
    const preview = solveReference(input);
    assert.ok(preview.picks.every((p) => p.code !== "HISTORY 2212"));
    assert.ok(preview.picks.some((p) => p.code === "TEST 2100"));
  }
});

test("R replay breaks ties between unmet electives independently of placement timing", () => {
  const unavailable = clause(course("TEST 9999"));
  const input = fixture(
    {
      options: ["TEST 1001", "TEST 1002", "TEST 1003"],
      rules: [rule("xfromcourseset", 2, "courses")],
    },
    {
      terms: ["1272", "1278"],
      options: {
        start: "1272",
        count: 2,
        limit: 8,
        sensitive: ["TEST"],
        heavyLimit: 1,
        degree: {
          entry: "1272",
          graduation: "1278",
          admission: "pending",
          education: "legacy",
          complete: true,
        },
      },
      "TEST 1001": {
        terms: ["1278"],
        rules: [clause(course("TEST 1002")), unavailable],
      },
      "TEST 1002": { terms: ["1278"] },
      "TEST 1003": { terms: ["1278"], rules: [unavailable] },
    },
  );
  const preview = solveReference(input);
  assert.deepEqual(
    preview.picks.map((c) => [c.code, c.term]),
    [["TEST 1002", "1278"]],
  );
  assert.equal(preview.gaps.length, 1);
  assert.equal(preview.gaps[0].kind, "prior");
  assert.equal(preview.gaps[0].detail, "TEST 9999");
  assert.equal(recheck(input, preview).state, "stable");
  const plan = save(input, preview);
  const reopened = solveReference({ ...input, plan });
  assert.deepEqual(reopened.gaps, preview.gaps);
  const updated = structuredClone({ ...input, plan });
  updated.catalog.publication = "new-release";
  updated.catalog.offerings.find((o) => o.code === "TEST 1003").rules = [];
  updated.options.heavyLimit = 2;
  const newlyAvailable = solveReference(updated);
  assert.deepEqual(
    newlyAvailable.picks.map((c) => c.code),
    ["TEST 1003"],
  );
  assert.equal(newlyAvailable.gaps.length, 0);
  assert.throws(() => save(updated, preview), /stale_preview/);
});
