import type { CourseQuery, CourseQueryField } from "../catalog/course-query.ts";
import type { CatalogCourse } from "../catalog/types";
import type { CatalogCorpus } from "./catalog-source.ts";
import { fold, splitCourseCode } from "./analyzer.ts";
import { fieldTextScore, indexFieldText, MATCH_TIER } from "./field-match.ts";
import { createPrerequisiteReader } from "./prerequisites.ts";
import { catalogSubjectNames } from "./catalog-keywords.ts";
import { SubjectResolver } from "./subjects.ts";
import type { SearchCorrection } from "./types.ts";

type Postings = Map<string, Set<string>>;
type Clause = CourseQuery["filters"][number];
type Score = (
  course: CatalogCourse,
  corrections?: SearchCorrection[],
) => number;
type Lookup = { ids?: Set<string>; score: Score };

function post(map: Postings, word: string, id: string) {
  let docs = map.get(word);
  if (!docs) map.set(word, (docs = new Set()));
  docs.add(id);
}

export function resolveSubject(resolver: SubjectResolver, input: string) {
  const key = fold(input).trim().toUpperCase();
  // A literal code outranks other departments whose names share its prefix.
  if (
    catalogSubjectNames.has(key) ||
    resolver.subjects.some((s) => s.code === key)
  )
    return new Map([[key, 1]]);
  const matches = resolver.resolve(input);
  return new Map(
    matches
      .filter(
        ({ score }) =>
          score === matches[0].score &&
          (key.length >= 3 || score === 1) &&
          (key.length > 3 || score >= 0.85),
      )
      .map(({ code, score }) => [code, score]),
  );
}

function subjectCost(
  input: string,
  code: string,
  confidence: number,
  corrections?: SearchCorrection[],
) {
  if (confidence === 1 || !input) return 0;
  if (fold(code).startsWith(fold(input))) return MATCH_TIER;
  corrections?.push({ from: input, to: code, kind: "subject" });
  return 2 * MATCH_TIER + Math.round(10 * (1 - confidence));
}

/** Derived, read-only views of a single restored publication. No request writes an artifact.
 * Keep prerequisite references separate from ordinary description relevance. */
export class CourseFieldIndex {
  private postings = new Map<CourseQueryField, Postings>();
  private requirements = new Map<
    string,
    ReturnType<ReturnType<typeof createPrerequisiteReader>>
  >();
  private byPrerequisiteNumber: Postings = new Map();
  private citedSubjects?: SubjectResolver;
  readonly courses: ReadonlyMap<string, CatalogCourse>;
  readonly subjects: SubjectResolver;
  constructor(
    courses: ReadonlyMap<string, CatalogCourse>,
    subjects: SubjectResolver,
  ) {
    this.courses = courses;
    this.subjects = subjects;
  }
  private termsFor(field: CourseQueryField) {
    const cached = this.postings.get(field);
    if (cached) return cached;
    const map: Postings = new Map();
    const read =
      field === "prereq"
        ? createPrerequisiteReader(this.subjects.subjects)
        : undefined;
    const extra = new Set<string>();
    for (const [id, course] of this.courses) {
      const add = (text: string) => {
        for (const word of indexFieldText(text, field === "instructor").words)
          post(map, word, id);
      };
      if (field === "number") post(map, course.catalogNumber.toLowerCase(), id);
      else if (field === "subject") post(map, course.subject, id);
      else if (field === "title") add(course.title);
      else if (field === "instructor") {
        for (const section of course.sections)
          for (const teacher of section.instructors) add(teacher.name);
      } else if (read) {
        const ref = read(course.description, course.subject);
        if (!ref.wording) continue;
        this.requirements.set(id, ref);
        add(ref.wording);
        for (const code of ref.codes) {
          const [subject, number] = code.split(" ");
          post(this.byPrerequisiteNumber, number.toLowerCase(), id);
          post(map, fold(subject), id);
          extra.add(subject);
        }
      }
    }
    if (field === "prereq") {
      const documents = this.subjects.subjects.map((s) => ({
        subject: s.code,
        subjectName: s.label,
      }));
      for (const { subject } of documents) extra.delete(subject);
      for (const subject of extra)
        documents.push({
          subject,
          subjectName: catalogSubjectNames.get(subject) ?? subject,
        });
      this.citedSubjects = new SubjectResolver(documents);
    }
    this.postings.set(field, map);
    return map;
  }
  prerequisite(id: string) {
    this.termsFor("prereq");
    return this.requirements.get(id);
  }
  prerequisiteSubjects() {
    this.termsFor("prereq");
    return this.citedSubjects!;
  }
  private lookup({ field, value }: Clause): Lookup {
    const map = this.termsFor(field);
    if (field === "number") {
      const ids = map.get(value.toLowerCase()) ?? new Set<string>();
      return { ids, score: (c) => (ids.has(c.id) ? 0 : Infinity) };
    }
    if (field === "subject") {
      const matches = resolveSubject(this.subjects, value);
      const ids = new Set<string>();
      const scoreName = fieldTextScore(value);
      const costs = new Map<string, number>();
      for (const { code, label } of this.subjects.subjects) {
        const confidence = matches.get(code);
        const cost =
          confidence !== undefined
            ? subjectCost(value, code, confidence)
            : !matches.size && value.length >= 3
              ? scoreName(label)
              : Infinity;
        if (!Number.isFinite(cost)) continue;
        costs.set(code, cost);
        for (const id of map.get(code) ?? []) ids.add(id);
      }
      return {
        ids,
        score: (c, corrections) => {
          const confidence = matches.get(c.subject);
          return confidence === undefined
            ? (costs.get(c.subject) ?? Infinity)
            : subjectCost(value, c.subject, confidence, corrections);
        },
      };
    }
    const text = fieldTextScore(value, { instructor: field === "instructor" });
    if (field === "prereq") {
      const { subjectInput, number } = splitCourseCode(value);
      const matches = subjectInput
        ? resolveSubject(this.prerequisiteSubjects(), subjectInput)
        : null;
      if (
        number &&
        (!subjectInput || matches?.size || /^[a-z&]+$/i.test(subjectInput))
      ) {
        const ids = this.byPrerequisiteNumber.get(number) ?? new Set<string>();
        return {
          ids,
          score: (c, corrections) => {
            for (const code of this.requirements.get(c.id)?.codes ?? []) {
              const [subject, required] = code.split(" ");
              if (required.toLowerCase() !== number) continue;
              if (!matches) return 0;
              const confidence = matches.get(subject);
              if (confidence !== undefined)
                return subjectCost(
                  subjectInput,
                  subject,
                  confidence,
                  corrections,
                );
            }
            return Infinity;
          },
        };
      }
      const ids = text.candidates(map);
      if (!number)
        for (const code of matches?.keys() ?? [])
          for (const id of map.get(fold(code)) ?? []) ids.add(id);
      return {
        ids,
        score: (c, corrections) => {
          const ref = this.requirements.get(c.id);
          if (!ref) return Infinity;
          if (!number && matches)
            for (const code of ref.codes) {
              const subject = code.split(" ")[0];
              const confidence = matches.get(subject);
              if (confidence !== undefined)
                return subjectCost(
                  subjectInput,
                  subject,
                  confidence,
                  corrections,
                );
            }
          return text(ref.wording, corrections);
        },
      };
    }
    const ids = text.candidates(map);
    if (field === "instructor")
      return {
        ids,
        score: (c, corrections) => {
          let best = Infinity,
            name = "";
          for (const section of c.sections)
            for (const teacher of section.instructors) {
              const cost = text(teacher.name);
              if (cost < best) {
                best = cost;
                name = teacher.name;
              }
            }
          if (corrections && name) text(name, corrections);
          return best;
        },
      };
    return { ids, score: (c, corrections) => text(c.title, corrections) };
  }
  compile(filters: CourseQuery["filters"]) {
    const parts = filters.map((filter) => this.lookup(filter));
    const smallest = parts
      .map((p) => p.ids)
      .filter((ids): ids is Set<string> => !!ids)
      .sort((a, b) => a.size - b.size)[0];
    const score: Score = (course, corrections) => {
      let worst = 0;
      for (const part of parts) {
        if (part.ids && !part.ids.has(course.id)) return Infinity;
        worst = Math.max(worst, part.score(course, corrections));
        if (!Number.isFinite(worst)) break;
      }
      return worst;
    };
    return { score, ids: smallest };
  }
}

const indexes = new WeakMap<CatalogCorpus, CourseFieldIndex>();
export function courseFieldIndex(corpus: CatalogCorpus) {
  let index = indexes.get(corpus);
  if (!index) {
    index = new CourseFieldIndex(corpus.courses, corpus.engine.subjects);
    indexes.set(corpus, index);
  }
  return index;
}
