import { z } from "zod";
import { getDatabasePool } from "../db.ts";
import { userJson, userRoute, UserDataError } from "../user-data/http.ts";
import { checkBudget } from "../user-data/rate-limit.ts";
import { AssistanceError } from "./assistance-store.ts";
import { RmpBatchError } from "./admin-batch.ts";
import { authorizeAccess, bindingTokenPattern } from "./assistance-access.ts";
import type { AdminQuery } from "./admin-store.ts";
export type AccessContext = { params: Promise<{ id: string }> };

export function accessBearer(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  if (
    !header.startsWith("Bearer ") ||
    !bindingTokenPattern.test(header.slice(7))
  )
    throw new UserDataError("token", 403);
  return header.slice(7);
}
export function accessRoute(action: () => Promise<Response>) {
  return userRoute(async () => {
    try {
      return await action();
    } catch (error) {
      if (error instanceof RmpBatchError)
        return userJson(
          { error: error.code, issues: error.issues },
          error.code === "batch_conflict" ? 409 : 400,
        );
      if (error instanceof AssistanceError) {
        const status =
          error.code === "stale"
            ? 409
            : error.code === "missing"
              ? 404
              : error.code === "cursor"
                ? 400
                : 403;
        throw new UserDataError(error.code, status);
      }
      throw error;
    }
  });
}

export function readWithAccess(
  request: Request,
  context: AccessContext,
  read: (
    query: AdminQuery,
    access: Awaited<ReturnType<typeof authorizeAccess>>,
  ) => Promise<unknown>,
) {
  return accessRoute(async () => {
    const token = accessBearer(request);
    const { id } = await context.params;
    z.uuid().parse(id);
    const pool = getDatabasePool();
    const grant = await authorizeAccess(
      (sql, values) => pool.query(sql, values),
      id,
      token,
    );
    if (process.env.NODE_ENV === "production")
      await checkBudget("rmp-access-read", id, 60, 180);
    const client = await pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      await client.query("SET LOCAL statement_timeout='12s'");
      const query: AdminQuery = (sql, values) => client.query(sql, values);
      const result = await read(query, grant);
      await client.query("COMMIT");
      return userJson(result);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  });
}
