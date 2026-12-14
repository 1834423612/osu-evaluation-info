import { publicationRecorder } from "@/lib/user-data/publication";
import { z } from "zod";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { accountSession } from "@/lib/auth/server";
import { requireInstitutionalIdentity } from "@/lib/auth/institution";
import { getDatabasePool } from "@/lib/db";
import { checkBudget } from "@/lib/user-data/rate-limit";
import {
  sameOrigin,
  readJson,
  userJson,
  userRoute,
  UserDataError,
} from "@/lib/user-data/http";
import { listHistory } from "@/lib/lists/history";
import { browseSchema, mutationSchema, historySchema } from "@/lib/lists/model";
import { browseLists, mutateList, listOverview } from "@/lib/lists/store";

export const runtime = "nodejs";

async function transaction(
  write: boolean,
  action: (db: PoolClient) => Promise<unknown>,
) {
  const db = await getDatabasePool().connect();
  try {
    // Ensure content and related summaries on a read have one visibility snapshot.
    await db.query(
      write ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    const result = await action(db);
    await db.query("COMMIT");
    return result instanceof Response ? result : userJson(result);
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
export async function GET(request: Request) {
  return userRoute(async () => {
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const session = await accountSession(request.headers);
    const user = session?.user.emailVerified ? session.user.id : null;
    return transaction(false, async (db) => {
      if (params.history !== undefined)
        return listHistory(db, user, historySchema.parse(params));
      // Recheck access on every refresh. The version covers all content edits.
      // A private child can never invalidate another reader's validator.
      const detail =
        params.id !== undefined
          ? await listOverview(db, user, z.uuid().parse(params.id))
          : null;
      const data =
        detail?.overview ??
        (await browseLists(db, user, browseSchema.parse(params)));
      const tag =
        'W/"' +
        createHash("sha256").update(JSON.stringify(data)).digest("base64url") +
        '"';
      if (request.headers.get("if-none-match") === tag)
        return new Response(null, {
          status: 304,
          headers: { "Cache-Control": "no-store", ETag: tag },
        });
      const response = userJson(
        detail ? { ...data, content: await detail.content() } : data,
      );
      response.headers.set("ETag", tag);
      return response;
    });
  });
}
export async function POST(request: Request) {
  return userRoute(async () => {
    sameOrigin(request);
    const session = await accountSession(request.headers);
    if (!session?.user.emailVerified)
      throw new UserDataError("unauthorized", 401);
    const user = session.user;
    const expected = request.headers.get("X-Waho-Account");
    if (expected !== null && user.id !== expected)
      throw new UserDataError("unauthorized", 401);
    await checkBudget("course-list-write", user.id, 60, 60);
    const input = await readJson(request, mutationSchema, 1048576);
    const audit = publicationRecorder(request.headers, { accountId: user.id });
    if (input.action === "create" || input.action === "fork")
      await checkBudget("course-list-create", user.id, 86400, 50);
    return transaction(true, async (db) => {
      const result = await mutateList(db, user.id, input, () =>
        requireInstitutionalIdentity(user, db),
      );
      // Retry success has the same client response but no duplicate event.
      if ("id" in result && result.unchanged) return { id: result.id };
      if ("id" in result && input.action !== "preview") {
        const action =
          input.action === "follow" && !input.follow
            ? "unfollow"
            : input.action;
        const related =
          "sourceId" in input
            ? input.sourceId
            : input.action === "fork"
              ? input.id
              : null;
        await audit(db, `list.${action}`, result.id, related);
      }
      return result;
    });
  });
}
