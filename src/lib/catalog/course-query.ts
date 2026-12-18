import { splitCourseCode } from "../search/analyzer.ts";
import { CourseFieldIndex } from "../search/field-index.ts";
import { SubjectResolver } from "../search/subjects.ts";
import type { CatalogCourse } from "./types";
export { prerequisiteText } from "../search/prerequisites.ts";
export type CourseQueryField =
  "prereq" | "title" | "instructor" | "subject" | "number";
export type CourseQuery = {
  text: string;
  filters: { field: CourseQueryField; value: string }[];
};
export class CourseQueryError extends Error {}
export function hasCourseFields(query: string) {
  return /\b(?:prereq|title|instructor|subject|number):/i.test(query);
}
export function isCourseQueryField(value: string): value is CourseQueryField {
  return ["prereq", "title", "instructor", "subject", "number"].includes(value);
}
/** Shared by every catalog entry point; field clauses are ANDed. */
export function parseCourseQuery(input: string): CourseQuery {
  if (input.length > 200)
    throw new CourseQueryError("Search is too long (maximum 200 characters).");
  const filters: CourseQuery["filters"] = [];
  const text = input
    .replace(
      /\b([a-z][a-z-]*):(?:"([^"\n]*)"|((?<=prereq:)[a-z][a-z&-]*[ \t]+\d{3,5}(?:\.\d{1,3})?[a-z]{0,2}(?=\s|$)|[^\s"]+))/gi,
      (
        _all,
        key: string,
        quoted: string | undefined,
        bare: string | undefined,
      ) => {
        const field = key.toLowerCase();
        if (!isCourseQueryField(field))
          throw new CourseQueryError(
            `Unknown search field: ${key}. Use prereq, title, instructor, subject or number.`,
          );
        const value = (quoted ?? bare ?? "").trim();
        if (!value) throw new CourseQueryError(`Empty ${key} filter.`);
        filters.push({ field, value });
        return " ";
      },
    )
    .trim()
    .replace(/\s+/g, " ");
  if (/\b[a-z][a-z-]*:/i.test(text) || text.includes('"'))
    throw new CourseQueryError(
      'Invalid field filter or unclosed quote. Example: prereq:"MATH 1151"',
    );
  if (filters.length > 12)
    throw new CourseQueryError("Too many search filters (maximum 12).");
  return { text, filters };
}
/** The visual builder emits the same bounded syntax accepted by every entry point. */
export function formatCourseQuery(query: CourseQuery): string {
  const result = [
    query.text.trim(),
    ...query.filters.map(({ field, value }) => {
      if (/["\r\n]/.test(value))
        throw new CourseQueryError(
          "Filter values cannot contain quotes or line breaks.",
        );
      const cleaned = value.trim();
      return `${field}:${/\s/.test(cleaned) ? `"${cleaned}"` : cleaned}`;
    }),
  ]
    .filter(Boolean)
    .join(" ");
  parseCourseQuery(result);
  return result;
}
/** Preview and submit the very same query. Manual compound queries retain their text. */
export function editCourseQueryFields(
  query: CourseQuery,
  draft: Partial<Record<CourseQueryField, string>>,
  skip?: CourseQueryField,
) {
  const filters = [...query.filters];
  const prior = filters.find((f) => f.field === "prereq")?.value;
  const replacing = draft.prereq?.trim() && draft.prereq.trim() !== prior;
  const { subjectInput, number } = splitCourseCode(query.text);
  const standalone =
    /^[a-z][a-z&]{0,19}$/i.test(subjectInput) &&
    /^\d{3,5}(?:\.\d{1,3})?[a-z]{0,2}$/i.test(number);
  for (const field of Object.keys(draft) as CourseQueryField[]) {
    const index = filters.findIndex((filter) => filter.field === field);
    const value = skip === field ? "" : draft[field]?.trim();
    if (index < 0) {
      if (value) filters.push({ field, value });
    } else filters.splice(index, 1, ...(value ? [{ field, value }] : []));
  }
  return formatCourseQuery({
    text: replacing && standalone ? "" : query.text,
    filters,
  });
}

export function setCourseQueryFilter(
  input: string,
  field: CourseQueryField,
  value: string,
) {
  return editCourseQueryFields(parseCourseQuery(input), { [field]: value });
}
export function removeCourseQueryFilter(input: string, index: number): string {
  const query = parseCourseQuery(input);
  if (!Number.isInteger(index) || index < 0 || index >= query.filters.length)
    throw new CourseQueryError("Unknown search filter.");
  query.filters.splice(index, 1);
  return formatCourseQuery(query);
}
/** Single-course consumers use exactly the same field semantics as a restored catalog. */
export function matchesCourseQuery(course: CatalogCourse, query: CourseQuery) {
  const subjects = new SubjectResolver([
    {
      subject: course.subject,
      subjectName: course.subjectName ?? course.subject,
    },
  ]);
  const index = new CourseFieldIndex(new Map([[course.id, course]]), subjects);
  return Number.isFinite(index.compile(query.filters).score(course));
}
