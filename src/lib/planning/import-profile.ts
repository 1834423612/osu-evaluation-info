import { isAuditSupplement, programCatalog } from "./audit-groups.ts";
import { programKey } from "./programs.ts";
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
type Program = Plan["programs"][number];

function sectionLabel(p: Program) {
  return (p.title || p.code || "")
    .replace(/\s+(?:-\s*)?(?:AU|SP|SU)20\d{2}$/i, "")
    .trim();
}
function sectionVersion(p: Program) {
  return p.appliedVersion ?? p.title?.match(/(?:AU|SP|SU)20\d{2}$/i)?.[0];
}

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
    // One Expanded report must cover the whole outline, including shared
    // sections. Never assemble a match from separate degrees or cohorts.
    const matches = plan.documents.filter(
      (d) =>
        d.source === "expanded-audit" &&
        d.auditMode !== "unknown" &&
        d.auditMode === outline.auditMode &&
        (!d.catalogTerm ||
          !outline.catalogTerm ||
          d.catalogTerm === outline.catalogTerm) &&
        programs(outline).every((p) =>
          programs(d).some((q) => {
            if (detailed.has(p.id) && !detailed.has(q.id)) return false;
            if (!isAuditSupplement(p))
              return (
                !!(p.code ?? p.title) &&
                programKey(plan, p) === programKey(plan, q)
              );
            if (
              !isAuditSupplement(q) ||
              !sectionLabel(p) ||
              sectionLabel(p) !== sectionLabel(q)
            )
              return false;
            const version = sectionVersion(p),
              other = sectionVersion(q);
            const catalog = programCatalog(plan, p),
              term = programCatalog(plan, q);
            return (
              (!version || !other || version === other) &&
              (!catalog || !term || catalog === term)
            );
          }),
        ),
    );
    return (
      !matches.length ||
      new Set(matches.map((d) => d.catalogTerm).filter(Boolean)).size > 1
    );
  });
  return {
    transfer: plan.documents.some((d) => !!d.transferTranscript),
    student: plan.documents.some(
      (d) => !d.transferTranscript && reportKind(d) === "student",
    ),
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
