import { semesterCode } from "./editor.ts";
import type { ListSection } from "./sections.ts";
import type { ListGroup, ListItem } from "./model";

type Issue = "empty" | "repeat" | "term" | "note";
type Position = [group: number, item: number];
type DraftCheck = {
  target: string;
  group: ListGroup;
  position: Position;
  item?: ListItem;
  first?: Position;
  issues: Issue[];
};
const clean = (value: string) =>
  value.trim().normalize("NFKC").replace(/\s+/g, " ").toUpperCase();
const courseCode = (item: ListItem) =>
  clean(item.subject) + " " + clean(item.catalogNumber);

// Group headings and notes have stable anchors even when courses move.
export function draftChecks(
  groups: ListSection[],
  semester: string,
): DraftCheck[] {
  const seen = new Map<string, Position>();
  const checks: DraftCheck[] = [];
  const term = semesterCode(semester.trim());
  groups.forEach((group, g) => {
    if (!group.period && !group.items.length)
      checks.push({
        group,
        position: [g + 1, 0],
        issues: ["empty"],
        target: "list-group-" + group.id,
      });
    group.items.forEach((item, i) => {
      const original = semesterCode(item.term.trim());
      const key = JSON.stringify([
        clean(item.subject),
        clean(item.catalogNumber),
        original || clean(item.term),
        clean(item.campus),
        clean(item.classNumber),
      ]);
      const first = seen.get(key);
      const position: Position = [g + 1, i + 1];
      const issues: Issue[] = [];
      if (first) issues.push("repeat");
      else seen.set(key, position);
      // Keep scheduled offerings in the identity map, without asking authors
      // to annotate an entire template or move it to a single semester.
      if (group.period) return;
      if (term && original && term !== original) issues.push("term");
      if (!item.note.trim()) issues.push("note");
      if (issues.length)
        checks.push({
          group,
          item,
          position,
          first,
          issues,
          target: "list-note-" + item.id,
        });
    });
  });
  return checks;
}

// Copy only the visible course codes. Multiple sections share a code.
export function courseCodes(items: ListItem[]) {
  return [...new Set(items.map(courseCode))].join("\n");
}
