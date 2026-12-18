import type { Plan } from "./model.ts";

export type ImportProfile = "auto" | "student" | "official" | "planned";

export function importProfile(profile: ImportProfile) {
  return {
    source: profile === "student" ? "student-plan" : "auto",
    origin:
      profile === "official" || profile === "planned"
        ? "browser-print"
        : "export",
    auditMode:
      profile === "official" || profile === "planned" ? profile : "unknown",
  } as const;
}

type Document = Plan["documents"][number];

/** A saved view label cannot turn local work or a semester plan into an audit. */
export function reportKind(document: Document) {
  if (document.source === "manual") return "manual";
  if (document.source === "student-plan") return "student";
  return document.auditMode === "unknown" ? "other" : document.auditMode;
}

/** Report scope and program declaration are independent facts. */
export function importCoverage(plan: Plan) {
  const detailed = new Set(
    plan.requirements
      .filter((r) => !/^unmatched courses$/i.test(r.title ?? ""))
      .map((r) => r.programId),
  );
  const programs = (doc: Document) =>
    plan.programs.filter((p) => p.documentId === doc.id && !p.reference);
  const outlineOnly = plan.documents.some((outline) => {
    if (
      outline.source !== "standard-audit" &&
      outline.source !== "compact-audit"
    )
      return false;
    const expanded = plan.documents.filter(
      (d) =>
        d.source === "expanded-audit" &&
        d.auditMode === outline.auditMode &&
        d.auditMode !== "unknown" &&
        d.catalogTerm === outline.catalogTerm,
    );
    if (!expanded.length) return true;
    const full = expanded.flatMap(programs);
    return programs(outline).some(
      (p) =>
        !full.some(
          (q) =>
            !!(p.code ?? p.title) &&
            (p.code ?? p.title) === (q.code ?? q.title) &&
            p.appliedVersion === q.appliedVersion &&
            p.catalogTerm === q.catalogTerm &&
            (!detailed.has(p.id) || detailed.has(q.id)),
        ),
    );
  });
  return {
    student: plan.documents.some((d) => reportKind(d) === "student"),
    official: plan.documents.some(
      (d) => d.source === "expanded-audit" && reportKind(d) === "official",
    ),
    planned: plan.documents.some(
      (d) =>
        reportKind(d) === "planned" &&
        programs(d).some((p) => detailed.has(p.id)),
    ),
    outlineOnly,
    unlabelled: plan.documents.some((d) => reportKind(d) === "other"),
  };
}
