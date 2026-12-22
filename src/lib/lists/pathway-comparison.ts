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
type Position = {
  code: string;
  original: string;
  title: string;
  key: string;
  credits: number;
  transfer: boolean;
  reserved: boolean;
};
function placements(terms: PathwayTerm[]) {
  return terms.flatMap(({ key, items }) =>
    items.map(
      ({ code, original, credits, transfer, reserved, title }): Position => ({
        code,
        original,
        credits,
        transfer,
        reserved,
        title,
        key,
      }),
    ),
  );
}
function change(from: Position | undefined, to: Position | undefined) {
  return {
    original: (from ?? to)!.original,
    from,
    to,
    moved: !!from && !!to && from.key !== to.key,
    swapped: !!from && !!to && from.code !== to.code,
    creditChanged: !!from && !!to && from.credits !== to.credits,
    sourceChanged:
      !!from &&
      !!to &&
      (from.transfer !== to.transfer || from.reserved !== to.reserved),
  };
}

export function compareSchedules(before: PathwayTerm[], after: PathwayTerm[]) {
  const keys = new Set([...before, ...after].map((t) => t.key));
  const terms = [...keys].sort().map((key) => {
    const current = before.find((t) => t.key === key);
    const candidate = after.find((t) => t.key === key);
    return {
      key,
      current,
      candidate,
      delta: (candidate?.load ?? 0) - (current?.load ?? 0),
      countDelta: (candidate?.items.length ?? 0) - (current?.items.length ?? 0),
    };
  });

  // Match occurrences, not just the original slot. A replacement may expand
  // into several courses and repeatable classes may occupy different terms.
  const left = placements(before),
    right = new Set(placements(after));
  const pairs = new Map<Position, Position>();
  function pair(matches: (a: Position, b: Position) => boolean) {
    for (const a of left) {
      if (pairs.has(a)) continue;
      for (const b of right) {
        if (!matches(a, b)) continue;
        pairs.set(a, b);
        right.delete(b);
        break;
      }
    }
  }
  pair(
    (a, b) =>
      a.code === b.code &&
      a.key === b.key &&
      a.credits === b.credits &&
      a.transfer === b.transfer &&
      a.reserved === b.reserved,
  );
  pair((a, b) => a.code === b.code && a.key === b.key);
  pair((a, b) => a.code === b.code);
  // A swap is well-defined only if a single unmatched course remains on each side.
  const unique = (items: Position[]) => {
    const seen = new Map<string, number>();
    for (const item of items)
      seen.set(item.original, (seen.get(item.original) ?? 0) + 1);
    return seen;
  };
  const aCount = unique(left.filter((a) => !pairs.has(a))),
    bCount = unique([...right]);
  pair(
    (a, b) =>
      a.original === b.original &&
      aCount.get(a.original) === 1 &&
      bCount.get(b.original) === 1,
  );
  const changes = [
    ...left
      .map((a) => change(a, pairs.get(a)))
      .filter(
        (c) =>
          !c.to || c.moved || c.swapped || c.creditChanged || c.sourceChanged,
      ),
    ...[...right].map((b) => change(undefined, b)),
  ];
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
