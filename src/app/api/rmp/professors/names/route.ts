import { getDatabasePool } from "@/lib/db";
import { parseRmpLibraryInput, rmpNameTokens } from "@/lib/rmp/library-input";
import { LIBRARY_NAME_SEARCH_SQL } from "@/lib/rmp/library-queries";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const { query, campus } = parseRmpLibraryInput(
      new URL(request.url).searchParams,
    );
    const tokens = rmpNameTokens(query);
    const profiles = tokens.length
      ? (
          await getDatabasePool().query(LIBRARY_NAME_SEARCH_SQL, [
            campus,
            tokens,
          ])
        ).rows
      : [];
    return Response.json(
      { profiles },
      {
        headers: {
          "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
        },
      },
    );
  } catch (error) {
    const invalid = error instanceof RangeError;
    return Response.json(
      { error: invalid ? error.message : "Faculty profiles unavailable." },
      {
        status: invalid ? 400 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
