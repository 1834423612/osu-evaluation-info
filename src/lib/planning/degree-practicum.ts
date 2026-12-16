import type { CatalogRule, RefTree, TermOffering } from "./reference-model.ts";
import type { campusIndex } from "./study-campus.ts";

export const fieldHandbook =
  "https://csw.osu.edu/wp-content/uploads/2024/10/BSSW-Handbook-25.pdf#page=37";
export type FieldReserve = {
  code: string;
  path: string;
  hours: number;
  seminar: string;
};
const field = "SOCWORK 4189";
const seminars = new Map([
  ["SOCWORK 4188.01", "Autumn Year 4"],
  ["SOCWORK 4188.02", "Spring Year 4"],
]);

function paired(rule: CatalogRule, other: string) {
  const x = rule.expression;
  if (rule.kind !== "concurrent" || rule.parse !== "exact_expression" || !x)
    return false;
  const options = x.op === "any" ? x.args : [x];
  return options?.some(
    (c) => c.op === "course" && c.code === other && !c.grade,
  );
}

/** BSSW senior field placement. A variable offering cannot be an ordinary
 * decision variable: two terms use the same code and the registered units
 * are individual. Only reserve the handbook workload if the audit, subject,
 * paired seminar and current same-campus catalog all agree. The gap stays
 * open. Any remaining rules of BOTH courses still constrain the seminar. */
export function fieldReserve(
  tree: RefTree,
  index: ReturnType<typeof campusIndex>,
  seminar: TermOffering,
  existing: Set<string>,
) {
  const title = seminars.get(seminar.code);
  if (
    !title ||
    tree.program.code !== "SOCWORK-BS" ||
    tree.version.label !== "AU2024" ||
    !seminar.verifiedRules ||
    seminar.campus !== "COL" ||
    existing.has(field) ||
    seminar.term[3] !== (title.startsWith("Autumn") ? "8" : "2")
  )
    return;
  const termNodes = tree.nodes.filter((n) => !n.check && n.title === title);
  if (termNodes.length !== 1) return;
  const prefix = termNodes[0].path + ".";
  const expected = (c: string) =>
    tree.nodes.filter(
      (n) =>
        !n.check &&
        n.path.startsWith(prefix) &&
        n.options.length === 1 &&
        n.options[0] === c &&
        !n.excluded.includes(c),
    );
  const placements = expected(field);
  if (placements.length !== 1 || expected(seminar.code).length !== 1) return;
  const placement = index.at(field, seminar.term, seminar.campus);
  const hours = 5;
  if (
    !placement?.verifiedRules ||
    placement.status !== "variable" ||
    placement.credits !== null ||
    placement.min === null ||
    placement.max === null ||
    !(placement.min <= hours && placement.max >= hours) ||
    !seminar.rules.some((r) => paired(r, field)) ||
    !placement.rules.some((r) => paired(r, seminar.code))
  )
    return;
  return {
    reserve: {
      code: field,
      path: placements[0].path,
      hours,
      seminar: seminar.code,
    },
    seminar: {
      ...seminar,
      rules: seminar.rules.filter((r) => !paired(r, field)),
    },
    placement: {
      ...placement,
      rules: placement.rules.filter((r) => !paired(r, seminar.code)),
    },
  };
}
