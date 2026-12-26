import { getDatabasePool } from "@/lib/db";
import { readJson, UserDataError } from "@/lib/user-data/http";
import { historyQuery } from "@/lib/history/query";
import { readOfferingHistory } from "@/lib/history/reader";

export const runtime = "nodejs";
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};
export async function POST(request: Request) {
  try {
    const query = await readJson(request, historyQuery, 48 * 1024);
    const response = await readOfferingHistory(
      getDatabasePool(),
      query,
      request.signal,
    );
    return Response.json(response, { headers });
  } catch (e) {
    const status =
      e instanceof UserDataError
        ? e.status
        : request.signal.aborted
          ? 499
          : 503;
    return Response.json(
      { error: status === 503 ? "history_unavailable" : "invalid_request" },
      { headers, status },
    );
  }
}
