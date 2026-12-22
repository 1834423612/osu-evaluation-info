import { auditCalendarUpdates } from "../calendar/publication-update.ts";
import {
  requireRecorder,
  type PublicationRecorder,
} from "../user-data/publication.ts";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { getDatabasePool } from "../db.ts";
import { userDataTable as table } from "../user-data/namespace.ts";
import { UserDataError } from "../user-data/http.ts";
import { checkBudget } from "../user-data/rate-limit.ts";
import { PLAN_SCHEMA_VERSION, planSchema, planUploadSchema } from "./model.ts";
import { genericRequirementTemplates } from "./generic-template.ts";
import { officialCalendarPresentationSchema } from "../calendar/model.ts";

// A null plan clears the workspace, so checking a version inside the plan
// alone cannot protect a user who still has an older tab open.
export function requireCurrentPlanWriter(headers: Headers) {
  if (headers.get("X-Waho-Planning-Format") !== String(PLAN_SCHEMA_VERSION))
    throw new UserDataError("planning_upgrade_required", 409);
}

type Query = Pick<PoolClient, "query">;
export async function readPlanningBackup(
  accountId: string,
  db: Query = getDatabasePool(),
) {
  const row = (
    await db.query(
      "SELECT version,plan,updated_at FROM " +
        table("planning_backup") +
        " WHERE account_id=$1",
      [accountId],
    )
  ).rows[0];
  return {
    accountId,
    version: Number(row?.version ?? 0),
    plan: row?.plan ? planSchema.parse(row.plan) : null,
    updatedAt: row?.updated_at ?? null,
  };
}

/** Row lock serializes competing devices. Retrying the same payload is idempotent. */
export async function writePlanningBackup(
  accountId: string,
  base: number,
  input: unknown | null,
  connection?: PoolClient,
  audit: PublicationRecorder = requireRecorder,
) {
  await checkBudget("planning-backup", accountId, 60, 30);
  const plan = input === null ? null : planUploadSchema.parse(input);
  const db = connection ?? (await getDatabasePool().connect());
  try {
    if (!connection) await db.query("BEGIN");
    await db.query(
      "INSERT INTO " +
        table("planning_backup") +
        "(account_id) VALUES($1) ON CONFLICT DO NOTHING",
      [accountId],
    );
    const locked = await db.query(
      "SELECT version, plan #> '{schedule,officialCalendarPresentation}' AS presentation FROM " +
        table("planning_backup") +
        " WHERE account_id=$1 FOR UPDATE",
      [accountId],
    );
    const current = locked.rows[0];
    // Preserve presentation settings when importing older calendars.
    if (
      plan &&
      !plan.schedule.officialCalendarPresentation &&
      current.presentation
    )
      plan.schedule.officialCalendarPresentation =
        officialCalendarPresentationSchema.parse(current.presentation);
    const values = [accountId, plan === null ? null : JSON.stringify(plan)];
    if (Number(current.version) !== base) {
      const retry = await db.query(
        "SELECT plan IS NOT DISTINCT FROM $2::jsonb AS same FROM " +
          table("planning_backup") +
          " WHERE account_id=$1",
        values,
      );
      if (!retry.rows[0].same)
        throw new UserDataError("planning_conflict", 409);
    }
    // Keep independently addressable calendars in the same transaction as the backup.
    const calendars = plan?.schedule.calendars ?? [];
    // A repeated source ID makes the projection ambiguous. The public renderer
    // resolves the first occurrence and a sequence of upserts would keep the last.
    if (new Set(calendars.map((c) => c.id)).size !== calendars.length)
      throw new UserDataError("invalid");
    await auditCalendarUpdates(
      db,
      accountId,
      current.presentation,
      calendars,
      plan?.schedule.officialCalendarPresentation,
      audit,
      plan,
    );
    if (Number(current.version) === base) {
      await db.query(
        "UPDATE " +
          table("planning_backup") +
          " SET plan=$2::jsonb,version=version+1,updated_at=now() WHERE account_id=$1 AND plan IS DISTINCT FROM $2::jsonb",
        values,
      );
    }
    await db.query(
      "DELETE FROM " +
        table("calendar") +
        " WHERE owner_id=$1 AND NOT(id=ANY($2::text[]))",
      [accountId, calendars.map((calendar) => calendar.id)],
    );
    for (const calendar of calendars)
      await db.query(
        "INSERT INTO " +
          table("calendar") +
          "(owner_id,id,data) VALUES($1,$2,$3::jsonb) ON CONFLICT(owner_id,id) DO UPDATE SET data=excluded.data,updated_at=now() WHERE " +
          table("calendar") +
          ".data IS DISTINCT FROM excluded.data",
        [accountId, calendar.id, JSON.stringify(calendar)],
      );
    const result = await readPlanningBackup(accountId, db);
    if (!connection) await db.query("COMMIT");
    return result;
  } catch (error) {
    if (!connection) await db.query("ROLLBACK");
    throw error;
  } finally {
    if (!connection) db.release();
  }
}

export async function saveRequirementTemplates(
  accountId: string,
  input: unknown,
  audit: PublicationRecorder = requireRecorder,
) {
  await checkBudget("planning-template", accountId, 3600, 20);
  const templates = genericRequirementTemplates(input);
  const db = await getDatabasePool().connect();
  let stored = 0;
  try {
    await db.query("BEGIN");
    for (const template of templates) {
      const encoded = JSON.stringify(template);
      const digest = createHash("sha256").update(encoded).digest("hex");
      const result = await db.query(
        "INSERT INTO " +
          table("requirement_template") +
          "(digest,program_code,applied_version,catalog_term,tree) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT DO NOTHING",
        [
          digest,
          template.programCode,
          template.appliedVersion,
          template.catalogTerm,
          encoded,
        ],
      );
      stored += result.rowCount ?? 0;
      if (result.rowCount) await audit(db, "template.submit", digest);
    }
    await db.query("COMMIT");
    return { submitted: templates.length, stored };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
