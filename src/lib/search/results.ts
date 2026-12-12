import {
  parseCourseQuery,
  courseQueryScore,
  type CourseQuery,
} from "../catalog/course-query.ts";
import { fieldMatchMode, fieldTextScore } from "./field-match.ts";
import { createHash } from "node:crypto";
import { isDevSandbox } from "../development/sandbox.ts";
import { CatalogInputError } from "../catalog/official-client.ts";
import type { CatalogResponse, CatalogSearch } from "../catalog/types";
import type { CatalogCorpus } from "./catalog-source";
import { matchingSections, activeSectionFilters } from "./filters.ts";
import type { SearchEvidence, SearchHit } from "./types";

export const SEARCH_VERSION = "bm25-3";
export function searchSignature(input: CatalogSearch) {
  const query = (input.q ?? "").trim();
  const hasFields = /\b(?:prereq|title|instructor|subject|number):/i.test(
    query,
  );
  return createHash("sha256")
    .update(
      JSON.stringify([
        hasFields ? SEARCH_VERSION + ":fields-3" : SEARCH_VERSION,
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
export function readSearchCursor(
  input: CatalogSearch,
): { run: string; term: string; offset: number; signature: string } | null {
  if (!input.cursor) return null;
  try {
    if (!input.cursor.startsWith("s:") || input.cursor.length > 1024)
      throw new Error();
    const cursor = JSON.parse(
      Buffer.from(input.cursor.slice(2), "base64url").toString(),
    );
    if (
      !/^[\da-f-]{36}$/i.test(cursor.run) ||
      !/^\d{4}$/.test(cursor.term) ||
      !Number.isSafeInteger(cursor.offset) ||
      cursor.offset < 0 ||
      cursor.offset > 50000 ||
      cursor.signature !== searchSignature(input)
    )
      throw new Error();
    return cursor;
  } catch {
    throw new CatalogInputError(
      "Search page no longer matches the query. Start the search again.",
    );
  }
}
export function courseSearchScope(
  corpus: CatalogCorpus,
  input: CatalogSearch,
  query: CourseQuery,
) {
  const metadataQuery = courseQueryScore(
    {
      ...query,
      filters: query.filters.filter((f) => f.field !== "instructor"),
    },
    corpus.engine.subjects.subjects,
  );
  const instructorFilters = query.filters.filter(
    (f) => f.field === "instructor",
  );
  const instructorQuery = courseQueryScore({
    ...query,
    filters: instructorFilters,
  });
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
        const cost = instructorQuery({ ...course, sections: [section] });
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
    const metadataCost = metadataQuery(course);
    if (!Number.isFinite(metadataCost) || !sectionsFor(id).length)
      return Infinity;
    return Math.max(metadataCost, scope.get(id)?.instructorCost ?? 0);
  }
  return {
    allowed: (id: string) => Number.isFinite(matchCost(id)),
    sectionsFor,
    matchCost,
  };
}

export function searchCorpus(
  corpus: CatalogCorpus,
  input: CatalogSearch,
): CatalogResponse {
  const cursor = readSearchCursor(input);
  if (cursor && (cursor.run !== corpus.run || cursor.term !== corpus.term))
    throw new CatalogInputError(
      "Search generation changed. Start the search again.",
    );
  const query = parseCourseQuery(input.q ?? "");
  const {
    allowed,
    sectionsFor: scopedSections,
    matchCost,
  } = courseSearchScope(corpus, input, query);
  const found =
    query.text || (!query.filters.length && !isDevSandbox())
      ? corpus.engine.search(query.text, (doc) => allowed(doc.id))
      : {
          kind: "keyword" as const,
          subjects: [],
          alternatives: [],
          hits: [...corpus.courses.keys()]
            .flatMap<SearchHit>((id) => {
              const cost = matchCost(id);
              if (!Number.isFinite(cost)) return [];
              return [
                {
                  id,
                  score: 1 / (1 + cost),
                  evidence: {
                    mode: fieldMatchMode(cost),
                    coverage: 1,
                    fields: query.filters.map((f) => f.field),
                    corrections: [],
                    snippet: corpus.courses.get(id)!.title,
                  },
                },
              ];
            })
            .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)),
        };
  // The prepared index combines names at course level. Verify instructor hits against
  // individual people in eligible sections before calculating totals or slicing a page.
  const instructorSections = new Map<
    string,
    ReturnType<typeof scopedSections>
  >();
  const wholeNameScore = fieldTextScore(query.text, { instructor: true });
  found.hits = found.hits.filter((hit) => {
    if (!hit.evidence.fields.includes("instructors")) return true;
    const required = hit.instructorTerms ?? [];
    const nameScore =
      required.length && hit.evidence.fields.length > 1
        ? fieldTextScore(required.join(" "), { instructor: true })
        : wholeNameScore;
    const names = new Set<string>();
    const sections = scopedSections(hit.id).filter((section) => {
      const matches = section.instructors.filter((person) =>
        Number.isFinite(nameScore(person.name)),
      );
      for (const person of matches) {
        if (
          nameScore === wholeNameScore ||
          Number.isFinite(wholeNameScore(person.name))
        )
          names.add(person.name);
      }
      return matches.length > 0;
    });
    if (names.size) hit.evidence.instructorNames = [...names].slice(0, 4);
    if (!required.length) return true;
    instructorSections.set(hit.id, sections);
    return sections.length > 0;
  });
  const sectionsFor = (id: string) =>
    instructorSections.get(id) ?? scopedSections(id);
  if (input.sort && input.sort !== "relevance")
    found.hits.sort((a, b) => {
      const x = corpus.courses.get(a.id)!,
        y = corpus.courses.get(b.id)!;
      const numeric = input.sort?.includes("catalogNumber");
      const order = numeric
        ? x.catalogNumber.localeCompare(y.catalogNumber, "en", {
            numeric: true,
          }) || x.subject.localeCompare(y.subject)
        : x.subject.localeCompare(y.subject) ||
          x.catalogNumber.localeCompare(y.catalogNumber, "en", {
            numeric: true,
          });
      return (
        order * (input.sort?.startsWith("-") ? -1 : 1) ||
        a.id.localeCompare(b.id)
      );
    });
  const offset = cursor?.offset ?? 0,
    limit = Math.max(1, Math.min(24, input.limit ?? 12));
  const courses = found.hits.slice(offset, offset + limit).map((hit) => ({
    ...corpus.courses.get(hit.id)!,
    sections: sectionsFor(hit.id).slice(0, 24),
    sectionsPartial:
      sectionsFor(hit.id).length > 24 ||
      sectionsFor(hit.id).length < corpus.courses.get(hit.id)!.sections.length,
    searchMatch: hit.evidence,
  }));
  const sections = found.hits.reduce(
    (total, hit) => total + sectionsFor(hit.id).length,
    0,
  );
  const hasMore = offset + limit < found.hits.length;
  const nextCursor = hasMore
    ? `s:${Buffer.from(JSON.stringify({ run: corpus.run, term: corpus.term, offset: offset + limit, signature: searchSignature(input) })).toString("base64url")}`
    : null;
  const subject = input.subject?.toUpperCase();
  const topSubject = found.subjects[0];
  const conflict = Boolean(
    subject &&
    topSubject?.score === 1 &&
    topSubject.code !== subject &&
    ["course", "subject"].includes(found.kind),
  );
  const summaries = new Map<string, SearchEvidence["corrections"][number]>();
  for (const course of courses.slice(0, 3))
    for (const correction of course.searchMatch.corrections)
      summaries.set(`${correction.from}:${correction.to}`, correction);
  const nearSubjects = found.subjects.filter(
    (item) =>
      item.score >=
      (topSubject?.score ?? 0) - (topSubject?.score === 1 ? 0 : 0.1),
  );
  const subjectChoices =
    nearSubjects.length > 1 || !courses.length ? nearSubjects : [];
  const courseChoices = [
    ...new Map(
      found.alternatives.map((hit) => {
        const doc = corpus.engine.documents.get(hit.id)!;
        return [
          `${doc.subject} ${doc.catalogNumber}`,
          {
            query: `${doc.subject} ${doc.catalogNumber}`,
            label: `${doc.subject} ${doc.catalogNumber} · ${doc.title}`,
            kind: "course" as const,
          },
        ] as const;
      }),
    ).values(),
  ].slice(0, 6);
  return {
    courses,
    hasMore,
    nextCursor,
    page: Math.floor(offset / limit) + 1,
    totalItems: sections,
    matchedSections: sections,
    totalCourses: found.hits.length,
    totalPages: Math.ceil(found.hits.length / limit),
    capped: false,
    terms: corpus.terms,
    filters: corpus.facets,
    source: "https://classes.osu.edu/",
    sourceMode: "index",
    snapshotAt: corpus.snapshotAt,
    fetchedAt: corpus.snapshotAt,
    evaluationStatus: "unavailable",
    searchInfo: {
      query: (input.q ?? "").trim().slice(0, 200),
      kind: found.kind,
      complete: true,
      subject: topSubject?.score === 1 ? topSubject.code : undefined,
      engine: SEARCH_VERSION,
      conflict,
      corrections: [...summaries.values()].slice(0, 8),
      relaxed: courses.some((course) => course.searchMatch.mode === "relaxed"),
      indexCourses: corpus.courses.size,
      suggestions: [
        ...subjectChoices.slice(0, 5).map((item) => ({
          query: (input.q ?? "").match(/\d{1,6}(?:\.\d+)?[a-z]{0,2}/i)?.[0]
            ? `${item.code} ${(input.q ?? "").match(/\d{1,6}(?:\.\d+)?[a-z]{0,2}/i)![0]}`
            : item.code,
          label: `${item.code} · ${item.label}`,
          kind: "subject" as const,
        })),
        ...courseChoices,
      ],
    },
  };
}
