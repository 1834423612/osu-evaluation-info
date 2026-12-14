import type { CatalogCourse, CatalogTerm } from "./types.ts";
import type { EvaluationMetric } from "../evaluations/types.ts";
import type { PopularItem, PopularKind } from "../user-data/statistics.ts";

export type Rating = Pick<
  EvaluationMetric,
  | "score"
  | "weightedResponseCount"
  | "responseCount"
  | "confidence"
  | "instrument"
  | "lastTerm"
>;
export type PeerRating = {
  quality: number | null;
  reviews: number;
  difficulty: number | null;
  reports: number;
};
export type Candidate = {
  course: Pick<
    CatalogCourse,
    | "subject"
    | "catalogNumber"
    | "title"
    | "courseId"
    | "creditsMin"
    | "creditsMax"
    | "description"
    | "academicCareer"
    | "attributes"
  >;
  count: number;
  classes?: string[];
  teachers?: { id: string; name: string; section: string }[];
  rating?: Rating;
  peer?: PeerRating;
};
export type Index = {
  terms: CatalogTerm[];
  campuses: { code: string; name: string }[];
  subjects: { code: string; title: string }[];
  campus: string;
  term: string;
  asOf: string;
  revision: string;
  candidates: Candidate[];
  favorites: string[];
  missing: string[];
};
export type Difficulty = "any" | "lighter" | "challenge";
export type Picked = {
  candidate: Candidate;
  key: string;
  teacher?: string;
  section?: string;
  favorite: boolean;
  weight: number;
};
export type Priors = Record<"SEI" | "SSLE" | "quality", number>;
/** Compute one prior per instrument over the complete offering pool, before filters. */
export function priors(candidates: Candidate[]): Priors {
  const sums = { SEI: 0, SSLE: 0, quality: 0 },
    counts = { ...sums };
  for (const { rating, peer } of candidates) {
    if (rating) {
      sums[rating.instrument] += rating.score * rating.weightedResponseCount;
      counts[rating.instrument] += rating.weightedResponseCount;
    }
    if (peer?.quality) {
      sums.quality += peer.quality * peer.reviews;
      counts.quality += peer.reviews;
    }
  }
  const mean = (key: keyof Priors) =>
    counts[key] ? sums[key] / counts[key] : 3;
  return { SEI: mean("SEI"), SSLE: mean("SSLE"), quality: mean("quality") };
}
function adjusted(value: number, prior: number, n: number, k: number) {
  return ((value - prior) * n) / (n + k);
}
export function weight(
  { rating, peer, count }: Candidate,
  prior: Priors,
  difficulty: Difficulty,
) {
  const official = rating
    ? adjusted(
        rating.score,
        prior[rating.instrument],
        rating.weightedResponseCount,
        30,
      )
    : 0;
  const quality = peer?.quality
    ? adjusted(peer.quality, prior.quality, peer.reviews, 10)
    : 0;
  const preference =
    peer?.difficulty && difficulty !== "any"
      ? adjusted(peer.difficulty, 3, peer.reports, 8) *
        (difficulty === "lighter" ? -1 : 1)
      : 0;
  const coverage = Math.min(1, Math.log2(1 + count) / 4);
  return (
    1 +
    official * 0.65 +
    quality * 0.2 +
    preference * 0.35 +
    coverage * 0.08 +
    (rating && rating.confidence !== "limited" ? 0.08 : 0)
  );
}
export function courseId(index: Index, candidate: Candidate) {
  const { subject, catalogNumber } = candidate.course;
  return [index.term, subject, catalogNumber, index.campus].join("-");
}
/** Course interest spans terms, never campuses. Sections stay bound to one offering.
 * Emit only keys present in the published catalog, never the saved payload. */
export function favoriteSignals(
  keys: string[],
  term: string,
  valid: Set<string>,
) {
  const signals = new Set<string>();
  for (const key of keys) {
    const candidate = key
      .replace(/^course:1\d{2}[248]-/, "course:" + term + "-")
      .replace(/^instructor:osu:/, "instructor:");
    if (valid.has(candidate)) signals.add(candidate);
  }
  return [...signals];
}
export function expand(
  index: Index,
  kind: PopularKind,
  priority: (c: Candidate) => number,
  candidates = index.candidates,
) {
  const favorites = new Set(index.favorites);
  const rows: Picked[] = [];
  for (const c of candidates) {
    const id = courseId(index, c);
    const score = priority(c);
    function add(key: string, section?: string, teacher?: string) {
      const favorite = favorites.has(key);
      rows.push({
        candidate: c,
        key,
        section,
        teacher,
        favorite,
        weight: score + (favorite ? 0.04 : 0),
      });
    }
    if (kind === "course") add("course:" + id);
    if (kind === "section")
      for (const section of c.classes ?? [])
        add("section:" + id + ":" + section, section);
    if (kind === "instructor")
      for (const t of c.teachers ?? [])
        add("instructor:" + t.id, t.section, t.name);
  }
  return rows;
}
/** Give other subjects and course numbers room on the first page, without dropping the tail. */
export function diversify<T>(
  rows: T[],
  subject: (r: T) => string,
  course: (r: T) => string,
) {
  const counts = new Map<string, number>(),
    courses = new Set<string>();
  const first: T[] = [],
    rest: T[] = [],
    repeated: T[] = [];
  for (const row of rows) {
    const key = course(row),
      sub = subject(row);
    if (courses.has(key)) {
      repeated.push(row);
      continue;
    }
    courses.add(key);
    const count = counts.get(sub) ?? 0;
    (count < 3 ? first : rest).push(row);
    counts.set(sub, count + 1);
  }
  return [...first, ...rest, ...repeated];
}
export function order(rows: Picked[]) {
  const seen = new Set<string>();
  const sorted = rows
    .sort((a, b) => b.weight - a.weight || a.key.localeCompare(b.key))
    .filter(({ key }) => {
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return diversify(
    sorted,
    (r) => r.candidate.course.subject,
    (r) => r.candidate.course.subject + " " + r.candidate.course.catalogNumber,
  );
}
export function toItem(
  index: Index,
  row: Picked,
  kind: PopularKind,
): PopularItem {
  const c = row.candidate.course,
    term = index.terms.find((x) => x.code === index.term)?.label ?? index.term;
  const campus =
    index.campuses.find((x) => x.code === index.campus)?.name ?? index.campus;
  const course: CatalogCourse = {
    ...c,
    subjectName:
      index.subjects.find((s) => s.code === c.subject)?.title ?? c.subject,
    id: courseId(index, row.candidate),
    campus,
    term,
    termCode: index.term,
    campusCode: index.campus,
    sections: [],
    sectionsPartial: true,
  };
  return {
    key: row.key,
    kind,
    label: row.teacher ?? c.subject + " " + c.catalogNumber + " · " + c.title,
    context: term + " · " + campus,
    href: null,
    course,
    focusSection: row.section,
  };
}
