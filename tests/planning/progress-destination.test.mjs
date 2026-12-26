import assert from "node:assert/strict";
import test from "node:test";
import { programRole } from "../../src/lib/planning/audit-groups.ts";
import { emptyPlan, planSchema } from "../../src/lib/planning/model.ts";
import {
  planningPrograms,
  programRequirements,
  progressProgram,
} from "../../src/lib/planning/programs.ts";

function student(current = "SCITEC-PRE", goals = ["NURSING-BS"]) {
  const plan = emptyPlan();
  for (const mode of ["official", "planned"]) {
    plan.documents.push({
      id: mode,
      source: "expanded-audit",
      auditMode: mode,
      catalogTerm: "Autumn2026",
      pdfOrigin: "export",
    });
    for (const code of mode === "official" ? [current] : goals) {
      const id = mode + "-" + code.toLowerCase();
      plan.programs.push({
        id,
        code,
        title:
          code === "SCITEC-PRE"
            ? "Science&Technology Exploration - UGRD - Pre Major - SCITEC-PRE"
            : code,
        documentId: mode,
        declaration: mode === "official" ? "unknown" : "undeclared",
        appliedVersion: "AU2026",
        catalogTerm: "Autumn2026",
        remainingCredits: null,
      });
      plan.requirements.push({
        id: id + "-rule",
        programId: id,
        documentId: mode,
        title: "Program core",
        parentId: null,
        reportedStatus: "remaining",
        kind: "courses",
        minimumCourses: 1,
        minimumCredits: null,
        alternatives: [{ subject: "TEST", number: "2999" }],
        page: 1,
      });
    }
  }
  return planSchema.parse(plan);
}

test("a single Planned degree is the working target while the current record stays intact", () => {
  for (const current of ["SCITEC-PRE", "NUR-PRE", "ENGREEXP"]) {
    const plan = student(current);
    const before = structuredClone(plan);
    const [origin, target] = plan.programs;
    for (const choices of [
      planningPrograms(plan),
      planningPrograms(plan).reverse(),
    ]) {
      assert.equal(progressProgram(plan, undefined, choices), target, current);
      assert.equal(progressProgram(plan, origin.id, choices), origin);
    }
    assert.equal(progressProgram(plan, undefined, [origin]), origin);
    assert.equal(programRole(plan, origin), "declared");
    assert.equal(programRole(plan, target), "intended");
    assert.deepEqual(programRequirements(plan, target.id), [
      plan.requirements[1],
    ]);
    assert.deepEqual(plan, before);
  }
});

test("do not infer an admission, choose between targets, or use a nondegree fallback", () => {
  for (const goals of [
    [],
    ["NURSING-BS", "PSYCH-BA"],
    ["NUR-PRE", "MATH-MN", "STAT-CT", "BIOL-M2"],
  ]) {
    const plan = student("SCITEC-PRE", goals);
    assert.equal(progressProgram(plan), plan.programs[0]);
  }
  const plan = student();
  plan.hiddenPrograms = ["NURSING-BS"];
  assert.equal(progressProgram(plan), plan.programs[0]);
  plan.hiddenPrograms = [];
  plan.documents[1].auditMode = "official";
  assert.equal(progressProgram(plan), plan.programs[0]);
  plan.documents[1].auditMode = "planned";
  plan.programs[1].declaration = "unknown";
  assert.equal(progressProgram(plan), plan.programs[0]);
});

test("a declared degree still leads with a simultaneous pre-major, minor and what-if", () => {
  const plan = student("NUR-PRE", ["NURSING-BS", "MATH-MN", "HISTORY-BA"]);
  plan.programs[3].declaration = "declared";
  assert.equal(progressProgram(plan), plan.programs[3]);
  assert.equal(progressProgram(plan, plan.programs[1].id), plan.programs[1]);
  plan.programs[3].declaration = "undeclared";
  plan.hiddenPrograms = ["NURSING-BS"];
  assert.equal(progressProgram(plan), plan.programs[3]);
});
