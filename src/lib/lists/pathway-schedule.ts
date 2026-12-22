import { periodLabel } from "../planning/degree-policy.ts";
import type { PlanShare } from "../planning/share-snapshot.ts";
import type { TransferEvidence } from "./pathway-transfer.ts";

type Offering = {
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
  const used = new Set<string>();
  for (const [original, key] of Object.entries(assigned)) {
    const season = key.slice(-1);
    const options =
      variant.courseOptions?.[original] ??
      data.options[season + "|" + original] ??
      [];
    const code = choices[original] ?? original;
    if ((code !== original && !options.includes(code)) || used.has(code))
      throw Error("Invalid alternative");
    used.add(code);
    const reserved = code.startsWith("@");
    const offering = reserved
      ? {
          title: code.slice(1).split("|")[0],
          credits: Number(code.split("|")[1]),
          observed: "",
          tags: [],
          rules: [],
        }
      : data.catalog[code]?.seasons[
          variant.transfer?.target === code
            ? variant.transfer.referenceTerm.slice(-1)
            : season
        ];
    if (!offering) throw Error("Missing course evidence");
    const list = semesters.get(key) ?? [];
    list.push({
      ...offering,
      title: variant.plannedTitles?.[code] ?? offering.title,
      credits:
        code !== original && offering.observed
          ? offering.credits
          : (variant.plannedHours?.[original] ?? offering.credits),
      code,
      original,
      options,
      reserved,
      transfer: variant.transfer?.target === code,
    });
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
