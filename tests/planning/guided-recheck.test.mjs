import assert from "node:assert/strict";
import test from "node:test";
import {
  clause,
  course,
  fixture,
  record,
  rule,
} from "./reference-fixtures.mjs";
import { planSchema } from "../../src/lib/planning/model.ts";
import {
  academicFacts,
  evaluateDegree,
  suggestedFact,
  checkDegree,
} from "../../src/lib/planning/degree-check.ts";
import {
  applyReferenceSchedule,
  solveReference,
} from "../../src/lib/planning/reference-solver.ts";
import {
  courseCampus,
  placedCatalogEvidence,
} from "../../src/lib/planning/schedule.ts";

function guided(spec, options = {}) {
  const input = fixture(spec, options);
  Object.assign(input.tree.program, {
    category: "major",
    degree: "Bachelor of Science",
    college: "Example",
  });
  input.options.degree = {
    entry: "1272",
    graduation: "1288",
    admission: "admitted",
    education: "auto",
  };
  return input;
}

function apply(input, result, options = {}) {
  let seq = 0;
  return applyReferenceSchedule(input, result, () => "recheck-" + ++seq, {
    acknowledge: true,
    ...options,
  });
}

const restored = (plan) => planSchema.parse(JSON.parse(JSON.stringify(plan)));
const courses = (plan) =>
  plan.semesters.flatMap((semester) => semester.courses);
function independentDraft(plan, number) {
  const row = courses(plan).find((course) => course.number === number);
  assert.ok(row?.studySuggestion);
  assert.equal(row.status, "planned");
  assert.equal(row.credits, null);
  assert.equal(row.catalogPlacement, undefined);
  assert.equal(placedCatalogEvidence(plan).has(row.id), false);
  assert.equal(
    plan.allocations.some((link) => link.courseId === row.id),
    false,
  );
  return row;
}

function regionalOnly() {
  const input = guided({ children: ["TEST 1111", "TEST 1301"] });
  assert.deepEqual(input.tree.program.campuses, ["COL"]);
  const regional = structuredClone(input.catalog);
  regional.campus = "MNS";
  regional.offerings = regional.offerings
    .filter((r) => r.code === "TEST 1111")
    .map((r) => ({ ...r, campus: "MNS" }));
  input.catalog.offerings = input.catalog.offerings.filter(
    (r) => r.code !== "TEST 1111",
  );
  input.catalogs = [regional];
  input.options.regional = ["MNS"];
  input.options.regionalFrom = input.options.start;
  return input;
}

test("regional opt-in does not authorize a regional allocation to a Columbus-only program", () => {
  const input = regionalOnly();
  const result = solveReference(input);
  const pick = result.picks.find((p) => p.code === "TEST 1111");
  assert.equal(pick?.campus, "MNS");
  assert.equal(pick.conditional, true);
  const plain = apply(input, result);
  assert.deepEqual(
    courses(plain).map((row) => row.number),
    ["1301"],
  );
  const plan = restored(apply(input, result, { drafts: true }));
  const row = independentDraft(plan, "1111");
  assert.equal(plan.schedule.campuses[row.studySuggestion.term], "COL");
  assert.equal(courseCampus(plan, row, row.studySuggestion.term), "MNS");
  assert.equal(plan.allocations.length, 1);
  const replay = solveReference({ ...input, plan });
  assert.ok(!replay.matches.some((m) => m.code === "TEST 1111"));
});

function pendingPrerequisite(standing = false) {
  const pool = {
    title: "Pool",
    rules: [
      rule("xfromcourseset", 1, "courses", {
        wording: "Take one course:\nTEST 1221",
      }),
    ],
  };
  const input = guided(
    { children: [pool, "TEST 2210", ...(standing ? [] : ["TEST 1301"])] },
    {
      "TEST 2210": {
        terms: ["1278"],
        rules: [
          standing
            ? clause({ op: "standing" }, "prerequisite", {
                text: "Sophomore standing",
              })
            : clause(course("TEST 1221")),
        ],
      },
      options: { priorCredits: standing ? 27 : 0 },
    },
  );
  input.catalog.offerings.push(
    ...fixture("TEST 1221", {
      "TEST 1221": { terms: ["1272"] },
    }).catalog.offerings,
  );
  return input;
}

test("saving and reopening unresolved choices never turns their dependent drafts into linkable matches", () => {
  const input = pendingPrerequisite();
  const preview = solveReference(input);
  const plan = restored(apply(input, preview, { drafts: true }));
  independentDraft(plan, "1221");
  const row = independentDraft(plan, "2210");
  const reopened = { ...input, plan };
  const replay = solveReference(reopened);
  assert.ok(!replay.matches.some((match) => match.courseId === row.id));
  assert.ok(
    replay.matches.some((match) => match.code === "TEST 1301" && match.linked),
  );
  const fake = {
    code: "TEST 2210",
    path: preview.picks.find((p) => p.code === "TEST 2210").path,
    term: row.studySuggestion.term,
    courseId: row.id,
    linked: false,
    status: "planned",
  };
  assert.throws(
    () =>
      apply(
        reopened,
        { ...replay, matches: [...replay.matches, fake] },
        { links: [fake] },
      ),
    /invalid/,
  );
});

for (const standing of [false, true]) {
  test(
    "recheck a draft-dependent " +
      (standing ? "standing threshold" : "prerequisite") +
      " before writing exact credit",
    () => {
      const input = pendingPrerequisite(standing);
      const result = solveReference(input);
      const pick = result.picks.find((p) => p.code === "TEST 2210");
      assert.equal(pick?.conditional, true);
      assert.equal(pick.credits, 3);
      if (standing) assert.equal(pick.minimumPrior, 30);
      else assert.ok(pick.prerequisites.includes("TEST 1221"));
      // A preview flag and its display fields cannot be the authority on replay.
      delete pick.conditional;
      delete pick.minimumPrior;
      pick.prerequisites = [];
      assert.throws(
        () => apply(input, result, { drafts: true }),
        /invalid_placement/,
      );
    },
  );
}

test("reopening a seasonal draft preserves its contribution to a hard lab limit", () => {
  const input = guided(
    { children: ["TEST 1111", "TEST 2222"] },
    {
      terms: ["1268", "1272"],
      "TEST 1111": { title: "Experimental Lab" },
      "TEST 2222": { title: "Mechanics Laboratory" },
      options: { count: 1, start: "1278", forecast: true, heavyLimit: 1 },
    },
  );
  input.options.degree.pace = { laboratory: "gentle" };
  const first = solveReference(input);
  assert.equal(first.picks.length, 1);
  assert.equal(first.terms[0].heavy, 1);
  const plan = restored(apply(input, first, { drafts: true }));
  const second = solveReference({ ...input, plan });
  assert.equal(second.terms[0].locked, 3);
  assert.equal(second.terms[0].knownCredits, 0);
  assert.equal(second.terms[0].heavy, 1);
  assert.deepEqual(second.picks, []);
});

test("a retake uses semester capacity without awarding duplicate hours in the degree budget", () => {
  const input = guided("TEST 1111");
  Object.assign(input.options.degree, { target: 9, complete: true });
  for (const code of ["TEST 2200", "COMM 2200"])
    input.catalog.offerings.push(...fixture(code).catalog.offerings);
  record(input, "TEST 2200", "completed", "Autumn2026", 3);
  record(input, "TEST 2200", "planned", "Spring2027", 3, { repeated: true });
  const result = solveReference(input);
  assert.equal(result.terms[0].locked, 3);
  assert.equal(result.budget.earned, 3);
  assert.ok(result.picks.some((p) => p.code === "COMM 2200" && p.conditional));
  assert.equal(result.budget.projected, 9);
  assert.equal(result.budget.remaining, 0);
  input.options.degree.complete = false;
  const required = solveReference(input);
  assert.equal(required.budget.projected, 6);
  assert.equal(required.budget.remaining, 3);
});

test("an allowed second campus remains available when home credits exceed the term limit", () => {
  const input = guided("TEST 1111", {
    "TEST 1111": { credits: 5 },
    options: { count: 1, limit: 4 },
  });
  input.tree.program.campuses = ["COL", "MNS"];
  const regional = structuredClone(input.catalog);
  regional.campus = "MNS";
  for (const row of regional.offerings)
    Object.assign(row, { campus: "MNS", credits: 3, min: 3, max: 3 });
  input.catalogs = [regional];
  input.options.regionalFrom = input.options.start;
  assert.deepEqual(solveReference(input).picks, []);
  input.options.regional = ["MNS"];
  const result = solveReference(input);
  assert.equal(result.picks[0]?.campus, "MNS");
  assert.equal(result.picks[0]?.credits, 3);
  const plan = restored(apply(input, result));
  assert.equal(courses(plan)[0].catalogPlacement.campus, "MNS");
  assert.equal(plan.schedule.campuses.Spring2027, "COL");
});

function assignedHistory({
  status = "in-progress",
  term = "Spring2027",
  credits = 3,
  repeated = true,
} = {}) {
  const input = guided("TEST 1111");
  const { plan } = input;
  for (const id of ["a", "b"])
    plan.documents.push({
      id,
      source: "standard-audit",
      pdfOrigin: "export",
      auditMode: "official",
      catalogTerm: "Autumn2026",
    });
  plan.programs.push({
    id: "ge",
    documentId: "b",
    code: "GE",
    title: "New General Education Requirements AU2026",
    declaration: "declared",
    catalogTerm: "Autumn2026",
    appliedVersion: "AU2026",
    remainingCredits: 0,
  });
  plan.requirements.push({
    id: "foundation",
    documentId: "b",
    programId: "ge",
    parentId: null,
    hierarchyReviewed: true,
    title: "Historical and Cultural Studies",
    kind: "courses",
    minimumCourses: 1,
    minimumCredits: null,
    alternatives: [
      { subject: "HISTORY", number: "2003", evidenceRole: "option" },
    ],
    page: 1,
  });
  record(input, "HISTORY 2003", "completed", "Autumn2026", 3, {
    documentId: "a",
  });
  record(input, "HISTORY 2003", status, term, credits, {
    documentId: "b",
    repeated,
  });
  plan.allocations.push({
    courseId: "course-2",
    requirementId: "foundation",
    confirmed: true,
  });
  input.plan = restored(plan);
  return input;
}

const historyArea = (input) =>
  checkDegree(input).find((row) => row.key === "F4");

test("a confirmed audit allocation uses only its own attempt's status, date and hours", () => {
  for (const repeated of [false, true]) {
    const input = assignedHistory({ repeated });
    for (const reversed of [false, true]) {
      if (reversed) input.plan.semesters.reverse();
      const facts = academicFacts(input);
      assert.equal(facts.length, 1);
      assert.equal(facts[0].date, "1272");
      const area = historyArea(input);
      assert.equal(area.state, "in-progress");
      assert.equal(area.conditional, true);
      assert.deepEqual(area.source, ["audit"]);
    }
  }
  assert.equal(
    historyArea(assignedHistory({ credits: null })).state,
    "missing",
  );
  assert.equal(
    historyArea(assignedHistory({ term: "Spring2029" })).state,
    "missing",
  );
});

test("a second audit of the same completed attempt retains confirmed evidence exactly once", () => {
  const input = assignedHistory({
    status: "completed",
    term: "Autumn2026",
    repeated: false,
  });
  for (const reversed of [false, true]) {
    if (reversed) input.plan.semesters.reverse();
    assert.equal(academicFacts(input).length, 1);
    const area = historyArea(input);
    assert.equal(area.state, "completed");
    assert.deepEqual(area.codes, ["HISTORY 2003"]);
    assert.deepEqual(area.source, ["audit"]);
  }
  input.plan.allocations[0].confirmed = false;
  assert.equal(historyArea(input).state, "missing");
});

test("GE approval requires an audit of the applicable curriculum, even when its version is on a separate line", () => {
  const input = assignedHistory({ status: "completed" });
  const program = input.plan.programs[0];
  const document = input.plan.documents.find(
    (d) => d.id === program.documentId,
  );
  program.title = "New General Education Requirements";
  for (const source of [
    "standard-audit",
    "compact-audit",
    "expanded-audit",
    "student-plan",
    "manual",
  ]) {
    document.source = source;
    assert.equal(
      historyArea(input).state,
      source.endsWith("-audit") ? "completed" : "missing",
      source,
    );
  }
  document.source = "standard-audit";
  program.appliedVersion = "AU2028";
  assert.equal(historyArea(input).state, "missing");
  program.appliedVersion = "AU2019";
  program.title = "Legacy General Education Requirements";
  assert.equal(historyArea(input).state, "missing");
});

test("separate audits may confirm civic and foundation credit for one identical attempt", () => {
  const input = assignedHistory({
    status: "completed",
    term: "Autumn2026",
    repeated: false,
  });
  input.options.degree.graduation = "1302";
  const { plan } = input;
  plan.programs.push({
    ...plan.programs[0],
    id: "civ",
    documentId: "a",
    code: "CIV",
    title: "Civic Literacy",
  });
  plan.requirements.push({
    ...plan.requirements[0],
    id: "civic",
    documentId: "a",
    programId: "civ",
    title: "Civic Literacy",
  });
  plan.allocations.push({
    courseId: "course-1",
    requirementId: "civic",
    confirmed: true,
  });
  input.plan = restored(plan);
  const areas = checkDegree(input).filter((row) =>
    ["CIV", "F4"].includes(row.key),
  );
  assert.equal(areas.length, 2);
  for (const area of areas) {
    assert.equal(area.state, "completed");
    assert.deepEqual(area.source, ["audit"]);
  }
  input.plan.semesters[1].courses[0].status = "in-progress";
  assert.equal(historyArea(input).state, "missing");
});

function plannedHistory(other) {
  const input = guided("TEST 1111");
  for (const code of ["TEST 2200", "HISTORY 2100"])
    input.catalog.offerings.push(
      ...fixture(code, { [code]: { tags: ["F4"] } }).catalog.offerings,
    );
  record(input, "TEST 2200", "planned", "Spring2027", null, other);
  input.plan = restored(input.plan);
  return input;
}
const colProof = {
  term: "Spring2027",
  campus: "COL",
  hours: 3,
  career: "UGRD",
};

test("a stale planned placement cannot borrow the home offering's GE designation", () => {
  for (const override of [
    { campus: "MNS" },
    { term: "Autumn2027" },
    { hours: 4 },
    { career: "GRAD" },
  ]) {
    const input = plannedHistory({
      catalogPlacement: { ...colProof, ...override },
    });
    assert.equal(historyArea(input).state, "missing", JSON.stringify(override));
    const area = solveReference(input).degree.find((r) => r.key === "F4");
    assert.deepEqual(area.codes, ["HISTORY 2100"]);
    assert.equal(area.state, "suggested");
  }
  assert.equal(
    historyArea(plannedHistory({ catalogPlacement: colProof })).state,
    "planned",
  );
});

test("regional evidence requires an allowed campus and a saved suggestion stays a projection", () => {
  const location = { term: "Spring2027", campus: "MNS", homeCampus: "COL" };
  const input = plannedHistory({
    catalogPlacement: { ...colProof, ...location },
  });
  input.catalogs = [
    fixture("TEST 2200", { campus: "MNS", "TEST 2200": { tags: ["F4"] } })
      .catalog,
  ];
  input.catalog.offerings = input.catalog.offerings.filter(
    (r) => r.code !== "TEST 2200",
  );
  assert.equal(historyArea(input).state, "missing");
  input.options.regional = ["MNS"];
  assert.equal(historyArea(input).state, "suggested");
  input.tree.program.campuses.push("MNS");
  assert.equal(historyArea(input).state, "planned");
  const row = courses(input.plan)[0];
  delete row.catalogPlacement;
  row.draftCampus = location;
  row.studySuggestion = {
    kind: "choice",
    term: "Spring2027",
    observedTerm: "1272",
  };
  row.userStatus = "registered";
  input.plan = restored(input.plan);
  assert.equal(historyArea(input).state, "suggested");
  assert.equal(historyArea(input).conditional, true);
  const draft = courses(input.plan)[0];
  draft.studySuggestion.term = "Autumn2027";
  assert.equal(historyArea(input).state, "missing");
  draft.studySuggestion.term = "Spring2027";
  input.catalog.offerings.push(
    ...fixture("TEST 2200", { "TEST 2200": { tags: ["F4"] } }).catalog
      .offerings,
  );
  draft.draftCampus.term = "Autumn2027";
  assert.equal(historyArea(input).state, "missing");
});

test("a campus change for a plan does not reinterpret a transcript's campus", () => {
  const input = guided("TEST 1111");
  input.catalog.offerings.push(...fixture("HISTORY 2100").catalog.offerings);
  input.catalogs = [
    fixture("HISTORY 2100", { campus: "MNS", "HISTORY 2100": { tags: ["F4"] } })
      .catalog,
  ];
  record(input, "HISTORY 2100", "completed", "Spring2027", 3);
  input.plan.semesters[0].campus = "MNS";
  input.plan.schedule.campuses = { Spring2027: "COL" };
  input.plan = restored(input.plan);
  assert.equal(historyArea(input).state, "completed");
  assert.deepEqual(historyArea(input).source, ["catalog"]);
});

test("completed summer hours advance autumn standing and the budget with summer scheduling off", () => {
  const input = guided("TEST 2210", {
    "TEST 2210": {
      terms: ["1278"],
      rules: [
        clause({ op: "standing" }, "prerequisite", {
          text: "Sophomore standing",
        }),
      ],
    },
    terms: ["1272", "1274", "1278"],
    options: { count: 2, priorCredits: 27 },
  });
  Object.assign(input.options.degree, { graduation: "1278", target: 33 });
  record(input, "TEST 1200", "completed", "Summer2027", 3);
  input.plan = restored(input.plan);
  for (const summer of [false, true]) {
    Object.assign(input.options, { summer, count: summer ? 3 : 2 });
    const result = solveReference(input);
    assert.equal(
      result.terms.some((t) => t.term === "1274"),
      summer,
    );
    assert.equal(
      result.picks.find((p) => p.code === "TEST 2210")?.term,
      "1278",
    );
    assert.equal(result.budget.projected, 33);
    assert.equal(result.budget.remaining, 0);
  }
});

function projectedGuard(rule, subjects = ["CSE 2221", "CSE 2231"]) {
  const f = guided(
    { children: subjects },
    {
      terms: ["1272", "1278"],
      "CSE 2221": { terms: ["1272"], rules: [rule] },
      "CSE 2231": { terms: ["1278"], rules: [clause(course("CSE 2221"))] },
      options: { start: "1278", count: 3, forecast: true, limit: 15 },
    },
  );
  record(f, "CSE 2221", "planned", "Spring2028", null, {
    studySuggestion: {
      kind: "season",
      term: "Spring2028",
      observedTerm: "1272",
    },
  });
  return f;
}
test("an existing forecast still checks its observed exclusion, in both directions", () => {
  const input = projectedGuard(
    clause(null, "exclusion", {
      parse: "mentions_only",
      text: "Not open to students with credit for 1223.",
      mentions: ["CSE 1223"],
    }),
    ["CSE 1223", "CSE 2221"],
  );
  const replay = solveReference(input);
  assert.ok(!replay.picks.some((p) => p.code === "CSE 1223"));
  assert.ok(replay.gaps.length > 0);
  assert.equal(replay.terms[1].knownCredits, 0);
  assert.equal(replay.terms[1].locked, 3);
});
test("a saved forecast cannot silently waive its missing prerequisite when supporting a later course", () => {
  const f = projectedGuard(clause(course("CSE 1223")));
  const missing = solveReference(f);
  assert.ok(!missing.picks.some((p) => p.code === "CSE 2231"));
  assert.ok(missing.gaps.some((g) => g.title === "CSE 2221"));
  assert.equal(missing.blockedByExisting, true);
  record(f, "CSE 1223", "completed", "Spring2027", 3);
  const met = solveReference(f);
  assert.ok(!met.blockedByExisting);
  assert.ok(met.picks.some((p) => p.code === "CSE 2231" && p.credits === null));
});
test("a forecast recheck can use tentative standing from an earlier reservation only as a projection", () => {
  const f = projectedGuard(
    clause({ op: "standing" }, "prerequisite", { text: "Sophomore standing" }),
  );
  f.options.priorCredits = 27;
  assert.equal(solveReference(f).blockedByExisting, true);
  record(f, "CSE 1001", "planned", "Autumn2027", null, {
    studySuggestion: {
      kind: "choice",
      term: "Autumn2027",
      observedTerm: "1278",
    },
  });
  f.catalog.offerings.push(
    ...fixture("CSE 1001", { terms: ["1278"] }).catalog.offerings,
  );
  const ok = solveReference(f);
  assert.ok(!ok.blockedByExisting);
  assert.equal(ok.terms[0].knownCredits, 0);
  assert.ok(ok.picks.some((p) => p.code === "CSE 2231" && p.credits === null));
});

test("unconfirmed inputs propagate through a manual plan, including forged links on replay", () => {
  const f = guided(
    { children: ["CSE 1223", "CSE 2221", "CSE 2231"] },
    {
      "CSE 2221": { rules: [clause(course("CSE 1223"))] },
      "CSE 2231": { rules: [clause(course("CSE 2221"))] },
    },
  );
  record(f, "CSE 1223", "planned", "Spring2027", null, {
    studySuggestion: {
      kind: "choice",
      term: "Spring2027",
      observedTerm: "1272",
    },
  });
  record(f, "CSE 2221", "planned", "Autumn2027", 3);
  const preview = solveReference(f);
  assert.ok(preview.picks.find((p) => p.code === "CSE 2231")?.conditional);
  assert.deepEqual(preview.matches, []);
  const fake = {
    code: "CSE 2221",
    path: "0.000002",
    courseId: "course-2",
    term: "Autumn2027",
    status: "planned",
    linked: false,
  };
  preview.matches.push(fake);
  assert.throws(
    () => apply(f, preview, { drafts: true, links: [fake] }),
    /invalid/,
  );
  delete preview.picks[0].conditional;
  assert.throws(() => apply(f, preview), /invalid/);
});
test("conflicting planned dates cannot become fixed prerequisite or credit evidence", () => {
  const f = guided(
    { children: ["CSE 2221", "CSE 2231"] },
    { "CSE 2231": { rules: [clause(course("CSE 2221"))] } },
  );
  for (const term of ["Spring2027", "Autumn2027"])
    record(f, "CSE 2221", "planned", term, 3);
  const preview = solveReference(f);
  assert.ok(preview.gaps.some((g) => g.kind === "load_conflict"));
  assert.deepEqual(preview.matches, []);
  assert.deepEqual(preview.picks, []);
  assert.equal(preview.budget.placed, 0);
});

test("leaving a cross-list or an excluded course in the unselected column does not consume the chosen seat", () => {
  for (const excluded of [false, true]) {
    const subject = excluded ? "TEST 4300" : "COMPSTD 2264";
    const f = guided(
      {
        children: [
          subject,
          { title: "Choice", options: ["ART 2100", "ENGLISH 2264"] },
        ],
      },
      excluded
        ? {
            [subject]: {
              rules: [
                clause(null, "exclusion", {
                  parse: "mentions_only",
                  text: "Not open with credit for English 2264",
                  mentions: ["ENGLISH 2264"],
                }),
              ],
            },
          }
        : {},
    );
    record(f, "ART 2100", "planned", "Spring2027", 3);
    record(f, "ENGLISH 2264", "planned", "Spring2027", 3);
    f.plan.schedule.groups = [
      {
        id: "opt",
        kind: "alternatives",
        title: "Choose one",
        term: "Spring2027",
        courseIds: ["course-1", "course-2"],
        selectedCourseId: "course-1",
      },
    ];
    assert.ok(solveReference(f).picks.some((p) => p.code === subject));
  }
});
test("a tentative cross-list and a published plan cannot add twice to projected standing", () => {
  const f = guided("TEST 3000", {
    "TEST 3000": {
      terms: ["1282"],
      rules: [
        clause({ op: "standing" }, "prerequisite", {
          text: "Sophomore standing",
        }),
      ],
    },
    options: { priorCredits: 24 },
  });
  f.catalog.offerings.push(
    ...fixture({ children: ["ENGLISH 2264", "COMPSTD 2264"] }).catalog
      .offerings,
  );
  record(f, "ENGLISH 2264", "planned", "Spring2027", null, {
    studySuggestion: {
      kind: "choice",
      term: "Spring2027",
      observedTerm: "1272",
    },
  });
  record(f, "COMPSTD 2264", "planned", "Autumn2027", 3);
  const r = solveReference(f);
  assert.equal(r.budget.placed, 3);
  assert.deepEqual(r.picks, []);
});

test("a regional class available through a Columbus home semester follows that transfer's approval", () => {
  const f = guided(
    { children: ["TEST 1111", "TEST 2222"] },
    {
      terms: ["1272", "1278"],
      options: {
        count: 2,
        campuses: { 1278: "COL" },
        regional: ["NWK"],
        regionalFrom: "1278",
      },
    },
  );
  f.tree.program.campuses = ["MNS", "NWK", "COL"];
  const from = (campus) => ({
    ...f.catalog,
    campus,
    offerings: f.catalog.offerings
      .filter((o) =>
        campus === "MNS"
          ? o.code === "TEST 1111" && o.term === "1272"
          : campus === "NWK" && o.code === "TEST 2222" && o.term === "1278",
      )
      .map((o) => ({ ...o, campus })),
  });
  f.catalogs = [from("COL"), from("NWK")];
  f.catalog = from("MNS");
  const pending = solveReference(f);
  assert.equal(pending.picks.find((p) => p.campus === "NWK").conditional, true);
  assert.deepEqual(
    courses(apply(f, pending)).map((c) => c.number),
    ["1111"],
  );
  f.options.degree.campusApproved = true;
  f.plan = apply(f, solveReference(f));
  assert.equal(
    courses(f.plan).find((c) => c.number === "2222").catalogPlacement
      .homeCampus,
    "COL",
  );
  f.options.degree.campusApproved = false;
  assert.ok(!solveReference(f).matches.some((m) => m.code === "TEST 2222"));
});

test("two imports only confirm a GE or Survey attempt when its term, home and units agree", () => {
  for (const [code, key, full] of [
    ["HISTORY 2003", "F4", 3],
    ["BUSADM 1100", "survey", 1],
  ]) {
    const low = full === 3 ? 1 : 0.5;
    for (const [hours, campuses, agreed] of [
      [[low, full], ["COL", "COL"], false],
      [[full, low], ["COL", "COL"], false],
      [[full, full], ["COL", "MNS"], false],
      [[full, full], ["MNS", "COL"], false],
      [[full, full], ["COL", "COL"], true],
    ]) {
      const input = guided({ children: ["TEST 1201"] });
      Object.assign(input.options, { start: "1278", count: 3 });
      input.catalog.offerings.push(
        ...fixture(code, {
          [code]: { credits: full, tags: key === "F4" ? [key] : [] },
        }).catalog.offerings,
      );
      for (const [i, h] of hours.entries()) {
        record(input, code, "completed", "Spring2027", h);
        input.plan.semesters.at(-1).campus = campuses[i];
      }
      input.plan = restored(input.plan);
      const result = solveReference(input);
      assert.equal(result.priorCredits, Math.min(...hours));
      const summary = [code, ...hours, ...campuses].join(" ");
      assert.equal(
        result.gaps.some((g) => g.kind === "load_conflict" && g.title === code),
        !agreed,
        summary,
      );
      for (const rows of [checkDegree(input), result.degree]) {
        assert.equal(
          rows.find((d) => d.key === key).state === "completed",
          agreed,
          summary,
        );
      }
    }
  }
});

test("a flexible planned foundation cannot consume the only BA counterpart when its former area has a forecast", () => {
  const f = guided("TEST 1000");
  Object.assign(f.tree.program, {
    college: "Arts and Sciences",
    degree: "Bachelor of Arts",
  });
  f.options.degree.graduation = "1302";
  const fact = (code, tags, state = "suggested") => ({
    ...suggestedFact(code, 3, tags),
    state,
  });
  const civic = fact("TEST 2200", ["CIV", "F4"]);
  const flex = fact("TEST 2300", ["F3", "F4"], "planned");
  const alternative = { ...fact("TEST 2400", ["F3"]), source: "other-term" };
  for (const rows of [
    [flex, civic, alternative],
    [alternative, civic, flex],
  ]) {
    const degree = evaluateDegree(f, rows);
    assert.deepEqual(degree.find((r) => r.key === "BA").codes, ["TEST 2300"]);
    assert.deepEqual(degree.find((r) => r.key === "F3").codes, ["TEST 2400"]);
    assert.deepEqual(degree.find((r) => r.key === "F4").codes, ["TEST 2200"]);
  }
  for (const locked of [
    { approved: ["F3"] },
    { state: "completed" },
    { state: "registered" },
  ]) {
    const degree = evaluateDegree(f, [
      { ...flex, ...locked },
      civic,
      alternative,
    ]);
    assert.deepEqual(degree.find((r) => r.key === "BA").codes, []);
    assert.deepEqual(
      degree.find((r) => r.key === (locked.state === "completed" ? "F4" : "F3"))
        .codes,
      ["TEST 2300"],
    );
  }
});

test("an exclusion in the last alternative remains a conflict after saving and still reserves the missing credits", () => {
  const f = guided(
    {
      children: [
        "TEST 2100",
        { children: ["TEST 2100", "TEST 2200"], rules: [rule("anyxof", 1)] },
      ],
    },
    Object.fromEntries(
      [
        ["TEST 2100", "TEST 2200"],
        ["TEST 2200", "TEST 2100"],
      ].map(([a, b]) => [
        a,
        {
          rules: [
            clause(null, "exclusion", {
              parse: "mentions_only",
              text: "Not open to students with credit for " + b + ".",
              mentions: [b],
            }),
          ],
        },
      ]),
    ),
  );
  Object.assign(f.options.degree, { complete: true, target: 6 });
  f.catalog.offerings.push(...fixture("MUSIC 3101").catalog.offerings);
  const initial = solveReference(f);
  const gap = (r) =>
    r.gaps.some(
      (g) =>
        g.kind === "duplicate" &&
        g.title === "TEST 2200" &&
        g.detail?.includes("TEST 2100"),
    );
  assert.ok(gap(initial), JSON.stringify(initial.gaps));
  assert.deepEqual(
    initial.picks.map((p) => p.code),
    ["TEST 2100"],
  );
  f.plan = restored(apply(f, initial, { drafts: true }));
  const replay = solveReference(f);
  assert.ok(gap(replay), JSON.stringify(replay.gaps));
  assert.deepEqual(replay.picks, []);
  assert.equal(replay.budget.remaining, 3);
});
