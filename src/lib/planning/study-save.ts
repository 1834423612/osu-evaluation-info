import type { ExistingMatch } from "./reference-solver.ts";
import type { RefTree } from "./reference-model.ts";

// A single possible requirement in the whole audit, not merely the
// optimizer's preferred path. Never preselect a planned observation.
export function automaticMatches(matches: ExistingMatch[], tree: RefTree) {
  const possible = new Map<string, string | null>();
  for (const node of tree.nodes) {
    if (node.check) continue;
    for (const code of node.options) {
      if (node.excluded.includes(code)) continue;
      possible.set(code, possible.has(code) ? null : node.path);
    }
  }
  return matches
    .filter(
      (m) =>
        !m.linked && m.status !== "planned" && possible.get(m.code) === m.path,
    )
    .map((m) => m.courseId);
}
