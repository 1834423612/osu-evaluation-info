import test from "node:test";
import assert from "node:assert/strict";
import { fixture, record, clause, course } from "./reference-fixtures.mjs";
import {
  solveReference,
  applyReferenceSchedule,
} from "../../src/lib/planning/reference-solver.ts";
import { planSchema } from "../../src/lib/planning/model.ts";
import {
  initialStudy,
  studyRequest,
} from "../../src/lib/planning/study-settings.ts";
import { checkDegree } from "../../src/lib/planning/degree-check.ts";
const a = "CSE 2221",
  b = "CSE 2231",
  c = "CSE 1223",
  e = "ART 2100";
function sample(spec = { children: [a, b] }, config = {}, options = {}) {
  const f = fixture(spec, {
    terms: ["1272", "1278"],
    [a]: { rules: [clause(course(c))] },
    [b]: { rules: [clause(course(a))] },
    ...config,
    options: {
      start: "1278",
      count: 3,
      forecast: true,
      limit: 18,
      heavyLimit: 20,
      sensitive: [],
      degree: {
        entry: "1268",
        graduation: "1288",
        admission: "admitted",
        education: "new",
        tracks: {},
        complete: false,
      },
      ...options,
    },
  });
  Object.assign(f.tree.program, {
    category: "major",
    college: "Arts and Sciences",
    degree: "Bachelor of Science",
  });
  return f;
}

function draft(f, code, term = "Spring2028", observedTerm = "1272") {
  return record(f, code, "planned", term, null, {
    studySuggestion: { kind: "season", term, observedTerm },
  });
}
function apply(f, r, args = {}) {
  let id = 0;
  return applyReferenceSchedule(f, r, () => "z" + ++id, {
    acknowledge: true,
    ...args,
  });
}
const all = ["1272", "1278", "1282", "1288"];
const records = (plan) => plan.semesters.flatMap((s) => s.courses);
const chain = () =>
  sample(
    { children: [a, b, c] },
    { terms: all, [b]: { terms: ["1282"], rules: [clause(course(a))] } },
    { start: "1272", count: 4 },
  );
const uncertainChain = () => {
  const f = chain();
  record(f, c, "planned", "Spring2027", null, {
    studySuggestion: {
      kind: "choice",
      term: "Spring2027",
      observedTerm: "1272",
    },
  });
  record(f, a, "planned", "Autumn2027", null);
  planSchema.parse(f.plan);
  return f;
};
const field = "SOCWORK 4189",
  fall = "SOCWORK 4188.01",
  spring = "SOCWORK 4188.02";
function fieldYear() {
  const co = (c) => clause(course(c), "concurrent");
  const input = fixture(
    {
      children: [
        {
          title: "Autumn Year 4",
          children: [{ title: "Field Seminar I", children: [fall] }, field],
        },
        {
          title: "Spring Year 4",
          children: [{ title: "Field Seminar II", children: [spring] }, field],
        },
      ],
    },
    {
      terms: ["1298", "1302"],
      options: {
        start: "1298",
        count: 2,
        limit: 6,
        heavyLimit: 20,
        degree: {
          entry: "1268",
          graduation: "1302",
          admission: "admitted",
          education: "auto",
        },
      },
      [fall]: { credits: 1, rules: [co(field)] },
      [spring]: { credits: 1, rules: [clause(course(fall)), co(field)] },
      [field]: {
        credits: null,
        title: "Field Practicum",
        status: "variable",
        min: 1,
        max: 10,
        rules: [
          clause(
            { op: "any", args: [course(fall), course(spring)] },
            "concurrent",
          ),
        ],
      },
    },
  );
  input.tree.program.code = "SOCWORK-BS";
  input.tree.program.college = "Social Work";
  input.tree.version.label = "AU2024";
  return input;
}
for (const projected of [false, true]) {
  test(
    "reopen a " +
      (projected ? "seasonal" : "published") +
      " field-year reservation without blocking the entire plan",
    () => {
      const f = fieldYear();
      if (projected) {
        f.options.forecast = true;
        f.options.start = "1308";
        f.options.degree.graduation = "1312";
      }
      const r = solveReference(f);
      const plan = apply(f, r, { drafts: true });
      const second = solveReference({ ...f, plan });
      assert.equal(second.gaps.filter((g) => g.kind === "practicum").length, 2);
      assert.ok(!second.blockedByExisting, JSON.stringify(second.gaps));
      assert.ok(
        !second.gaps.some((g) => g.kind === "prior" && g.detail === field),
      );
    },
  );
}

const regionalMove = (approved = false, site = "NWK") => {
  const f = fixture(
    { children: ["TEST 1210", "TEST 2210"] },
    { terms: ["1272", "1278"] },
  );
  Object.assign(f.tree.program, {
    degree: "Bachelor of Science",
    category: "major",
    college: "Example",
    campuses: ["MNS", "COL", "NWK"],
  });
  const ui = {
    ...initialStudy(f.plan, new Date(2026, 11, 15)),
    start: "1272",
    campus: "MNS",
    move: "1278",
    regional: [site],
    regionalFrom: "1278",
    entry: "1268",
    graduation: "1278",
    limit: "16.5",
    admission: "admitted",
    campusApproved: approved,
  };
  const prefs = { pace: {}, sensitive: [], heavyLimit: 20, interests: [] };
  const req = studyRequest(f.tree, ui, prefs, 0);
  f.options = req.options;
  function catalogFor(campus) {
    const copy = structuredClone(f.catalog);
    copy.campus = campus;
    copy.offerings = copy.offerings.filter(
      (o) =>
        (campus === "MNS" && o.code === "TEST 1210" && o.term === "1272") ||
        (campus === site && o.code === "TEST 2210" && o.term === "1278"),
    );
    for (const o of copy.offerings) o.campus = campus;
    return copy;
  }
  f.catalogs = req.compare.map(catalogFor);
  f.catalog = catalogFor(ui.campus);
  return f;
};
test("revoking transfer approval rechecks previously selected secondary campuses", () => {
  const f = regionalMove(true);
  const r = solveReference(f);
  f.plan = apply(f, r);
  f.options.degree.campusApproved = false;
  const next = solveReference(f);
  assert.ok(
    !next.matches.some((m) => m.code === "TEST 2210"),
    JSON.stringify({ gaps: next.gaps, matches: next.matches }),
  );
});
const multiple = (hours, dx = "Spring2027", dy = "Spring2027") => {
  const f = sample(
    { children: ["TEST 1100"] },
    { terms: all },
    { start: "1278", count: 3 },
  );
  const u = "HISTORY 2003";
  f.catalog.offerings.push(
    ...fixture(u, { terms: all, [u]: { tags: ["F4"], credits: 3 } }).catalog
      .offerings,
  );
  record(f, u, "completed", dx, hours[0]);
  record(f, u, "completed", dy, hours[1]);
  planSchema.parse(f.plan);
  return f;
};
const competingCampuses = (campuses) => {
  const f = multiple([3, 3]);
  const g = structuredClone(f.catalog);
  g.campus = "MNS";
  g.offerings.forEach((row) => {
    row.campus = "MNS";
    if (row.code === "HISTORY 2003") row.tags = [];
  });
  f.catalogs = [g];
  f.plan.semesters.forEach((s, i) => (s.campus = campuses[i]));
  planSchema.parse(f.plan);
  return f;
};

test("different hours for the same term must not confer 3-hour GE credit by report order", () => {
  for (const hours of [
    [1, 3],
    [3, 1],
  ]) {
    const f = multiple(hours);
    const r = solveReference(f);
    assert.equal(r.priorCredits, 1);
    assert.notEqual(r.degree.find((d) => d.key === "F4").state, "completed");
    assert.notEqual(
      checkDegree(f).find((d) => d.key === "F4").state,
      "completed",
    );
  }
});
test("a same-term campus dispute cannot confer campus-specific GE based on report order", () => {
  for (const campuses of [
    ["MNS", "COL"],
    ["COL", "MNS"],
  ]) {
    const f = competingCampuses(campuses);
    const r = solveReference(f);
    assert.notEqual(r.degree.find((d) => d.key === "F4").state, "completed");
    assert.notEqual(
      checkDegree(f).find((d) => d.key === "F4").state,
      "completed",
    );
  }
});
test("control - matching same-term GE observations still cover the Foundation once", () => {
  const f = multiple([3, 3]);
  const r = solveReference(f);
  assert.equal(r.priorCredits, 3);
  assert.equal(r.degree.find((d) => d.key === "F4").state, "completed");
});
function surveyEvidence(hours) {
  const code = "BUSADM 1100";
  const f = sample(
    {
      children: [{ title: "University Survey", options: [code] }, "TEST 1201"],
    },
    { terms: all, [code]: { credits: 1 } },
    { start: "1278", count: 3 },
  );
  for (const credits of hours)
    record(f, code, "completed", "Spring2027", credits);
  planSchema.parse(f.plan);
  return f;
}
test("a disputed survey credit cannot complete the Survey by import order", () => {
  for (const hours of [
    [0.5, 1],
    [1, 0.5],
  ]) {
    const f = surveyEvidence(hours);
    const r = solveReference(f);
    assert.equal(r.priorCredits, 0.5);
    assert.notEqual(
      r.degree.find((d) => d.key === "survey").state,
      "completed",
    );
    assert.notEqual(
      checkDegree(f).find((d) => d.key === "survey").state,
      "completed",
    );
  }
});
test("a whole institutional survey still counts once alongside a distinct transferred award", () => {
  const f = surveyEvidence([1, 3]);
  f.plan.semesters[1].creditOrigin = "transfer";
  const r = solveReference(f);
  assert.equal(r.degree.find((d) => d.key === "survey").state, "completed");
});
test("a reloaded seminar's extra practicum prerequisites remain mandatory", () => {
  const f = fieldYear();
  const first = solveReference(f);
  const plan = apply(f, first, { drafts: true });
  for (const o of f.catalog.offerings)
    if (o.code === field) o.rules.push(clause(course("SOCWORK 3501")));
  const r = solveReference({ ...f, plan });
  assert.ok(r.blockedByExisting);
  assert.ok(
    r.gaps.some((g) => g.kind === "prior" && g.detail === "SOCWORK 3501"),
  );
});
test("a seasonal course keeps exact co-requisites on recheck", () => {
  const f = sample(undefined, {
    [a]: { rules: [clause(course(c), "concurrent")] },
  });
  draft(f, a);
  const r = solveReference(f);
  assert.ok(!r.picks.some((p) => p.code === b));
  assert.ok(r.gaps.some((g) => g.kind === "prior" && g.detail === c));
});
test("secondary campus remains a provisional draft until move approval", () => {
  const f = regionalMove(false);
  const result = solveReference(f);
  const saved = apply(f, result, { drafts: true });
  const row = records(saved).find((c) => c.number === "2210");
  assert.ok(
    row?.studySuggestion &&
      row.draftCampus?.campus === "NWK" &&
      row.draftCampus.homeCampus === "COL",
  );
  assert.equal(row.catalogPlacement, undefined);
  assert.equal(row.credits, null);
  const replay = solveReference({ ...f, plan: saved });
  assert.ok(!replay.matches.some((m) => m.code === "TEST 2210"));
});
test("an untrusted transfer preview cannot gain permission by stripping its conditional flag", () => {
  const f = regionalMove(false);
  const r = solveReference(f);
  delete r.picks.find((p) => p.code === "TEST 2210").conditional;
  assert.throws(() => apply(f, r), /invalid_placement/);
});
test("a published course supported by a confirmed prior is still eligible after correcting the draft", () => {
  const f = uncertainChain();
  const current = records(f.plan)[0];
  delete current.studySuggestion;
  current.credits = 3;
  const r = solveReference(f);
  assert.ok(r.picks.find((p) => p.code === b && !p.conditional));
  assert.ok(r.matches.find((m) => m.code === a));
});
test("a saved seasonal prerequisite is valid only if the supporting course still precedes it", () => {
  for (const [status, term, available] of [
    ["completed", "Autumn2027", true],
    ["failed", "Autumn2027", false],
    ["withdrawn", "Autumn2027", false],
    ["completed", "Spring2028", false],
  ]) {
    const f = draft(sample(), a);
    record(f, c, status, term);
    planSchema.parse(f.plan);
    const r = solveReference(f);
    assert.equal(
      r.picks.some((p) => p.code === b),
      available,
      JSON.stringify({ status, term, picks: r.picks }),
    );
  }
});
test("a selected alternative still enforces its actual cross-listing exclusion", () => {
  const req = "COMPSTD 2264",
    chosen = "ENGLISH 2264";
  const f = sample(
    { children: [req, { title: "choice", options: [chosen, e] }] },
    { terms: all },
    { start: "1272", count: 4 },
  );
  record(f, e, "planned", "Spring2027", 3);
  record(f, chosen, "planned", "Spring2027", 3);
  f.plan.schedule.groups = [
    {
      id: "opt",
      kind: "alternatives",
      title: "choose one",
      term: "Spring2027",
      courseIds: ["course-1", "course-2"],
      selectedCourseId: "course-2",
    },
  ];
  planSchema.parse(f.plan);
  const r = solveReference(f);
  assert.ok(!r.picks.some((p) => p.code === req));
});
