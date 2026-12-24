import type { Budget, SearchBudget } from "./solver-budget";
import type { CatalogCourse, CatalogSection } from "../catalog/types";
import { simulationAvailability } from "./simulation-availability.ts";
import {
  occurrences,
  missingTime,
  overlaps,
  meetingSlots,
  type TravelTable,
} from "./meeting-calendar.ts";
import type { SimulationChoice, SimulationPreferences } from "./simulation";

export type SectionContext = SearchBudget & {
  closed?: string[];
  components?: Record<
    string,
    {
      required: string[];
      allowed?: string[][];
      counts?: Record<string, number>;
    }
  >;
  travel?: TravelTable;
  priority?: "balanced" | "campus" | "gaps" | "changes";
  previous?: Record<string, string[]>;
  seatPolicy?: "any" | "open" | "waitlist";
  minFreeWeekdays?: number;
  engine?: "exact" | "bounded";
};
type Group = { component: string; sections: CatalogSection[] };
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const signature = (set: string[]) => JSON.stringify([...set].sort());
function makeOption(
  choice: SimulationChoice,
  ctx: SectionContext,
  closed: ReadonlySet<string>,
) {
  const sections = choice.sections;
  const seats = sections.map((section) => {
    const state = simulationAvailability(section);
    if (!ctx.seatPolicy || ctx.seatPolicy === "any") return state;
    const reading = section.availability;
    const age = Date.now() - Date.parse(reading?.fetchedAt ?? "");
    if (!reading || !Number.isFinite(age) || age > 300000 || age < -60000)
      return "unknown" as const;
    if (state !== "waitlist") return state;
    if (reading.waitlistCapacity === 0) return "full" as const;
    if (reading.waitlistTotal == null || reading.waitlistCapacity == null)
      return "unknown" as const;
    return reading.waitlistTotal < reading.waitlistCapacity
      ? state
      : ("full" as const);
  });
  const before = ctx.previous?.[choice.key];
  return {
    choice,
    rows: occurrences(choice, closed),
    slots: sections.flatMap((s) => meetingSlots(s.meetings)),
    unknown: sections.some(missingTime),
    risk: seats.reduce(
      (v, s) => v + { open: 0, unknown: 1, waitlist: 2, full: 3 }[s],
      0,
    ),
    seats,
    changes:
      before &&
      signature(before) !== signature(sections.map((s) => s.classNumber))
        ? 1
        : 0,
    identity: signature(
      sections.map((s) =>
        JSON.stringify([
          s.classNumber,
          s.component,
          s.sessionCode,
          s.courseOfferingNumber,
          s.courseId,
        ]),
      ),
    ),
  };
}
export type Option = ReturnType<typeof makeOption>;
export function courseDomain(
  course: CatalogCourse,
  groups: Group[],
  pins: string[],
  ctx: SectionContext,
  closed: ReadonlySet<string>,
  budget: Budget,
) {
  const key = course.subject + " " + course.catalogNumber;
  const rules = ctx.components?.[key];
  const allowed = rules?.allowed && new Set(rules.allowed.map(signature));
  const options: Option[] = [];
  const domain = {
    key,
    options,
    invalid: false,
    missing: false,
    partial: !!course.sectionsPartial,
    linked: groups.length > 1 && !allowed,
    verified: !!allowed,
  };
  if (domain.partial) budget.limited.add("catalog_partial");
  const seen = new Set<string>();
  const identities = new Set<string>();
  if (groups.length > 50) {
    budget.limited.add("memory");
    return domain;
  }
  for (const s of course.sections) {
    if (budget.stop()) return domain;
    identities.add(
      JSON.stringify([
        s.courseId ?? course.courseId,
        s.courseOfferingNumber,
        s.termCode ?? course.termCode,
        s.campusCode ?? course.campusCode,
      ]),
    );
    if (
      !s.classNumber ||
      seen.has(s.classNumber) ||
      (s.termCode && course.termCode && s.termCode !== course.termCode) ||
      (s.campusCode &&
        course.campusCode &&
        s.campusCode.toUpperCase() !== course.campusCode.toUpperCase()) ||
      (s.courseId && course.courseId && s.courseId !== course.courseId)
    )
      domain.invalid = true;
    seen.add(s.classNumber);
  }
  // An old fixed key cannot identify one of several offerings. Do not mix
  // components across offerings, even if the class numbers are distinct.
  if (identities.size > 1) domain.invalid = true;
  if (
    !groups.length ||
    pins.some((id) => !seen.has(id)) ||
    rules?.required.some((g) => !groups.some((row) => row.component === g))
  )
    domain.missing = true;
  if (new Set(pins).size !== pins.length) domain.invalid = true;
  const groupsWithPins = groups.map(({ component, sections }) => {
    const count = rules?.counts?.[component] ?? 1;
    const fixed = sections.filter((s) => pins.includes(s.classNumber));
    if (
      !Number.isSafeInteger(count) ||
      count < 1 ||
      count > 20 ||
      fixed.length > count
    )
      domain.invalid = true;
    if (count > sections.length) domain.missing = true;
    return {
      fixed,
      needed: count - fixed.length,
      rest: sections
        .filter((s) => !fixed.includes(s))
        .sort((a, b) => compare(a.classNumber, b.classNumber)),
    };
  });
  if (domain.missing || domain.invalid) return domain;
  const path: CatalogSection[] = [];
  const cap = ctx.engine === "bounded" ? 48 : 50000;
  function groupAt(i: number) {
    if (budget.stop() || (domain.partial && options.length >= cap)) return;
    if (i === groupsWithPins.length) {
      if (allowed && !allowed.has(signature(path.map((s) => s.classNumber)))) {
        budget.counters.rejected++;
        return;
      }
      if (options.length >= cap) {
        domain.partial = true;
        budget.limited.add("component");
        return;
      }
      const option = makeOption({ key, sections: [...path] }, ctx, closed);
      if (!budget.reserve(option.rows.length)) return;
      options.push(option);
      return;
    }
    const { fixed, rest, needed } = groupsWithPins[i];
    path.push(...fixed);
    function choose(start: number, n: number) {
      if (!n) {
        groupAt(i + 1);
        return;
      }
      for (let k = start; k <= rest.length - n; k++) {
        if (budget.stop() || (domain.partial && options.length >= cap)) return;
        path.push(rest[k]);
        choose(k + 1, n - 1);
        path.pop();
      }
    }
    choose(0, needed);
    path.length -= fixed.length;
  }
  groupAt(0);
  return domain;
}

type Domain = ReturnType<typeof courseDomain>;
/** Sparse incompatibility sets. Unbuilt pairs are checked at assignment, never assumed impossible. */
export function searchSections(
  domains: Domain[],
  prefs: SimulationPreferences,
  ctx: SectionContext,
  closed: ReadonlySet<string>,
  budget: Budget,
  accept: (options: Option[]) => void,
) {
  const { counters, limited } = budget;
  const rejected = new Map<Option, Set<Option>>();
  const matrix = new Set<number>();
  const pair = (i: number, j: number) =>
    Math.min(i, j) * domains.length + Math.max(i, j);
  function clash(a: Option, b: Option) {
    if (a.unknown || b.unknown) return false;
    return a.slots.some((x) =>
      b.slots.some((y) => overlaps(x, y, prefs.buffer, closed)),
    );
  }
  function reject(a: Option, b: Option) {
    let set = rejected.get(a);
    if (!set) rejected.set(a, (set = new Set()));
    set.add(b);
  }
  let remaining = ctx.maxPairs ?? 150000;
  for (let i = 0; i < domains.length; i++)
    for (let j = 0; j < i; j++) {
      const size = domains[i].options.length * domains[j].options.length;
      if (size > remaining) continue;
      remaining -= size;
      for (const a of domains[i].options)
        for (const b of domains[j].options) {
          if (budget.stop()) return;
          if (clash(a, b)) {
            reject(a, b);
            reject(b, a);
            counters.rejected++;
          }
        }
      matrix.add(pair(i, j));
    }
  const live = domains.map((d) => new Set(d.options));
  const trail: [number, Option][] = [];
  function prune(i: number, a: Option) {
    live[i].delete(a);
    trail.push([i, a]);
    counters.pruned++;
  }
  function propagate(changed: number[]) {
    const queue = new Set(changed);
    for (const j of queue) {
      queue.delete(j);
      if (!live[j].size) return false;
      if (domains[j].partial) continue;
      for (let i = 0; i < domains.length; i++) {
        if (i === j || !matrix.has(pair(i, j))) continue;
        for (const a of live[i]) {
          if (budget.stop()) return false;
          const bad = rejected.get(a);
          if (!bad || bad.size < live[j].size) continue;
          let supported = false;
          for (const b of live[j]) {
            if (!bad.has(b)) {
              supported = true;
              break;
            }
          }
          if (!supported) {
            prune(i, a);
            queue.add(i);
          }
        }
        if (!live[i].size) return false;
      }
    }
    return true;
  }
  const selected: Array<Option | undefined> = domains.map(() => undefined);
  const indices = domains.map((_, i) => i);
  function dfs(depth: number) {
    if (budget.stop()) return;
    if (depth === domains.length) {
      accept(selected as Option[]);
      return;
    }
    const open = indices.filter((i) => !selected[i]);
    const degree = (i: number) =>
      domains[i].options.reduce((n, a) => n + (rejected.get(a)?.size ?? 0), 0);
    const i = open.sort(
      (a, b) =>
        live[a].size - live[b].size ||
        degree(b) - degree(a) ||
        compare(domains[a].key, domains[b].key),
    )[0];
    const ordered = [...live[i]].sort(
      (a, b) =>
        Number(a.unknown) - Number(b.unknown) ||
        (rejected.get(a)?.size ?? 0) - (rejected.get(b)?.size ?? 0) ||
        a.risk - b.risk ||
        compare(a.identity, b.identity),
    );
    counters.peakFrontier = Math.max(
      counters.peakFrontier,
      trail.length + ordered.length,
    );
    for (const a of ordered) {
      if (!budget.expand()) return;
      const mark = trail.length;
      selected[i] = a;
      const changed: number[] = [];
      for (const j of open) {
        if (i === j) continue;
        const start = trail.length;
        for (const b of live[j]) {
          if (budget.stop()) return;
          if (matrix.has(pair(i, j)) ? rejected.get(a)?.has(b) : clash(a, b))
            prune(j, b);
        }
        if (trail.length !== start) changed.push(j);
      }
      if (propagate(changed)) dfs(depth + 1);
      selected[i] = undefined;
      while (trail.length > mark) {
        const [j, b] = trail.pop()!;
        live[j].add(b);
      }
      if (budget.stop()) return;
    }
  }
  if (ctx.engine === "bounded" && domains.some((d) => d.partial))
    limited.add("beam");
  if (propagate(indices)) dfs(0);
}
