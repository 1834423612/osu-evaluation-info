import type { Plan } from "./model.ts";
import type { RefTree } from "./reference-model.ts";
import { allocationEvidence } from "./academic-evidence.ts";
import {
  activeReference,
  confirmedPaths,
  referenceBranch,
  referenceOption,
} from "./reference-coverage.ts";
import { sameReference } from "./reference-plan.ts";
import { placedCatalogEvidence } from "./schedule.ts";
import { ascCredential } from "./degree-policy.ts";
import { foundationTag } from "./degree-attributes.ts";

// Only cross-listings explicitly identified as the same course. A common
// number, title, decimal family or mutual exclusion is insufficient.
// https://artsandsciences.osu.edu/advising/general-education-requirements/new-ge-requirements
// https://artsandsciences.osu.edu/sites/default/files/2026-08/BA_%28new%29_GE_AU26.pdf#page=1
// https://registrar.osu.edu/media/y21doo4z/10-2025-october-circulating-form.pdf#page=13
const aliases = new Map([
  ["COMPSTD 2264", "ENGLISH 2264"],
  ["COMPSTD 2670", "PHILOS 2860"],
  ["COMPSTD 2006", "AFAMAST 2006"],
  ["WGSST 2006", "AFAMAST 2006"],
]);

/** One credit per course. Keep actual codes for evidence, eligibility and prerequisites. */
export function degreeCreditKey(code: string): string {
  return aliases.get(code) ?? code;
}

export type DegreeAssignment = { code: string; path?: string };

// Re-opening the saved checklist has no solver result. Recover only the
// confirmed assignments for this exact reference and its actual options.
function savedAssignments(tree: RefTree, plan: Plan) {
  const program = plan.programs.find(
    (p) => sameReference(p, tree) && activeReference(p),
  );
  const result: DegreeAssignment[] = [];
  if (!program) return result;
  const rules = new Map(
    plan.requirements
      .filter(
        (r) =>
          r.programId === program.id && r.documentId === program.documentId,
      )
      .map((r) => [r.id, r]),
  );
  const records = allocationEvidence(plan);
  const proof = placedCatalogEvidence(plan);
  const nodes = new Map(tree.nodes.map((n) => [n.path, n]));
  for (const [id, ids] of confirmedPaths(plan, rules)) {
    const rule = rules.get(id)!;
    const path = rule.referenceRule?.path;
    if (!path || !referenceBranch(rules, rule).length) continue;
    for (const cid of ids) {
      const record = records.get(cid);
      if (
        !record ||
        !referenceOption(rule, record) ||
        (record.status === "planned" && !proof.has(cid))
      )
        continue;
      const code = record.subject + " " + record.number;
      if (nodes.get(path)?.options.includes(code)) result.push({ code, path });
    }
  }
  return result;
}

// ASC permits GE Foundation overlap with prerequisite and major-foundational
// work but excludes direct major coursework. Introductory (1xxx) courses
// cannot count toward the ASC major minimum. The same course can appear on
// different paths, so inspect only the selected path, including its ancestors.
// https://asccas.osu.edu/curriculum/faculty-rules
// https://artsandsciences.osu.edu/sites/default/files/2026-08/BA_%28new%29_GE_AU26.pdf#page=2
export function majorAssignments(tree: RefTree, plan: Plan) {
  const asc = ascCredential(tree.program);
  const nodes = new Map(tree.nodes.map((n) => [n.path, n]));
  const saved = savedAssignments(tree, plan);
  function classify({ code, path }: DegreeAssignment): boolean | "review" {
    if (path?.startsWith("degree/")) return false;
    if (!asc) return true;
    if (/ 1\d{3}/.test(code)) return false;
    let node = path ? nodes.get(path) : undefined;
    while (node) {
      const title = node.title.trim();
      if (
        /\b(?:prerequisites?|pre-requisites?|pre[- ]?major|major[- ]foundational|general education|GE foundations?)\b/i.test(
          title,
        ) ||
        node.rules.some(
          (r) =>
            r.kind === "xfromcourseset" &&
            r.comparison === "at_least" &&
            foundationTag(r.wording),
        )
      )
        return false;
      if (
        /\bmajor (?:program )?(?:core|coursework|courses?|electives?|requirements?)\b|^(?:required for (?:the )?)?major$/i.test(
          title,
        )
      )
        return true;
      node =
        node.parent && node.parent.length < node.path.length
          ? nodes.get(node.parent)
          : undefined;
    }
    return "review";
  }
  return (selected: DegreeAssignment[]) => {
    const uses = new Map<string, true | "review">();
    for (const assignment of [...saved, ...selected]) {
      const key = degreeCreditKey(assignment.code);
      const role = classify(assignment);
      if (role && uses.get(key) !== true) uses.set(key, role);
    }
    return (code: string) => uses.get(degreeCreditKey(code));
  };
}
