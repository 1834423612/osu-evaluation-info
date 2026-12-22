import { periodLabel } from "../planning/degree-policy.ts";
import type { PlanShare } from "../planning/share-snapshot.ts";
import type { TransferEvidence } from "./pathway-transfer.ts";

import type { SubstitutionResult } from "./substitution-types.ts";
export type Offering = {
  title: string;
  credits: number;
  observed: string;
  tags: string[];
  rules: string[];
  classes?: number;
  distance?: number;
  syllabi?: number;
};
export type CourseEvidence = {
  seasons: Record<string, Offering>;
  metrics: {
    instrument: string;
    score: number;
    responseCount: number;
    confidence: string;
    lastTerm: string;
  }[];
  peer?: { difficulty: number; reports: number };
};
export type Variant = {
  id: string;
  /** Assigned only after checking an author reference against the published program. */
  referenceVariant?: string;
  /** Recomputed from the published version, never supplied by author JSON. */
  referenceSlots?: string[];
  referenceSurvey?: boolean;
  theme: string;
  title: string;
  titleZh: string;
  note: string;
  noteZh: string;
  changes: Record<string, string>;
  schedule?: Record<string, string>;
  courseOptions?: Record<string, string[]>;
  plannedTitles?: Record<string, string>;
  plannedHours?: Record<string, number>;
  followUps?: string[][];
  transfer?: {
    target: string;
    fallback: string;
    term: string;
    referenceTerm: string;
    status: "pending";
    successors: string[];
  };
  pendingHours: number;
  counts: { review: number; manual: number; error: number };
  review: string[];
  requirements: Record<string, string>;
  degree: { key: string; tag: string; codes: string[]; state: string }[];
  gaps: string[];
  checks: string[];
  limited: boolean;
  publishedHours: number;
  estimatedHours: number;
  reservedHours: number;
};
export type Pathway = {
  /** Display and save target. Evidence retains its original campus and term. */
  target?: { campus: string; entry: number; shifted: boolean };
  authorPlan?: boolean;
  release?: string;
  substitutions?: {
    variant: string;
    results: Record<string, SubstitutionResult>;
  };
  code: string;
  title: string;
  titleZh: string;
  id: number;
  version: number;
  versionLabel: string;
  minimum: number;
  cip: string;
  awards: number;
  college: string;
  track: string;
  trackZh: string;
  assumptions: string;
  assumptionsZh: string;
  sources: string[];
  sample?: { title: string; url: string };
  treeId: string;
  state: string;
  omitted: number;
  nodes: number;
  edges: string[][];
  base: Record<string, string>;
  options: Record<string, string[]>;
  variants: Variant[];
  meta: {
    campus: string;
    campusName: string;
    edition: string;
    publication: string;
    publishedAt: string;
    asOf: string;
  };
  catalog: Record<string, CourseEvidence>;
  transfers: TransferEvidence;
};

export type PathwayItem = Offering & {
  code: string;
  original: string;
  matches?: {
    survey?: string[];
    equivalents?: string[];
    combinations?: string[][];
    planning?: string[][];
  };
  group?: string;
  secondary?: boolean;
  replacement?: "official" | "planning";
  planningOnly?: true;
  survey?: boolean;
  evidenceCampus?: string;
  options: string[];
  reserved: boolean;
  transfer: boolean;
};
export type PathwayTerm = {
  key: string;
  term: string;
  load: number;
  items: PathwayItem[];
};

export const selectionKey = (codes: string[]) => codes.join(" + ");
export function bestOffering(
  evidence: CourseEvidence | undefined,
  key: string,
) {
  const records = Object.values(evidence?.seasons ?? {});
  return (
    records.find((r) => r.observed === key) ??
    evidence?.seasons[key.slice(-1)] ??
    records.sort((a, b) => b.observed.localeCompare(a.observed))[0]
  );
}

// A two-part college survey is one planning choice. Only group the
// published, co-scheduled half-credit components; author-defined courses
// can be unrelated even when the author gave them the same area.
export function surveyPair(data: Pathway, variant: Variant): string[] {
  const codes = variant.degree.find((d) => d.key === "survey")?.codes;
  if ((data.authorPlan && !variant.referenceSurvey) || codes?.length !== 2)
    return [];
  const assigned = variant.schedule ?? { ...data.base, ...variant.changes };
  const term = assigned[codes[0]];
  return term &&
    codes.every(
      (c) =>
        assigned[c] === term &&
        bestOffering(data.catalog[c], term)?.credits === 0.5,
    )
    ? codes
    : [];
}
export function materialize(
  data: Pathway,
  id: string,
  choices: Record<string, string> = {},
): PathwayTerm[] {
  const variant = data.variants.find((v) => v.id === id);
  if (!variant) throw Error("Unknown variant");
  const semesters = new Map<string, PathwayItem[]>();
  const assigned = variant.schedule ?? { ...data.base, ...variant.changes };
  if (Object.keys(choices).some((k) => !Object.hasOwn(assigned, k)))
    throw Error("Unknown course");
  const pair = surveyPair(data, variant);
  const used = new Set<string>();
  for (const [original, key] of Object.entries(assigned)) {
    if (original === pair[1] && choices[pair[0]]) continue;
    const season = key.slice(-1);
    const options =
      variant.courseOptions?.[original] ??
      data.options[season + "|" + original] ??
      [];
    const picked = choices[original] ?? original;
    const pool =
      data.substitutions?.variant === id &&
      variant.transfer?.target !== original
        ? data.substitutions.results[original]
        : undefined;
    const extra = pool?.options ?? [];
    const group = extra.find((o) => selectionKey(o.codes) === picked);
    if (picked !== original && !options.includes(picked) && !group)
      throw Error("Invalid alternative");
    const codes = group?.codes ?? [picked];
    const survey =
      pool?.category === "survey" ||
      variant.degree.some(
        (d) => d.key === "survey" && d.codes.includes(original),
      );
    const matches: PathwayItem["matches"] = {
      ...(survey && {
        survey: [
          ...(pair.length ? [] : [original]),
          ...extra.filter((o) => o.codes.length === 1).map((o) => o.codes[0]),
        ],
      }),
      equivalents: extra
        .filter((o) => o.status === "official" && o.codes.length === 1)
        .map((o) => o.codes[0]),
      combinations: extra
        .filter((o) => o.status === "official" && o.codes.length > 1)
        .map((o) => o.codes),
      planning: [
        ...(original === pair[0] ? [pair] : []),
        ...extra
          .filter((o) => o.status === "planning" && !o.planningOnly)
          .map((o) => o.codes),
      ],
    };
    const list = semesters.get(key) ?? [];
    for (const code of codes) {
      if (
        used.has(code) ||
        (code !== original &&
          Object.hasOwn(assigned, code) &&
          !(group && original === pair[0] && pair.includes(code)))
      )
        throw Error("Invalid alternative");
      used.add(code);
      const reserved = code.startsWith("@");
      const index = codes.indexOf(code);
      const candidate =
        group && pool
          ? bestOffering(pool.catalog[code], group.referenceTerms[index] ?? key)
          : undefined;
      const offering = reserved
        ? {
            title: code.slice(1).split("|")[0],
            credits: Number(code.split("|")[1]),
            observed: "",
            tags: [],
            rules: [],
          }
        : (candidate ??
          data.catalog[code]?.seasons[
            variant.transfer?.target === code
              ? variant.transfer.referenceTerm.slice(-1)
              : season
          ]);
      if (!offering) throw Error("Missing course evidence");
      list.push({
        ...offering,
        title: variant.plannedTitles?.[code] ?? offering.title,
        credits:
          code !== original && (candidate || offering.observed)
            ? offering.credits
            : (variant.plannedHours?.[original] ?? offering.credits),
        code,
        original,
        options,
        reserved,
        transfer: variant.transfer?.target === code,
        ...(pool && { matches }),
        ...(survey && { survey: true }),
        ...(codes.length > 1 && { group: original, secondary: index > 0 }),
        ...(group && {
          replacement: group.status,
          ...(group.planningOnly && { planningOnly: true as const }),
          evidenceCampus: group.referenceCampuses[index],
        }),
      });
    }
    semesters.set(key, list);
  }
  return [...semesters.keys()].sort().map((key) => {
    const items = semesters.get(key)!;
    return {
      key,
      term: periodLabel(key),
      load: items.reduce((n, x) => n + x.credits, 0),
      items,
    };
  });
}

export function toPlanShare(
  terms: PathwayTerm[],
  title: string,
  campus: string = "COL",
): PlanShare {
  return {
    version: 1,
    title: title.slice(0, 60),
    semesters: terms.map(({ term, items }) => ({
      term,
      campus:
        (["LMA", "NWK", "MRN", "MNS", "WST"] as const).find(
          (c) => c === campus,
        ) ?? "COL",
      courses: items
        .filter((i) => !i.reserved && !i.transfer)
        .map((i) => {
          const at = i.code.lastIndexOf(" ");
          return {
            subject: i.code.slice(0, at),
            number: i.code.slice(at + 1),
            title: i.title,
            credits: null,
          };
        }),
      // Pending external credit and fieldwork must not unlock prerequisites.
      placeholders: items
        .filter((i) => i.reserved || i.transfer)
        .map((i) => ({
          title: i.transfer ? "Transfer review · " + i.code : i.title,
          credits: null,
        })),
    })),
  };
}
