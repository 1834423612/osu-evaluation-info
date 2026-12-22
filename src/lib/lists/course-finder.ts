import type { CatalogCourse, CatalogResponse } from "../catalog/types.ts";
import { areaTitles } from "../planning/degree-attributes.ts";
import { matchingVariant } from "./study.ts";
import type { Study, StudyCourse } from "./model.ts";
import type { Pathway, CourseEvidence } from "./pathway-schedule.ts";

const coursePattern = /^([A-Z][A-Z& ]{1,11}?)\s*(\d{4}(?:\.\d{1,2})?[A-Z]?)$/;
export function courseQuery(value: string) {
  const clean = value.normalize("NFKC").trim().replace(/\s+/g, " ");
  const parsed = coursePattern.exec(clean.toUpperCase());
  return parsed ? parsed[1].trim() + " " + parsed[2] : clean;
}
export function structuredCode(query: string) {
  const normalized = courseQuery(query);
  return coursePattern.test(normalized) ? normalized : null;
}

type Scope = { campus: string; term: string; query: string };
type ReadCatalog = (
  path: string,
  signal: AbortSignal,
) => Promise<CatalogResponse>;
type Metrics = Pick<
  CourseEvidence["metrics"][number],
  "instrument" | "score" | "lastTerm" | "responseCount"
>[];
export type StudyHit = {
  code: string;
  title: string;
  campus: string;
  observed: string;
  source: "live" | "index" | "archive";
  min: number;
  max: number;
  areas: string[];
  instructors: string[];
  metrics: Metrics;
  difficulty?: number;
};
export type CourseRecords = Pick<Pathway, "meta" | "catalog">;

function geAreas(attributes: string[]) {
  const tags = new Set<string>();
  for (const raw of attributes) {
    const title = raw
      .trim()
      .replace(
        /^(?:General Education - New - )?GEN (?:Foundation|Theme):\s*/i,
        "",
      );
    if (/^(?:survey|CIV|F[1-8]|S[12]|T[1-9])$/.test(title)) tags.add(title);
    const known = areaTitles.find(([, re]) => re.test(title));
    if (known) tags.add(known[0]);
  }
  return [...tags].slice(0, 12);
}
const validHours = (value: number) =>
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 99 &&
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;
export function availableHours(
  hit: Pick<StudyHit, "min" | "max">,
  value: string,
) {
  const clean = value.trim().replace(",", ".");
  const hours =
    hit.min === hit.max
      ? hit.min
      : /^\d{1,2}(?:\.\d{1,2})?$/.test(clean)
        ? Number(clean)
        : NaN;
  return validHours(hours) && hours >= hit.min && hours <= hit.max
    ? hours
    : null;
}
function fromCatalog(
  course: CatalogCourse,
  result: CatalogResponse,
  scope: Scope,
): StudyHit | null {
  const code = structuredCode(course.subject + " " + course.catalogNumber);
  const exact = structuredCode(scope.query);
  if (
    !code ||
    (exact && code !== exact) ||
    course.campusCode?.toUpperCase() !== scope.campus ||
    !/^1\d{2}[248]$/.test(course.termCode) ||
    !course.title?.trim() ||
    !validHours(course.creditsMin) ||
    !validHours(course.creditsMax) ||
    course.creditsMax < course.creditsMin
  )
    return null;
  const roster = course.sections.flatMap((section) =>
    section.instructors.map((i) => i.name.trim()).filter(Boolean),
  );
  return {
    code,
    title: course.title.trim().slice(0, 300),
    campus: scope.campus,
    observed: course.termCode,
    source:
      course.archive || course.termCode !== scope.term
        ? "archive"
        : result.sourceMode === "official"
          ? "live"
          : "index",
    min: course.creditsMin,
    max: course.creditsMax,
    instructors: [
      ...new Set([...(course.searchMatch?.instructorNames ?? []), ...roster]),
    ],
    areas: geAreas(course.attributes ?? []),
    metrics: course.evaluation?.metrics ?? [],
  };
}

// Preserve term and campus through both paths. The indexed roster can include
// instructor matches that the official keyword search does not return.
export async function findStudyCourses(
  scope: Scope,
  read: ReadCatalog,
  signal: AbortSignal,
  live = true,
) {
  const q = courseQuery(scope.query);
  const items = new Map<string, StudyHit>();
  let unavailable = true;
  let more = false;
  const request = async (index: boolean, term: string) => {
    const params = new URLSearchParams({
      q,
      campus: scope.campus.toLowerCase(),
      limit: "12",
      ...(term ? { term } : {}),
    });
    const path = (index ? "/api/catalog/search?" : "/api/catalog?") + params;
    const result = await read(path, signal);
    if (!Array.isArray(result.courses)) throw new Error("Invalid catalog");
    return result;
  };
  async function readTerm(term: string) {
    signal.throwIfAborted();
    const calls = live
      ? [request(false, term), request(true, term)]
      : [request(true, term)];
    const responses = await Promise.allSettled(calls);
    signal.throwIfAborted();
    for (const response of responses) {
      if (response.status !== "fulfilled") continue;
      unavailable = false;
      const result = response.value;
      more ||= result.hasMore;
      for (const course of result.courses) {
        const hit = fromCatalog(course, result, scope);
        if (!hit || (term && hit.observed !== term)) continue;
        const previous = items.get(hit.code);
        if (
          !previous ||
          (previous.source !== "live" && hit.source === "live")
        ) {
          items.set(hit.code, hit);
        } else if (
          previous.observed === hit.observed &&
          previous.source === "live" &&
          hit.source === "index"
        ) {
          // The index can fill missing public evidence, never override a live roster.
          items.set(hit.code, {
            ...previous,
            areas: previous.areas.length ? previous.areas : hit.areas,
            metrics: previous.metrics.length ? previous.metrics : hit.metrics,
          });
        }
      }
    }
  }
  await readTerm(scope.term);
  if (!items.size) await readTerm("");
  return {
    items: [...items.values()].slice(0, 12),
    unavailable,
    more: !!more || items.size > 12,
  };
}

export function historicalCourse(
  scope: Scope,
  records: CourseRecords,
): StudyHit | null {
  const code = structuredCode(scope.query);
  if (!code || records.meta.campus !== scope.campus) return null;
  const evidence = records.catalog[code];
  if (!evidence) return null;
  const offering =
    evidence.seasons[scope.term.slice(-1)] ??
    Object.values(evidence.seasons).sort((a, b) =>
      b.observed.localeCompare(a.observed),
    )[0];
  if (!offering?.title || !validHours(offering.credits)) return null;
  return {
    code,
    title: offering.title.slice(0, 300),
    campus: scope.campus,
    observed: offering.observed,
    source: "archive",
    min: offering.credits,
    max: offering.credits,
    instructors: [],
    areas: geAreas(offering.tags),
    metrics: evidence.metrics,
    difficulty: evidence.peer?.difficulty,
  };
}
export function supplementCourse(
  hit: StudyHit,
  records: CourseRecords,
): StudyHit {
  const evidence = records.catalog[hit.code];
  if (records.meta.campus !== hit.campus || !evidence) return hit;
  const season = evidence.seasons[hit.observed.slice(-1)];
  const metrics = [
    ...hit.metrics,
    ...evidence.metrics.filter(
      (m) => !hit.metrics.some((a) => a.instrument === m.instrument),
    ),
  ];
  return {
    ...hit,
    metrics,
    difficulty: hit.difficulty ?? evidence.peer?.difficulty,
    areas:
      hit.areas.length || season?.observed !== hit.observed
        ? hit.areas
        : geAreas(season.tags),
  };
}
export function studySelection(
  hit: StudyHit,
  hours: number,
  period: string,
  study: Study,
  reference?: Pathway,
  version?: Study["versions"][number],
): StudyCourse {
  const ref =
    reference &&
    reference.code === study.program &&
    reference.versionLabel === study.versionLabel &&
    reference.meta.campus === study.campus
      ? reference
      : undefined;
  const bound = version ? matchingVariant(study, version, ref) : undefined;
  const base = bound ?? ref?.variants[0];
  const planned =
    bound &&
    ref &&
    (bound.schedule?.[hit.code] ??
      bound.changes[hit.code] ??
      ref.base[hit.code]) === period;
  const transfer =
    planned && bound.transfer?.target === hit.code ? bound.transfer : undefined;
  const options =
    planned && !transfer
      ? (bound.courseOptions?.[hit.code] ??
        ref.options[period.slice(-1) + "|" + hit.code] ??
        [])
      : [];
  const areas =
    base?.degree
      .filter(
        (a) =>
          a.codes.includes(hit.code) &&
          /^(survey|CIV|S[12]|F[1-8]|T[1-9])$/.test(a.tag),
      )
      .map((a) => a.tag) ?? [];
  return {
    code: hit.code,
    title: hit.title,
    hours,
    period,
    areas: [...new Set(planned ? areas : [...hit.areas, ...areas])].slice(
      0,
      12,
    ),
    requirement: base?.requirements[hit.code]?.slice(0, 900) ?? "",
    options: options.filter(
      (code) => !version?.courses.some((c) => c.code === code),
    ),
    next:
      transfer?.successors ??
      [
        ...new Set(
          ref?.edges
            .filter(
              ([from, to]) => from === hit.code && structuredCode(to) === to,
            )
            .map(([, to]) => to) ?? [],
        ),
      ].slice(0, 20),
    review:
      (planned && bound.review.includes(hit.code)) ||
      hit.source === "archive" ||
      hit.observed !== period ||
      hit.campus !== study.campus,
  };
}
