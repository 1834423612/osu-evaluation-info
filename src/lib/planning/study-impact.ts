import type { StudyPlan, StudyInput } from "./reference-solver.ts";
import { studentPreferences } from "./study-preferences.ts";
import { homeFor } from "./study-campus.ts";
import type { TermOffering } from "./reference-model.ts";

/** A second, read-only run. Neither the original plan nor the settings
 * change. Programs without a degree guide have no adjustable pace. */
export function comparisonRequest(input: StudyInput) {
  const o = input.options;
  const d = o.degree;
  if (
    !d ||
    (!o.sensitive.length &&
      !Object.values(d.pace ?? {}).some((p) => p === "gentle"))
  )
    return null;
  const hard = o.heavyLimit < 20;
  return {
    mode: hard ? ("uncapped" as const) : ("ordinary" as const),
    input: {
      ...input,
      options: hard
        ? { ...o, heavyLimit: 20 }
        : { ...o, sensitive: [], degree: { ...d, pace: {} } },
    },
  };
}

/** Both runs are scored with the student's ORIGINAL preferences. This also
 * catches unchanged, registered courses and counts a multi-label class once. */
export function workloadSummary(
  input: StudyInput,
  current: StudyPlan,
  preview: StudyPlan,
) {
  const terms = new Map(current.terms.map((t) => [t.term, t]));
  const prefs = studentPreferences(input.options);
  const byKey = new Map<string, TermOffering>();
  const relevant = new Set(preview.picks.map((p) => p.code));
  for (const t of preview.terms)
    if (t.practicum) relevant.add(t.practicum.code);
  for (const cat of [input.catalog, ...(input.catalogs ?? [])]) {
    for (const row of cat.offerings)
      if (relevant.has(row.code))
        byKey.set([row.code, row.term, row.campus].join("|"), row);
  }
  const rows = preview.terms.map((t) => {
    const locked = terms.get(t.term)?.fixedHeavy ?? 0;
    const names: string[] = [];
    for (const p of preview.picks) {
      if (p.term !== t.term) continue;
      const add = (code: string) => {
        const row = byKey.get(
          [code, p.observedTerm, p.campus ?? homeFor(input, t.term)].join("|"),
        );
        if (prefs.load(code, row).heavy) names.push(code);
      };
      add(p.code);
      if (t.practicum?.seminar === p.code) add(t.practicum.code);
    }
    return { term: t.term, names, locked, count: names.length + locked };
  });
  return {
    terms: rows,
    total: rows.reduce((s, t) => s + t.count, 0),
    related: preview.picks.filter((x) => x.demands?.includes("related")).length,
    stacked: rows.filter((t) => t.count > 1).length,
    peak: Math.max(0, ...rows.map((t) => t.count)),
    unplaced: preview.gaps.filter(
      (g) => g.kind !== "manual" && g.kind !== "practicum",
    ).length,
  };
}

export function courseChanges(current: StudyPlan, alternative: StudyPlan) {
  const a = new Map(current.picks.map((p) => [p.code, p]));
  const b = new Map(alternative.picks.map((p) => [p.code, p]));
  return [...new Set([...a.keys(), ...b.keys()])]
    .flatMap((code) => {
      const before = a.get(code),
        after = b.get(code);
      if (before?.term === after?.term && before?.campus === after?.campus)
        return [];
      return [{ code, before, after }];
    })
    .sort(
      (x, y) =>
        Number(!!x.before) - Number(!!y.before) ||
        Number(!!x.after) - Number(!!y.after) ||
        x.code.localeCompare(y.code, "en"),
    );
}
