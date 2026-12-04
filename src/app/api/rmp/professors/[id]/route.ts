import { parseReviewOffset } from "@/lib/rmp/pagination";
import {
  getRmpProfileDetail,
  getRmpReviewPreview,
} from "@/lib/rmp/library-repository";
export const runtime = "nodejs";
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const params = new URL(request.url).searchParams;
    const course = params.get("course");
    const offset = parseReviewOffset(params.get("offset") ?? "0");
    const result =
      params.get("preview") === "1"
        ? await getRmpReviewPreview(id, course)
        : await getRmpProfileDetail(id, course, offset);
    return result
      ? Response.json(result, {
          headers: {
            "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
          },
        })
      : Response.json({ error: "RMP profile not found." }, { status: 404 });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof RangeError
            ? error.message
            : "RMP reviews unavailable.",
      },
      {
        status: error instanceof RangeError ? 400 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
