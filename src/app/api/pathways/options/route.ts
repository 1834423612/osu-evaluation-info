import { planningDatabase } from "@/lib/planning/catalog-database";
import {
  readBundleCatalog,
  readSubstitutions,
} from "@/lib/lists/substitution-database";
import { substitutionQuery } from "@/lib/lists/substitution-schema";
export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = Object.fromEntries(url.searchParams);
  const catalog =
    url.searchParams.size === 1 && /^[a-f0-9]{64}$/.test(params.catalog ?? "");
  const parsed = substitutionQuery.safeParse(params);
  if (
    url.search.length > 320 ||
    url.searchParams.size !== Object.keys(params).length ||
    (!catalog && !parsed.success)
  )
    return Response.json(
      { error: "Invalid substitution request" },
      { status: 400, headers },
    );
  try {
    const result = parsed.success
      ? await readSubstitutions(planningDatabase(), parsed.data)
      : await readBundleCatalog(planningDatabase(), params.catalog);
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
