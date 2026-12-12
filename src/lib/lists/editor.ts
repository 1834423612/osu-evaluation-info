import type { SavedCollection } from "../saved/collection-schema";
import type { SavedSection } from "@/hooks/use-preferences";
import type { CatalogCourse } from "@/lib/catalog/types";
import type { ListItem, MergePreview } from "./model";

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

export function itemLink(row: Candidate) {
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
