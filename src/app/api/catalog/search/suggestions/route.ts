import {
  CourseQueryError,
  isCourseQueryField,
  parseCourseQuery,
} from "@/lib/catalog/course-query";
import {
  CatalogInputError,
  parseCatalogSearch,
} from "@/lib/catalog/official-client";
import { UnsupportedSearchFilter } from "@/lib/search/filters";
import { SearchCapacityError } from "@/lib/search/result-cache";
import { publishedFieldSuggestions } from "@/lib/search/service";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const field = params.get("field") ?? "",
      prefix = (params.get("prefix") ?? "").trim();
    if (!isCourseQueryField(field) || prefix.length > 160)
      throw new CatalogInputError("Invalid suggestion field or prefix.");
    const input = parseCatalogSearch(params);
    parseCourseQuery(input.q ?? "");
    const suggestions =
      prefix.length < 2
        ? []
        : await publishedFieldSuggestions(input, field, prefix);
    return Response.json(
      { suggestions },
      { headers: { "Cache-Control": "public, max-age=30, s-maxage=30" } },
    );
  } catch (error) {
    const status =
      error instanceof CourseQueryError || error instanceof CatalogInputError
        ? 400
        : error instanceof UnsupportedSearchFilter
          ? 422
          : error instanceof SearchCapacityError
            ? 429
            : 503;
    return Response.json(
      {
        error:
          status === 400
            ? (error as Error).message
            : "Field suggestions unavailable.",
      },
      {
        status,
        headers: {
          "Cache-Control": "no-store",
          ...(status === 429 ? { "Retry-After": "1" } : {}),
        },
      },
    );
  }
}
