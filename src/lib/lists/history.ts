import type { z } from "zod";
import { UserDataError } from "../user-data/http.ts";
import { userDataTable as table } from "../user-data/namespace.ts";
import type { historySchema, Revision, ListHistory } from "./model.ts";
import { mergeContent } from "./merge.ts";
import { loadSnapshot, type Database } from "./snapshots.ts";

const recent = "r.created_at >= now()-interval '30 days'";
const missing = () => new UserDataError("not_found", 404);

export async function revisionHead(db: Database, id: string, version: number) {
  const {
    rows: [row],
  } = await db.query<{ snapshot: string }>(
    `SELECT snapshot FROM ${table("list_revision")} r
 WHERE list_id=$1 AND version=$2 AND ${recent}`,
    [id, version],
  );
  if (!row) throw missing();
  return row.snapshot;
}

// Previous versions can contain unpublished drafts even on a public list.
export async function listHistory(
  db: Database,
  user: string | null,
  { id, before, revision, against }: z.infer<typeof historySchema>,
) {
  if (!user) throw missing();
  const {
    rows: [list],
  } = await db.query<{ head: string; version: number }>(
    `SELECT head,version FROM ${table("course_list")} WHERE id=$1 AND owner_id=$2`,
    [id, user],
  );
  if (!list) throw missing();
  if (revision) {
    // Resolve both ends against this owned list and the same retention window.
    // Keep version tied to the current head for stale restore detection.
    const current = await loadSnapshot(
      db,
      against ? await revisionHead(db, id, against) : list.head,
    );
    const past = await loadSnapshot(db, await revisionHead(db, id, revision));
    return {
      version: list.version,
      sourceVersion: revision,
      changes: mergeContent(current, current, past).changes,
    };
  }
  const { rows } = await db.query<Revision>(
    `SELECT r.kind,r.message,r.version,r.source_version "sourceVersion",r.created_at "createdAt",
 s.metadata->>'title' title,s.item_count "itemCount" FROM ${table("list_revision")} r JOIN ${table("list_snapshot")} s ON s.digest=r.snapshot
 WHERE r.list_id=$1 AND ($2::int IS NULL OR r.version<$2) AND ${recent}
 ORDER BY r.version DESC LIMIT 21`,
    [id, before ?? null],
  );
  return {
    revisions: rows.slice(0, 20),
    more: rows.length > 20,
  } satisfies ListHistory;
}
