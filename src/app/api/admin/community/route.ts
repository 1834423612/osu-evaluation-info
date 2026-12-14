import { auditedWrite, publicationRecorder } from "@/lib/user-data/publication";
import { authorizeAdminRequest, assertAdminOrigin } from "@/lib/auth/admin";
import { moderationInput, queueInput } from "@/lib/community/model";
import { moderationQueue, moderate } from "@/lib/community/store";
import { queryDatabase } from "@/lib/db";
import {
  readJson,
  userJson,
  userRoute,
  UserDataError,
} from "@/lib/user-data/http";
import { checkBudget } from "@/lib/user-data/rate-limit";

export const runtime = "nodejs";
export async function GET(request: Request) {
  return userRoute(async () => {
    const access = await authorizeAdminRequest(request);
    await checkBudget("community-admin", access.actor, 60, 120);
    const { id, cursor } = queueInput.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    return userJson(
      await moderationQueue(queryDatabase, id ?? null, cursor ?? null),
    );
  });
}
export async function POST(request: Request) {
  return userRoute(async () => {
    const access = await authorizeAdminRequest(request);
    assertAdminOrigin(request, access);
    if (
      request.headers
        .get("content-type")
        ?.split(";")[0]
        .trim()
        .toLowerCase() !== "application/json"
    )
      throw new UserDataError("content_type", 415);
    await checkBudget("community-moderation", access.actor, 60, 60);
    const input = await readJson(request, moderationInput, 4096);
    await auditedWrite(
      publicationRecorder(request.headers, {
        accountId: access.userId,
        id: access.actor,
      }),
      input.hidden ? "community.hide" : "community.unhide",
      input.id,
      (db) => moderate((sql, args) => db.query(sql, args), access.actor, input),
    );
    return userJson({ ok: true });
  });
}
