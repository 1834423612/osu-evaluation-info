import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getDatabasePool } from "../db.ts";
import type { Actor } from "./principal.ts";
import { UserDataError } from "./http.ts";
import { privateDigest, checkBudget } from "./rate-limit.ts";
import { userDataTable as table } from "./namespace.ts";
import { auditedWrite, type PublicationRecorder } from "./publication.ts";

export const shareIntentSchema = z
  .strictObject({
    resource: z.enum(["list", "page", "share", "calendar", "plan", "transfer"]),
    channel: z.enum([
      "show-link",
      "copy-link",
      "system-share",
      "subscribe",
      "import-request",
    ]),
    id: z.uuid(),
    intentProof: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .refine(
    (data) =>
      (data.channel !== "system-share" ||
        data.resource === "list" ||
        data.resource === "page") &&
      (data.channel !== "subscribe" || data.resource === "calendar") &&
      (data.channel !== "import-request" || data.resource === "share") &&
      (!data.intentProof ||
        data.resource === "share" ||
        data.resource === "calendar"),
  );
export type ShareIntent = z.infer<typeof shareIntentSchema>;

// Return a receipt tied to the exact capability that the browser received.
// It grants neither read nor management access and never enters the event.
export function collectionIntentProof(id: string, capability: string) {
  return privateDigest(
    id.toLowerCase() + ":" + privateDigest(capability, "share"),
    "share-intent",
  );
}

function matches(proof: string | undefined, value: string) {
  return (
    !!proof &&
    timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(value, "hex"))
  );
}

/** A successful check denotes an explicit share action in the app. Never
 * claim delivery, inspect clipboard content or store access credentials.
 * Read and lock the live resource through the end of the audit transaction.
 * Viewer receipts only prove a previous authorized read of a particular link
 * generation. They cannot be used to read that link or change settings. */
export async function recordShareIntent(
  actor: Actor,
  input: ShareIntent,
  audit: PublicationRecorder,
  pool = getDatabasePool(),
) {
  if (!actor.id) throw new UserDataError("unauthorized", 401);
  const { id, resource, channel, intentProof } = shareIntentSchema.parse(input);
  await checkBudget("share-intent", actor.id, 60, 60, {
    query: (sql, values) => pool.query(sql, [...values]),
  });
  const operation =
    channel === "import-request"
      ? "share.import-request"
      : (`${resource}.${channel}` as const);
  return auditedWrite(
    audit,
    operation,
    id,
    async (db) => {
      const denied = () => {
        throw new UserDataError("missing", 404);
      };
      await db.query("SET LOCAL lock_timeout = '1s'");
      const active =
        "revoked_at IS NULL AND (expires_at IS NULL OR expires_at>statement_timestamp())";
      // All SQL identifiers and predicates are static. List visibility and
      // link generation must still hold even if the content is cached locally.
      if (resource === "share" || resource === "calendar") {
        const calendar = resource === "calendar";
        const result = await db.query<{
          id: string;
          seed: string;
          is_public: boolean;
        }>(
          `SELECT id,${calendar ? "seed,false" : "capability_digest AS seed,visibility='public'"} AS is_public
          FROM ${table(calendar ? "calendar_link" : "shared_collection")} WHERE id=$1 AND ${active} FOR SHARE`,
          [id],
        );
        const row = result.rows[0];
        if (!row) return denied();
        // Ownership alone cannot prove that a token in another tab is current.
        if (
          !row.is_public &&
          !matches(
            intentProof,
            privateDigest(
              row.id + ":" + row.seed,
              calendar ? "calendar-intent" : "share-intent",
            ),
          )
        )
          return denied();
      } else {
        const [sql, args] =
          resource === "list"
            ? [
                `SELECT id FROM ${table("course_list")} WHERE id=$1 AND visibility='public'`,
                [id],
              ]
            : resource === "page"
              ? [
                  `SELECT id FROM ${table("page_link")} WHERE id=$1 AND owner_id=ANY($2::text[])`,
                  [id, actor.owners],
                ]
              : resource === "plan"
                ? [
                    `SELECT id FROM ${table("planning_share")} WHERE id=$1 AND owner_id=$2 AND ${active}`,
                    [id, actor.accountId ?? null],
                  ]
                : [
                    `SELECT id FROM ${table("transfer")} WHERE id=$1 AND owner_id=ANY($2::text[]) AND completed_at IS NULL AND ${active}`,
                    [id, actor.owners],
                  ];
        const result = await db.query(sql + " FOR SHARE", args);
        if (!result.rows.length) return denied();
      }
      return { ok: true };
    },
    pool,
  );
}
