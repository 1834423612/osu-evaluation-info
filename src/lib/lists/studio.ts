import { text, type Locale } from "../i18n.ts";
import type { Study, StudyCourse, ListContent } from "./model.ts";

export function blankPlan(content: ListContent, locale: Locale) {
  const study: Study = {
    program: "",
    minimum: 0,
    versionLabel: "",
    campus: "COL",
    track: "",
    sources: [],
    assumptions: "",
    versions: [
      {
        name: text(locale, "Main plan", "主方案"),
        note: "",
        checks: [],
        gaps: [],
        courses: [],
      },
    ],
  };
  return {
    study,
    ...(!content.title.trim() && {
      title: text(locale, "My semester plan", "我的学期规划"),
    }),
  };
}

// Summer is opt-in. The term chooser still offers every valid catalog term.
export function nextRegularTerm(after: string, terms: string[]) {
  return terms.find((term) => term > after && !term.endsWith("4"));
}

export function moveSemester(courses: StudyCourse[], from: string, to: string) {
  if (from === to) return courses;
  return courses.map((c) =>
    c.period === from ? { ...c, period: to, review: true } : c,
  );
}

export function termTotals(courses: StudyCourse[]) {
  const totals = new Map<string, number>();
  for (const course of courses)
    totals.set(
      course.period,
      (totals.get(course.period) ?? 0) +
        (Number.isFinite(course.hours) ? course.hours : 0),
    );
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([term, hours]) => ({ term, hours: +hours.toFixed(2) }));
}

export function planFirst(study: Study) {
  if (study.presentation) return study.presentation === "plan";
  return (
    !!study.program ||
    study.versions.length > 1 ||
    termTotals(study.versions[0].courses).length > 1
  );
}
