import subjectList from "../../../data/planning/subjects.json" with { type: "json" };
import { fieldTextScore } from "./field-match.ts";
import { splitCourseCode } from "./analyzer.ts";
import { SubjectResolver } from "./subjects.ts";

export const catalogSubjectNames = new Map(
  subjectList.subjects.map((s) => [s.code, s.title]),
);
export const catalogSubjects = new Set(catalogSubjectNames.keys());
const resolver = new SubjectResolver(
  subjectList.subjects.map(({ code, title }) => ({
    subject: code,
    subjectName: title,
  })),
);

/** Search surfaces without a term corpus may repair a clear department typo.
 * Preserve the full number and leave ambiguous or non-course text alone. */
export function canonicalCourseKeyword(input: string) {
  const { subjectInput, number } = splitCourseCode(input);
  if (!subjectInput || !/^\d{4}(?:\.\d{1,3})?[a-z]{0,2}$/i.test(number))
    return input;
  const literal = subjectInput.toUpperCase();
  if (
    /^(?:fall|autumn|spring|summer|winter|year|class of|au|su|sp)$/i.test(
      literal,
    )
  )
    return input;
  if (catalogSubjects.has(literal)) return literal + " " + number.toUpperCase();
  const [best, second] = resolver.resolve(subjectInput);
  if (
    !best ||
    best.score < 0.83 ||
    (second && best.score - second.score < 0.04)
  ) {
    if (!subjectInput.includes(" ")) return input;
    const score = fieldTextScore(subjectInput);
    const matching = resolver.subjects.filter((s) =>
      Number.isFinite(score(s.label)),
    );
    return matching.length === 1
      ? matching[0].code + " " + number.toUpperCase()
      : input;
  }
  return best.code + " " + number.toUpperCase();
}
