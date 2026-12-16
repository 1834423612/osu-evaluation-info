import type { PlanCourse } from "./model.ts";
import type { RefTree } from "./reference-model.ts";
import { minimums, sameReference } from "./reference-plan.ts";
import type { StudyInput } from "./reference-profile.ts";
import type { ForecastReservation } from "./study-campus.ts";

export function savedIntent(tree: RefTree, path: string) {
  if (!tree.version.treeId || !path.startsWith("0")) return;
  return {
    edition: tree.edition,
    programId: tree.program.id,
    versionId: tree.version.id,
    treeId: tree.version.treeId,
    path,
  };
}

/** A saved hypothesis may guide the same draft, never create a confirmed
 * assignment. Re-evaluate against the current, filtered course sets. In
 * particular, an optional pool only contributes if an active positive
 * credit floor actually needs that pool in the new search. */
export function studyIntent(input: StudyInput, tree: RefTree) {
  const required = new Map<string, string>();
  const supplemental = new Map<string, string>();
  const attached =
    input.options.degree &&
    input.plan.programs.some((p) => sameReference(p, tree));
  const nodes = new Map(tree.nodes.map((n) => [n.path, n]));
  function observe(c: PlanCourse, term: string, r: ForecastReservation) {
    const note = c.studySuggestion,
      hint = note?.intent;
    if (
      !attached ||
      !note ||
      !hint ||
      note.kind === "elective" ||
      note.term !== term ||
      note.observedTerm !== r.observedTerm ||
      hint.programId !== tree.program.id ||
      hint.versionId !== tree.version.id ||
      hint.treeId !== tree.version.treeId ||
      hint.edition !== tree.edition ||
      !r.alternatives.includes(r.code)
    )
      return;
    const leaf = nodes.get(hint.path);
    if (!leaf?.options.includes(r.code)) return;
    let extra = leaf.check;
    for (
      let node = nodes.get(hint.path);
      node;
      node = node.parent ? nodes.get(node.parent) : undefined
    ) {
      if (
        node.excluded.includes(r.code) ||
        node.rules.some((rule) => rule.manual || rule.variable) ||
        (node.check && node !== leaf) ||
        (!node.check && node.review)
      )
        return;
      if (minimums(node).optional) extra = true;
    }
    (extra ? supplemental : required).set(r.code, hint.path);
  }
  return { required, supplemental, observe };
}
