import { z } from "zod";
import { authorizeAdminRequest, assertAdminOrigin } from "@/lib/auth/admin";
import { getDatabasePool } from "@/lib/db";
import {
  issueAccess,
  listAccess,
  revokeAccess,
} from "@/lib/rmp/assistance-access";
import { accessManagementInput } from "@/lib/rmp/assistance-access-input";
import { accessRoute } from "@/lib/rmp/assistance-access-http";
import { readJson, userJson } from "@/lib/user-data/http";
import { checkBudget } from "@/lib/user-data/rate-limit";
export const runtime = "nodejs";
export async function GET(request: Request) {
  return accessRoute(async () => {
    await authorizeAdminRequest(request);
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(new URL(request.url).searchParams.get("page") ?? 1);
    const pool = getDatabasePool();
    return userJson(
      await listAccess((sql, values) => pool.query(sql, values), page),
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
    const pool = getDatabasePool(),
      query = (sql: string, values?: unknown[]) => pool.query(sql, values);
    if (input.action === "revoke") {
      await revokeAccess(query, input.id, admin.actor);
      return userJson({ revoked: true });
    }
    const { action, ...settings } = input;
    void action;
    return userJson(
      await issueAccess(query, settings, {
        actor: admin.actor,
        userId: admin.userId ?? null,
      }),
      201,
    );
  });
}
