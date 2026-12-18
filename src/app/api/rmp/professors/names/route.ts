import { queryDatabase } from "@/lib/db";
import { parseRmpLibraryInput } from "@/lib/rmp/library-input";
import { searchPublicNames } from "@/lib/rmp/library-search";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const profiles = await searchPublicNames(
      queryDatabase,
      parseRmpLibraryInput(new URL(request.url).searchParams),
    );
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
