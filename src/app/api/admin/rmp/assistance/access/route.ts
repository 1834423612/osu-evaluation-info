import { z } from "zod";
import { authorizeAdminRequest, assertAdminOrigin } from "@/lib/auth/admin";
import { getDatabasePool } from "@/lib/db";
import { auditedWrite, publicationRecorder } from "@/lib/user-data/publication";
import {
  issueAccess,
  listAccess,
  revokeAccess,
  accessDetails,
  revealAccess,
  rotateLegacyAccess,
  deleteExpiredAccess,
} from "@/lib/rmp/assistance-access-management";
import { accessManagementInput } from "@/lib/rmp/assistance-access-input";
import { accessRoute } from "@/lib/rmp/assistance-access-http";
import { readJson, userJson } from "@/lib/user-data/http";
import { checkBudget } from "@/lib/user-data/rate-limit";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return accessRoute(async () => {
    const admin = await authorizeAdminRequest(request);
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(new URL(request.url).searchParams.get("page") ?? 1);
    const pool = getDatabasePool();
    return userJson(
      await listAccess((sql, values) => pool.query(sql, values), page, admin),
    );
  });
}
export async function POST(request: Request) {
  return accessRoute(async () => {
    const admin = await authorizeAdminRequest(request);
    assertAdminOrigin(request, admin);
    if (!admin.development)
      await checkBudget("rmp-access-issue", admin.actor, 60, 30);
    const input = await readJson(request, accessManagementInput);
    const audit = publicationRecorder(request.headers, {
      accountId: admin.userId,
      id: admin.actor,
    });
    const pool = getDatabasePool(),
      query = (sql: string, values?: unknown[]) => pool.query(sql, values);
    switch (input.action) {
      case "details":
        return userJson(await accessDetails(query, input.id, admin));
      case "reveal":
        return userJson(
          await auditedWrite(audit, "rmp.reveal", input.id, (db) =>
            revealAccess(
              (sql, values) => db.query(sql, values),
              input.id,
              admin,
            ),
          ),
        );
      case "rotate":
        return userJson(
          await auditedWrite(audit, "rmp.rotate", input.id, (db) =>
            rotateLegacyAccess(
              (sql, values) => db.query(sql, values),
              input.id,
              admin,
              input.confirmed,
            ),
          ),
        );
      case "delete":
        return userJson(
          await auditedWrite(audit, "rmp.delete", input.id, (db) =>
            deleteExpiredAccess(
              (sql, values) => db.query(sql, values),
              input.id,
              admin.actor,
            ),
          ),
        );
      case "revoke":
        await auditedWrite(audit, "rmp.revoke", input.id, (db) =>
          revokeAccess(
            (sql, values) => db.query(sql, values),
            input.id,
            admin.actor,
          ),
        );
        return userJson({ revoked: true });
      case "issue": {
        const { action, ...settings } = input;
        void action;
        return userJson(
          await auditedWrite(
            audit,
            "rmp.issue",
            (result: Awaited<ReturnType<typeof issueAccess>>) => result.id,
            (db) =>
              issueAccess(
                (sql, values) => db.query(sql, values),
                settings,
                admin,
              ),
          ),
          201,
        );
      }
    }
  });
}
