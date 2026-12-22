import type { Study, StudyCourse } from "./model.ts";
import type { Locale } from "../i18n.ts";
import { text } from "../i18n.ts";
import { materialize, type Pathway, type Variant } from "./pathway-schedule.ts";
import { entryOf } from "./pathway-comparison.ts";

export function studyFrom(data: Pathway, locale: Locale): Study {
  const t = (a: string, b: string) => text(locale, a, b);
  return {
    program: data.code,
    campus: "COL",
    versionLabel: data.versionLabel,
    minimum: data.minimum,
    track: t(data.track, data.trackZh),
    sources: data.sources,
    assumptions: t(data.assumptions, data.assumptionsZh),
    versions: data.variants.map((v) => ({
      name: t(v.title, v.titleZh),
      note: t(v.note, v.noteZh),
      checks: v.checks,
      gaps: v.gaps,
      ...(v.transfer && {
        transfer: {
          code: v.transfer.target,
          referenceTerm: v.transfer.referenceTerm,
          fallback: v.transfer.fallback,
        },
      }),
      courses: materialize(data, v.id).flatMap((term) =>
        term.items.map((i) => ({
          code: i.code,
          title: i.title,
          period: term.key,
          hours: i.credits,
          areas: [
            ...new Set(
              v.degree
                .filter((a) => a.codes.includes(i.code))
                .map((a) => a.tag),
            ),
          ],
          requirement: v.requirements[i.code] ?? "",
          options: i.options,
          next:
            v.transfer?.target === i.code
              ? v.transfer.successors
              : data.edges.filter(([a]) => a === i.code).map(([, b]) => b),
          review: v.review.includes(i.code),
        })),
      ),
    })),
  };
}
export function studyCodes(study: Study) {
  return [
    ...new Set(
      study.versions.flatMap((v) =>
        v.courses.flatMap((c) => [c.code, ...c.options]),
      ),
    ),
  ].filter((c) => !c.startsWith("@"));
}
type Evidence = Pick<Pathway, "meta" | "catalog" | "transfers">;
// Only accept course offerings, ratings and transfer mappings from the database.
// Author content is a separate, versioned snapshot of intent.
export function authorPathway(
  title: string,
  study: Study,
  evidence: Evidence,
  reference?: Pathway,
): Pathway {
  const catalog = structuredClone(evidence.catalog);
  const assignments = (rows: StudyCourse[]) =>
    Object.fromEntries(rows.map((c) => [c.code, c.period]));
  const base = assignments(study.versions[0].courses);
  const variants = study.versions.map((v, i): Variant => {
    const requirements: Record<string, string> = {},
      areas = new Map<string, string[]>(),
      courseOptions: Record<string, string[]> = {},
      plannedHours: Record<string, number> = {},
      plannedTitles: Record<string, string> = {};
    const schedule = assignments(v.courses),
      review = v.courses.filter((c) => c.review).map((c) => c.code);
    const changes = Object.fromEntries(
      Object.entries(schedule).filter(([code, term]) => base[code] !== term),
    );
    const followUps = v.courses.flatMap((c) =>
      c.next.map((next) => [c.code, next]),
    );
    let estimatedHours = 0,
      reservedHours = 0;
    const transfer = v.courses.find((c) => v.transfer?.code === c.code);
    for (const c of v.courses) {
      if (c.requirement) requirements[c.code] = c.requirement;
      for (const area of c.areas)
        areas.set(area, [...(areas.get(area) ?? []), c.code]);
      if (c.code.startsWith("@")) {
        reservedHours += c.hours;
        continue;
      }
      if (c !== transfer) estimatedHours += c.hours;
      courseOptions[c.code] = c === transfer ? [] : c.options;
      plannedHours[c.code] = c.hours;
      plannedTitles[c.code] = c.title;
      const season = (
        (c === transfer && v.transfer?.referenceTerm) ||
        c.period
      ).slice(-1);
      for (const code of [c.code, ...c.options]) {
        const info = (catalog[code] ??= { metrics: [], seasons: {} });
        const match = info.seasons[season];

        if (!match)
          info.seasons[season] = {
            title: code === c.code ? c.title : code,
            credits: c.hours,
            observed: "",
            rules: [],
            tags: [],
          };
      }
    }
    return {
      id: i ? "version-" + (i + 1) : "standard",
      theme: "custom",
      title: v.name,
      titleZh: v.name,
      note: v.note,
      noteZh: v.note,
      changes,
      schedule,
      courseOptions,
      plannedHours,
      plannedTitles,
      followUps,
      ...(transfer &&
        v.transfer && {
          transfer: {
            target: transfer.code,
            term: transfer.period,
            fallback: v.transfer.fallback,
            referenceTerm: v.transfer.referenceTerm ?? transfer.period,
            status: "pending" as const,
            successors: transfer.next,
          },
        }),
      review,
      counts: { manual: v.courses.length, review: review.length, error: 0 },
      requirements,
      checks: v.checks,
      gaps: v.gaps,
      degree: [...areas].map(([tag, codes]) => ({
        key: tag,
        tag,
        codes,
        state: "review",
      })),
      publishedHours: 0,
      estimatedHours,
      reservedHours,
      limited: true,
      pendingHours: transfer?.hours ?? 0,
    };
  });
  const result: Pathway = {
    ...reference,
    authorPlan: true,
    code: study.program || "PLAN",
    title,
    titleZh: title,
    id: reference?.id ?? 0,
    version: reference?.version ?? 0,
    versionLabel: study.versionLabel || "—",
    minimum: study.minimum,
    cip: reference?.cip ?? "",
    awards: reference?.awards ?? 0,
    college: reference?.college ?? "",
    track: study.track,
    trackZh: study.track,
    assumptions: study.assumptions,
    assumptionsZh: study.assumptions,
    sources: study.sources,
    treeId: reference?.treeId ?? "",
    state: "author",
    omitted: 0,
    nodes: reference?.nodes ?? 0,
    edges: variants[0].followUps ?? [],
    base,
    options: {},
    variants,
    ...evidence,
    catalog,
  };
  result.target = {
    entry: entryOf(result),
    campus: study.campus,
    shifted: study.campus !== evidence.meta.campus,
  };
  return result;
}
