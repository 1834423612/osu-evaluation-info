import { planningDatabase } from "@/lib/planning/catalog-database";
import { readSubstitutions } from "@/lib/lists/substitution-database";
import { substitutionQuery } from "@/lib/lists/substitution-schema";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams);
  const parsed = substitutionQuery.safeParse(params);
  if (
    url.search.length > 320 ||
    url.searchParams.size !== Object.keys(params).length ||
    !parsed.success
  )
    return Response.json(
      { error: "Invalid substitution request" },
      { status: 400, headers },
    );
  try {
    const result = await readSubstitutions(planningDatabase(), parsed.data);
    if (!result)
      return Response.json(
        { error: "Unknown pathway, variant or course" },
        { status: 404, headers },
      );
    return Response.json(result, { headers });
  } catch {
    return Response.json(
      { error: "Substitutions unavailable" },
      { status: 503, headers },
    );
  }
}
