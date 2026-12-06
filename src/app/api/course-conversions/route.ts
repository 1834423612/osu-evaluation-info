import {
  GuideQueryError,
  parseGuideQuery,
} from "../../../lib/course-conversions/search.ts";
import { queryCourseConversions } from "../../../lib/course-conversions/guide.server.ts";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try {
    const query = parseGuideQuery(new URL(request.url).searchParams);
    return Response.json(await queryCourseConversions(query), {
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
    });
  } catch (error) {
    const invalid = error instanceof GuideQueryError;
    return Response.json(
      {
        error: invalid ? error.message : "Course conversion guide unavailable.",
      },
      { status: invalid ? 400 : 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
