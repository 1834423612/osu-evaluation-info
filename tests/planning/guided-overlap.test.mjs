import assert from "node:assert/strict";
import test from "node:test";
import { clause, fixture, record } from "./reference-fixtures.mjs";
import { planSchema } from "../../src/lib/planning/model.ts";
import { foundationTag } from "../../src/lib/planning/degree-attributes.ts";
import {
  academicFacts,
  checkDegree,
} from "../../src/lib/planning/degree-check.ts";
import { prepareStudy } from "../../src/lib/planning/reference-profile.ts";
import { scale } from "../../src/lib/planning/reference-optimizer.ts";
import { degreeRoutes } from "../../src/lib/planning/degree-supplements.ts";
import { collegeHours } from "../../src/lib/planning/degree-college.ts";
import { universitySurvey } from "../../src/lib/planning/degree-policy.ts";
import {
  applyReferenceSchedule,
  solveReference,
} from "../../src/lib/planning/reference-solver.ts";

const row = (rows, key) => rows.find((r) => r.key === key);
function student(spec = "TEST 3120", options = {}) {
  const input = fixture(spec, options);
  Object.assign(input.tree.program, {
    college: "Arts and Sciences",
    code: "TEST-BA",
    degree: "Bachelor of Arts",
    category: "major",
  });
  Object.assign(input.options, {
    limit: 18,
    heavyLimit: 20,
    degree: {
      entry: "1268",
      graduation: "1302",
      admission: "admitted",
      education: "auto",
    },
  });
  return input;
}
function offer(input, code, tags, credits = 3) {
  input.catalog.offerings.push(
    ...fixture(code, { [code]: { tags, credits } }).catalog.offerings,
  );
}
function posted(input, code, tags, status = "completed", hours = 3) {
  offer(input, code, tags, hours);
  record(input, code, status, "Spring2027", hours);
}

test("cross-listed courses occupy one foundation, in either order and across enrollment stages", () => {
  for (const status of ["completed", "in-progress"]) {
    const input = student();
    posted(input, "COMPSTD 2264", ["F4", "F7"]);
    posted(input, "ENGLISH 2264", ["F4", "F7"], status);
    for (let i = 0; i < 2; i++) {
      const used = checkDegree(input).filter(
        (r) => ["F4", "F7"].includes(r.key) && r.codes.length,
      );
      assert.equal(used.length, 1);
      assert.equal(used[0].state, "completed");
      input.plan.semesters.reverse();
    }
  }
});

test("a supplemental suggestion cannot retake the other name of a course", () => {
  const input = student();
  posted(input, "COMPSTD 2264", ["F4", "F7"]);
  offer(input, "ENGLISH 2264", ["F4", "F7"]);
  const preview = solveReference(input);
  assert.ok(!preview.picks.some((p) => p.code === "ENGLISH 2264"));
  const next = student();
  for (const code of ["COMPSTD 2264", "ENGLISH 2264"])
    offer(next, code, ["F4", "F7"]);
  const proposed = solveReference(next).picks.filter((p) =>
    p.code.endsWith(" 2264"),
  );
  assert.equal(proposed.length, 1);
});

test("cross-listed hours are reconciled once without merging unrelated suffixes", () => {
  const input = student();
  for (const code of [
    "COMPSTD 2264",
    "ENGLISH 2264",
    "AFAMAST 2006",
    "WGSST 2006",
    "COMPSTD 2006",
    "MATH 2153",
    "MATH 2153.01",
  ]) {
    record(input, code, "completed", "Autumn2026");
    input.plan.semesters.at(-1).creditOrigin = "institutional";
  }
  const totals = collegeHours(input, {
    publication: input.catalog.publication,
    priorCredits: 12,
    picks: [],
  });
  assert.equal(totals.approved.earned, 12);
  assert.equal(totals.regular.earned, 12);
  assert.equal(totals.priorConflict, false);
  assert.equal(totals.unallocated, 0);
});

function assigned(
  title = "Major Requirements",
  code = "HISTORY 2003",
  tags = ["F4", "CIV"],
) {
  const input = student({ title, children: [code] }, { [code]: { tags } });
  record(input, code, "completed", "Spring2027");
  return input;
}

test("ASC major coursework cannot complete a foundation, even when it remains a civic option", () => {
  const input = assigned();
  const preview = solveReference(input);
  assert.equal(preview.matches[0]?.code, "HISTORY 2003");
  assert.deepEqual(row(preview.degree, "CIV").codes, ["HISTORY 2003"]);
  assert.equal(row(preview.degree, "CIV").state, "review");
  assert.equal(row(preview.degree, "F4").state, "missing");
  assert.equal(row(preview.degree, "BA").state, "review");
  offer(input, "TEST 2101", ["F4"]);
  const next = solveReference(input);
  assert.deepEqual(row(next.degree, "F4").codes, ["TEST 2101"]);
  assert.ok(
    next.picks.some((p) => p.path === "degree/F4" && p.code === "TEST 2101"),
  );
});

test("a saved major allocation survives recheck but does not bind the same code in another version", () => {
  const input = assigned();
  const preview = solveReference(input);
  const saved = applyReferenceSchedule(input, preview, () => "overlap-id", {
    acknowledge: true,
    links: preview.matches,
  });
  input.plan = planSchema.parse(JSON.parse(JSON.stringify(saved)));
  assert.equal(row(checkDegree(input), "F4").state, "missing");
  const next = {
    ...input.tree.version,
    id: 103,
    treeId: "103.11111222223333344444",
  };
  input.tree.version = next;
  input.tree.program.versions = [next];
  input.catalog.versionId = next.id;
  assert.equal(row(checkDegree(input), "F4").state, "completed");
});

test("the selected branch controls ASC overlap, not every course listed in a major's pool", () => {
  for (const [title, expected] of [
    ["Prerequisites for the Major", "completed"],
    ["Major-Foundational Courses", "completed"],
    ["Major Core", "missing"],
    ["Major Electives", "missing"],
    ["Intermediate Courses", "review"],
  ]) {
    const input = assigned(title);
    assert.equal(row(checkDegree(input), "F4").state, "completed");
    assert.equal(
      row(solveReference(input).degree, "F4").state,
      expected,
      title,
    );
  }
  const prep = assigned("Major Requirements", "MATH 1151", ["F2"]);
  assert.equal(row(solveReference(prep).degree, "F2").state, "completed");
  const professional = assigned();
  professional.tree.program.degree = "Bachelor of Fine Arts";
  assert.equal(
    row(solveReference(professional).degree, "F4").state,
    "completed",
  );
  const business = assigned();
  business.tree.program.college = "Business";
  assert.equal(row(solveReference(business).degree, "F4").state, "completed");
});

test("an approved theme can share a major seat and still needs an independent second subject", () => {
  const input = assigned("Major Core", "HISTORY 2201", ["T1"]);
  assert.equal(row(solveReference(input).degree, "T1").state, "partial");
  posted(input, "TEST 3013", ["T1"]);
  assert.equal(row(solveReference(input).degree, "T1").state, "completed");
});

test("the AU26 BA additional foundation follows entry even without an applicable state course", () => {
  const input = student();
  for (const [graduation, civicExempt] of [
    ["1298", false],
    ["1302", true],
  ]) {
    Object.assign(input.options.degree, { graduation, civicExempt });
    const result = checkDegree(input);
    assert.equal(row(result, "CIV")?.state, civicExempt ? "exempt" : undefined);
    assert.equal(row(result, "BA")?.state, "review");
  }
  input.options.degree.entry = "1258";
  assert.equal(row(checkDegree(input), "BA"), undefined);
});

test("the published ASC language requirement also covers named BA and BS credentials", () => {
  const input = student();
  for (const degree of [
    "Bachelor of Arts in Journalism",
    "Bachelor of Science in Atmospheric Sciences",
    "Bachelor of Science in Geographic Information Science",
  ]) {
    input.tree.program.degree = degree;
    assert.equal(row(checkDegree(input), "F8")?.state, "missing", degree);
  }
  input.tree.program.degree = "Bachelor of Fine Arts";
  assert.equal(row(checkDegree(input), "F8"), undefined);
});

test("an in-progress OSU survey never borrows a completed transfer or exam status", () => {
  for (const origin of ["transfer", "exam"]) {
    const input = student();
    record(input, "BUSADM 1100", "completed", null, 1);
    input.plan.semesters[0].creditOrigin = origin;
    assert.equal(universitySurvey(input.plan), null);
    record(input, "BUSADM 1100", "in-progress", "Spring2027", 1, {
      repeated: true,
    });
    assert.equal(universitySurvey(input.plan).row.course.status, "in-progress");
    assert.equal(row(checkDegree(input), "survey").state, "in-progress");
  }
});

function audit({
  code = "HISTORY 2003",
  origin = "institutional",
  area = "Historical and Cultural Studies",
  program = "New General Education Requirements AU2026",
  mode = "official",
  source = "standard-audit",
  hours = 3,
} = {}) {
  const input = student();
  const { plan } = input;
  const [subject, number] = code.split(" ");
  const documentId = "document";
  plan.documents.push({
    id: documentId,
    source,
    pdfOrigin: "export",
    auditMode: mode,
    catalogTerm: "Autumn2026",
  });
  plan.programs.push({
    id: "program",
    documentId,
    title: program,
    code: program.startsWith("New General") ? "GE" : "TEST",
    declaration: "declared",
    appliedVersion: "AU2026",
    catalogTerm: "Autumn2026",
    remainingCredits: 0,
  });
  plan.requirements.push({
    id: "area",
    documentId,
    programId: "program",
    parentId: null,
    title: area,
    hierarchyReviewed: true,
    kind: "courses",
    minimumCourses: 1,
    minimumCredits: null,
    alternatives: [{ subject, number, evidenceRole: "option" }],
    page: 1,
  });
  record(
    input,
    code,
    "completed",
    origin === "institutional" ? "Autumn2026" : null,
    hours,
    { documentId },
  );
  plan.semesters[0].creditOrigin = origin;
  plan.allocations.push({
    courseId: "course-1",
    requirementId: "area",
    confirmed: true,
  });
  input.plan = planSchema.parse(plan);
  return input;
}

test("a nonofficial report cannot itself certify a student's GE assignment", () => {
  for (const mode of ["planned", "unknown"]) {
    const input = audit({ mode });
    const result = row(checkDegree(input), "F4");
    assert.equal(result.state, "review", mode);
    assert.deepEqual(academicFacts(input)[0].approved, []);
  }
  for (const origin of ["institutional", "exam", "transfer"]) {
    const result = row(checkDegree(audit({ origin })), "F4");
    assert.equal(result.state, "completed", origin);
    assert.deepEqual(result.source, ["audit"]);
  }
});

test("external exam credit does not automatically clear REGD or a theme", () => {
  const regd = audit({
    origin: "exam",
    code: "TEST 2201",
    area: "Race, Ethnicity and Gender Diversity",
  });
  assert.equal(row(checkDegree(regd), "F7").state, "review");
  const theme = audit({
    origin: "exam",
    code: "TEST 3201",
    area: "Health and Well-being",
  });
  posted(theme, "SOCIAL 2203", ["T3"]);
  assert.notEqual(row(checkDegree(theme), "choice").state, "completed");
});

test("a survey allocation requires one institutional observation and its own reviewed audit", () => {
  const spec = {
    code: "TEST 1100",
    area: "University Survey",
    program: "Sample Degree",
    hours: 1,
  };
  const valid = audit(spec);
  assert.equal(row(checkDegree(valid), "survey").state, "completed");
  for (const source of ["manual", "student-plan"]) {
    const input = audit({ ...spec, source });
    assert.equal(universitySurvey(input.plan), null);
  }
  const other = audit(spec);
  other.plan.documents.push({ ...other.plan.documents[0], id: "other" });
  other.plan.semesters[0].courses[0].documentId = "other";
  assert.equal(universitySurvey(other.plan), null);
  for (const origin of ["exam", "transfer"])
    assert.equal(universitySurvey(audit({ ...spec, origin }).plan), null);
});

test("a BA add-on heading within the civic audit cannot certify the state requirement", () => {
  const input = audit({
    program: "Civic Literacy (ASC BA)",
    area: "Additional Arts/Humanities/Social Science",
    code: "TEST 2222",
  });
  offer(input, "TEST 2222", ["F4"]);
  posted(input, "HISTORY 2120", ["F4"]);
  assert.deepEqual(row(checkDegree(input), "CIV").codes, []);
});

test("unsupported college survey requirements are left open for review", () => {
  const input = student();
  Object.assign(input.tree.program, {
    college: "Example",
    degree: "Bachelor of Science",
    code: "TEST-BS",
  });
  assert.equal(row(checkDegree(input), "survey").state, "review");
  const required = student({
    title: "University Survey",
    options: ["TEST 1100"],
  });
  assert.equal(row(checkDegree(required), "survey").state, "missing");
});

test("a single attempt cannot clear both bookends through conflicting catalog tags", () => {
  const input = student();
  posted(input, "GENED 1201", ["S1", "S2"], "completed", 1);
  const rows = checkDegree(input);
  assert.equal(row(rows, "S1").state, "completed");
  assert.equal(row(rows, "S2").state, "missing");
});

test("the previous Connection number is recognized only through SU25 and with permission", () => {
  const input = student();
  input.options.degree.entry = "1248";
  record(input, "GENED 2601", "completed", "Summer2025", 1);
  assert.equal(row(checkDegree(input), "connection")?.state, "review");
  input.options.degree.connection = true;
  assert.deepEqual(row(checkDegree(input), "connection")?.codes, [
    "GENED 2601",
  ]);
  input.plan.semesters[0].term = "Autumn2025";
  assert.deepEqual(row(checkDegree(input), "connection")?.codes, []);
});

const exclusion = (other) =>
  clause(null, "exclusion", {
    text: "Not open to students with credit for " + other + ".",
    mentions: [other],
  });
function exclude(input, code, other, term) {
  for (const offering of input.catalog.offerings)
    if (offering.code === code && (!term || offering.term === term))
      offering.rules = [exclusion(other)];
}
function economics() {
  const input = student(
    { title: "Major Core", children: ["ECON 2001.01"] },
    { "ECON 2001.01": { tags: ["F6"] } },
  );
  input.options.degree.interests = ["AEDECON"];
  offer(input, "AEDECON 2001", ["F6"]);
  offer(input, "ANTHROP 1100", ["F6"]);
  return input;
}

test("either direction of a course exclusion diverts a GE recommendation from the major's seat", () => {
  for (const [a, b] of [
    ["ECON 2001.01", "AEDECON 2001"],
    ["AEDECON 2001", "ECON 2001.01"],
  ]) {
    const input = economics();
    exclude(input, a, b);
    const preview = solveReference(input);
    assert.ok(preview.picks.some((c) => c.code === "ECON 2001.01"));
    assert.deepEqual(row(preview.degree, "F6").codes, ["ANTHROP 1100"]);
    assert.equal(preview.gaps.length, 0);
  }
});

test("only reachable terms count, but one term's exclusion does not prohibit every other term", () => {
  const input = economics();
  input.options.count = 2;
  input.options.limit = 3;
  exclude(input, "ECON 2001.01", "AEDECON 2001", "1272");
  const preview = solveReference(input);
  assert.deepEqual(row(preview.degree, "F6").codes, ["AEDECON 2001"]);
  assert.equal(
    preview.picks.find((p) => p.code === "ECON 2001.01").term,
    "1278",
  );
  input.options.count = 3;
  exclude(input, "ECON 2001.01", "AEDECON 2001", "1282");
  record(input, "TEST 1101", "in-progress", "Autumn2027", 3);
  const next = solveReference(input);
  assert.deepEqual(row(next.degree, "F6").codes, ["ANTHROP 1100"]);
  assert.equal(next.gaps.length, 0);
});

test("selection takes account of earlier GE choices and of both members of one theme", () => {
  const input = student();
  offer(input, "AAA 2100", ["F3"]);
  offer(input, "BBB 2100", ["F4"]);
  offer(input, "CCC 2100", ["F4"]);
  exclude(input, "AAA 2100", "BBB 2100");
  for (const code of ["DDD 2100", "EEE 2100", "FFF 2100"])
    offer(input, code, ["T1"]);
  exclude(input, "EEE 2100", "DDD 2100");
  exclude(input, "DDD 2100", "FFF 2100");
  const preview = solveReference(input);
  assert.deepEqual(row(preview.degree, "F3").codes, ["AAA 2100"]);
  assert.deepEqual(row(preview.degree, "F4").codes, ["CCC 2100"]);
  assert.deepEqual(row(preview.degree, "T1").codes, ["EEE 2100", "FFF 2100"]);
  assert.equal(preview.gaps.length, 0);
});

test("one major course must keep a single term compatible with all selected GE courses", () => {
  const input = student("CORE 3100", {
    "CORE 3100": { terms: ["1272", "1278"] },
  });
  offer(input, "AAA 2100", ["F3"]);
  offer(input, "BBB 2100", ["F4"]);
  offer(input, "CCC 2100", ["F4"]);
  exclude(input, "CORE 3100", "AAA 2100", "1272");
  exclude(input, "CORE 3100", "BBB 2100", "1278");
  const preview = solveReference(input);
  assert.deepEqual(row(preview.degree, "F3").codes, ["AAA 2100"]);
  assert.deepEqual(row(preview.degree, "F4").codes, ["CCC 2100"]);
  assert.equal(preview.picks.find((p) => p.code === "CORE 3100").term, "1278");
  assert.equal(preview.gaps.length, 0);
});

test("public GEN shorthand and the Oxford comma map to their exact foundations only", () => {
  const attribute = (name) =>
    "Take at least 1.0 course that matches the following:\nCourse with an attribute General Education - New - GEN Foundation: " +
    name;
  for (const [name, tag] of [
    ["Math & Quant Reason (or Data Anyl)", "F2"],
    ["Mathematical & Quantitative Reasoning (or Data Analysis)", "F2"],
    ["Literary, Visual & Performing Arts", "F3"],
    ["Literary, Visual, and Performing Arts", "F3"],
    ["Race, Ethnicity, and Gender Diversity", "F7"],
  ])
    assert.equal(foundationTag(attribute(name)), tag, name);
  for (const name of [
    "Natural Sciences or any unlisted special topics course",
    "Historical and Cultural Studies with instructor permission",
    "Writing and Information Literacy\nCourse with one of these enrollment tags: APPROVED",
    "Social and Behavioral Sciences (specific sections only)",
    "Mathematical and Quantitative Reasoning except MATH 1151",
  ])
    assert.equal(foundationTag(attribute(name)), undefined, name);
  assert.equal(
    foundationTag(
      attribute("Natural Sciences").replace("Take at least", "Do not take"),
    ),
    undefined,
  );
});

test("an obvious Foundation label on a negative requirement cannot provide a major overlap exception", () => {
  const input = assigned("Major Core");
  input.tree.nodes[1].rules.push({
    ...input.tree.nodes[1].rules[0],
    kind: "notcountcourseset",
    comparison: "exclude_in_scope",
    wording:
      "Following courses may not count:\nCourse with an attribute General Education - New - GEN Foundation: Historical and Cultural Studies",
  });
  assert.equal(
    row(
      checkDegree(input, [], [{ code: "HISTORY 2003", path: "0.000001" }]),
      "F4",
    ).state,
    "missing",
  );
});

test("an institutional survey survives a same-code external award without a repeat flag", () => {
  const input = student();
  record(input, "BUSADM 1100", "completed", null, 1);
  input.plan.semesters[0].creditOrigin = "transfer";
  record(input, "BUSADM 1100", "in-progress", "Spring2027", 1);
  assert.equal(row(checkDegree(input), "survey").state, "in-progress");
  assert.equal(universitySurvey(input.plan).row.course.id, "course-2");
});

test("Exploration Honors is a specific University Survey and an unknown suffix is not", () => {
  const input = student();
  record(input, "EXP 1100.01E", "completed", "Autumn2026", 1);
  assert.equal(row(checkDegree(input), "survey").state, "completed");
  input.plan.semesters[0].courses[0].number = "1100.02E";
  assert.equal(universitySurvey(input.plan), null);
});

test("a nonpositive or conflicting award cannot claim an unqualified survey or GE completion", () => {
  const input = student();
  record(input, "EXP 1100.01", "completed", "Autumn2026", 0);
  assert.equal(universitySurvey(input.plan)?.confirmed, false);
  assert.equal(row(checkDegree(input), "survey").state, "review");
  offer(input, "HISTORY 2111", ["F4"], 4);
  record(input, "HISTORY 2111", "completed", "Spring2027", 3);
  assert.equal(row(checkDegree(input), "F4").state, "review");
});

test("an undated prior Earth Sciences award does not settle a dated lab exclusion", () => {
  const input = audit({
    program: "New General Education Requirements AU2026",
    area: "Natural Sciences",
    origin: "transfer",
    code: "EARTHSC 1121",
  });
  posted(input, "EARTHSC 1200", ["F5"], "completed", 1);
  assert.equal(row(checkDegree(input), "F5").state, "review");
  input.plan.semesters[0].courses[0].term = "Autumn2026";
  assert.equal(row(checkDegree(input), "F5").state, "completed");
});

test("an official outcome takes precedence over uncertain exam applicability for REGD", () => {
  const input = audit({
    origin: "exam",
    code: "AAA 2101",
    area: "Race, Ethnicity and Gender Diversity",
  });
  posted(input, "BBB 2100", ["F7"]);
  assert.equal(row(checkDegree(input), "F7").state, "completed");
  assert.deepEqual(row(checkDegree(input), "F7").codes, ["BBB 2100"]);
});

test("an exclusion for one credit amount is not cached for a different set of reachable offerings", () => {
  const input = economics();
  for (const o of input.catalog.offerings) {
    if (o.code !== "ECON 2001.01" || o.term === "1272") continue;
    o.credits = o.min = o.max = 4;
  }
  exclude(input, "ECON 2001.01", "AEDECON 2001", "1272");
  const profile = prepareStudy(input);
  const options = [3, 4].map((credits) => ({
    needs: [
      { path: "0.000001", code: "ECON 2001.01", amount: credits * scale },
    ],
  }));
  for (const pair of [options, [...options].reverse()]) {
    const result = degreeRoutes(input, profile, pair);
    for (const route of result)
      assert.equal(
        route.needs.find((n) => n.path === "degree/F6")?.code,
        route.needs[0].amount === 3 * scale ? "ANTHROP 1100" : "AEDECON 2001",
      );
  }
});

test("the lab fallback cannot consume a lecture already allocated to a later foundation", () => {
  const input = student();
  posted(input, "EARTHSC 1121", ["F5", "F7"]);
  posted(input, "EARTHSC 1200", ["F5"], "completed", 1);
  const rows = checkDegree(input);
  assert.equal(
    [row(rows, "F5"), row(rows, "F7")].filter((r) =>
      r.codes.includes("EARTHSC 1121"),
    ).length,
    1,
  );
});

test("the civic exception only spans a foundation and cannot cover a bookend", () => {
  const input = student();
  posted(input, "HISTORY 2003", ["F4", "CIV", "S1"]);
  const rows = checkDegree(input);
  assert.deepEqual(row(rows, "S1").codes, []);
  assert.deepEqual(row(rows, "F4").codes, ["HISTORY 2003"]);
  assert.deepEqual(row(rows, "CIV").codes, ["HISTORY 2003"]);
});

test("an assignment from an explicitly pre-GEN version cannot certify an AU26 foundation", () => {
  const input = audit();
  input.plan.programs[0].title = "General Education";
  input.plan.programs[0].appliedVersion = "AU2019";
  assert.notEqual(row(checkDegree(input), "F4").state, "completed");
});

test("two reports for one attempt must preserve its explicitly assigned foundation in either order", () => {
  const input = audit();
  input.plan.semesters[0].term = "Spring2027";
  offer(input, "HISTORY 2003", ["F4", "F7", "CIV"]);
  posted(input, "TEST 2101", ["F4"]);
  const { plan } = input;
  plan.documents.push({ ...plan.documents[0], id: "other" });
  plan.programs.push({
    ...plan.programs[0],
    id: "civ",
    documentId: "other",
    code: "CIV",
    title: "Civic Literacy (ASC BA)",
  });
  plan.requirements.push({
    ...plan.requirements[0],
    id: "civ",
    programId: "civ",
    documentId: "other",
    title: "Civic Literacy",
  });
  record(input, "HISTORY 2003", "completed", "Spring2027", 3, {
    documentId: "other",
  });
  plan.semesters.at(-1).creditOrigin = "institutional";
  plan.allocations.push({
    courseId: "course-3",
    requirementId: "civ",
    confirmed: true,
  });
  for (let i = 0; i < 2; i++) {
    input.plan = planSchema.parse(plan);
    const rows = checkDegree(input);
    assert.deepEqual(row(rows, "F4").codes, ["HISTORY 2003"]);
    assert.deepEqual(row(rows, "F4").source, ["audit"]);
    assert.equal(row(rows, "F7").state, "missing");
    plan.semesters.reverse();
  }
});

test("a contradictory audit status requires review even with a confirmed link", () => {
  const input = audit();
  input.plan.requirements[0].reportedStatus = "remaining";
  assert.equal(row(checkDegree(input), "F4").state, "review");
  assert.deepEqual(academicFacts(input)[0].approved, []);
});

test("Earth Sciences lecture and lab pairs follow the GEN list rather than the broader lab prerequisite", () => {
  for (const number of [
    "1105",
    "1108",
    "1110",
    "1110H",
    "1121",
    "1151",
    "2203",
    "2206S",
    "1110.01",
  ]) {
    const input = student();
    posted(input, "EARTHSC " + number, ["F5"]);
    posted(input, "EARTHSC 1200", ["F5"], "completed", 1);
    const science = row(checkDegree(input), "F5");
    const valid = ["1105", "1108", "1110", "1110H", "1121", "1151"].includes(
      number,
    );
    assert.equal(science.state, valid ? "completed" : "partial", number);
    assert.equal(science.codes.includes("EARTHSC 1200"), valid, number);
  }
});

test("an explicit audit course mismatch is not an approval, even within one document", () => {
  const input = audit();
  input.plan.requirements[0].alternatives[0].number = "2003.01";
  assert.equal(row(checkDegree(input), "F4").state, "review");
  assert.deepEqual(academicFacts(input)[0].approved, []);
  const survey = audit({
    code: "TEST 1100",
    area: "University Survey",
    program: "Degree",
    hours: 1,
  });
  survey.plan.requirements[0].alternatives[0].number = "1100.01";
  assert.equal(universitySurvey(survey.plan), null);
});

test("one semester cannot certify a course attached to a different source report", () => {
  const input = audit();
  input.plan.documents.push({ ...input.plan.documents[0], id: "other" });
  input.plan.semesters[0].documentId = "other";
  assert.notEqual(row(checkDegree(input), "F4").state, "completed");
  assert.deepEqual(academicFacts(input)[0].approved, []);
});

test("unconfirmed survey wording cannot suppress a recorded institutional survey", () => {
  const input = student();
  record(input, "TEST 1100", "completed", "Autumn2026", 1, {
    title: "College Survey",
  });
  record(input, "EXP 1100.01", "in-progress", "Spring2027", 1);
  assert.equal(universitySurvey(input.plan).code, "EXP 1100.01");
  assert.equal(row(checkDegree(input), "survey").state, "in-progress");
});

test("a planned BA add-on and a later CIV projection retain two separate roles", () => {
  const f = student();
  f.options.forecast = true;
  posted(f, "ARTSSCI 2400", ["F4"], "planned");
  offer(f, "AFAMAST 2006", ["F4", "CIV"]);
  record(f, "AFAMAST 2006", "planned", "Spring2029", null, {
    studySuggestion: {
      kind: "season",
      term: "Spring2029",
      observedTerm: "1282",
    },
  });
  const result = checkDegree(f);
  assert.deepEqual(row(result, "F4").codes, ["AFAMAST 2006"]);
  assert.equal(row(result, "F4").conditional, true);
  assert.deepEqual(row(result, "BA").codes, ["ARTSSCI 2400"]);
  assert.equal(row(result, "BA").state, "planned");
  f.plan.semesters[0].courses[0].status = "completed";
  assert.equal(row(checkDegree(f), "F4").state, "completed");
});

test("a standalone World Language section carries its own confirmed course into the degree recheck", () => {
  for (const mode of ["official", "planned"]) {
    const input = audit({
      mode,
      program: "General World Language Requirement",
      area: "World Language",
      code: "FRENCH 1103",
      hours: 4,
    });
    input.plan.programs[0].code = null;
    const language = row(checkDegree(input), "F8");
    assert.deepEqual(language.codes, ["FRENCH 1103"]);
    assert.equal(language.state, mode === "official" ? "completed" : "review");
    assert.deepEqual(language.source, ["audit"]);
    input.plan.requirements[0].title = "Exclusions";
    assert.equal(row(checkDegree(input), "F8").state, "missing");
    input.plan.requirements[0].title = "World Language";
    input.plan.allocations[0].confirmed = false;
    assert.equal(row(checkDegree(input), "F8").state, "missing");
  }
});
