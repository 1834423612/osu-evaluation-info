import type { Plan } from "../planning/model.ts";
import { shareableSemesters } from "../planning/share-snapshot.ts";
import { boardCourses } from "../planning/workspace.ts";
import { termOrder } from "../planning/schedule.ts";
import type { PathwayTerm } from "./pathway-schedule.ts";

// Only compare de-duplicated, active placements. Do not use projected hours
// from a major example to fill gaps in a personal academic record.
export function matchTerms(terms: PathwayTerm[], plan: Plan) {
  const visible = shareableSemesters(plan);
  const taken = new Map<string, number>();
  for (const { term, course: c, result } of boardCourses(plan)) {
    if (
      (c.status === "completed" || c.status === "in-progress") &&
      !result?.conflict &&
      c.credits !== null
    )
      taken.set([term, c.subject, c.number].join(" "), c.credits);
  }
  const keys = new Set([...terms.map((a) => a.term), ...visible.keys()]);
  return [...keys].sort(termOrder).map((term) => {
    const publicTerm = terms.find((a) => a.term === term);
    const planned =
      publicTerm?.items
        .filter((i) => !i.reserved && !i.transfer)
        .map((i) => i.code) ?? [];
    const record = visible.get(term);
    let unknown = record?.placeholders?.length ?? 0,
      hours = 0;
    const personal = (record?.courses ?? []).map((c) => {
      const code = c.subject + " " + c.number;
      const credits = c.credits ?? taken.get(term + " " + code);
      if (credits === undefined) unknown++;
      else hours += credits;
      return code;
    });
    return {
      term,
      hours,
      unknown,
      load: publicTerm?.load ?? 0,
      reserved:
        publicTerm?.items.filter((i) => i.reserved || i.transfer).length ?? 0,
      both: planned.filter((c) => personal.includes(c)),
      onlyPlan: planned.filter((c) => !personal.includes(c)),
      onlyMe: personal.filter((c) => !planned.includes(c)),
    };
  });
}
