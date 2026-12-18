import {
  parseCourseQuery,
  type CourseQueryField,
} from "../catalog/course-query.ts";
import type { CatalogSearch } from "../catalog/types";
import type { CatalogCorpus } from "./catalog-source";
import { splitCourseCode } from "./analyzer.ts";
import { courseFieldIndex, resolveSubject } from "./field-index.ts";
import { fieldTextScore } from "./field-match.ts";
import { courseSearchScope, searchSignature } from "./scope.ts";
import { createSearchResultCache } from "./result-cache.ts";

export type FieldOption = { value: string; label: string };

/** Select actual published values once per scope; no timetable hydration or index construction. */
export function collectFieldValues(
  corpus: CatalogCorpus,
  input: CatalogSearch,
  field: CourseQueryField,
): FieldOption[] {
  const query = parseCourseQuery(input.q ?? "");
  const {
    allowed,
    sectionsFor,
    ids: candidates,
  } = courseSearchScope(corpus, input, query);
  const ids = query.text
    ? corpus.engine
        .search(query.text, (doc) => allowed(doc.id))
        .hits.map((hit) => hit.id)
    : candidates;
  const values = new Map<string, FieldOption>();
  function add(value: string, label = value) {
    value = value.trim();
    if (
      !values.has(label) &&
      value &&
      value.length <= 160 &&
      !/["\r\n]/.test(value)
    )
      values.set(label, { value, label });
  }
  for (const id of ids) {
    if (!query.text && !allowed(id)) continue;
    const course = corpus.courses.get(id)!;
    switch (field) {
      case "subject":
        add(course.subject, course.subject + " · " + course.subjectName);
        break;
      case "number":
        add(course.catalogNumber, course.subject + " " + course.catalogNumber);
        break;
      case "title":
        add(course.title);
        break;
      case "instructor":
        for (const section of sectionsFor(id))
          for (const person of section.instructors) add(person.name);
        break;
      case "prereq": {
        const reference = courseFieldIndex(corpus).prerequisite(id);
        if (!reference) break;
        for (const code of reference.codes) add(code);
        const { wording } = reference;
        for (const phrase of wording.split(/[,;]|\.(?=\s|$)|\b(?:and|or)\b/i)) {
          const part = phrase.trim();
          if (
            part &&
            !/^(?:[a-z&-]+\s*)?\d{3,5}(?:\.\d{1,3})?[a-z]{0,2}$/i.test(part)
          )
            add(part);
        }
        break;
      }
    }
  }
  return [...values.values()];
}

export function suggestFieldValues(
  options: FieldOption[],
  field: CourseQueryField,
  input: string,
  corpus?: CatalogCorpus,
) {
  if (input.trim().length < 2 || input.length > 160) return [];
  const { subjectInput, number } = splitCourseCode(input);
  const resolver =
    corpus &&
    (field === "prereq"
      ? courseFieldIndex(corpus).prerequisiteSubjects()
      : field === "subject"
        ? corpus.engine.subjects
        : null);
  const matched =
    resolver && subjectInput ? resolveSubject(resolver, subjectInput) : null;
  const resolved = matched?.size === 1 ? [...matched.keys()][0] : null;
  const score = fieldTextScore(
    resolved ? [resolved, number].join(" ").trim() : input,
    {
      instructor: field === "instructor",
      suggestNumbers: field === "number" || field === "prereq",
    },
  );
  const ranked = options.flatMap((option) => {
    if (
      field === "prereq" &&
      number &&
      subjectInput &&
      matched?.size &&
      !matched.has(option.value.split(" ")[0])
    )
      return [];
    const cost = Math.min(
      score(option.value),
      option.value === option.label ? Infinity : score(option.label),
    );
    return Number.isFinite(cost) ? [{ option, cost }] : [];
  });
  ranked.sort(
    (a, b) =>
      a.cost - b.cost ||
      a.option.value.length - b.option.value.length ||
      a.option.label.localeCompare(b.option.label),
  );
  const selected = new Map<string, FieldOption>();
  for (const { option } of ranked) {
    if (!selected.has(option.value)) selected.set(option.value, option);
    if (selected.size === 8) break;
  }
  return [...selected.values()];
}

/** The restored corpus can belong to an earlier publication during fallback. */
export function createFieldSuggestionSearch() {
  const vocabularies = createSearchResultCache<FieldOption[]>({
    maxEntries: 32,
    maxBytes: 8 * 1024 * 1024,
    maxPending: 12,
    ttl: 300000,
  });
  return async (
    corpus: CatalogCorpus,
    input: CatalogSearch,
    field: CourseQueryField,
    prefix: string,
  ) => {
    const key = JSON.stringify([
      corpus.run,
      corpus.term,
      searchSignature(input),
      field,
    ]);
    const options = await vocabularies.get(key, async () =>
      collectFieldValues(corpus, input, field),
    );
    return suggestFieldValues(options, field, prefix, corpus);
  };
}
