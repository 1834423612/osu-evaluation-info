import { localizedTermCode, text, type Locale } from "../i18n.ts";
import type {
  ListContent,
  ListGroup,
  ListItem,
  Study,
  StudyCourse,
} from "./model.ts";

export type SectionItem = ListItem & {
  planned?: StudyCourse;
  courseIndex?: number;
  transfer?: boolean;
};
type SemesterSection = Omit<ListGroup, "items"> & {
  period: string;
  items: (SectionItem & { planned: StudyCourse; courseIndex: number })[];
};
export type ListSection = Omit<ListGroup, "items"> & {
  period?: string;
  items: SectionItem[];
};

// Scheduled rows are a view of one version. Never copy them into the saved
// groups, whose IDs carry their own history and item discussions.
export function semesterSections(
  study: Study,
  selected: number,
  locale: Locale,
  active = "",
) {
  const version = study.versions[selected] ?? study.versions[0];
  const periods = new Set(version.courses.map((c) => c.period));
  if (active) periods.add(active);
  return [...periods].sort().map((period): SemesterSection => ({
    id: "semester-" + period,
    title: localizedTermCode(period, locale),
    period,
    items: version.courses.flatMap((course, index) => {
      if (course.period !== period) return [];
      const { code, origin } = course;
      const space = code.lastIndexOf(" ");
      const reserved = code.startsWith("@") || space < 0;
      return [
        {
          id: "semester-" + period + "-" + index,
          subject: reserved
            ? text(locale, "Reserved", "预留")
            : code.slice(0, space),
          catalogNumber: reserved ? "" : code.slice(space + 1),
          title: course.title,
          term: period,
          campus: study.campus,
          classNumber:
            origin?.code === code &&
            origin.term === period &&
            origin.campus.toUpperCase() === study.campus
              ? origin.classNumber
              : "",
          note: course.note ?? "",
          score: course.score ?? null,
          planned: course,
          courseIndex: index,
          transfer: version.transfer?.code === code,
        },
      ];
    }),
  }));
}

export function listSections(
  content: Pick<ListContent, "study" | "groups">,
  selected: number,
  locale: Locale,
): ListSection[] {
  return [
    ...(content.study ? semesterSections(content.study, selected, locale) : []),
    ...content.groups,
  ].filter((g) => g.items.length);
}

export function courseKey(item: Pick<ListItem, "subject" | "catalogNumber">) {
  return (item.subject + " " + item.catalogNumber)
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

export function assignToTerm(
  course: StudyCourse,
  source?: ListItem,
): StudyCourse {
  if (!source || courseKey(source) !== course.code) return course;
  const {
    id,
    title,
    term,
    campus,
    classNumber,
    note,
    score,
    subject,
    catalogNumber,
    placement,
  } = source;
  const prior = placement?.code === course.code ? placement : undefined;
  const review =
    course.review ||
    !!prior?.review ||
    !!(prior && prior.period !== course.period);
  return {
    ...course,
    ...prior,
    period: course.period,
    review,
    note,
    score,
    origin: {
      id,
      code: course.code,
      subject,
      catalogNumber,
      title,
      term,
      campus,
      classNumber,
    },
  };
}

export function ordinaryItem(
  course: StudyCourse,
  campus: string,
  id: string,
): ListItem {
  const {
    origin,
    code,
    title,
    hours,
    areas,
    period,
    requirement,
    options,
    next,
    review,
  } = course;
  const original =
    origin?.code === code && courseKey(origin) === code ? origin : undefined;
  const space = code.lastIndexOf(" ");
  return {
    id,
    subject: original?.subject ?? code.slice(0, space),
    catalogNumber: original?.catalogNumber ?? code.slice(space + 1),
    title: original?.title ?? title,
    campus: original?.campus ?? campus,
    term: original?.term ?? period,
    classNumber: original?.classNumber ?? "",
    note: course.note ?? "",
    score: course.score ?? null,
    placement: {
      code,
      title,
      hours,
      areas,
      period,
      requirement,
      options,
      next,
      review,
    },
  };
}

export function reorderTerm(
  courses: StudyCourse[],
  index: number,
  direction: -1 | 1,
) {
  const next = courses.slice();
  for (let i = index + direction; i >= 0 && i < next.length; i += direction) {
    if (next[i].period !== next[index].period) continue;
    [next[index], next[i]] = [next[i], next[index]];
    break;
  }
  return next;
}
