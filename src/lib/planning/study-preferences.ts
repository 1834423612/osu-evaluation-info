import type { TermOffering } from "./reference-model.ts";
import type { StudyOptions } from "./reference-profile.ts";
import type { StudyPlan } from "./reference-solver.ts";

export const domains = [
  "quantitative",
  "coding",
  "laboratory",
  "reading",
  "writing",
  "studio",
] as const;
export type Domain = (typeof domains)[number];
export type Pace = Partial<Record<Domain, "gentle" | "normal" | "confident">>;
export type Demand = Domain | "related" | "named";

/** A reduction in downstream candidate terms is observable, but does
 * not prove a delay. Only compare the same requirement and course. */
export function challengeChange(current: StudyPlan, other: StudyPlan) {
  return current.terms.flatMap((term) => {
    const next = other.terms.find((t) => t.term === term.term);
    if (!next) return [];
    const codes = (plan: StudyPlan) =>
      plan.picks.filter((p) => p.term === term.term).map((p) => p.code);
    const before = codes(current),
      after = codes(other);
    const removed = before.filter((code) => !after.includes(code));
    const added = after.filter((code) => !before.includes(code));
    if (!removed.length && !added.length) return [];
    const unlocked = new Set(
      current.timing
        ?.filter((t) => removed.includes(t.code))
        .flatMap((t) => t.unlocks),
    );
    const lost =
      current.timing?.flatMap((t) => {
        if (!unlocked.has(t.code)) return [];
        const n = other.timing?.find(
          (x) => x.code === t.code && x.path === t.path,
        );
        return n && t.offerings > n.offerings
          ? [{ code: t.code, before: t.offerings, after: n.offerings }]
          : [];
      }) ?? [];
    return [
      {
        term: term.term,
        before: term.heavy,
        after: next.heavy,
        removed,
        added,
        lost,
      },
    ];
  });
}

// Dated meetings describe active teaching weeks, not hours spent studying.
// Missing intervals force a conservative term-wide estimate.
export function weeklyChallengePeak(
  rows: { code: string; start?: string | null; end?: string | null }[],
) {
  const fallback = {
    peak: new Set(rows.map((r) => r.code)).size,
    estimated: true,
  };
  const weeks = new Map<number, Set<string>>();
  function week(date: string | null | undefined) {
    if (!date || !/^\d{4}-\d\d-\d\d$/.test(date)) return NaN;
    const at = Date.parse(date);
    if (
      !Number.isFinite(at) ||
      new Date(at).toISOString().slice(0, 10) !== date
    )
      return NaN;
    return Math.floor((at / 86400000 + 3) / 7);
  }
  let peak = 0;
  for (const row of rows) {
    const start = week(row.start),
      end = week(row.end);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end < start ||
      end - start > 53 ||
      row.start! > row.end!
    )
      return fallback;
    for (let at = start; at <= end; at++) {
      const codes = weeks.get(at) ?? new Set<string>();
      codes.add(row.code);
      weeks.set(at, codes);
      peak = Math.max(peak, codes.size);
    }
  }
  return { peak, estimated: false };
}

/** Workload cues for a student to adjust. These do not estimate grades or
 * infer ability from transcripts. A course can involve several kinds of work. */
export function courseDomains(
  code: string,
  title = "",
  tags: string[] = [],
): Domain[] {
  const subject = code.split(" ")[0];
  const values: Domain[] = [];
  if (
    tags.includes("F2") ||
    /^(MATH|STAT|PHYSICS|BUSOBA|ACTUARSC|STATHON)$/.test(subject) ||
    /\b(calculus|statistics|probability|quantitative|econometrics|linear algebra|numerical methods)\b/i.test(
      title,
    )
  )
    values.push("quantitative");
  if (
    subject === "CSE" ||
    /\b(programming|data structures|algorithm[s]?|application development|software|computer science)\b/i.test(
      title,
    )
  )
    values.push("coding");
  if (
    /\b(lab|laboratory|practicum|field (?:experience|work)|clinical practi\w+)\b/i.test(
      title,
    ) ||
    (/^(?:BIOLOGY|CHEM|PHYSICS|MICRBIO|EARTHSC)$/.test(subject) &&
      tags.includes("F5"))
  )
    values.push("laboratory");
  if (
    /^(?:ENGLISH|HISTORY|PHILOS|COMPSTD|CLASSICS|POLITSC|RELSTDS|WGSST)$/.test(
      subject,
    ) ||
    /\b(literature|readings|ethics|humanities)\b/i.test(title)
  )
    values.push("reading");
  if (
    tags.includes("F1") ||
    /\b(writing|composition|rhetoric|research paper|thesis|writing-intensive)\b/i.test(
      title,
    )
  )
    values.push("writing");
  if (
    /^(ART|ARTEDUC|DESIGN|ARCH)$/.test(subject) ||
    /\b(studio|design project|workshop)\b/i.test(title)
  )
    values.push("studio");
  return values;
}

export function studentPreferences(options: StudyOptions) {
  const selected = new Set(
    options.sensitive.map((x) => x.trim().toUpperCase().replace(/\s+/g, " ")),
  );
  const tagged = (code: string) =>
    selected.has(code) || selected.has(code.split(" ")[0]);
  const pace = options.degree?.pace ?? {};
  const memo = new Map<string, ReturnType<typeof classify>>();
  function classify(code: string, row?: TermOffering | null) {
    const types = options.degree
      ? courseDomains(code, row?.title, row?.tags)
      : [];
    const challenging = types.filter((d) => pace[d] === "gentle");
    const comfortable = types.filter((d) => pace[d] === "confident");
    const demands: Demand[] = [...challenging];
    if (tagged(code)) demands.push("named");
    const heavy = demands.length ? 1 : 0;
    // The named limit counts courses, not the number of labels each has.
    const effort = heavy
      ? options.degree
        ? 3.4 + Math.min(1.5, (demands.length - 1) * 0.75)
        : 2
      : options.degree && types.length && !comfortable.length
        ? 0.6
        : 0;
    return {
      heavy,
      confidence: tagged(code)
        ? ("explicit" as const)
        : row?.tags?.some((tag) => tag === "F1" || tag === "F2")
          ? ("tag" as const)
          : ("low" as const),
      effort,
      demands,
      discount: Math.min(8, comfortable.length * 5),
      ...(options.degree && {
        areas: types.filter((d) => pace[d] !== "confident"),
      }),
      ...(options.degree &&
        /\b(?:capstone|senior (?:project|design)|design project)\b|^Project:\s/i.test(
          row?.title ?? "",
        ) && { project: true as const }),
    };
  }
  function load(code: string, row?: TermOffering | null) {
    const key = row
      ? [code, row.term, row.campus, row.offering].join("|")
      : code;
    if (!memo.has(key)) memo.set(key, classify(code, row));
    return memo.get(key)!;
  }
  function effort(code: string, row: TermOffering, deps: string[]) {
    const own = load(code, row);
    const related = !own.heavy && deps.some((c) => load(c).heavy);
    return {
      ...own,
      effort: related ? (options.degree ? 1.25 : 1) : own.effort,
      demands: related ? ["related" as const] : own.demands,
    };
  }
  // Choosing among equivalent options and distributing work across
  // terms are separate decisions. Keep choice penalties independent
  // of the quadratic load units used by the placement solver.
  function choicePenalty(weight: {
    effort: number;
    heavy: number;
    demands?: Demand[];
    discount?: number;
  }) {
    if (!options.degree) return weight.effort * 3;
    const labels = weight.demands ?? [];
    const burden = weight.heavy
      ? 30 + Math.max(0, labels.length - 1) * 6
      : labels.includes("related")
        ? 12
        : weight.effort * 6;
    return burden - (weight.discount ?? 0);
  }
  return { load, effort, choicePenalty };
}
