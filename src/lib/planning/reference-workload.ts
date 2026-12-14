import { academicRows } from "./academic-evidence.ts";
import type { Plan } from "./model.ts";
import {
  referenceCareers,
  referenceUrl,
  type CampusWorkload,
  type ProgramCatalog,
  type ReferenceCareer,
  type TermOffering,
} from "./reference-model.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { semesterCampus } from "./workspace.ts";

/** The registration list never leaves the browser. A code outside a program can only
 * reserve load or constrain an existing placement, never extend the candidate pool. */
export async function extendWorkload(
  catalog: ProgramCatalog,
  career: string,
  plan: Plan,
  signal: AbortSignal,
  read: typeof fetch = fetch,
): Promise<ProgramCatalog> {
  signal.throwIfAborted();
  if (
    !catalog.publication ||
    catalog.status !== "published" ||
    !Object.hasOwn(referenceCareers, career)
  )
    return catalog;
  const level = referenceCareers[career as ReferenceCareer];
  const missing = new Map<string, Set<string>>();
  const present = new Set(
    catalog.offerings
      .filter((r) => r.career === level && r.campus === catalog.campus)
      .map((r) => r.term + "|" + r.code),
  );
  for (const { course: c, term: t } of academicRows(plan)) {
    if (
      c.kind !== "course" ||
      !c.subject ||
      !c.number ||
      !["planned", "in-progress"].includes(c.status) ||
      !/^(?:Summer|Spring|Autumn)20\d{2}$/.test(t) ||
      semesterCampus(plan, t) !== catalog.campus
    )
      continue;
    const term = semesterCatalogCode(t),
      code = c.subject + " " + c.number;
    if (!catalog.terms.includes(term) || present.has(term + "|" + code))
      continue;
    const set = missing.get(term) ?? new Set<string>();
    set.add(code);
    missing.set(term, set);
  }
  if (!missing.size) return catalog;
  // Request one public semester per query with no referrer, personal IDs or cookies.
  const extra: TermOffering[] = [];
  for (const [term, codes] of [...missing.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    signal.throwIfAborted();
    try {
      const response = await read(
        referenceUrl({
          view: "workload",
          campus: catalog.campus,
          term,
          career,
        }),
        {
          signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          cache: "no-store",
        },
      );
      if (!response.ok) continue;
      const data: CampusWorkload = await response.json();
      if (
        data.edition !== catalog.edition ||
        data.publication !== catalog.publication ||
        data.campus !== catalog.campus ||
        data.term !== term ||
        data.career !== career ||
        !Array.isArray(data.offerings)
      )
        continue;
      // Keep ambiguous matches ambiguous. Do not choose one offering for a merged code.
      const rows = data.offerings.filter(
        (r) =>
          codes.has(r.code) &&
          r.term === term &&
          r.career === level &&
          r.campus === catalog.campus,
      );
      extra.push(...rows);
    } catch {
      // Unavailable load locks this term, so the solver can still consider the other terms.
      signal.throwIfAborted();
    }
  }
  signal.throwIfAborted();
  return extra.length
    ? { ...catalog, offerings: [...catalog.offerings, ...extra] }
    : catalog;
}
