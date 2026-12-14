import {
  requireRecorder,
  auditedWrite,
  type PublicationRecorder,
} from "../user-data/publication.ts";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getDatabasePool } from "../db.ts";
import { userDataTable as table } from "../user-data/namespace.ts";
import { privateDigest, checkBudget } from "../user-data/rate-limit.ts";
import { UserDataError } from "../user-data/http.ts";
import { planShareSchema, type PlanShare } from "./share-snapshot.ts";
export const planningShareInput = z.object({
  requestId: z.uuid().optional(),
  snapshot: planShareSchema,
  expiresIn: z
    .union([
      z.literal(0),
      z.literal(86400),
      z.literal(604800),
      z.literal(2592000),
    ])
    .default(604800),
});
export const planningShareRead = z.object({
  id: z.uuid(),
  capability: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
type Row = {
  id: string;
  owner_id: string;
  seed: string;
  snapshot: PlanShare;
  expires_at: Date | null;
};
const capability = (row: Row) =>
  Buffer.from(
    privateDigest(
      row.id + ":" + row.owner_id + ":" + row.seed,
      "planning-share",
    ),
    "hex",
  ).toString("base64url");
const result = (row: Row) => ({
  id: row.id,
  title: row.snapshot.title,
  capability: capability(row),
  expiresAt: row.expires_at,
});
export async function listPlanningShares(owner: string) {
  const rows = await getDatabasePool().query(
    "SELECT * FROM " +
      table("planning_share") +
      " WHERE owner_id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now()) ORDER BY created_at DESC LIMIT 20",
    [owner],
  );
  return rows.rows.map((row: Row) => result(row));
}
// UUIDv8 keeps retries scoped to this owner without storing the caller's key.
// The independent random seed still protects the capability.
function shareId(owner: string, requestId?: string) {
  if (!requestId) return randomUUID();
  const digest = privateDigest(
    JSON.stringify([owner, requestId.toLowerCase()]),
    "planning-share-request",
  );
  const bytes = Buffer.from(digest.slice(0, 32), "hex");
  bytes[6] = (bytes[6] & 15) | 0x80;
  bytes[8] = (bytes[8] & 63) | 0x80;
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

export async function publishPlanningShare(
  owner: string,
  input: z.infer<typeof planningShareInput>,
  audit: PublicationRecorder = requireRecorder,
) {
  const parsed = planningShareInput.parse(input);
  const snapshot = planShareSchema.parse(parsed.snapshot),
    encoded = JSON.stringify(snapshot),
    bytes = Buffer.byteLength(encoded);
  if (bytes > 524288) throw new UserDataError("too_large", 413);
  const id = shareId(owner, parsed.requestId);
  const db = await getDatabasePool().connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "planning-share:" + owner,
    ]);
    if (parsed.requestId) {
      const previous = (
        await db.query<Row & { matches: boolean }>(
          `SELECT *, (
            owner_id=$2 AND snapshot=$3::jsonb AND revoked_at IS NULL AND
            ((expires_at IS NULL AND $4::integer=0) OR
             ($4::integer>0 AND expires_at>clock_timestamp() AND
              expires_at=created_at+$4::integer * interval '1 second'))
          ) AS matches FROM ${table("planning_share")} WHERE id=$1 FOR UPDATE`,
          [id, owner, encoded, parsed.expiresIn],
        )
      ).rows[0];
      if (previous) {
        if (!previous.matches) throw new UserDataError("request_conflict", 409);
        await db.query("COMMIT");
        return result(previous);
      }
    }
    await checkBudget("planning-publish", owner, 3600, 30, {
      query: (sql, values) => db.query(sql, Array.from(values)),
    });
    const capacity = (
      await db.query(
        "SELECT count(*)::int AS count, coalesce(sum(bytes),0)::int AS bytes FROM " +
          table("planning_share") +
          " WHERE owner_id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())",
        [owner],
      )
    ).rows[0];
    if (capacity.count >= 20 || capacity.bytes + bytes > 4194304)
      throw new UserDataError("share_capacity", 409);
    const row = (
      await db.query(
        `INSERT INTO ${table("planning_share")}
          (id,owner_id,seed,snapshot,bytes,created_at,expires_at)
          VALUES($1,$2,$3,$4,$5,statement_timestamp(),
            CASE WHEN $6::integer=0 THEN NULL
            ELSE statement_timestamp()+$6::integer * interval '1 second' END)
          RETURNING *`,
        [id, owner, randomUUID(), encoded, bytes, parsed.expiresIn],
      )
    ).rows[0] as Row;
    await audit(db, "plan.create", row.id);
    await db.query("COMMIT");
    return result(row);
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
export async function readPlanningShare(
  input: z.infer<typeof planningShareRead>,
) {
  const parsed = planningShareRead.parse(input);
  const row = (
    await getDatabasePool().query(
      "SELECT * FROM " +
        table("planning_share") +
        " WHERE id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>now())",
      [parsed.id],
    )
  ).rows[0] as Row | undefined;
  if (
    !row ||
    !timingSafeEqual(
      Buffer.from(capability(row)),
      Buffer.from(parsed.capability),
    )
  )
    throw new UserDataError("unavailable", 404);
  return {
    snapshot: planShareSchema.parse(row.snapshot),
    expiresAt: row.expires_at,
  };
}
export async function revokePlanningShare(
  owner: string,
  id: string,
  audit: PublicationRecorder = requireRecorder,
) {
  z.uuid().parse(id);
  await auditedWrite(
    audit,
    "plan.revoke",
    (changed: boolean) => (changed ? id : null),
    async (db) => {
      const updated = await db.query(
        "UPDATE " +
          table("planning_share") +
          " SET revoked_at=now() WHERE id=$1 AND owner_id=$2 AND revoked_at IS NULL RETURNING id",
        [id, owner],
      );
      return updated.rows.length > 0;
    },
  );
}
