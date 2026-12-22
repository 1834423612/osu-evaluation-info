import { publishedPathways } from "@/lib/lists/pathways";
import { courseCode, majorCode } from "@/lib/lists/pathway-payload";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = url.searchParams;
  const meta = query.get("meta") === "1";
  const major = query.get("major");
  const course = query.get("course")?.trim().toUpperCase();
  const batch = query
    .get("courses")
    ?.split(",")
    .map((c) => c.trim().toUpperCase());
  if (
    url.search.length > 3501 ||
    query.size > 1 ||
    (query.size && !meta && major === null && course === undefined && !batch) ||
    (batch &&
      (batch.length > 100 ||
        batch.some((c) => !courseCode.safeParse(c).success))) ||
    (major !== null && !majorCode.safeParse(major).success) ||
    (course !== undefined && !courseCode.safeParse(course).success)
  )
    return Response.json(
      { error: "Invalid pathway search" },
      { status: 400, headers },
    );
  try {
    const reader = publishedPathways();
    if (meta) return Response.json(await reader.courses([]), { headers });
    if (major !== null) {
      const result = await reader.major(major);
      if (!result.program)
        return Response.json(
          { error: "Unknown major" },
          { status: 404, headers },
        );
      return Response.json(result, { headers });
    }
    if (batch)
      return Response.json(await reader.courses([...new Set(batch)]), {
        headers,
      });
    return Response.json(
      course ? await reader.course(course) : await reader.index(),
      { headers },
    );
  } catch {
    return Response.json(
      { error: "Pathways unavailable" },
      { status: 503, headers },
    );
  }
}
