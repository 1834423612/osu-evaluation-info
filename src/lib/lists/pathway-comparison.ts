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
  for (const [code, term] of Object.entries({
    ...data.base,
    ...variant?.changes,
  })) {
    const options = data.options[term.slice(-1) + "|" + code];
    const selected = options?.find((c) => swaps.includes(c));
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
