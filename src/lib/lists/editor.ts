import { createLocalTextMatcher } from "../search/local-text.ts";
import type { SavedCollection } from "../saved/collection-schema";
import type { SavedSection } from "@/hooks/use-preferences";
import type { CatalogCourse } from "@/lib/catalog/types";
import type { ListGroup, ListItem, MergePreview } from "./model";

export type Candidate = Omit<ListItem, "id" | "note" | "score">;

export function courseCandidate(
  course: CatalogCourse,
  classNumber = "",
): Candidate {
  return {
    subject: course.subject,
    catalogNumber: course.catalogNumber,
    title: course.title,
    term: course.termCode,
    campus: course.campusCode.toUpperCase(),
    classNumber,
  };
}

/** Only catalog identifiers and titles cross from private favorites into the editor. */
export function savedCandidates(
  courses: CatalogCourse[],
  sections: SavedSection[],
): Candidate[] {
  return [
    ...courses.map((course) => courseCandidate(course)),
    ...sections.map((row) => {
      const label = row.courseLabel.trim().split(/\s+/);
      const catalogNumber = label.pop() ?? "";
      return {
        subject: label.join(" "),
        catalogNumber,
        title: row.courseTitle,
        term: row.termCode || row.courseId.split("-")[0],
        campus: (
          row.campusCode ||
          row.courseId.split("-").at(-1) ||
          ""
        ).toUpperCase(),
        classNumber: row.section.classNumber,
      };
    }),
  ];
}

/** Include a favorite in every folder it belongs to. Folder metadata stays on this device. */
export function favoriteSources(
  courses: CatalogCourse[],
  sections: SavedSection[],
  folders: SavedCollection[],
) {
  const candidates = savedCandidates(courses, sections);
  const keys = [
    ...courses.map((c) => "course:" + c.id),
    ...sections.map((s) => "section:" + s.id),
  ];
  const keyed = new Map(keys.map((key, i) => [key, candidates[i]]));
  const filed = new Set(folders.flatMap((folder) => folder.members));
  return [
    { id: "all", name: "", icon: "lucide:book-marked", rows: candidates },
    ...folders.map(({ id, name, icon, members }) => ({
      id,
      name,
      icon,
      rows: members.flatMap((key) => keyed.get(key) ?? []),
    })),
    {
      id: "unfiled",
      name: "",
      icon: "lucide:inbox",
      rows: candidates.filter((_, i) => !filed.has(keys[i])),
    },
  ];
}

export function candidateKey(row: Candidate) {
  return [
    row.term,
    row.subject,
    row.catalogNumber,
    row.campus,
    row.classNumber,
  ].join(":");
}

export function itemLink(row: Candidate, targetTerm = "") {
  if (targetTerm && targetTerm !== row.term)
    return {
      pathname: "/" as const,
      query: {
        q: row.subject + " " + row.catalogNumber,
        term: targetTerm,
        campus: row.campus.toLowerCase(),
      },
    };
  return {
    pathname: "/" as const,
    query: {
      q: row.subject + " " + row.catalogNumber,
      term: row.term,
      campus: row.campus.toLowerCase(),
      course: [
        row.term,
        row.subject,
        row.catalogNumber,
        row.campus.toUpperCase(),
      ].join("-"),
      detailTab: "sections",
      ...(row.classNumber ? { focusSection: row.classNumber } : {}),
    },
  };
}

/** Unrecognized syntax, including all HTML and links, renders as literal React text. */
export function inlineMarks(line: string) {
  const parts: { kind: "text" | "strong" | "em"; value: string }[] = [];
  let start = 0;
  for (const match of line.matchAll(/\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g)) {
    const index = match.index!;
    if (index > start)
      parts.push({ kind: "text", value: line.slice(start, index) });
    parts.push({
      kind: match[1] ? "strong" : "em",
      value: match[1] ?? match[2],
    });
    start = index + match[0].length;
  }
  if (start < line.length)
    parts.push({ kind: "text", value: line.slice(start) });
  return parts;
}

export { validCoverUrl as safeImage } from "./model.ts";

export function reorder<T>(rows: T[], index: number, direction: -1 | 1) {
  const next = index + direction;
  if (index < 0 || index >= rows.length || next < 0 || next >= rows.length)
    return rows;
  const result = rows.slice();
  [result[next], result[index]] = [rows[index], rows[next]];
  return result;
}

export type Picks = Record<string, "ours" | "theirs">;
export function resolveChanges(
  changes: MergePreview["changes"],
  picks: Picks,
): Picks | null {
  if (changes.some((row) => row.conflict && !Object.hasOwn(picks, row.key)))
    return null;
  return Object.fromEntries(
    changes.map((row) => [
      row.key,
      Object.hasOwn(picks, row.key) ? picks[row.key] : "theirs",
    ]),
  );
}

export function semesterCode(label: string) {
  if (/^1\d{2}[248]$/.test(label)) return label;
  const en = /^(Spring|Summer|Autumn|Fall) 20(\d\d)$/i.exec(label.trim());
  const zh = /^20(\d\d)\s*([春夏秋])季?$/.exec(label.trim());
  const season = en?.[1].toLowerCase() ?? zh?.[2];
  if (!season) return "";
  return (
    "1" +
    (en?.[2] ?? zh?.[1]) +
    (season === "spring" || season === "春"
      ? "2"
      : season === "summer" || season === "夏"
        ? "4"
        : "8")
  );
}

export function moveCourse(
  groups: ListGroup[],
  itemId: string,
  destination: string,
) {
  const target = groups.find((g) => g.id === destination);
  const item = groups.flatMap((g) => g.items).find((i) => i.id === itemId);
  if (!target || !item || target.items.some((i) => i.id === itemId))
    return groups;
  return groups.map((g) => ({
    ...g,
    items:
      g === target
        ? [...g.items, item]
        : g.items.filter((i) => i.id !== itemId),
  }));
}
export type ReadingOrder = "author" | "rated" | "code";
export function filterGroups(
  groups: ListGroup[],
  query: string,
  order: ReadingOrder,
) {
  const matches = query.trim()
    ? createLocalTextMatcher(
        query,
        new Set(
          groups.flatMap((group) =>
            group.items.map((item) => item.subject.toUpperCase()),
          ),
        ),
      )
    : null;
  return groups.flatMap((group) => {
    const items = group.items.filter(
      (i) =>
        !matches ||
        matches(
          [
            group.title,
            i.subject,
            i.catalogNumber,
            i.title,
            i.campus,
            i.classNumber,
            i.note,
          ].join(" "),
        ),
    );
    if (matches && !items.length) return [];
    if (order === "rated")
      items.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    if (order === "code")
      items.sort((a, b) =>
        (a.subject + a.catalogNumber).localeCompare(
          b.subject + b.catalogNumber,
          "en",
          { numeric: true },
        ),
      );
    return [{ ...group, items }];
  });
}
