import { canonicalCourseKeyword } from "../search/catalog-keywords.ts";
import { createLocalTextIndex } from "../search/local-text.ts";
import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { UserDataError } from "../user-data/http.ts";
import { userDataTable as table } from "../user-data/namespace.ts";
import { type Database, loadSnapshot, writeSnapshot } from "./snapshots.ts";
import { revisionHead } from "./history.ts";
import { mergeContent } from "./merge.ts";
import {
  equivalentContent,
  snapshotKey,
  type SnapshotMetadata,
  type SnapshotEntry,
} from "./equivalence.ts";
import type {
  ListContent,
  ListSummary,
  ListDetail,
  ListMutation,
  browseSchema,
  MergePreview,
  RevisionKind,
} from "./model.ts";

type Row = {
  id: string;
  head: string;
  base: string | null;
  owner_id: string | null;
  author: string | null;
  parent_id: string | null;
  proposed: boolean;
  proposal_message: string | null;
  fork_mode: "independent" | "contribution" | null;
  version: number;
  visibility: ListSummary["visibility"];
  updated_at: Date;
};
type View = Row & {
  metadata: Omit<ListContent, "groups">;
  item_count: number;
  followers: number;
  following: boolean;
  deleted_at?: Date;
  prior_visibility?: ListSummary["visibility"];
};
const missing = () => new UserDataError("not_found", 404);
const stale = () => new UserDataError("conflict", 409);
const lineage = (row: Row) =>
  row.parent_id || row.fork_mode ? ("fork" as const) : ("original" as const);
const trashLifetime = 30 * 86400000;
function sources(trash: boolean) {
  return `FROM ${table("course_list")} l JOIN ${table("list_snapshot")} s ON s.digest=l.head
 ${trash ? `JOIN ${table("list_trash")} d ON d.list_id=l.id` : ""}`;
}
function select(trash = false) {
  return `SELECT l.*,s.metadata,s.item_count,
 ${trash ? "d.deleted_at, d.visibility prior_visibility," : ""}
 (SELECT count(*)::int FROM ${table("list_follow")} f WHERE f.list_id=l.id) followers,
 EXISTS(SELECT FROM ${table("list_follow")} f WHERE f.list_id=l.id AND f.account_id=$1) following
  ${sources(trash)}`;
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
    itemCount: Math.max(
      r.item_count,
      r.metadata.study?.versions?.[0]?.courses?.length ?? 0,
    ),
    followers: r.followers,
    following: r.following,
    visibility: r.visibility,
    owned: !!user && r.owner_id === user,
    archived: r.owner_id === null,
    ...(user && r.owner_id === user ? { lineage: lineage(r) } : {}),
    ...(r.deleted_at && r.prior_visibility
      ? {
          trashed: {
            kind: lineage(r),
            visibility: r.prior_visibility,
            deletedAt: new Date(r.deleted_at).toISOString(),
            expiresAt: new Date(
              new Date(r.deleted_at).getTime() + trashLifetime,
            ).toISOString(),
          },
        }
      : {}),
  };
}
function accessible(r: Row, user: string | null, following: boolean) {
  return (
    r.visibility === "public" ||
    (!!user && (r.owner_id === user || (r.owner_id === null && following)))
  );
}
// Semester labels were historically saved as free text in either language.
function termLabels(code: string) {
  const year = "20" + code.slice(1, 3);
  const [en, zh] = code.endsWith("2")
    ? ["spring", "春季"]
    : code.endsWith("4")
      ? ["summer", "夏季"]
      : ["autumn", "秋季"];
  return [
    code,
    en + " " + year,
    year + " " + zh,
    year + zh,
    year + " " + zh[0],
    year + zh[0],
    ...(en === "autumn" ? ["fall " + year] : []),
  ];
}
export async function browseLists(
  db: Database,
  user: string | null,
  { scope, q, offset, kind = "all", term }: z.infer<typeof browseSchema>,
) {
  if (scope !== "public" && !user) throw new UserDataError("unauthorized", 401);
  const trash = scope === "trash";
  const filter = trash
    ? "d.owner_id=$1 AND l.owner_id IS NULL AND d.deleted_at > now()-interval '720 hours'"
    : scope === "mine"
      ? "l.owner_id=$1"
      : scope === "following"
        ? `(l.visibility='public' OR l.owner_id IS NULL) AND EXISTS(SELECT FROM ${table("list_follow")} f WHERE f.list_id=l.id AND f.account_id=$1)`
        : "l.visibility='public' AND l.parent_id IS NULL AND l.fork_mode IS NULL";
  const terms = term ? termLabels(term) : null;
  const where = `${filter} AND ($2::text[] IS NULL OR lower(regexp_replace(s.metadata->>'term', '[[:space:]]+', ' ', 'g'))=ANY($2)) AND ($3='all' OR (s.metadata->>'term'='')=($3='recommendation'))`;
  const order = `ORDER BY ${trash ? "d.deleted_at" : "l.updated_at"} DESC,l.id`;
  const metadata = `concat_ws(' ',s.metadata->>'title',s.metadata->>'major',s.metadata->>'career',s.metadata->>'year',s.metadata->>'term',s.metadata->>'session',s.metadata->>'tags',l.author)`;
  const course = `concat_ws(' ',b.value->>'subject',b.value->>'catalogNumber',b.value->>'title')`;
  const entries = `${table("list_entry")} e JOIN ${table("list_blob")} b ON b.digest=e.course`;
  const scopeParams = [user, terms, kind];
  const compact = canonicalCourseKeyword(q)
    .normalize("NFKC")
    .replace(/\s/g, "");
  let result = await db.query<View>(
    `${select(trash)} WHERE ${where} AND ($4='' OR strpos(lower(${metadata}),lower($4))>0 OR
    EXISTS(SELECT 1 FROM ${entries} WHERE e.snapshot=l.head AND (
        strpos(lower(${course}),lower($4))>0 OR
        strpos(lower(replace(concat(b.value->>'subject', b.value->>'catalogNumber'), ' ', '')), lower($5))>0)))
    ${order} LIMIT 25 OFFSET $6`,
    [...scopeParams, q, compact, offset],
  );
  // On a text miss, inspect only visible labels, never notes or drafts. Do not
  // cache permission-scoped data. Recheck the same scope and head when reading.
  if (!result.rows.length && /\p{L}{3}/u.test(q) && !/\d/.test(q)) {
    const { rows } = await db.query<{
      key: string;
      label: string;
      courses: string[];
    }>(
      `SELECT l.id::text||':'||l.head key,${metadata} AS label,
      ARRAY(SELECT ${course} FROM ${entries} WHERE e.snapshot=l.head ORDER BY e.position LIMIT 100) courses
      ${sources(trash)} WHERE ${where} AND ($1::text IS NOT NULL OR l.visibility='public')
      ${order} LIMIT 512`,
      scopeParams,
    );
    const matches = createLocalTextIndex(rows, (r) => [
      r.label,
      ...r.courses,
    ]).filter(q);
    if (matches.length)
      result = await db.query<View>(
        `${select(trash)} WHERE ${where} AND (l.id::text||':'||l.head)=ANY($4::text[]) ${order} LIMIT 25 OFFSET $5`,
        [...scopeParams, matches.map((r) => r.key), offset],
      );
  }
  return {
    lists: result.rows.slice(0, 24).map((r) => summary(r, user)),
    more: result.rows.length > 24,
  };
}
// Compare only the visible candidates, in one read per page. The entry's
// two content digests already include the term, class, rating and note.
// Group and entry IDs are structural, and must survive for discussion links.
async function readerEquality(db: Database, heads: Set<string>) {
  const keys = new Map<string, string>();
  if (heads.size > 1) {
    const { rows } = await db.query<{
      digest: string;
      metadata: SnapshotMetadata;
      entries: SnapshotEntry[];
    }>(
      `SELECT s.digest,s.metadata,
        coalesce(jsonb_agg(jsonb_build_array(e.group_id,e.course,e.annotation)
          ORDER BY e.position) FILTER (WHERE e.item_id IS NOT NULL),'[]'::jsonb) entries
       FROM ${table("list_snapshot")} s
       LEFT JOIN ${table("list_entry")} e ON e.snapshot=s.digest
       WHERE s.digest=ANY($1::text[]) GROUP BY s.digest`,
      [[...heads]],
    );
    for (const row of rows)
      keys.set(row.digest, snapshotKey(row.metadata, row.entries));
  }
  return (a: string, b: string | null) =>
    a === b || !!(b && keys.has(a) && keys.get(a) === keys.get(b));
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
  const children: View[] = [];
  let parent: View | undefined;
  let hasChanges = false,
    hasUpdates = false;
  for (let offset = 0; children.length < 100; offset += 101) {
    const related = await db.query<View>(
      `${select()} WHERE l.visibility='public' AND (l.id=$2 OR (l.parent_id=$3 AND
 ((l.proposed AND $4) OR (NOT l.proposed AND l.fork_mode IS DISTINCT FROM 'contribution' AND l.head<>l.base AND l.head<>$5))))
 ORDER BY (l.id=$2) DESC NULLS LAST,l.proposed DESC,l.updated_at DESC,l.id LIMIT 101 OFFSET $6`,
      [
        user,
        r.owner_id === null ? null : r.parent_id,
        id,
        own.owned,
        r.head,
        offset,
      ],
    );
    const heads = new Set<string>([r.head]);
    for (const x of related.rows) {
      if (x.id === r.parent_id) {
        parent = x;
        if (own.owned && r.base) {
          heads.add(r.base);
          heads.add(x.head);
        }
      } else if (!x.proposed && x.base) {
        heads.add(x.head);
        heads.add(x.base);
      }
    }
    const equal = await readerEquality(db, heads);
    if (offset === 0 && own.owned && parent && r.base) {
      hasUpdates = !equal(r.base, parent.head);
      hasChanges = !equal(r.head, r.base) && !equal(r.head, parent.head);
    }
    for (const x of related.rows) {
      if (
        x.parent_id === id &&
        (x.proposed || (!equal(x.head, x.base) && !equal(x.head, r.head)))
      )
        children.push(x);
      if (children.length === 100) break;
    }
    if (related.rows.length < 101) break;
  }
  const overview = {
    ...own,
    parent: parent ? summary(parent, user) : null,
    forkMode: own.owned
      ? (r.fork_mode ?? (r.parent_id ? ("independent" as const) : undefined))
      : undefined,
    hasUpdates,
    proposed: !!parent && r.proposed,
    hasChanges,
    proposalMessage:
      own.owned && r.proposed ? (r.proposal_message ?? undefined) : undefined,
    children: children.filter((x) => !x.proposed).map((x) => summary(x, user)),
    proposals: own.owned
      ? children
          .filter((x) => x.proposed)
          .map((x) => ({
            ...summary(x, user),
            message: x.proposal_message ?? undefined,
          }))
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
  kind: RevisionKind,
  sourceVersion?: number,
  message?: string,
) {
  await db.query(
    `INSERT INTO ${table("list_revision")}(list_id,version,snapshot,source_version,kind,message) VALUES($1,$2,$3,$4,$5,$6)`,
    [id, version, snapshot, sourceVersion ?? null, kind, message || null],
  );
}
async function create(
  db: Database,
  user: string,
  head: string,
  visibility: ListSummary["visibility"],
  author: string,
  parent?: Row,
  message?: string,
) {
  const id = randomUUID();
  // An archived source is readable only by its followers. Preserve the fork
  // classification without keeping an edge or a merge base to that archive.
  const upstream = parent?.owner_id === null ? undefined : parent;
  await db.query(
    `INSERT INTO ${table("course_list")}(id,owner_id,head,visibility,author,parent_id,base,fork_mode)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      id,
      user,
      head,
      visibility,
      author || null,
      upstream?.id ?? null,
      upstream?.head ?? null,
      parent ? "independent" : null,
    ],
  );
  await revision(
    db,
    id,
    1,
    head,
    parent ? "fork" : "create",
    parent?.version,
    message,
  );
  return { id };
}
async function removeUnused(db: Database, id: string) {
  await db.query(
    `DELETE FROM ${table("course_list")} WHERE id=$1 AND owner_id IS NULL
 AND NOT EXISTS(SELECT FROM ${table("list_trash")} WHERE list_id=$1)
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
): Promise<{ id: string; unchanged?: true } | MergePreview> {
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
      undefined,
      input.message,
    );
  }
  const { id } = input;
  // A private edit, detach or delete locks the parent before closing proposals.
  // Review, sync and proposal must take the same order, even for nested forks.
  // Select only a direct edge, then recheck the locked rows below.
  const locked =
    "sourceId" in input || input.action === "propose"
      ? await db.query<Row>(
          `SELECT l.* FROM ${lists} target
       JOIN ${lists} related ON related.id=coalesce($3::uuid,target.parent_id)
         AND (related.id=target.parent_id OR target.id=related.parent_id)
       JOIN ${lists} l ON l.id IN (target.id, related.id)
       WHERE target.id=$1 AND target.owner_id=$2
       ORDER BY CASE WHEN l.id=target.parent_id OR l.id=related.parent_id THEN 0 ELSE 1 END
       FOR UPDATE OF l`,
          [id, user, "sourceId" in input ? input.sourceId : null],
        )
      : await db.query<Row>(`SELECT * FROM ${lists} WHERE id=$1 FOR UPDATE`, [
          id,
        ]);
  const row = locked.rows.find((r) => r.id === id);
  if (!row) throw missing();
  const owned = row.owner_id === user;
  if (input.action === "recover") {
    // Always take the list lock first. Neither a follower nor knowledge of the
    // original link conveys the right to reclaim a deleted list.
    if (row.owner_id !== null) throw missing();
    const {
      rows: [claim],
    } = await db.query<Pick<Row, "author" | "visibility">>(
      `SELECT author, visibility FROM ${table("list_trash")}
       WHERE list_id=$1 AND owner_id=$2 AND deleted_at > clock_timestamp()-interval '720 hours'
       FOR UPDATE`,
      [id, user],
    );
    if (!claim) throw missing();
    if (
      row.version !== input.version ||
      (input.visibility === "public" && claim.visibility !== "public")
    )
      throw stale();
    if (input.visibility === "public") await authorizePublication();
    else await db.query(`DELETE FROM ${follows} WHERE list_id=$1`, [id]);
    await db.query(
      `UPDATE ${lists} SET owner_id=$2,author=$3,visibility=$4,version=version+1,updated_at=now()
       WHERE id=$1`,
      [id, user, claim.author, input.visibility],
    );
    await db.query(`DELETE FROM ${table("list_trash")} WHERE list_id=$1`, [id]);
    await revision(db, id, row.version + 1, row.head, "restore", row.version);
    return { id };
  }
  if (input.action === "follow") {
    if (input.follow) {
      if (row.visibility !== "public" || owned) throw missing();
      const added = await db.query(
        `INSERT INTO ${follows}(list_id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING 1`,
        [id, user],
      );
      if (!added.rows.length) return { id, unchanged: true };
    } else {
      const removed = await db.query(
        `DELETE FROM ${follows} WHERE list_id=$1 AND account_id=$2 RETURNING 1`,
        [id, user],
      );
      if (!removed.rows.length) {
        if (row.visibility !== "public") throw missing();
        return { id, unchanged: true };
      }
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
    return create(db, user, row.head, "private", input.author ?? "", row);
  }
  if (!owned) throw missing();
  if ("sourceId" in input) {
    const source = locked.rows.find((x) => x.id === input.sourceId);
    if (!source || source.visibility !== "public") throw missing();
    const pulling = row.parent_id === source.id;
    const accepting =
      source.parent_id === id && source.proposed && row.visibility === "public";
    if (!pulling && !accepting) throw missing();
    if (input.action === "preview" && input.outgoing) {
      if (!pulling || !row.base) throw missing();
      const { changes } = mergeContent(
        await loadSnapshot(db, row.base),
        await loadSnapshot(db, source.head),
        await loadSnapshot(db, row.head),
      );
      return { changes, version: row.version, sourceVersion: source.version };
    }
    if (input.action === "decline") {
      if (!accepting) throw missing();
      if (
        input.sourceVersion !== undefined &&
        input.sourceVersion !== source.version
      )
        throw stale();
      await db.query(
        `UPDATE ${lists} SET proposed=false,proposal_message=NULL,version=version+1,updated_at=now() WHERE id=$1`,
        [source.id],
      );
      await revision(
        db,
        source.id,
        source.version + 1,
        source.head,
        "decline",
        row.version,
      );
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
      `UPDATE ${lists} SET version=version+1,head=$2,base=$3,updated_at=now(),proposed=false,proposal_message=NULL WHERE id=$1`,
      [id, head, pulling ? source.head : row.base],
    );
    if (accepting) {
      await db.query(
        `UPDATE ${lists} SET proposed=false,proposal_message=NULL,base=head,version=version+1,updated_at=now() WHERE id=$1`,
        [source.id],
      );
      await revision(
        db,
        source.id,
        source.version + 1,
        source.head,
        "accepted",
        row.version + 1,
      );
    }
    await revision(
      db,
      id,
      row.version + 1,
      head,
      pulling ? "sync" : "merge",
      source.version,
      accepting ? (source.proposal_message ?? undefined) : undefined,
    );
    return { id };
  }
  if (row.version !== input.version) throw stale();
  if (input.action === "delete" && input.confirmKind !== lineage(row))
    throw stale();
  if (
    input.action === "delete" ||
    input.action === "detach" ||
    (input.action === "edit" && input.visibility === "private")
  ) {
    await db.query(
      `WITH closed AS (
         UPDATE ${lists}
         SET proposed=false,proposal_message=NULL,version=version+1,updated_at=now()
         WHERE parent_id=$1 AND proposed
         RETURNING id,version,head
       )
       INSERT INTO ${table("list_revision")}(list_id,version,snapshot,kind)
       SELECT id,version,head,'withdraw' FROM closed`,
      [id],
    );
  }
  if (input.action === "delete") {
    // Keep attribution in the private claim only. The same ID, pinned merge
    // base and revision chain survive until expiry, without duplicating blobs.
    await db.query(
      `INSERT INTO ${table("list_trash")}(list_id,owner_id,author,visibility) VALUES($1,$2,$3,$4)`,
      [id, user, row.author, row.visibility],
    );
    await db.query(
      `UPDATE ${lists} SET owner_id=NULL,author=NULL,visibility='private',proposed=false,proposal_message=NULL,updated_at=now() WHERE id=$1`,
      [id],
    );
  } else if (input.action === "detach") {
    if (!row.parent_id && !row.fork_mode) throw missing();
    await db.query(
      `UPDATE ${lists} SET parent_id=NULL,base=NULL,fork_mode=NULL,visibility='private',proposed=false,proposal_message=NULL,version=version+1,updated_at=now() WHERE id=$1`,
      [id],
    );
    await db.query(`DELETE FROM ${follows} WHERE list_id=$1`, [id]);
    await revision(db, id, row.version + 1, row.head, "detach");
  } else if (input.action === "restore") {
    if (row.visibility === "public") await authorizePublication();
    const head = await revisionHead(db, id, input.revision);
    if (row.head === head) throw new UserDataError("no_changes", 409);
    await db.query(
      `UPDATE ${lists} SET version=version+1,head=$2,updated_at=now(),proposed=false,proposal_message=NULL WHERE id=$1`,
      [id, head],
    );
    await revision(db, id, row.version + 1, head, "restore", input.revision);
  } else if (input.action === "edit") {
    if (input.visibility === "public") await authorizePublication();
    const head = await writeSnapshot(db, input.content);
    await db.query(
      `UPDATE ${lists} SET version=version+1,head=$2,visibility=$3,author=$4,fork_mode=$5,updated_at=now(),proposed=false,proposal_message=NULL WHERE id=$1`,
      [
        id,
        head,
        input.visibility,
        input.author || null,
        row.parent_id || row.fork_mode
          ? (input.forkMode ?? row.fork_mode ?? "independent")
          : null,
      ],
    );
    if (input.visibility === "private")
      await db.query(`DELETE FROM ${follows} WHERE list_id=$1`, [id]);
    await revision(
      db,
      id,
      row.version + 1,
      head,
      "edit",
      undefined,
      input.message,
    );
  } else {
    const propose = input.action === "propose";
    if (propose === row.proposed) throw stale();
    if (propose) {
      const parent = locked.rows.find((x) => x.id === row.parent_id);
      if (
        !parent ||
        row.visibility !== "public" ||
        parent.visibility !== "public" ||
        !row.base
      )
        throw missing();
      if (
        input.parentVersion !== undefined &&
        input.parentVersion !== parent.version
      )
        throw stale();
      if (row.head === row.base || row.head === parent.head)
        throw new UserDataError("no_changes", 409);
      const original = await loadSnapshot(db, row.base);
      const current = await loadSnapshot(db, parent.head);
      const branch = await loadSnapshot(db, row.head);
      if (
        equivalentContent(original, branch) ||
        equivalentContent(current, branch) ||
        !mergeContent(original, current, branch).changes.length
      )
        throw new UserDataError("no_changes", 409);
      await authorizePublication();
    }
    const message = propose ? input.message : undefined;
    await db.query(
      `UPDATE ${lists} SET proposed=$2,proposal_message=$3,version=version+1,updated_at=now() WHERE id=$1`,
      [id, propose, message || null],
    );
    await revision(
      db,
      id,
      row.version + 1,
      row.head,
      input.action,
      undefined,
      message,
    );
  }
  return { id };
}
