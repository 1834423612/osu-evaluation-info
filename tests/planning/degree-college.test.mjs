import assert from "node:assert/strict";
import test from "node:test";
import { fixture, record } from "./reference-fixtures.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import {
  collegeHours,
  upperDivision,
} from "../../src/lib/planning/degree-college.ts";

function program(codes = ["HISTORY 3120"]) {
  const f = fixture({ children: codes }, { terms: ["1268", "1272"] });
  Object.assign(f.tree.program, {
    college: "Arts and Sciences",
    code: "HISTORY-BA",
    degree: "Bachelor of Arts",
    category: "major",
  });
  Object.assign(f.options, {
    start: "1268",
    forecast: true,
    count: 4,
    limit: 18,
    degree: {
      entry: "1268",
      graduation: "1282",
      education: "auto",
      admission: "admitted",
    },
  });
  return f;
}
const view = {
  publication: "test-1",
  priorCredits: 0,
  picks: [],
  reservations: [],
};
const pick = (code, term = "1268", hours = 3) => ({
  code,
  term,
  observedTerm: term,
  credits: hours,
  campus: "COL",
  path: "0.1",
  review: [],
});
function posted(
  f,
  code,
  hours = 3,
  origin = "institutional",
  term = "Spring2026",
  extra = {},
) {
  record(f, code, "completed", term, hours, extra);
  f.plan.semesters.at(-1).creditOrigin = origin;
}

test("ASC estimates distinguish 2000-level exceptions, language and outside approvals", () => {
  const p = program().tree.program;
  for (const [status, codes] of [
    [
      "likely",
      [
        "HISTORY 3120",
        "ENGLISH 5710.01",
        "PHILOS 2500",
        "CSE 2221",
        "MATH 2153",
        "STAT 2450.01",
        "PHYSICS 2300",
        "ASTRON 2291",
        "CHEM 2510",
        "BIOCHEM 2900H",
        "EARTHSC 2206",
      ],
    ],
    [
      "excluded",
      [
        "HISTORY 2201",
        "MATH 1151",
        "GENED 4001",
        "GENED 4001H",
        "EARTHSC 2911",
        "CSE 2194.01",
        "MATH 2194H",
        "PHILOS 2501",
        "ECON 2001.01",
      ],
    ],
    [
      "review",
      [
        "SPANISH 2202",
        "FRENCH 2101.01",
        "BUSFIN 3500",
        "TEST 3500",
        "HISTORY 6000",
        "MATH 21XX",
        "",
      ],
    ],
  ])
    for (const code of codes)
      assert.equal(upperDivision(p, "1268", code), status, code);
});

test("ASC undergraduate sheets exclude legacy, other colleges, minors, unlisted credentials and unverified cohorts", () => {
  const f = program();
  const p = f.tree.program;
  for (const entry of ["1218", "1224", "1278", "bad"])
    assert.equal(upperDivision(p, entry, "MATH 2153"), "review");
  assert.equal(upperDivision(p, "1228", "MATH 2153"), "likely");
  for (const change of [
    { category: "minor" },
    { career: "GRAD" },
    { hold: true },
    { college: "Engineering" },
    { degree: "Bachelor of Unspecified Arts", code: "OTHER-BUA" },
  ]) {
    const g = program();
    Object.assign(g.tree.program, change);
    assert.equal(collegeHours(g, view), null);
  }
  const art = program();
  Object.assign(art.tree.program, {
    degree: "Bachelor of Fine Arts",
    code: "ART-BFA",
  });
  assert.match(collegeHours(art, view).source, /PPA_.*AU26/);
  f.options.degree.education = "legacy";
  assert.equal(collegeHours(f, view), null);
  f.options.degree.education = "auto";
  Object.assign(p, {
    college: "Arts & Sciences",
    degree: "Bachelor of Science",
    code: "MATH-BS",
  });
  assert.match(collegeHours(f, view).source, /BS_.*AU26/);
});

test("public options, transcript failures and matching labels cannot create earned credits", () => {
  const f = program();
  for (const [status, extra] of [
    ["completed", { evidenceRole: "option" }],
    ["completed", { evidenceRole: "unknown" }],
    ["failed", {}],
    ["withdrawn", {}],
    ["dropped", {}],
    ["unknown", {}],
  ])
    record(f, "HISTORY 3120", status, "Spring2026", 3, extra);
  const report = collegeHours(f, {
    ...view,
    priorCredits: 42,
    matched: [{ code: "HISTORY 3120" }],
    matches: [{ status: "completed", code: "HISTORY 3120" }],
  });
  assert.equal(report.unallocated, 42);
  for (const metric of [report.approved, report.upper, report.regular]) {
    assert.equal(metric.estimated, 0);
    assert.equal(metric.review, 0);
  }
});

test("reported, in-progress, exact plans, saved reservations and proposals count once per full identity", () => {
  const f = program([
    "HISTORY 3120",
    "MATH 2153",
    "ECON 4001.02",
    "SOCIOL 3400",
    "ENGLISH 3310",
  ]);
  posted(f, "HISTORY 3120");
  posted(f, "HISTORY 3120", 3, "institutional", "Autumn2025", {
    repeated: true,
  });
  record(f, "MATH 2153", "in-progress", "Summer2026", 4);
  f.plan.semesters.at(-1).creditOrigin = "institutional";
  record(f, "ECON 4001.02", "planned", "Spring2027", 12);
  record(f, "ENGLISH 3310", "planned", "Spring2028", null);
  const preview = {
    ...view,
    priorCredits: 3,
    reservations: [
      {
        term: "1282",
        observedTerm: "1272",
        code: "ENGLISH 3310",
        campus: "COL",
        hours: 3,
        alternatives: ["ENGLISH 3310"],
      },
    ],
    picks: [
      pick("HISTORY 3120"),
      pick("ECON 4001.02", "1272"),
      pick("SOCIOL 3400"),
      {
        ...pick("ENGLISH 3310", "1282", null),
        observedTerm: "1272",
        estimatedHours: 3,
      },
    ],
  };
  const report = collegeHours(f, preview);
  assert.deepEqual(report.upper, {
    minimum: 39,
    earned: 3,
    planned: 10,
    forecast: 3,
    estimated: 16,
    review: 0,
  });
  assert.equal(report.approved.estimated, 16);
  assert.equal(report.regular.estimated, 16);
  assert.deepEqual(report.upperExceptions, ["MATH 2153"]);
  assert.equal(report.unallocated, 0);
});

test("outside college, transfer, exam and uncertain origins cannot silently raise confirmed estimates", () => {
  const f = program();
  posted(f, "MATH 2153", 4, "transfer", null);
  posted(f, "HISTORY 3120", 3, "exam", null);
  posted(f, "STAT 3450", 2, "unknown", null);
  posted(f, "SPANISH 2202");
  posted(f, "BUSFIN 3500");
  posted(f, "GENED 4001", 1);
  posted(f, "MATH 1075", 4);
  posted(f, "ENGLISH 1109", 4);
  const report = collegeHours(f, { ...view, priorCredits: 24 });
  assert.equal(report.upper.estimated, 0);
  assert.equal(report.upper.review, 15);
  assert.deepEqual(report.upperExceptions, []);
  assert.equal(report.approved.earned, 4);
  assert.equal(report.approved.review, 12);
  assert.equal(report.regular.earned, 7);
  assert.equal(report.regular.review, 2);
  assert.equal(report.unallocated, 0);
});

test("wrong campus, stale proof, unselected alternatives and outside-term plans do not supply usable hours", () => {
  const f = program(["HISTORY 3120", "MATH 2153", "CHEM 2510", "ECON 4001.02"]);
  record(f, "HISTORY 3120", "planned", "Autumn2026", 3, {
    catalogPlacement: {
      term: "Autumn2026",
      campus: "MNS",
      career: "UGRD",
      hours: 3,
    },
  });
  record(f, "MATH 2153", "planned", "Autumn2026", 4);
  record(f, "CHEM 2510", "planned", "Autumn2026", 4);
  f.plan.schedule.groups = [
    {
      kind: "alternatives",
      term: "Autumn2026",
      courseIds: ["course-2", "course-3"],
      selectedCourseId: "course-3",
    },
  ];
  record(f, "ECON 4001.02", "planned", "Autumn2025", 4);
  posted(f, "PSYCH 3313", 3, "institutional", "Autumn2029");
  const report = collegeHours(f, {
    ...view,
    picks: [{ ...pick("MATH 2153"), campus: "MNS" }],
  });
  assert.equal(report.upper.estimated, 3);
  assert.deepEqual(report.unknownCodes.sort(), ["HISTORY 3120", "MATH 2153"]);
});

test("real solver proposals preserve the distinction between seasonal forecasts and posted hours", () => {
  const f = program(["HISTORY 3120", "MATH 2153"]);
  f.options.start = "1278";
  f.options.count = 2;
  const preview = solveReference(f);
  const report = collegeHours(f, preview);
  assert.equal(report.upper.forecast, 6);
  assert.equal(report.upper.earned, 0);
  assert.equal(report.upper.planned, 0);
  assert.equal(report.upper.minimum, 39);
  assert.equal(report.regular.minimum, 30);
  assert.equal(report.approved.minimum, 111);
});

test("published cross-lists share college hours; separate decimal courses retain their own identities", () => {
  const f = program();
  for (const code of [
    "COMPSTD 2264",
    "ENGLISH 2264",
    "ENGLISH 4564.01",
    "ENGLISH 4564.02",
  ])
    posted(f, code);
  const report = collegeHours(f, { ...view, priorCredits: 12 });
  assert.equal(report.approved.earned, 9);
  assert.equal(report.upper.earned, 6);
  assert.equal(report.regular.earned, 9);
});

test("an outside course needs an actual GE allocation, never just a public GE tag", () => {
  const f = program(["BUSFIN 3500"]);
  for (const row of f.catalog.offerings) row.tags = ["T2"];
  posted(f, "BUSFIN 3500");
  const row = {
    key: "T2",
    tag: "T2",
    state: "completed",
    codes: ["BUSFIN 3500"],
    conditional: false,
    source: ["catalog"],
  };
  const p = { ...view, priorCredits: 3, degree: [row] };
  assert.equal(collegeHours(f, p).approved.estimated, 0);
  row.source = ["audit"];
  assert.equal(collegeHours(f, p).approved.earned, 3);
  assert.equal(collegeHours(f, p).upper.earned, 3);
  assert.equal(
    collegeHours(f, { ...p, publication: "stale" }).approved.estimated,
    0,
  );
});

test("undated credits with no reported origin and inconsistent duplicate awards stay uncertain", () => {
  const f = program();
  record(f, "ECON 4001.02", "completed", null, 3);
  posted(f, "HISTORY 3120", 4);
  posted(f, "HISTORY 3120", 2);
  const report = collegeHours(f, { ...view, priorCredits: 5 });
  assert.equal(report.upper.earned, 0);
  assert.equal(report.upper.review, 5);
  assert.equal(report.regular.earned, 0);
  assert.equal(report.priorConflict, false);
});

test("a tentative published option and an uncertain variable load must not inflate fixed plans", () => {
  const f = program(["ART 3000", "HISTORY 3120"]);
  for (const row of f.catalog.offerings)
    if (row.code === "ART 3000")
      Object.assign(row, { status: "variable", credits: null, min: 1, max: 6 });
  const report = collegeHours(f, {
    ...view,
    picks: [pick("ART 3000"), { ...pick("HISTORY 3120"), conditional: true }],
  });
  assert.deepEqual(report.unknownCodes, ["ART 3000"]);
  assert.equal(report.upper.earned, 0);
  assert.equal(report.upper.planned, 0);
  assert.equal(report.upper.forecast, 3);
});
