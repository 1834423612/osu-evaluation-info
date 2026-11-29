import { translationRuntime } from "@/lib/translation/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public terminology contains no user text; modifications are restricted to operator tooling. */
export async function GET() {
  return Response.json(await translationRuntime.readGlossary(), {
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
