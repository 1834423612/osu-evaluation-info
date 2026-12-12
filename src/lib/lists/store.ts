import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { UserDataError } from "../user-data/http.ts";
import { userDataTable as table } from "../user-data/namespace.ts";
import { type Database, loadSnapshot, writeSnapshot } from "./snapshots.ts";
import { mergeContent } from "./merge.ts";
import type {
  ListContent,
  ListSummary,
  ListDetail,
  ListMutation,
  browseSchema,
  MergePreview,
} from "./model.ts";

type Row = {
  id: string;
  head: string;
  base: string | null;
  owner_id: string | null;
  author: string | null;
  parent_id: string | null;
  proposed: boolean;
  version: number;
  visibility: ListSummary["visibility"];
  updated_at: Date;
};
type View = Row & {
  metadata: Omit<ListContent, "groups">;
  item_count: number;
  followers: number;
  following: boolean;
};
const missing = () => new UserDataError("not_found", 404);
const stale = () => new UserDataError("conflict", 409);
function select() {
  return `SELECT l.*,s.metadata,s.item_count,
 (SELECT count(*)::int FROM ${table("list_follow")} f WHERE f.list_id=l.id) followers,
 EXISTS(SELECT FROM ${table("list_follow")} f WHERE f.list_id=l.id AND f.account_id=$1) following
 FROM ${table("course_list")} l JOIN ${table("list_snapshot")} s ON s.digest=l.head`;
}
function summary(r: View, user: string | null): ListSummary {
  const { title, major, year, term, career, session, cover } = r.metadata;
  return {
    id: r.id,
    title,
    major,
    year,
    term,
    career,
    session,
    tags: r.metadata.tags,
    cover,
    author: r.author,
    version: r.version,
    updatedAt: new Date(r.updated_at).toISOString(),
    itemCount: r.item_count,
    followers: r.followers,
    following: r.following,
    visibility: r.visibility,
    owned: !!user && r.owner_id === user,
    archived: r.owner_id === null,
  };
}
function accessible(r: Row, user: string | null, following: boolean) {
  return (
    r.visibility === "public" ||
    (!!user && (r.owner_id === user || (r.owner_id === null && following)))
  );
}
export async function browseLists(
  db: Database,
  user: string | null,
  { scope, q, offset }: z.infer<typeof browseSchema>,
) {
  if (scope !== "public" && !user) throw new UserDataError("unauthorized", 401);
  const filter =
    scope === "mine"
      ? "l.owner_id=$1"
      : scope === "following"
        ? `(l.visibility='public' OR l.owner_id IS NULL) AND EXISTS(SELECT FROM ${table("list_follow")} f WHERE f.list_id=l.id AND f.account_id=$1)`
        : "l.visibility='public'";
  const result = await db.query<View>(
    `${select()} WHERE ${filter} AND ($2='' OR
 strpos(lower(concat_ws(' ',s.metadata->>'title',s.metadata->>'major',s.metadata->>'career',
 s.metadata->>'year',s.metadata->>'term',s.metadata->>'session',s.metadata->>'tags',l.author)),lower($2))>0)
 ORDER BY l.updated_at DESC,l.id LIMIT 25 OFFSET $3`,
    [user, q, offset],
  );
  return {
    lists: result.rows.slice(0, 24).map((r) => summary(r, user)),
    more: result.rows.length > 24,
  };
}
export async function listOverview(
  db: Database,
  user: string | null,
  id: string,
) {
  const {
    rows: [r],
  } = await db.query<View>(`${select()} WHERE l.id=$2`, [user, id]);
  if (!r || !accessible(r, user, r.following)) throw missing();
  const own = summary(r, user);
  const related = await db.query<View>(
    `${select()} WHERE l.visibility='public' AND (l.id=$2 OR l.parent_id=$3)
 ORDER BY (l.id=$2) DESC NULLS LAST,l.proposed DESC,l.updated_at DESC LIMIT 101`,
    [user, r.parent_id, id],
  );
  const parent = related.rows.find((x) => x.id === r.parent_id);
  const children = related.rows.filter((x) => x.parent_id === id);
  const overview = {
    ...own,
    parent: parent ? summary(parent, user) : null,
    hasUpdates: !!(own.owned && parent && r.base && r.base !== parent.head),
    proposed: !!parent && r.proposed,
    children: children.map((x) => summary(x, user)),
    proposals: own.owned
      ? children.filter((x) => x.proposed).map((x) => summary(x, user))
      : [],
  };
  return { overview, content: () => loadSnapshot(db, r.head) };
}

export async function readList(
  db: Database,
  user: string | null,
  id: string,
): Promise<ListDetail> {
  const { overview, content } = await listOverview(db, user, id);
  return { ...overview, content: await content() };
}

async function revision(
  db: Database,
  id: string,
  version: number,
  snapshot: string,
  sourceVersion?: number,
) {
  await db.query(
    `INSERT INTO ${table("list_revision")}(list_id,version,snapshot,source_version) VALUES($1,$2,$3,$4)`,
    [id, version, snapshot, sourceVersion ?? null],
  );
}
async function create(
  db: Database,
  user: string,
  head: string,
  visibility: ListSummary["visibility"],
  author: string,
  parent?: Row,
) {
  const id = randomUUID();
  await db.query(
    `INSERT INTO ${table("course_list")}(id,owner_id,head,visibility,author,parent_id,base)
 VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [
      id,
      user,
      head,
      visibility,
      author || null,
      parent?.id ?? null,
      parent?.head ?? null,
    ],
  );
  await revision(db, id, 1, head, parent?.version);
  return { id };
}
async function removeUnused(db: Database, id: string) {
  await db.query(
    `DELETE FROM ${table("course_list")} WHERE id=$1 AND owner_id IS NULL
 AND NOT EXISTS(SELECT FROM ${table("list_follow")} WHERE list_id=$1)`,
    [id],
  );
}

// Caller holds a transaction. Never authorize by checking a caller-supplied author or parent.
export async function mutateList(
  db: Database,
  user: string,
  input: ListMutation,
  authorizePublication: () => Promise<void>,
): Promise<{ id: string } | MergePreview> {
  const lists = table("course_list"),
    follows = table("list_follow");
  if (input.action === "create") {
    if (input.visibility === "public") await authorizePublication();
    return create(
      db,
      user,
      await writeSnapshot(db, input.content),
      input.visibility,
      input.author,
    );
  }
  const { id } = input;
  const ids = "sourceId" in input ? [id, input.sourceId] : [id];
  const locked = await db.query<Row>(
    `SELECT * FROM ${lists} WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
    [ids],
  );
  const row = locked.rows.find((r) => r.id === id);
  if (!row) throw missing();
  const owned = row.owner_id === user;
  if (input.action === "follow") {
    if (input.follow) {
      if (row.visibility !== "public" || owned) throw missing();
      await db.query(
        `INSERT INTO ${follows}(list_id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,
        [id, user],
      );
    } else {
      const removed = await db.query(
        `DELETE FROM ${follows} WHERE list_id=$1 AND account_id=$2 RETURNING 1`,
        [id, user],
      );
      if (!removed.rows.length && row.visibility !== "public") throw missing();
      await removeUnused(db, id);
    }
    return { id };
  }
  if (input.action === "fork") {
    const archived = row.owner_id === null;
    if (
      row.visibility !== "public" &&
      !(
        archived &&
        (
          await db.query(
            `SELECT 1 FROM ${follows} WHERE account_id=$1 AND list_id=$2`,
            [user, id],
          )
        ).rows.length
      )
    )
      throw missing();
    if (row.version !== input.version) throw stale();
    return create(
      db,
      user,
      row.head,
      "private",
      "",
      archived ? undefined : row,
    );
  }
  if (!owned) throw missing();
  if ("sourceId" in input) {
    const source = locked.rows.find((x) => x.id === input.sourceId);
    if (!source || source.visibility !== "public") throw missing();
    const pulling = row.parent_id === source.id;
    const accepting =
      source.parent_id === id && source.proposed && row.visibility === "public";
    if (!pulling && !accepting) throw missing();
    if (input.action === "decline") {
      if (!accepting) throw missing();
      await db.query(`UPDATE ${lists} SET proposed=false WHERE id=$1`, [
        source.id,
      ]);
      return { id };
    }
    const base = pulling ? row.base : source.base;
    if (!base) throw missing();
    const commit = input.action === "merge";
    if (
      commit &&
      (row.version !== input.version || source.version !== input.sourceVersion)
    )
      throw stale();
    const result = mergeContent(
      await loadSnapshot(db, base),
      await loadSnapshot(db, row.head),
      await loadSnapshot(db, source.head),
      commit ? input.choices : undefined,
    );
    if (!commit)
      return {
        changes: result.changes,
        version: row.version,
        sourceVersion: source.version,
      };
    if (row.visibility === "public") await authorizePublication();
    const head = await writeSnapshot(db, result.content);
    await db.query(
      `UPDATE ${lists} SET version=version+1,head=$2,base=$3,updated_at=now(),proposed=false WHERE id=$1`,
      [id, head, pulling ? source.head : row.base],
    );
    if (accepting) {
      await db.query(
        `UPDATE ${lists} SET proposed=false,base=head,version=version+1 WHERE id=$1`,
        [source.id],
      );
      await revision(db, source.id, source.version + 1, source.head);
    }
    await revision(db, id, row.version + 1, head, source.version);
    return { id };
  }
  if (row.version !== input.version) throw stale();
  if (
    input.action === "delete" ||
    (input.action === "edit" && input.visibility === "private")
  ) {
    await db.query(
      `UPDATE ${lists} SET proposed=false WHERE parent_id=$1 AND proposed`,
      [id],
    );
  }
  if (input.action === "delete") {
    await db.query(
      `UPDATE ${lists} SET owner_id=NULL,author=NULL,visibility='private',proposed=false,parent_id=NULL,base=NULL WHERE id=$1`,
      [id],
    );
    await removeUnused(db, id);
  } else if (input.action === "edit") {
    if (input.visibility === "public") await authorizePublication();
    const head = await writeSnapshot(db, input.content);
    await db.query(
      `UPDATE ${lists} SET version=version+1,head=$2,visibility=$3,author=$4,updated_at=now(),proposed=false WHERE id=$1`,
      [id, head, input.visibility, input.author || null],
    );
    if (input.visibility === "private")
      await db.query(`DELETE FROM ${follows} WHERE list_id=$1`, [id]);
    await revision(db, id, row.version + 1, head);
  } else {
    const propose = input.action === "propose";
    if (propose) {
      if (
        !row.parent_id ||
        row.visibility !== "public" ||
        !(
          await db.query(
            `SELECT 1 FROM ${lists} WHERE id=$1 AND visibility='public'`,
            [row.parent_id],
          )
        ).rows.length
      )
        throw missing();
      await authorizePublication();
    }
    await db.query(`UPDATE ${lists} SET proposed=$2 WHERE id=$1`, [
      id,
      propose,
    ]);
  }
  return { id };
}
