import { z } from "zod";
import { recordMachinePublication } from "@/lib/user-data/publication";
import { getDatabasePool } from "@/lib/db";
import { publishBindings } from "@/lib/rmp/assistance-access";
import { accessPublishInput } from "@/lib/rmp/assistance-access-input";
import {
  accessRoute,
  accessBearer,
  type AccessContext,
} from "@/lib/rmp/assistance-access-http";
import { readJson, userJson, UserDataError } from "@/lib/user-data/http";
import { checkBudget } from "@/lib/user-data/rate-limit";
export const runtime = "nodejs";
export async function POST(request: Request, context: AccessContext) {
  return accessRoute(async () => {
    const token = accessBearer(request),
      { id } = await context.params;
    z.uuid().parse(id);
    if (
      !request.headers
        .get("content-type")
        ?.toLowerCase()
        .startsWith("application/json")
    )
      throw new UserDataError("content_type", 415);
    const input = await readJson(request, accessPublishInput, 2_000_000);
    const client = await getDatabasePool().connect();
    try {
      return userJson(
        await publishBindings(client, id, token, input, {
          onAuthorized: (creator) =>
            recordMachinePublication(
              client,
              request.headers,
              "rmp.machine-publish",
              id,
              creator,
            ),
          consume:
            process.env.NODE_ENV === "production"
              ? (query) =>
                  checkBudget("rmp-access-publish", id, 60, 30, {
                    query: (sql, values) => query(sql, [...values]),
                  })
              : undefined,
        }),
      );
    } finally {
      client.release();
    }
  });
}
