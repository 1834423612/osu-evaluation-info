import { z } from "zod";
import { getDatabasePool } from "@/lib/db";
import { userJson, userRoute, UserDataError } from "@/lib/user-data/http";
import {
  authorizeAssistanceToken,
  AssistanceError,
} from "@/lib/rmp/assistance-store";
import { assistanceKey } from "@/lib/rmp/assistance-types";
import { currentRmpAdminRows } from "@/lib/rmp/admin-batch";
import { rmpRecordFingerprint } from "@/lib/rmp/admin-fingerprint";
import {
  parseAssistanceSourceInput,
  readAssistanceSourcePage,
} from "@/lib/rmp/assistance-sources";

// Only subsets of existing public RMP/catalog responses. No private mappings,
// emails, accounts, sessions, audits or raw payloads. The existing scoped bearer
// remains hashed, expiring and revocable, and cannot apply bindings.
export const runtime = "nodejs";
type Context = { params: Promise<{ jobId: string }> };
export async function GET(request: Request, context: Context) {
  return userRoute(async () => {
    const { jobId } = await context.params;
    z.uuid().parse(jobId);
    const bearer = /^Bearer (waho-rmp-ai_[A-Za-z0-9_-]{43})$/.exec(
      request.headers.get("authorization") ?? "",
    )?.[1];
    if (!bearer) throw new UserDataError("token", 403);
    const input = parseAssistanceSourceInput(new URL(request.url).searchParams);
    const client = await getDatabasePool().connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      await client.query("SET LOCAL statement_timeout='6s'");
      const query = (sql: string, values?: unknown[]) =>
        client.query(sql, values);
      const job = await authorizeAssistanceToken(query, jobId, bearer);
      const group = job.groups.find(
        (item) => assistanceKey(item) === assistanceKey(input),
      );
      if (!group) throw new AssistanceError("scope");
      // Private context is checked internally; it is never serialized.
      const [current] = await currentRmpAdminRows(query, [input]);
      if (!current || rmpRecordFingerprint(current) !== group.recordFingerprint)
        throw new AssistanceError("stale");
      const page = await readAssistanceSourcePage(query, input, group);
      await client.query("COMMIT");
      return userJson({
        ...page,
        jobId,
        snapshotFingerprint: job.snapshotFingerprint,
        recordFingerprint: group.recordFingerprint,
      });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      if (error instanceof AssistanceError)
        throw new UserDataError(
          error.code,
          ["scope", "stale"].includes(error.code) ? 409 : 403,
        );
      throw error;
    } finally {
      client.release();
    }
  });
}
