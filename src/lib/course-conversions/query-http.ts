import { createHash } from "node:crypto";
import {
  GuideQueryError,
  parseGuideQuery,
  type GuideCourse,
} from "./search.ts";
import { queryCourseConversions } from "./guide.server.ts";

type Result = Awaited<ReturnType<typeof queryCourseConversions>>;
function publishedQuery(url: URL, result: Result) {
  // Only finite, printed names/numbers in a few ordinary forms can become CDN keys.
  // URLSearchParams also exposes percent-encoding variations of the same decoded value.
  if (
    url.search.slice(1).replace(/%20/g, "+") !== url.searchParams.toString() ||
    url.searchParams.get("q") !== result.query ||
    ![4, 20, 100].includes(result.pageSize) ||
    result.page > 20
  )
    return false;
  const q = result.query;
  const matches = (value: string) =>
    q === value || q === value.toLowerCase() || q === value.toUpperCase();
  const printed = (c: GuideCourse) =>
    matches(c.subject + " " + c.number) ||
    matches(c.subject + c.number) ||
    matches(c.title);
  return result.items.some((item) => {
    const c =
      item.matchedSide === "quarter"
        ? item.quarter
        : item.matchedSide === "semester"
          ? item.semester
          : item.noteReference;
    return (
      c && (printed(c) || (item.match === "subject" && matches(c.subject)))
    );
  });
}
const sharedCache = "public, max-age=300, s-maxage=86400";
function matchesTag(request: Request, tag: string) {
  const condition = request.headers.get("if-none-match") ?? "";
  return condition
    .split(",")
    .some(
      (raw) =>
        raw.trim() === "*" || raw.trim().replace(/^W\//, "") === tag.slice(2),
    );
}
export function createGuideHttpHandler(
  lookup: typeof queryCourseConversions = queryCourseConversions,
) {
  // Validators are scoped to this deployed edition. Keep only small tags for known public
  // URLs, so a repeat HEAD/304 does not rerun the search or serialize its evidence.
  const validators = new Map<string, string>();
  return async (request: Request) => {
    try {
      const url = new URL(request.url);
      if (url.search.length > 2000)
        throw new GuideQueryError("Query string exceeds the supported length.");
      const input = parseGuideQuery(url.searchParams);
      const headers = new Headers({
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      const known = validators.get(url.search);
      if (known && (request.method === "HEAD" || matchesTag(request, known))) {
        validators.delete(url.search);
        validators.set(url.search, known);
        headers.set("ETag", known);
        headers.set("Cache-Control", sharedCache);
        return new Response(null, {
          status: matchesTag(request, known) ? 304 : 200,
          headers,
        });
      }
      const result = await lookup(input);
      const body = JSON.stringify(result);
      if (result.items.length) {
        const shared = publishedQuery(url, result);
        headers.set(
          "Cache-Control",
          shared ? sharedCache : "private, max-age=60",
        );
        const tag =
          'W/"' + createHash("sha256").update(body).digest("base64url") + '"';
        headers.set("ETag", tag);
        if (shared) {
          validators.delete(url.search);
          if (validators.size >= 128)
            validators.delete(validators.keys().next().value!);
          validators.set(url.search, tag);
        }
        if (matchesTag(request, tag))
          return new Response(null, { status: 304, headers });
      }
      return new Response(request.method === "HEAD" ? null : body, { headers });
    } catch (error) {
      const invalid = error instanceof GuideQueryError;
      const message = invalid
        ? error.message
        : "Course conversion guide unavailable.";
      return new Response(
        request.method === "HEAD" ? null : JSON.stringify({ error: message }),
        {
          status: invalid ? 400 : 503,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          },
        },
      );
    }
  };
}
export const guideHttpResponse = createGuideHttpHandler();
