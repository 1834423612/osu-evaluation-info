import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { userDataTable as table } from "../user-data/namespace.ts";
import { listContentSchema, type ListContent, type ListItem } from "./model.ts";

export type Database = Pick<PoolClient, "query">;
function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// Zod returns a fixed property order, including when hydrating JSONB from Postgres.
export async function writeSnapshot(db: Database, value: ListContent) {
  const content = listContentSchema.parse(value);
  // The editor can clear the last topic. Match legacy untagged snapshots
  // and the merge serializer so that a no-op fork never becomes discoverable.
  if (!content.tags?.length) delete content.tags;
  const { groups, ...meta } = content;
  const data = {
    ...meta,
    groups: groups.map(({ id, title }) => ({ id, title })),
  };
  const head = digest(content);
  const blobs = new Map<string, unknown>();
  function intern(value: unknown) {
    const key = digest(value);
    blobs.set(key, value);
    return key;
  }
  const entries = groups.flatMap((group) =>
    group.items.map(({ id, note, score, ...course }, position) => ({
      group_id: group.id,
      position,
      item_id: id,
      course: intern(course),
      annotation: intern({ note, score }),
    })),
  );
  const inserted = await db.query(
    `INSERT INTO ${table("list_snapshot")}(digest,metadata,item_count)
 VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING digest`,
    [head, data, entries.length],
  );
  if (inserted.rows.length && entries.length) {
    await db.query(
      `INSERT INTO ${table("list_blob")}(digest,value)
   SELECT key,value FROM jsonb_each($1::jsonb) ORDER BY key ON CONFLICT DO NOTHING`,
      [Object.fromEntries(blobs)],
    );
    await db.query(
      `INSERT INTO ${table("list_entry")}(snapshot,group_id,position,item_id,course,annotation)
   SELECT $1,* FROM jsonb_to_recordset($2::jsonb) AS e(group_id uuid,position smallint,item_id uuid,course text,annotation text)`,
      [head, JSON.stringify(entries)],
    );
  }
  return head;
}
export async function loadSnapshot(
  db: Database,
  head: string,
): Promise<ListContent> {
  const {
    rows: [row],
  } = await db.query(
    `SELECT s.metadata,
   coalesce(jsonb_agg(jsonb_build_object('group',e.group_id,'item',c.value || a.value || jsonb_build_object('id',e.item_id))
     ORDER BY e.position) FILTER(WHERE e.item_id IS NOT NULL),'[]'::jsonb) entries
   FROM ${table("list_snapshot")} s LEFT JOIN ${table("list_entry")} e ON e.snapshot=s.digest
   LEFT JOIN ${table("list_blob")} c ON c.digest=e.course
   LEFT JOIN ${table("list_blob")} a ON a.digest=e.annotation
   WHERE s.digest=$1 GROUP BY s.digest`,
    [head],
  );
  const items = new Map<string, ListItem[]>();
  for (const entry of row.entries) {
    const group = items.get(entry.group) ?? [];
    group.push(entry.item);
    items.set(entry.group, group);
  }
  return listContentSchema.parse({
    ...row.metadata,
    groups: row.metadata.groups.map((g: { id: string }) => ({
      ...g,
      items: items.get(g.id) ?? [],
    })),
  });
}
