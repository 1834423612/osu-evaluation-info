import { hasCourseFields, type CourseQuery } from "../catalog/course-query.ts";
import type { CatalogSearch } from "../catalog/types";
import type { SearchCorrection } from "./types";
import { courseFieldIndex } from "./field-index.ts";
import { createHash } from "node:crypto";
import type { CatalogCorpus } from "./catalog-source";
import { matchingSections, activeSectionFilters } from "./filters.ts";
export const SEARCH_VERSION = "bm25-3";
export function searchSignature(input: CatalogSearch) {
  const query = (input.q ?? "").trim();
  const hasFields = hasCourseFields(query);
  return createHash("sha256")
    .update(
      JSON.stringify([
        hasFields ? SEARCH_VERSION + ":fields-4" : SEARCH_VERSION,
        // Field clauses preserve literal identifiers; the keyword engine folds Unicode width.
        hasFields ? query : input.q?.normalize("NFKC").trim().slice(0, 200),
        input.term ?? "",
        input.campus?.toUpperCase() ?? "COL",
        input.subject?.toUpperCase() ?? "",
        input.sort ?? "relevance",
        input.limit ?? 12,
        Object.entries(input.filters ?? {})
          .filter(([, value]) => value)
          .sort(),
      ]),
    )
    .digest("hex")
    .slice(0, 24);
}
export function courseSearchScope(
  corpus: CatalogCorpus,
  input: CatalogSearch,
  query: CourseQuery,
) {
  const index = courseFieldIndex(corpus);
  const metadataQuery = index.compile(
    query.filters.filter((f) => f.field !== "instructor"),
  );
  const instructorFilters = query.filters.filter(
    (f) => f.field === "instructor",
  );
  const instructorQuery = index.compile(instructorFilters);
  const ids = [metadataQuery.ids, instructorQuery.ids]
    .filter((s): s is Set<string> => !!s)
    .sort((a, b) => a.size - b.size)[0];
  const campus = (input.campus ?? "col").toUpperCase(),
    subject = input.subject?.toUpperCase();
  const facets = activeSectionFilters(input.filters);
  const scope = new Map<
    string,
    { sections: ReturnType<typeof matchingSections>; instructorCost: number }
  >();
  function sectionsFor(id: string) {
    const course = corpus.courses.get(id)!;
    if (!facets.length && !instructorFilters.length) return course.sections;
    const cached = scope.get(id);
    if (cached) return cached.sections;
    let sections = matchingSections(
      corpus,
      course,
      facets,
      input.filters?.["class-attribute"],
    );
    let instructorCost = 0;
    if (instructorFilters.length) {
      instructorCost = Infinity;
      sections = sections.filter((section) => {
        const cost = instructorQuery.score({ ...course, sections: [section] });
        instructorCost = Math.min(instructorCost, cost);
        return Number.isFinite(cost);
      });
    }
    scope.set(id, { sections, instructorCost });
    return sections;
  }
  function matchCost(id: string) {
    const course = corpus.courses.get(id)!;
    if (
      (campus !== "ALL" && campus !== course.campusCode) ||
      (subject && subject !== course.subject)
    )
      return Infinity;
    const metadataCost = metadataQuery.score(course);
    if (!Number.isFinite(metadataCost) || !sectionsFor(id).length)
      return Infinity;
    return Math.max(metadataCost, scope.get(id)?.instructorCost ?? 0);
  }
  return {
    ids: ids ?? corpus.courses.keys(),
    allowed: (id: string) => Number.isFinite(matchCost(id)),
    sectionsFor,
    matchCost,
    describe(
      id: string,
      sections: ReturnType<typeof matchingSections>,
      corrections: SearchCorrection[],
    ) {
      const course = corpus.courses.get(id)!;
      return Math.max(
        metadataQuery.score(course, corrections),
        instructorQuery.score({ ...course, sections }, corrections),
      );
    },
  };
}
