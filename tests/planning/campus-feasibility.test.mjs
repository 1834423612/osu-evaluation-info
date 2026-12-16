import assert from "node:assert/strict";
import test from "node:test";
import { campusFeasibility } from "../../src/lib/planning/campus-feasibility.ts";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { fixture, record, rule } from "./reference-fixtures.mjs";

const a = "TEST 1111",
  b = "TEST 2222",
  c = "TEST 3333",
  d = "TEST 4444";
const any = rule("anyxof", 1);
function example(children, local = [a], options = {}) {
  const f = fixture(
    { children },
    {
      campus: "MNS",
      terms: ["1268", "1272"],
      options: {
        start: "1268",
        count: 4,
        limit: 18,
        forecast: true,
        degree: {
          entry: "1268",
          graduation: "1282",
          education: "legacy",
          admission: "admitted",
        },
        ...options,
      },
    },
  );
  Object.assign(f.tree.program, {
    id: 918,
    code: "INFOSYS-BS",
    category: "major",
    college: "Business",
    degree: "Bachelor of Science",
    campuses: ["MNS", "COL"],
  });
  f.catalog.programId = 918;
  f.catalogs = [
    {
      ...f.catalog,
      campus: "COL",
      offerings: f.catalog.offerings.map((r) => ({ ...r, campus: "COL" })),
    },
  ];
  f.catalog.offerings = f.catalog.offerings.filter((r) =>
    local.includes(r.code),
  );
  return f;
}
const inspect = (f) => campusFeasibility(f, solveReference(f));

test("the official stay-at-campus route is independent of local sections, a comparison does not authorize a move", () => {
  const f = example([a, b]);
  const before = JSON.stringify(f);
  const result = inspect(f);
  assert.equal(result.initial.state, "columbus-required");
  assert.deepEqual(
    result.requirements.map((r) => r.current.state),
    ["published", "elsewhere"],
  );
  assert.equal(result.requirements[1].current.evidence[0].campus, "COL");
  assert.equal(result.transition.term, null);
  assert.equal(JSON.stringify(f), before);
});
test("an elective is one decision, even with nested alternatives, incomplete memberships and simultaneous credit floors", () => {
  const f = example(
    [
      { title: "Choice", rules: [any], children: [{ children: [c, d] }, a] },
      {
        title: "Six credits",
        rules: [any, rule("minxunits", 6, "credits")],
        children: [b, c, d],
      },
      { title: "Informational", check: true, children: [b] },
      {
        title: "Optional",
        rules: [rule("anyxof", 1, "children", { comparison: "if_needed" })],
        children: [c],
      },
    ],
    [a, b],
  );
  const { requirements } = inspect(f);
  assert.equal(requirements.length, 2);
  assert.deepEqual(
    requirements[0].current.evidence.map((r) => r.code),
    [a],
  );
  assert.equal(requirements[1].current.state, "elsewhere");
  assert.equal(requirements[1].current.evidence.length, 2);
  assert.equal(requirements[1].limits.credits, 6);
});
test("a completed course, test credit or current attempt covers the applicable branch, never an unselected suggestion or failure", () => {
  const f = example([{ options: [a, b] }, c, d], []);
  record(f, a, "completed");
  f.plan.semesters.at(-1).creditOrigin = "exam";
  record(f, c, "in-progress", "Spring2026");
  record(f, d, "failed", "Spring2026");
  record(f, d, "planned", "Autumn2026", 3, { evidenceRole: "option" });
  assert.deepEqual(
    inspect(f).requirements.map((r) => r.codes),
    [[d]],
  );
});
test("campus phases use the requested term, use the same season only, and leave opt-in alternatives scoped to Columbus", () => {
  const f = example([a, b], [a], {
    campuses: { 1278: "COL", 1282: "COL" },
    regional: ["MNS"],
    regionalFrom: "1282",
  });
  f.catalogs[0].offerings = f.catalogs[0].offerings.filter(
    (r) => r.code === b && r.term === "1268",
  );
  const result = inspect(f);
  assert.deepEqual(
    result.phases.map((p) => p.allowed),
    [["MNS"], ["COL"], ["COL", "MNS"]],
  );
  const course = result.requirements[1];
  assert.equal(course.stay.state, "elsewhere");
  assert.equal(course.current.state, "forecast");
  assert.deepEqual(
    course.phases.map((p) => p.state),
    ["elsewhere", "forecast", "missing"],
  );
  assert.equal(course.current.evidence[0].observedTerm, "1268");
  assert.equal(course.current.evidence[0].term, "1278");
  assert.equal(result.transition.term, "1278");
  f.options.forecast = false;
  assert.equal(inspect(f).requirements[1].phases[1].state, "unpublished");
});
test("a missing section, unreadable credits, and incomplete catalogs have distinct outcomes", () => {
  const f = example([a, b, c, d], [a, b, c]);
  f.catalogs = [];
  f.catalog.offerings.find((r) => r.code === a).verifiedRules = false;
  f.catalog.offerings = f.catalog.offerings.filter(
    (r) => r.code !== a || r.term === "1268",
  );
  f.catalog.offerings.push(...f.catalog.offerings.filter((r) => r.code === b));
  for (const r of f.catalog.offerings) if (r.code === c) r.status = "variable";
  assert.deepEqual(
    inspect(f).requirements.map((r) => r.current.state),
    ["review", "review", "review", "missing"],
  );
  f.options.campuses = { 1268: "LMA" };
  f.options.count = 1;
  assert.equal(inspect(f).requirements[0].current.state, "review");
});
test("an existing personal selection keeps its actual campus even when its elective group has a local option", () => {
  const f = example([{ options: [a, b] }]);
  record(f, b, "planned", "Autumn2026", 3, { userStatus: "registered" });
  f.plan.schedule.campuses = { Autumn2026: "MNS" };
  let result = inspect(f);
  assert.equal(result.requirements[0].current.state, "published");
  assert.equal(result.selected[0].state, "elsewhere");
  assert.equal(result.selected[0].campus, "MNS");
  f.plan.schedule.campuses.Autumn2026 = "COL";
  result = inspect(f);
  assert.equal(result.selected[0].state, "conflict");
  assert.equal(result.selected[0].campus, "COL");
});
test("a saved secondary section requires the correct home, timetable, opt-in and matching fixed hours", () => {
  const f = example([a], [a], { campuses: { 1268: "COL" }, regional: ["MNS"] });
  const proof = {
    term: "Autumn2026",
    homeCampus: "COL",
    campus: "MNS",
    career: "UGRD",
    hours: 3,
  };
  record(f, a, "planned", "Autumn2026", 3, { catalogPlacement: proof });
  assert.equal(inspect(f).selected[0].state, "published");
  f.options.regionalFrom = "1272";
  assert.equal(inspect(f).selected[0].state, "conflict");
  delete f.options.regionalFrom;
  proof.hours = 4;
  assert.equal(inspect(f).selected[0].state, "conflict");
});
test("the 30-hour proxy excludes exams, unverified transfer, duplicate attempts, and the incoming Columbus semester", () => {
  const f = example([a], [a], {
    priorCredits: 98,
    campuses: { 1272: "COL", 1278: "COL", 1282: "COL" },
  });
  f.options.degree.entry = "1258";
  for (let i = 0; i < 9; i++)
    record(f, "TEST 20" + (10 + i), "completed", "Spring2026");
  record(f, "TEST 2010", "completed", "Spring2026");
  record(f, "TEST 4001", "completed", null, 9);
  f.plan.semesters.at(-1).creditOrigin = "exam";
  record(f, "TEST 4002", "completed", null, 7);
  f.plan.semesters.at(-1).creditOrigin = "transfer";
  record(f, a, "in-progress", "Autumn2026");
  f.plan.schedule.campuses = { Autumn2026: "MNS" };
  record(f, "TEST 4003", "in-progress", "Spring2027");
  const move = inspect(f).transition;
  assert.equal(move.earned, 27);
  assert.equal(move.projected, 3);
  assert.equal(move.exam, 9);
  assert.equal(move.transfer, 7);
  assert.equal(move.applyTerm, "1268");
  assert.equal(move.earliestTerm, "1272");
});
test("conflicting hours for one attempt cannot establish the 30th credit in either import order", () => {
  for (const [left, right, earned] of [
    [3, 2, 29],
    [2, 3, 29],
    [3, null, 27],
    [null, 3, 27],
  ]) {
    const f = example([a], [], { campuses: { 1268: "COL" } });
    f.options.degree.entry = "1258";
    for (let i = 0; i < 9; i++)
      record(f, "TEST 91" + (10 + i), "completed", "Autumn2025");
    record(f, b, "completed", "Spring2026", left);
    record(f, b, "completed", "Spring2026", right);
    const move = inspect(f).transition;
    assert.equal(move.earned, earned);
    assert.equal(move.uncertain, true);
    assert.equal(move.applyTerm, null);
    assert.equal(move.earliestTerm, null);
  }
});
test("a current course before the planning horizon projects only its supported hours", () => {
  const f = example([a], [], { campuses: { 1268: "COL" } });
  f.options.degree.entry = "1258";
  record(f, b, "in-progress", "Spring2026", 4);
  record(f, b, "in-progress", "Spring2026", 2);
  record(f, c, "failed", "Spring2026", 0);
  record(f, c, "completed", "Spring2026", 3);
  record(f, c, "completed", "Spring2026", 3);
  const move = inspect(f).transition;
  assert.equal(move.earned, 3);
  assert.equal(move.projected, 2);
  assert.equal(move.uncertain, true);
});
test("a posted regional enrollment keeps its original campus within a Columbus term", () => {
  const f = example([a], [a], {
    campuses: { 1268: "COL" },
    regional: ["MNS"],
  });
  f.catalogs[0].offerings = [];
  f.plan.schedule.campuses = { Autumn2026: "COL" };
  record(f, a, "in-progress", "Autumn2026");
  f.plan.semesters[0].campus = "MNS";
  const seen = inspect(f);
  assert.equal(seen.selected[0].campus, "MNS");
  assert.equal(seen.selected[0].state, "published");
  assert.equal(seen.selected[0].evidence[0].campus, "MNS");
  assert.equal(seen.crossCampus[0].home, "COL");
  assert.deepEqual(seen.crossCampus[0].campuses, ["MNS"]);
  delete f.options.regional;
  const restricted = inspect(f);
  assert.equal(restricted.selected[0].campus, "MNS");
  assert.equal(restricted.selected[0].state, "conflict");
  assert.deepEqual(restricted.crossCampus, []);
});
test("unverified selections retain the campus to review without claiming any evidence", () => {
  const f = example([c], [c], {
    campuses: { 1268: "COL" },
    regional: ["MNS"],
  });
  f.plan.schedule.campuses = { Autumn2026: "COL" };
  record(f, a, "in-progress", "Autumn2026", 3, { evidenceRole: "unknown" });
  f.plan.semesters[0].campus = "MNS";
  record(f, b, "planned", "Autumn2026", 3, {
    evidenceRole: "unknown",
    draftCampus: { term: "Autumn2026", homeCampus: "COL", campus: "MNS" },
  });
  const selected = inspect(f).selected.filter(
    (row) => row.source !== "suggested",
  );
  assert.deepEqual(
    selected.map((row) => [row.code, row.campus, row.state, row.evidence]),
    [
      [a, "MNS", "review", []],
      [b, "MNS", "review", []],
    ],
  );
});
test("contradictory campuses for one in-progress attempt cannot select a catalog", () => {
  const f = example([a], [a], { campuses: { 1272: "COL" } });
  f.plan.schedule.campuses = { Autumn2026: "MNS" };
  for (const campus of ["MNS", "COL"]) {
    record(f, a, "in-progress", "Autumn2026");
    f.plan.semesters.at(-1).campus = campus;
  }
  const r = inspect(f);
  assert.equal(r.selected[0].state, "conflict");
  assert.deepEqual(r.selected[0].evidence, []);
  assert.equal(r.transition.projected, 0);
  assert.equal(r.transition.uncertain, true);
});
test("a stale draft marker cannot claim a new home offering or advance the move", () => {
  for (const stale of [
    { draftCampus: { term: "Autumn2026", homeCampus: "COL", campus: "MNS" } },
    { draftCampus: { term: "Spring2027", homeCampus: "COL", campus: "MNS" } },
    {
      studySuggestion: {
        term: "Spring2027",
        observedTerm: "1272",
        kind: "choice",
      },
    },
  ]) {
    const f = example([a], [a], { campuses: { 1272: "COL" } });
    f.plan.schedule.campuses = { Autumn2026: "MNS" };
    record(f, a, "planned", "Autumn2026", null, stale);
    const result = inspect(f);
    assert.equal(result.selected[0].state, "conflict");
    assert.equal(result.transition.projected, 0);
    assert.equal(result.transition.uncertain, true);
  }
});
test("a single available track cannot hide the selected track's gaps, inherited exclusions, or manual review", () => {
  const f = example([
    {
      rules: [any],
      concentration: true,
      children: [
        { title: "First", options: [a] },
        { title: "Second", options: [b] },
      ],
    },
    { excluded: [a], children: [{ options: [a, c] }] },
    {
      title: "Advisor",
      rules: [rule("staticonly", 1, "courses", { manual: true })],
      options: [a],
    },
  ]);
  f.options.degree.tracks = { 0.000001: "0.000001.000002" };
  const result = inspect(f);
  assert.deepEqual(
    result.requirements.map((r) => r.current.state),
    ["elsewhere", "elsewhere", "review"],
  );
  assert.deepEqual(result.requirements[0].codes, [b]);
  assert.deepEqual(result.requirements[1].codes, [c]);
});

test("an active outside-major choice and a projected shorthand stay separate from unselected alternatives", () => {
  const f = example(
    [{ options: ["STAT 1430.01", "STAT 1430.02"] }],
    ["STAT 1430.01", "STAT 1430.02"],
  );
  record(f, "STAT 1430", "planned", "Autumn2027", 4);
  record(f, "ART 1000", "planned", "Autumn2026");
  record(f, "ART 1001", "planned", "Autumn2026");
  f.plan.schedule.campuses = { Autumn2026: "MNS", Autumn2027: "MNS" };
  f.plan.schedule.groups = [
    {
      kind: "alternatives",
      term: "Autumn2026",
      id: "group",
      title: "Alternatives",
      courseIds: ["course-2", "course-3"],
      selectedCourseId: "course-2",
    },
  ];
  const result = inspect(f);
  assert.deepEqual(
    result.selected
      .filter((r) => r.source === "planned")
      .map((r) => [r.code, r.state]),
    [
      ["STAT 1430", "review"],
      ["ART 1000", "missing"],
    ],
  );
});
test("pre-entry hours and ambiguous credits do not prove 30 after high school, approved status cannot turn a forecast into an exact match", () => {
  const f = example([a], [], { campuses: { 1278: "COL", 1282: "COL" } });
  f.options.degree.campusApproved = true;
  record(f, "TEST 3010", "completed", "Spring2026", 15);
  record(f, "TEST 3011", "completed", "Autumn2026", 15);
  f.plan.semesters.at(-1).creditOrigin = "unknown";
  f.plan.schedule.campuses = { Autumn2026: "MNS", Spring2026: "MNS" };
  const result = inspect(f);
  assert.equal(result.transition.earned, 0);
  assert.ok(result.transition.uncertain);
  assert.equal(result.requirements[0].current.state, "forecast");
});
test("a proven university survey and partially met six-credit elective group preserve personal evidence", () => {
  const f = example(
    [
      { title: "University Survey", options: ["BUSADM 1100"] },
      {
        title: "Six credits",
        rules: [any, rule("minxunits", 6, "credits")],
        children: [a, b, c],
      },
    ],
    [b],
  );
  record(f, "EXP 1100.01", "completed", "Spring2026", 1);
  record(f, a, "completed", "Spring2026", 3);
  const result = inspect(f);
  assert.deepEqual(
    result.requirements.map((r) => r.title),
    ["Six credits"],
  );
  assert.deepEqual(result.requirements[0].progress, [a]);
  assert.deepEqual(
    result.requirements[0].current.evidence.map((r) => r.code),
    [b],
  );
});
test("a precise secondary placement needs its own semester and permission, even when the same course is available at home", () => {
  const f = example([a], [a], {
    campuses: { 1268: "COL", 1272: "COL", 1278: "COL", 1282: "COL" },
    regional: ["MNS"],
  });
  record(f, a, "planned", "Autumn2026", 3, {
    catalogPlacement: {
      term: "Autumn2026",
      homeCampus: "COL",
      campus: "MNS",
      career: "UGRD",
      hours: 3,
    },
  });
  const result = inspect(f);
  assert.equal(result.selected[0].campus, "MNS");
  assert.deepEqual(
    result.crossCampus.map((row) => [
      row.term,
      row.home,
      row.campuses,
      row.majorityAway,
    ]),
    [["1268", "COL", ["MNS"], true]],
  );
  delete f.options.regional;
  assert.deepEqual(inspect(f).crossCampus, []);
});
test("the official degree listing alone is not a complete catalog, and missing campus data cannot prove the other campus is required", () => {
  const f = example([a], [], { count: 1, campuses: { 1268: "LMA" } });
  const result = inspect(f);
  assert.equal(result.requirements[0].current.state, "review");
  assert.equal(result.requirements[0].stay.state, "elsewhere");
});

test("a current transcript attempt takes precedence over a comparison campus, and a selected course of uncertain origin needs review", () => {
  const f = example([a, b], []);
  record(f, a, "in-progress", "Autumn2026");
  record(f, b, "planned", "Autumn2026", 3, { evidenceRole: "unknown" });
  f.plan.schedule.campuses = { Autumn2026: "MNS" };
  const result = inspect(f);
  assert.deepEqual(
    result.requirements.map((r) => r.codes),
    [[b]],
  );
  assert.deepEqual(
    result.selected
      .filter((r) => r.source !== "suggested")
      .map((r) => [r.code, r.state]),
    [
      [a, "review"],
      [b, "review"],
    ],
  );
  assert.equal(result.transition.earned, 0);
});
test("an early campus change warning never counts a Columbus semester toward its own prerequisites", () => {
  const f = example([a, b, c], [], {
    campuses: { 1268: "COL", 1272: "COL", 1278: "COL", 1282: "COL" },
  });
  f.options.degree.entry = "1258";
  for (let n = 0; n < 9; n++)
    record(f, "TEST 91" + (10 + n), "completed", "Spring2026");
  const result = inspect(f);
  assert.equal(result.transition.term, "1268");
  assert.equal(result.transition.earned, 27);
  assert.equal(result.transition.projected, 0);
  assert.equal(result.transition.applyTerm, null);
});

test("an aggregate unit floor on a chosen concentration cannot hide each mandatory course in that track", () => {
  const f = example(
    [
      {
        title: "Track",
        concentration: true,
        rules: [any, rule("minxunits", 9, "credits")],
        children: [
          {
            title: "General",
            children: [
              a,
              b,
              {
                title: "Advisor project",
                rules: [rule("staticonly", 1, "courses", { manual: true })],
              },
            ],
          },
        ],
      },
    ],
    [],
  );
  const result = inspect(f);
  assert.deepEqual(
    result.requirements
      .filter((row) => row.current.state === "elsewhere")
      .map((r) => r.codes),
    [[a], [b]],
  );
  assert.ok(
    result.requirements.some(
      (row) =>
        row.title === "Advisor project" && row.current.state === "review",
    ),
  );
});
test("reuse is conditional on an explicit sharing rule and never doubles transition credit", () => {
  const share = rule("dc", null, "courses", {
    family: "sharing",
    comparison: "unlimited_in_scope",
    wording:
      "Courses may double count without any limit with other requirements",
  });
  const f = example(
    [
      {
        title: "College",
        rules: [share, rule("anyxof", 1, "children", { comparison: "all" })],
        children: [a],
      },
      { title: "Major", options: [a, b] },
    ],
    [],
  );
  record(f, a, "completed", "Autumn2026");
  f.plan.schedule.campuses = { Autumn2026: "MNS" };
  const r = inspect(f);
  assert.deepEqual(r.requirements, []);
  assert.equal(r.transition.earned, 3);
  f.tree.nodes[1].rules.shift();
  const distinct = inspect(f);
  assert.equal(distinct.requirements.length, 1);
  assert.deepEqual(
    distinct.requirements[0].current.evidence.map((e) => e.code),
    [b],
  );
});

test("courses missing origin with a matching published section are a separate possible total, never verified hours", () => {
  const f = example([a, b, c], [a, b, c], {
    campuses: { 1272: "COL", 1278: "COL", 1282: "COL" },
  });
  f.options.degree.entry = "1258";
  for (let i = 0; i < 9; i++)
    record(f, "TEST 20" + (10 + i), "completed", "Autumn2025");
  f.plan.schedule.campuses = { Autumn2026: "MNS", Spring2027: "COL" };
  for (const [code, when] of [
    [a, "Autumn2026"],
    [b, "Autumn2026"],
    [c, "Spring2027"],
  ]) {
    record(
      f,
      code,
      "planned",
      when,
      null,
      code === a ? { userStatus: "registered" } : {},
    );
    f.plan.semesters.at(-1).creditOrigin = "unknown";
  }
  const { transition: m } = inspect(f);
  assert.equal(m.earned, 27);
  assert.equal(m.projected, 0);
  assert.equal(m.applyTerm, null);
  assert.equal(m.uncertain, true);
  assert.equal(m.pendingHours, 6);
  assert.deepEqual(
    m.pending.map((x) => [x.code, x.registered, x.term]),
    [
      [a, true, "1268"],
      [b, false, "1268"],
    ],
  );
  assert.equal(m.conditionalTerm, "1268");
  f.plan.semesters.at(-3).courses[0].repeated = true;
  assert.equal(inspect(f).transition.pendingHours, 3);
  f.plan.semesters.at(-2).courses[0].status = "in-progress";
  assert.equal(inspect(f).transition.pendingHours, 0);
});
