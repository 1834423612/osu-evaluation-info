import { getDatabasePool } from "../db.ts";
import { authTablePrefix, authSchema } from "../auth/config.ts";
import { userDataSchema, userDataTable as table } from "./namespace.ts";
const rules = [
  [
    "development_grant",
    `expires_at<now() OR revoked_at IS NOT NULL OR account_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")`,
  ],
  [
    "development_link",
    `account_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")`,
  ],
  [
    "calendar",
    `owner_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")`,
  ],
  [
    "calendar_link",
    "expires_at<now()-interval '30 days' OR revoked_at<now()-interval '30 days'",
  ],
  [
    "planning_backup",
    `account_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")`,
  ],
  [
    "planning_share",
    `expires_at<now()-interval '7 days' OR revoked_at<now()-interval '7 days' OR owner_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")`,
  ],
  ["rate_bucket", "expires_at<now()"],
  ["cooldown_bucket", "expires_at<now()"],
  ["institutional_challenge", "expires_at<now()"],
  ["security_event", "created_at<now()-interval '7 days'"],
  [
    "publication_event",
    "created_at<now()-interval '30 days' OR (action='diagnostic.submit' AND created_at<now()-interval '7 days')",
  ],
  [
    "publication_geo",
    `created_at<now()-interval '1 day' AND NOT EXISTS (
      SELECT 1 FROM ${table("publication_event")} e WHERE e.geo_digest=${table("publication_geo")}.digest
    )`,
  ],
  ["visitor_context", "created_at<now()-interval '7 days'"],
  ["diagnostic_report", "created_at<now()-interval '7 days'"],
  ["diagnostic_feedback", "created_at<now()-interval '30 days'"],
  ["community_moderation", "created_at<now()-interval '180 days'"],
  ["community_vote", "guest AND updated_at<now()-interval '90 days'"],
  [
    "community_comment",
    `removed_at<now()-interval '30 days' OR account_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")`,
  ],
  [
    "list_follow",
    `account_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")`,
  ],
  [
    "list_trash",
    `deleted_at<=now()-interval '720 hours'
       OR owner_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")`,
  ],
  [
    "course_list",
    `(owner_id IS NULL OR owner_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user"))
      AND NOT EXISTS(SELECT FROM ${table("list_follow")} WHERE list_id=${table("course_list")}.id)`,
  ],
  ["list_revision", "created_at<now()-interval '30 days'"],
  [
    "list_snapshot",
    `NOT EXISTS(SELECT FROM ${table("course_list")} WHERE head=digest OR base=digest)
      AND NOT EXISTS(SELECT FROM ${table("list_revision")} WHERE snapshot=digest)`,
  ],
  [
    "list_blob",
    `NOT EXISTS(SELECT FROM ${table("list_entry")} WHERE course=digest OR annotation=digest)`,
  ],
  ["product_event", "received_at<now()-interval '30 days'"],
  [
    "product_day",
    "day<((now() AT TIME ZONE 'UTC')::date-90) AND dimension<>''",
  ],
  [
    "shared_collection",
    "expires_at<now()-interval '7 days' OR revoked_at<now()-interval '7 days'",
  ],
  [
    "transfer",
    "expires_at<now()-interval '1 day' OR completed_at<now()-interval '1 day' OR revoked_at<now()-interval '1 day'",
  ],
  ["share_code", "reusable_after<now()"],
  ["transfer_code", "reusable_after<now()"],
  ["transfer_pair", "expires_at<now()"],
  ["sync_receipt", "created_at<now()-interval '180 days'"],
] as const;
export async function maintainUserData(apply = false) {
  const db = await getDatabasePool().connect(),
    schema = userDataSchema(),
    report: Record<
      string,
      { eligible: number; removed: number; remaining: number }
    > = {};
  let locked = false,
    inTransaction = false;
  async function exists(name: string) {
    return !!(
      await db.query("SELECT to_regclass($1) AS present", [table(name)])
    ).rows[0].present;
  }
  try {
    if (!(await exists("installation")))
      throw new Error("User-data ownership marker is missing");
    if (
      !(
        await db.query(
          "SELECT 1 FROM " + table("installation") + " WHERE name=$1",
          ["auth:" + authTablePrefix()],
        )
      ).rows.length
    )
      throw new Error(
        "User-data ownership marker does not match this environment",
      );
    if (apply) {
      locked = !!(
        await db.query("SELECT pg_try_advisory_lock(hashtext($1)) AS locked", [
          "user-data-maintenance:" + schema,
        ])
      ).rows[0].locked;
      if (!locked)
        throw new Error("Another user-data maintenance job is running");
    }
    const hasTrash = await exists("list_trash");
    for (const [name, basePredicate] of rules) {
      if (!(await exists(name))) continue;
      // A retained claim pins its head even after the last follower leaves.
      const predicate =
        name === "course_list" && hasTrash
          ? `(${basePredicate}) AND NOT EXISTS(SELECT FROM ${table("list_trash")} WHERE list_id=${table("course_list")}.id)`
          : basePredicate;
      if (name === "course_list") {
        // Account deletion leaves followers a snapshot without recovery rights.
        // Do not cascade into other people's libraries.
        const orphaned = `owner_id NOT IN (SELECT id FROM "${authSchema()}"."${authTablePrefix()}user")
          AND EXISTS(SELECT FROM ${table("list_follow")} WHERE list_id=${table(name)}.id)`;
        const pending = Number(
          (
            await db.query(
              `SELECT count(*) AS n FROM ${table(name)} WHERE ${orphaned}`,
            )
          ).rows[0].n,
        );
        const detached =
          apply && pending
            ? ((
                await db.query(
                  `UPDATE ${table(name)} SET owner_id=NULL,author=NULL,visibility='private',proposed=false,parent_id=NULL,base=NULL WHERE ${orphaned}`,
                )
              ).rowCount ?? 0)
            : 0;
        report.list_attribution = {
          eligible: pending,
          removed: detached,
          remaining: Math.max(0, pending - detached),
        };
      }
      const count = async () =>
        Number(
          (
            await db.query(
              "SELECT count(*) AS n FROM " +
                table(name) +
                " WHERE " +
                predicate,
            )
          ).rows[0].n,
        );
      const eligible = await count();
      let removed = 0;
      if (apply)
        for (let batch = 0; batch < 50; batch++) {
          const result = await db.query(
            "DELETE FROM " +
              table(name) +
              " WHERE ctid IN (SELECT ctid FROM " +
              table(name) +
              " WHERE " +
              predicate +
              " LIMIT 10000 FOR UPDATE SKIP LOCKED)",
          );
          removed += result.rowCount ?? 0;
          if ((result.rowCount ?? 0) < 10000) break;
        }
      report[name] = {
        eligible,
        removed,
        remaining: apply ? await count() : eligible,
      };
    }
    if (await exists("sync_item")) {
      const owners = (
        await db.query<{ owner_id: string; n: string }>(
          "SELECT owner_id,count(*) AS n FROM " +
            table("sync_item") +
            " WHERE item IS NULL AND updated_at<now()-interval '180 days' GROUP BY owner_id ORDER BY owner_id",
        )
      ).rows;
      let removed = 0;
      if (apply)
        for (const { owner_id: owner } of owners) {
          await db.query("BEGIN");
          inTransaction = true;
          await db.query(
            "SELECT 1 FROM " +
              table("sync_state") +
              " WHERE owner_id=$1 FOR UPDATE",
            [owner],
          );
          const old = (
            await db.query<{ floor: string; n: string }>(
              "SELECT coalesce(max(version),0) AS floor,count(*) AS n FROM " +
                table("sync_item") +
                " WHERE owner_id=$1 AND item IS NULL AND updated_at<now()-interval '180 days'",
              [owner],
            )
          ).rows[0];
          await db.query(
            "UPDATE " +
              table("sync_state") +
              " SET floor=greatest(floor,$2) WHERE owner_id=$1",
            [owner, old.floor],
          );
          const result = await db.query(
            "DELETE FROM " +
              table("sync_item") +
              " WHERE owner_id=$1 AND item IS NULL AND updated_at<now()-interval '180 days'",
            [owner],
          );
          removed += result.rowCount ?? 0;
          await db.query("COMMIT");
          inTransaction = false;
        }
      const eligible = owners.reduce((n, x) => n + Number(x.n), 0);
      report.sync_tombstones = {
        eligible,
        removed,
        remaining: apply
          ? Number(
              (
                await db.query(
                  "SELECT count(*) AS n FROM " +
                    table("sync_item") +
                    " WHERE item IS NULL AND updated_at<now()-interval '180 days'",
                )
              ).rows[0].n,
            )
          : eligible,
      };
    }
    return { schema, apply, tables: report };
  } finally {
    if (inTransaction) await db.query("ROLLBACK").catch(() => {});
    if (locked)
      await db
        .query("SELECT pg_advisory_unlock(hashtext($1))", [
          "user-data-maintenance:" + schema,
        ])
        .catch(() => {});
    db.release();
  }
}
