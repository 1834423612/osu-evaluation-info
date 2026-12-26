import { businessCodes } from "./business-programs.ts";
import type { Plan } from "./model.ts";

type Program = Plan["programs"][number];
export type ProgramRole =
  "declared" | "intended" | "supplement" | "reference" | "unknown";

function isAudit(plan: Plan, program: Program) {
  return plan.documents.some(
    (d) => d.id === program.documentId && d.source.endsWith("-audit"),
  );
}

/** A report stores separate trees so that their original rules, assignments,
 * versions and source pages can be checked. These headings are sections of
 * the report, not degrees a student can add, hide or declare separately. */
export function isAuditSupplement(program: Program) {
  if (program.reference) return false;
  return (
    program.code === "GE" ||
    (!program.code && !program.title && program.declaration === "unknown") ||
    /^(?:(?:New |Legacy )?General Education Requirements|General World Language Requirement|Civic Literacy|Additional GE|Non-ASC|Courses Listed|General Graduation Requirements)\b/i.test(
      program.title ?? "",
    )
  );
}

/** Evidence from this row and its own document only. Admission checks must
 * not inherit an assertion from another report through programRole(). */
export function directRole(plan: Plan, p: Program): ProgramRole {
  if (p.reference) return "reference";
  if (isAuditSupplement(p)) return "supplement";
  if (plan.documents.find((d) => d.id === p.documentId)?.source === "manual")
    return "unknown";
  if (
    p.declaration === "undeclared" ||
    /\((?:not declared|undeclared)\)|Only available in Planned View/i.test(
      p.title ?? "",
    )
  )
    return "intended";
  if (p.declaration === "declared") return "declared";
  // Official also lists undeclared targets as notices with no requirements.
  // A heading (or a list of unmatched courses) alone is not enrollment evidence.
  if (
    p.code &&
    plan.documents.some(
      (d) =>
        d.id === p.documentId &&
        d.source.endsWith("-audit") &&
        d.auditMode === "official",
    ) &&
    plan.requirements.some(
      (r) =>
        r.programId === p.id &&
        r.documentId === p.documentId &&
        !/^unmatched courses$/i.test(r.title ?? ""),
    )
  )
    return "declared";
  return "unknown";
}

export function programCatalog(plan: Plan, program: Program) {
  return (
    (
      program.catalogTerm ??
      plan.documents.find((d) => d.id === program.documentId)?.catalogTerm
    )?.replaceAll(" ", "") ?? ""
  );
}

/** A Planned report can include both the enrolled degree and a what-if
 * program. Use explicit markers first, then unambiguous matching evidence.
 * An unmarked semester plan or a public tree cannot establish enrollment. */
export function programRole(plan: Plan, program: Program): ProgramRole {
  const role = directRole(plan, program);
  if (
    role !== "unknown" ||
    !program.code ||
    !plan.documents.some(
      (d) => d.id === program.documentId && d.source !== "manual",
    )
  )
    return role;
  const catalog = programCatalog(plan, program);
  const matches = new Set<ProgramRole>();
  for (const p of plan.programs) {
    if (p.id === program.id || p.code !== program.code || !isAudit(plan, p))
      continue;
    const other = programCatalog(plan, p);
    if (
      (catalog && other && catalog !== other) ||
      (program.appliedVersion &&
        p.appliedVersion &&
        program.appliedVersion !== p.appliedVersion)
    )
      continue;
    const candidate = directRole(plan, p);
    if (candidate === "declared" || candidate === "intended")
      matches.add(candidate);
  }
  return matches.size === 1 ? [...matches][0] : "unknown";
}

// Unlike the state civic requirement, college-specific supplements can
// belong to just one degree in a Planned report (for example a BSBA beside
// University Exploration). Match a degree label or a known code, never -BS
// alone. A partial report with no degree remains readable without assignment.
function appliesTo(section: Program, program: Program) {
  if (isAuditSupplement(program)) return true;
  const title = section.title ?? "";
  const degree = program.title ?? "";
  const code = program.code ?? "";
  const business =
    businessCodes.has(code) ||
    code === "IS" ||
    /\b(?:BSBUSADM|BSBA|Business Administration)\b/i.test(degree) ||
    /^Information Systems$/i.test(degree);
  if (
    /\b(?:UG Business|College of Business|BSBUSADM|BSBA|Fisher)\b/i.test(title)
  )
    return business;
  const credential = /\bASC (BA|BS)\b/i.exec(title)?.[1].toUpperCase();
  if (credential)
    return (
      !business &&
      (code.endsWith("-" + credential) ||
        degree.split(" - ").includes(credential))
    );
  return true;
}

/** Compose a read-only view of the selected report. Never borrow a section,
 * an assignment or a completion status from a different report or reference. */
export function auditPrograms(plan: Plan, program: Program): Program[] {
  if (program.reference) return [program];
  const sections = plan.programs.filter(
    (p) =>
      p.documentId === program.documentId &&
      p.id !== program.id &&
      isAuditSupplement(p) &&
      appliesTo(p, program),
  );
  if (!sections.length) return [program];
  const populated = new Set(
    plan.requirements
      .filter(
        (r) =>
          r.documentId === program.documentId &&
          !/^unmatched courses$/i.test(r.title ?? ""),
      )
      .map((r) => r.programId),
  );
  if (!populated.has(program.id) && programRole(plan, program) !== "declared")
    return [program];
  return [program, ...sections.filter((p) => populated.has(p.id))];
}
