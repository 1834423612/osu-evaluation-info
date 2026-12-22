import type { ListContent, ListGroup } from "./model.ts";

export type SnapshotMetadata = Omit<ListContent, "groups"> & {
  groups: Pick<ListGroup, "id" | "title">[];
};
export type SnapshotEntry = readonly [
  groupId: string,
  course: string,
  annotation: string,
];

// Reader-facing comparison only. The persisted digest and merge baseline
// retain IDs so discussions, revisions and concurrent editing stay distinct.
// Entries are ordered by position within each group; groups may interleave.
export function snapshotKey(
  metadata: SnapshotMetadata,
  entries: readonly SnapshotEntry[],
): string {
  const rows = new Map<string, [string, string][]>();
  for (const [groupId, course, annotation] of entries) {
    const group = rows.get(groupId) ?? [];
    group.push([course, annotation]);
    rows.set(groupId, group);
  }
  const {
    title,
    description,
    major,
    career,
    year,
    term,
    session,
    tags,
    cover,
    groups,
  } = metadata;
  return JSON.stringify([
    title,
    description,
    major,
    career,
    year,
    term,
    session,
    tags ?? [],
    metadata.study ?? null,
    cover.kind === "url"
      ? [cover.kind, cover.url]
      : [
          cover.kind,
          cover.icon,
          cover.background.toLowerCase(),
          cover.color.toLowerCase(),
        ],
    groups.map((g) => [g.title, rows.get(g.id) ?? []]),
  ]);
}

function contentKey(content: ListContent) {
  return snapshotKey(
    content,
    content.groups.flatMap((group) =>
      group.items.map((item): SnapshotEntry => [
        group.id,
        JSON.stringify([
          item.subject,
          item.catalogNumber,
          item.title,
          item.campus,
          item.term,
          item.classNumber,
          item.placement ?? null,
        ]),
        JSON.stringify([item.note, item.score]),
      ]),
    ),
  );
}

export function equivalentContent(a: ListContent, b: ListContent) {
  return a === b || contentKey(a) === contentKey(b);
}
