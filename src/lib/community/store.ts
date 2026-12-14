import { userDataTable as table } from "../user-data/namespace.ts";
import { adminCursor, readAdminCursor } from "../user-data/admin-cursor.ts";
import { UserDataError } from "../user-data/http.ts";
import type { Mutation, Queue, Tag, Thread, Topic, Votes } from "./model.ts";
import { targetDigest, type CommunityQuery, type Voter } from "./voter.ts";

const pageSize = 12;
const published = "removed_at IS NULL AND NOT hidden";
// Keep PostgreSQL microseconds in the cursor. JS Date truncates to milliseconds.
const timestamp =
  "to_char(c.created_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')";
const totals = `count(*) FILTER (WHERE v.value=1)::int AS up, count(*) FILTER (WHERE v.value=-1)::int AS down,
 coalesce(max(v.value) FILTER (WHERE v.voter=$3),0) AS choice`;
function votes(row: Record<string, unknown>): Votes {
  return {
    up: Number(row.up),
    down: Number(row.down),
    mine: row.choice === 1 ? 1 : row.choice === -1 ? -1 : 0,
  };
}
function cursorAfter(rows: Record<string, unknown>[], size: number) {
  if (rows.length <= size) return null;
  const last = rows[size - 1];
  return adminCursor({
    cursor_time: String(last.cursor_time),
    id: String(last.id),
  });
}
function note(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    body: String(row.body),
    tag: row.tag as Tag,
    ...(row.term_code ? { termCode: String(row.term_code) } : {}),
    createdAt: String(row.cursor_time),
  };
}
export async function thread(
  query: CommunityQuery,
  target: Topic,
  actor: Voter,
  details: boolean,
  after: string | null,
): Promise<Thread> {
  const cursor = readAdminCursor(after);
  const args = [target.kind, target.id, actor.voter];
  const summary = (
    await query(
      `
  SELECT ${totals}, (SELECT count(*)::int FROM ${table("community_comment")} WHERE kind=$1 AND target_id=$2 AND ${published}) AS total
  FROM ${table("community_vote")} v WHERE v.kind=$1 AND v.target_id=$2 AND v.comment_id IS NULL`,
      args,
    )
  ).rows[0];
  const rows =
    details && summary.total
      ? (
          await query(
            `
  SELECT c.id,c.body,c.tag,c.term_code,c.account_id=$4 AS mine,${timestamp} AS cursor_time,ballot.*
  FROM ${table("community_comment")} c
  CROSS JOIN LATERAL (
    SELECT ${totals} FROM ${table("community_vote")} v WHERE v.comment_id=c.id
  ) ballot
  WHERE c.kind=$1 AND c.target_id=$2 AND ${published}
    AND ($5::timestamptz IS NULL OR (c.created_at,c.id)<($5,$6::uuid))
  ORDER BY c.created_at DESC,c.id DESC LIMIT $7`,
            [
              ...args,
              actor.accountId,
              cursor?.time ?? null,
              cursor?.id ?? null,
              pageSize + 1,
            ],
          )
        ).rows
      : [];
  // Explicit projection. Never expose database rows or opt-in profile fields.
  return {
    votes: votes(summary),
    total: Number(summary.total),
    items: rows.slice(0, pageSize).map((row) => ({
      ...note(row),
      mine: row.mine === true,
      votes: votes(row),
    })),
    next: cursorAfter(rows, pageSize),
  };
}

export async function setVote(
  query: CommunityQuery,
  target: Topic,
  actor: Voter,
  input: Extract<Mutation, { action: "vote" }>,
  onChange?: () => Promise<void>,
) {
  if (!actor.voter || !actor.browserKey)
    throw new UserDataError("unauthorized", 401);
  const key = [target.kind, target.id, input.commentId, actor.voter];
  if (input.commentId) {
    const comment = await query(
      `SELECT id FROM ${table("community_comment")} WHERE kind=$1 AND target_id=$2 AND id=$3 AND ${published} FOR SHARE`,
      key.slice(0, 3),
    );
    if (!comment.rows.length) throw new UserDataError("not_found", 404);
  }
  const ballots = table("community_vote");
  const match =
    "kind=$1 AND target_id=$2 AND comment_id IS NOT DISTINCT FROM $3::uuid";
  // If a guest later signs in, that one authenticated browser can replace
  // its own previous guest ballot. An unsigned device ID cannot claim it.
  const replacedGuest = actor.accountId
    ? await query(
        `DELETE FROM ${ballots} WHERE ${match} AND guest AND voter=$4 RETURNING 1`,
        [...key.slice(0, 3), actor.browserKey],
      )
    : null;
  let changed;
  if (input.value === 0) {
    changed = await query(
      `DELETE FROM ${ballots} WHERE ${match} AND voter=$4 RETURNING 1`,
      key,
    );
  } else {
    try {
      changed = await query(
        `INSERT INTO ${ballots} AS prior(kind,target_id,comment_id,voter,browser_key,device_key,guest,value)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (kind,target_id,comment_id,voter) DO UPDATE
       SET value=excluded.value,updated_at=now(),browser_key=excluded.browser_key,device_key=excluded.device_key
       WHERE prior.value IS DISTINCT FROM excluded.value
       RETURNING 1`,
        [
          ...key,
          actor.browserKey,
          targetDigest(target, "device:" + input.device),
          !actor.accountId,
          input.value,
        ],
      );
    } catch (error) {
      if (error instanceof Object && "code" in error && error.code === "23505")
        throw new UserDataError("device_vote", 409);
      throw error;
    }
  }
  // A guest-to-account replacement is one mutation, even if both rows changed.
  if (changed.rows.length || replacedGuest?.rows.length) await onChange?.();
  const result = await query(
    `SELECT ${totals} FROM ${ballots} v WHERE v.kind=$1 AND v.target_id=$2 AND v.comment_id IS NOT DISTINCT FROM $4::uuid`,
    [target.kind, target.id, actor.voter, input.commentId],
  );
  return votes(result.rows[0]);
}
export async function postComment(
  query: CommunityQuery,
  accountId: string,
  input: Extract<Mutation, { action: "comment" }>,
) {
  const comments = table("community_comment");
  const result = await query(
    `INSERT INTO ${comments} AS c(kind,target_id,account_id,nonce,body,tag,term_code)
 VALUES($1,$2,$3,$4,$5,$6,$7)
 ON CONFLICT(account_id,nonce) DO NOTHING
 RETURNING id`,
    [
      input.target.kind,
      input.target.id,
      accountId,
      input.nonce,
      input.body,
      input.tag,
      input.termCode ?? null,
    ],
  );
  if (result.rows.length) return String(result.rows[0].id);
  // A retried request must neither rewrite the row nor duplicate its evidence.
  // A new statement can see a concurrent insert that won ON CONFLICT.
  const retry = await query(
    `SELECT id FROM ${comments}
    WHERE account_id=$1 AND nonce=$2 AND kind=$3 AND target_id=$4 AND body=$5
      AND tag=$6 AND term_code IS NOT DISTINCT FROM $7 AND removed_at IS NULL`,
    [
      accountId,
      input.nonce,
      input.target.kind,
      input.target.id,
      input.body,
      input.tag,
      input.termCode ?? null,
    ],
  );
  if (!retry.rows.length) throw new UserDataError("changed", 409);
  return null;
}
export async function removeComment(
  query: CommunityQuery,
  accountId: string,
  target: Topic,
  commentId: string,
) {
  const result = await query(
    `UPDATE ${table("community_comment")} SET removed_at=now() WHERE kind=$1 AND target_id=$2 AND id=$3 AND account_id=$4 AND removed_at IS NULL RETURNING id`,
    [target.kind, target.id, commentId, accountId],
  );
  if (!result.rows.length) throw new UserDataError("not_found", 404);
}
export async function moderationQueue(
  query: CommunityQuery,
  id: string | null,
  after: string | null,
): Promise<Queue> {
  const cursor = readAdminCursor(after),
    size = 25;
  const { rows } = await query(
    `SELECT c.id,c.kind,c.target_id,c.body,c.tag,c.term_code,c.hidden,c.account_id,${timestamp} AS cursor_time,
 (SELECT reason FROM ${table("community_moderation")} m WHERE m.comment_id=c.id ORDER BY m.id DESC LIMIT 1) AS reason
 FROM ${table("community_comment")} c WHERE c.removed_at IS NULL AND ($1::uuid IS NULL OR c.id=$1)
 AND ($2::timestamptz IS NULL OR (c.created_at,c.id)<($2,$3::uuid))
 ORDER BY c.created_at DESC,c.id DESC LIMIT $4`,
    [id, cursor?.time ?? null, cursor?.id ?? null, size + 1],
  );
  return {
    items: rows.slice(0, size).map((row) => ({
      ...note(row),
      target: { kind: row.kind as Topic["kind"], id: String(row.target_id) },
      accountId: String(row.account_id),
      hidden: row.hidden === true,
      reason: row.reason ? String(row.reason) : null,
    })),
    next: cursorAfter(rows, size),
  };
}
export async function moderate(
  query: CommunityQuery,
  actor: string,
  input: { id: string; hidden: boolean; reason: string },
) {
  const changed = await query(
    `WITH updated AS (
  UPDATE ${table("community_comment")} SET hidden=$2 WHERE id=$1 AND removed_at IS NULL AND hidden<>$2 RETURNING id
 ) INSERT INTO ${table("community_moderation")}(comment_id,actor,hidden,reason)
 SELECT id,$3,$2,$4 FROM updated RETURNING id`,
    [input.id, input.hidden, actor, input.reason],
  );
  if (!changed.rows.length) throw new UserDataError("not_found", 404);
}
