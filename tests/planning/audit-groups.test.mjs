import {
  auditPrograms,
  programRole,
} from "../../src/lib/planning/audit-groups.ts";
import {
  programs,
  openRequirements,
} from "../../src/lib/catalog/recommendation-plan.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import { mergeSnapshots } from "../../src/lib/planning/snapshots.ts";
import { actionableRequirements } from "../../src/lib/planning/groups.ts";
import { auditProgramView } from "../../src/lib/planning/requirement-outline.ts";
import {
  planningPrograms,
  progressProgram,
  programRequirements,
} from "../../src/lib/planning/programs.ts";
import { reportSources } from "../../src/lib/planning/report-sources.ts";
import { recommendCourses } from "../../src/lib/planning/recommendation.ts";

function audit(mode = "planned") {
  const plan = emptyPlan();
  const documentId = "audit";
  plan.documents.push({
    id: documentId,
    source: "expanded-audit",
    auditMode: mode,
    catalogTerm: "Autumn2028",
    pdfOrigin: "export",
  });
  const add = (id, code, title, declaration, rule, subject) => {
    plan.programs.push({
      id,
      code,
      title,
      documentId,
      declaration,
      appliedVersion: "AU2028",
      catalogTerm: "Autumn2028",
      remainingCredits: null,
    });
    if (!rule) return;
    plan.requirements.push({
      id: id + "-rule",
      programId: id,
      documentId,
      title: rule,
      parentId: null,
      hierarchyReviewed: true,
      reportedStatus: "remaining",
      kind: "unknown",
      minimumCredits: null,
      minimumCourses: null,
      alternatives: subject
        ? [{ subject, number: "2999", evidenceRole: "option" }]
        : [],
      page: 1,
    });
  };
  add(
    "goal",
    "SCI-BS",
    "Science",
    "undeclared",
    mode === "planned" ? "Major Core" : null,
    "SCI",
  );
  add("current", "TEST-PRE", "Pre-Major", "unknown", "College Survey", "TEST");
  add(
    "ge",
    "GE",
    "New General Education Requirements",
    "unknown",
    "Natural Science",
    "CHEM",
  );
  add(
    "language",
    null,
    "General World Language Requirement",
    "unknown",
    "World Language",
  );
  add(
    "civic",
    null,
    "Civic Literacy - State of Ohio Requirement for Students Graduating Spring 2030 or Later",
    "unknown",
    "Civic Literacy",
  );
  return planSchema.parse(plan);
}

test("one choice per degree, with shared GE, language and civic branches owned by the selected report", () => {
  const plan = mergeSnapshots(audit(), audit("official"));
  const saved = structuredClone(plan);
  assert.deepEqual(
    planningPrograms(plan).map((p) => p.id),
    ["current", "goal", "import-1-current"],
  );
  for (const id of ["current", "goal", "import-1-current"]) {
    const p = plan.programs.find((p) => p.id === id);
    const prefix = id.startsWith("import-") ? "import-1-" : "";
    const expected = [
      id + "-rule",
      prefix + "ge-rule",
      prefix + "language-rule",
      prefix + "civic-rule",
    ];
    assert.deepEqual(
      programRequirements(plan, id).map((r) => r.id),
      expected,
    );
    const { rules } = auditProgramView(plan, p, "en");
    assert.deepEqual(
      rules.filter((r) => !r.section).map((r) => r.id),
      expected,
    );
    assert.deepEqual(
      rules.filter((r) => r.section).map((r) => r.title),
      [
        "New General Education Requirements",
        "General World Language Requirement",
        "Civic Literacy - State of Ohio Requirement for Students Graduating Spring 2030 or Later",
      ],
    );
    const leaf = rules.find((r) => r.id === prefix + "civic-rule");
    assert.ok(rules.find((r) => r.id === leaf.parentId)?.section);
  }
  assert.deepEqual(plan, saved);
});

test("shared audit requirements reach both the course group picker and recommendations, with the original rule ids", () => {
  const plan = audit();
  plan.hiddenPrograms = ["GE"];
  assert.deepEqual(
    actionableRequirements(plan).map((r) => r.id),
    ["goal-rule", "current-rule", "ge-rule", "language-rule", "civic-rule"],
  );
  const result = recommendCourses(plan, {
    programId: "goal",
    currentTerm: "Autumn2028",
    targetTerm: "Spring2029",
    sampleYear: 1,
    maxCredits: 15,
    maxQuantitative: 2,
    quantitativeSubjects: [],
  });
  assert.deepEqual(result.candidates.map((r) => r.key).sort(), [
    "CHEM 2999",
    "SCI 2999",
  ]);
  assert.deepEqual(
    result.candidates.find((r) => r.key === "CHEM 2999").ruleIds,
    ["ge-rule"],
  );
  assert.deepEqual(reportSources(plan)[0].programs, [
    "SCI-BS · AU2028",
    "TEST-PRE · AU2028",
  ]);
});

test("GE alone stays readable as one incomplete audit without inventing a major", () => {
  const plan = audit();
  plan.programs.splice(0, 2);
  plan.requirements.splice(0, 2);
  const choices = planningPrograms(plan);
  assert.equal(choices.length, 1);
  const { title, rules } = auditProgramView(plan, choices[0], "zh");
  assert.equal(title, "毕业要求");
  assert.deepEqual(
    rules.filter((r) => !r.section).map((r) => r.id),
    ["ge-rule", "language-rule", "civic-rule"],
  );
});

test("same code with different declaration or catalog retains separate selectable audits", () => {
  const a = audit();
  const b = audit();
  a.programs[1].declaration = "declared";
  b.programs[1].declaration = "undeclared";
  const c = structuredClone(a);
  c.documents[0].catalogTerm = "Spring2029";
  c.programs[1].catalogTerm = "Spring2029";
  const plan = mergeSnapshots(mergeSnapshots(a, b), c);
  const current = planningPrograms(plan).filter((p) => p.code === "TEST-PRE");
  assert.equal(current.length, 3);
  assert.deepEqual(
    programRequirements(plan, "current").map((r) => r.id),
    ["current-rule", "ge-rule", "language-rule", "civic-rule"],
  );
});

test("a pre-major with just shared requirements is still a degree, while an Official planned-only notice is not", () => {
  const plan = audit("official");
  plan.programs[1].declaration = "declared";
  plan.requirements = plan.requirements.filter(
    (r) => r.programId !== "current",
  );
  assert.deepEqual(
    planningPrograms(plan).map((p) => p.id),
    ["current"],
  );
  assert.deepEqual(
    programRequirements(plan, "current").map((r) => r.id),
    ["ge-rule", "language-rule", "civic-rule"],
  );
  plan.hiddenPrograms = ["TEST-PRE"];
  assert.deepEqual(planningPrograms(plan), []);
});

test("unmarked programs need unambiguous compatible audit evidence to infer enrollment", () => {
  const plan = mergeSnapshots(audit(), audit("official"));
  const current = plan.programs[1];
  const official = plan.programs.find((p) => p.id === "import-1-current");
  const header = {
    ...current,
    id: "student",
    documentId: "student",
    appliedVersion: null,
    catalogTerm: null,
  };
  plan.documents.push({
    ...plan.documents[0],
    id: "student",
    source: "student-plan",
  });
  plan.programs.push(header);
  assert.equal(programRole(plan, header), "declared");
  assert.equal(programRole(plan, plan.programs[0]), "intended");
  assert.equal(programRole(plan, current), "declared");
  assert.equal(programRole(plan, official), "declared");
  official.appliedVersion = "SP2029";
  assert.equal(programRole(plan, current), "unknown");
  current.declaration = "undeclared";
  assert.equal(programRole(plan, header), "unknown");
  assert.equal(programRole(plan, current), "intended");
  assert.equal(programRole(plan, plan.programs[2]), "supplement");
  plan.documents[0].source = "manual";
  current.declaration = "declared";
  assert.equal(programRole(plan, current), "unknown");
});

test("catalog discovery uses the same grouped audit without mixing a different document or its crossed links", () => {
  const plan = mergeSnapshots(audit(), audit("official"));
  assert.deepEqual(
    programs(plan).map((p) => p.id),
    ["current", "goal", "import-1-current"],
  );
  assert.deepEqual(
    openRequirements(plan, "goal").map((r) => r.id),
    ["goal-rule", "ge-rule", "language-rule", "civic-rule"],
  );
  plan.requirements.find((r) => r.id === "ge-rule").documentId =
    "import-1-audit";
  assert.deepEqual(
    openRequirements(plan, "goal").map((r) => r.id),
    ["goal-rule", "language-rule", "civic-rule"],
  );
});

test("business graduation rules follow the BSBA only, while GE and the state civic requirement remain common", () => {
  const plan = audit();
  const [business, current, ge] = plan.programs;
  business.title = "Sample Major - BSBUSADM - SYNTH-BS";
  current.title = "University Exploration - UGRD - Pre Major - TEST-PRE";
  ge.appliedVersion = "AU2026";
  const school = {
    ...plan.programs.at(-1),
    id: "fisher",
    title: "General Graduation Requirements - UG Business AU2019",
    appliedVersion: "AU2019",
  };
  plan.programs.push(school);
  plan.requirements.push({
    ...plan.requirements.at(-1),
    id: "fisher-rule",
    programId: school.id,
    title: "Residency",
  });
  const ids = (p) => programRequirements(plan, p.id).map((r) => r.id);
  assert.deepEqual(ids(current), [
    "current-rule",
    "ge-rule",
    "language-rule",
    "civic-rule",
  ]);
  assert.deepEqual(ids(business), [
    "goal-rule",
    "ge-rule",
    "language-rule",
    "civic-rule",
    "fisher-rule",
  ]);
  business.title = "Financial Studies";
  business.code = "FINANCE-BS";
  assert.ok(ids(business).includes("fisher-rule"));
  plan.hiddenPrograms = ["FINANCE-BS"];
  assert.ok(
    !actionableRequirements(plan).some((r) => r.programId === school.id),
  );
});

test("when two formats cover the same program, prefer the complete audit without borrowing a different GE or date", () => {
  const summary = audit();
  summary.documents[0].source = "standard-audit";
  const expanded = audit();
  expanded.requirements = expanded.requirements.filter(
    (r) => r.programId === "goal",
  );
  expanded.requirements[0].alternatives.push({
    subject: "STAT",
    number: "2999",
    evidenceRole: "option",
  });
  expanded.programs = expanded.programs.filter((p) => p.id === "goal");
  const plan = mergeSnapshots(expanded, summary);
  const goal = planningPrograms(plan).find((p) => p.code === "SCI-BS");
  assert.equal(goal.documentId, "import-1-audit");
  const view = auditProgramView(plan, goal, "en");
  assert.deepEqual(
    view.rules.filter((r) => !r.section).map((r) => r.id),
    [
      "import-1-goal-rule",
      "import-1-ge-rule",
      "import-1-language-rule",
      "import-1-civic-rule",
    ],
  );
  assert.deepEqual(
    programRequirements(plan, "goal").map((r) => r.id),
    ["goal-rule", "import-1-goal-rule"],
  );
});

test("legacy and new GE with no applied version remain distinct, and an empty heading is not a rule", () => {
  const plan = audit();
  const ge = plan.programs.find((p) => p.code === "GE");
  ge.appliedVersion = null;
  plan.programs.push(
    { ...ge, id: "legacy", title: "Legacy General Education Requirements" },
    {
      ...ge,
      id: "empty",
      code: null,
      title: "General Graduation Requirements",
    },
  );
  plan.requirements.push({
    ...plan.requirements.find((r) => r.programId === "ge"),
    id: "legacy-rule",
    programId: "legacy",
    title: "Advanced Writing Literacy",
    alternatives: [],
  });
  const [major] = planningPrograms(plan);
  assert.deepEqual(
    auditPrograms(plan, major).map((p) => p.id),
    ["current", "ge", "language", "civic", "legacy"],
  );
  assert.deepEqual(
    actionableRequirements(plan).map((r) => r.id),
    [
      "goal-rule",
      "current-rule",
      "ge-rule",
      "language-rule",
      "civic-rule",
      "legacy-rule",
    ],
  );
});

test("college-specific ASC civic rules are restricted to the matching degree in a multi-program report", () => {
  const plan = audit();
  const [goals, current] = plan.programs;
  goals.code = "SCI-BA";
  goals.title = "Synthetic Studies - BA - SCI-BA";
  const asc = {
    ...plan.programs.at(-1),
    id: "special",
    title: "Civic Literacy (ASC BA)",
  };
  plan.programs.push(asc);
  plan.requirements.push({
    ...plan.requirements.at(-1),
    id: "asc-rule",
    programId: asc.id,
    title: "Additional Civic Literacy",
    minimumCourses: 1,
  });
  const has = (program, id) =>
    programRequirements(plan, program.id).some((r) => r.id === id);
  assert.ok(has(goals, "asc-rule"));
  assert.ok(!has(current, "asc-rule"));
  assert.ok(has(current, "civic-rule"));
});

test("historical Official placeholders cannot become declared degrees through an unmatched-courses row", () => {
  const plan = audit("official");
  const goal = plan.programs[0];
  goal.declaration = "unknown";
  goal.title = "Science - SCI-BS Only available in Planned View";
  plan.requirements.push({
    ...plan.requirements[0],
    id: "unmatched",
    programId: goal.id,
    title: "Unmatched Courses",
    alternatives: [],
  });
  assert.equal(programRole(plan, goal), "intended");
  assert.deepEqual(
    planningPrograms(plan).map((p) => p.id),
    ["current"],
  );
});

test("a legacy unnamed branch under a known degree is available in the tree without a phantom selector item", () => {
  const plan = audit();
  plan.programs.push({
    ...plan.programs.at(-1),
    id: "other",
    code: null,
    title: undefined,
  });
  plan.requirements.push({
    ...plan.requirements.at(-1),
    id: "other-rule",
    programId: "other",
    title: "Additional credits",
  });
  assert.deepEqual(
    planningPrograms(plan).map((p) => p.id),
    ["current", "goal"],
  );
  assert.ok(
    auditProgramView(plan, plan.programs[1], "en").rules.some(
      (r) => r.id === "other-rule",
    ),
  );
});

test("a Planned-only choice defaults behind the enrolled degree, unless the student selected it", () => {
  const goals = audit();
  goals.programs = goals.programs.filter((p) => p.id !== "current");
  goals.requirements = goals.requirements.filter(
    (r) => r.programId !== "current",
  );
  const plan = mergeSnapshots(goals, audit("official"));
  assert.equal(progressProgram(plan)?.id, "import-1-current");
  assert.equal(progressProgram(plan, "goal")?.id, "goal");
  assert.equal(
    progressProgram(mergeSnapshots(audit("official"), audit()))?.id,
    "import-1-current",
  );
  const notice = plan.programs.find((p) => p.id === "import-1-goal");
  assert.deepEqual(
    auditPrograms(plan, notice).map((p) => p.id),
    ["import-1-goal"],
  );
});

test("initial progress respects the selectable programs already computed by the current panel", () => {
  const plan = audit();
  const intended = planningPrograms(plan).filter((p) => p.id === "goal");
  assert.equal(progressProgram(plan, "current", intended)?.id, "goal");
  assert.equal(progressProgram(plan, "goal", []), undefined);
});

test("missing dates on matching compact, standard and expanded audits do not split one degree", () => {
  const compact = audit(),
    standard = audit(),
    expanded = audit();
  compact.documents[0].source = "compact-audit";
  compact.documents[0].catalogTerm = null;
  standard.documents[0].source = "standard-audit";
  for (const p of compact.programs) p.catalogTerm = p.appliedVersion = null;
  for (const p of standard.programs) p.appliedVersion = null;
  for (const plan of [
    mergeSnapshots(mergeSnapshots(compact, standard), expanded),
    mergeSnapshots(mergeSnapshots(expanded, standard), compact),
  ]) {
    const choices = planningPrograms(plan);
    assert.equal(choices.length, 2);
    for (const p of choices) {
      assert.equal(p.appliedVersion, "AU2028");
      assert.equal(programRequirements(plan, p.id, "report").length, 4);
      assert.equal(programRequirements(plan, p.id).length, 6);
    }
  }
});

test("undated compact evidence remains independent when the matching semester or version is ambiguous", () => {
  for (const key of ["catalogTerm", "appliedVersion"]) {
    const compact = audit(),
      a = audit(),
      b = audit();
    compact.documents[0].source = "compact-audit";
    compact.documents[0].catalogTerm = null;
    for (const p of compact.programs) p.catalogTerm = p.appliedVersion = null;
    for (const p of b.programs)
      p[key] = key === "catalogTerm" ? "Spring2029" : "SP2029";
    if (key === "catalogTerm") b.documents[0].catalogTerm = "Spring2029";
    const plan = mergeSnapshots(mergeSnapshots(compact, a), b);
    const choices = planningPrograms(plan).filter((p) => p.code === "SCI-BS");
    assert.equal(choices.length, 3);
    for (const p of choices)
      assert.equal(programRequirements(plan, p.id).length, 4);
  }
});
