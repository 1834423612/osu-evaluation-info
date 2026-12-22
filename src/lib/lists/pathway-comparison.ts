import { campusOptions } from "../i18n.ts";
import type { Pathway, PathwayTerm } from "./pathway-schedule.ts";

// Academic years start in autumn. A summer completes the preceding academic year.
export function academicYear(key: string) {
  return 2000 + Number(key.slice(1, 3)) - (key.endsWith("8") ? 0 : 1);
}
export function groupYears<T extends { key: string }>(terms: T[]) {
  const groups = new Map<number, T[]>();
  for (const term of terms) {
    const year = academicYear(term.key);
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year)!.push(term);
  }
  return [...groups]
    .sort(([a], [b]) => a - b)
    .map(([year, terms]) => ({ year, terms }));
}

export function mapSwaps(data: Pathway, id: string, swaps: string[]) {
  const variant = data.variants.find((v) => v.id === id);
  const choices: Record<string, string> = {};
  for (const [code, term] of Object.entries(
    variant?.schedule ?? {
      ...data.base,
      ...variant?.changes,
    },
  )) {
    const options =
      variant?.courseOptions?.[code] ??
      data.options[term.slice(-1) + "|" + code];
    const selected = options?.find(
      (c) =>
        (swaps.includes(c) || swaps.includes(code + "|" + c)) &&
        !Object.values(choices).includes(c),
    );
    if (selected) choices[code] = selected;
  }
  return choices;
}
export function summaryOf(terms: PathwayTerm[]) {
  const summers = terms.filter((t) => t.key.endsWith("4"));
  const sum = (rows: PathwayTerm[]) => rows.reduce((n, t) => n + t.load, 0);
  return {
    hours: sum(terms),
    peak: Math.max(...terms.map((t) => t.load)),
    summerHours: sum(summers),
    summerCount: summers.length,
    summerCourses: summers.reduce((n, t) => n + t.items.length, 0),
  };
}
type Position = { code: string; key: string; transfer: boolean };
function placements(terms: PathwayTerm[]) {
  const byOriginal = new Map<string, Position>();
  for (const { key, items } of terms)
    for (const { code, original, transfer } of items)
      byOriginal.set(original, { code, key, transfer });
  return byOriginal;
}
export function compareSchedules(before: PathwayTerm[], after: PathwayTerm[]) {
  const a = placements(before),
    b = placements(after);
  const keys = new Set([...before, ...after].map((t) => t.key));
  const terms = [...keys].sort().map((key) => {
    const current = before.find((t) => t.key === key);
    const candidate = after.find((t) => t.key === key);
    return {
      key,
      current,
      candidate,
      delta: (candidate?.load ?? 0) - (current?.load ?? 0),
    };
  });
  const changes = [];
  for (const original of new Set([...a.keys(), ...b.keys()])) {
    const from = a.get(original),
      to = b.get(original);
    if (
      from?.key !== to?.key ||
      from?.code !== to?.code ||
      from?.transfer !== to?.transfer
    )
      changes.push({ original, from, to });
  }
  return { terms, changes };
}
export type Comparison = ReturnType<typeof compareSchedules>;

export function entryOf(data: Pathway) {
  return academicYear(Object.values(data.base).sort()[0]);
}
export const entryYears = Array.from({ length: 15 }, (_, i) => 2020 + i);
// Only move the planning slots. A record from a previous season or campus
// remains evidence of that offering, even in a downloaded or copied plan.
export function projectPathway(
  data: Pathway,
  requestedCampus: string | null,
  requestedYear: string | null,
) {
  const campus =
    campusOptions
      .find((c) => c.value === requestedCampus?.toLowerCase())
      ?.value.toUpperCase() ??
    data.target?.campus ??
    data.meta.campus;
  const origin = entryOf(data);
  const entry = entryYears.includes(Number(requestedYear))
    ? Number(requestedYear)
    : origin;
  const delta = (entry - origin) * 10;
  const shift = (key: string) => String(Number(key) + delta);
  const move = (slots: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(slots).map(([code, key]) => [code, shift(key)]),
    );
  const target = {
    entry,
    campus,
    shifted: !!delta || campus !== data.meta.campus,
  };
  if (!delta) return { ...data, target };
  return {
    ...data,
    target,
    base: move(data.base),
    variants: data.variants.map((v) => ({
      ...v,
      schedule: v.schedule ? move(v.schedule) : undefined,
      changes: move(v.changes),
      transfer: v.transfer
        ? {
            ...v.transfer,
            term: shift(v.transfer.term),
            fallback: shift(v.transfer.fallback),
          }
        : undefined,
      estimatedHours: v.estimatedHours + v.publishedHours,
      publishedHours: 0,
    })),
  };
}
