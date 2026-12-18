import { parseCourseQuery } from "../catalog/course-query.ts";
import type { CatalogResponse } from "../catalog/types";

export function createIndexedCatalogSearch(
  fetcher: typeof fetch,
  live: (url: string, init?: RequestInit) => Promise<CatalogResponse>,
  direct?: (url: string, init?: RequestInit) => Promise<CatalogResponse | null>,
) {
  return async (
    input: string,
    init?: RequestInit,
  ): Promise<CatalogResponse> => {
    const url = new URL(input, "https://catalog.invalid"),
      cursor = url.searchParams.get("cursor");
    const advanced =
      parseCourseQuery(url.searchParams.get("q") ?? "").filters.length > 0;
    if (advanced) {
      if (cursor && !cursor.startsWith("s:")) throw new InvalidSearchPage();
      if (url.searchParams.get("searchMode") === "live")
        url.searchParams.delete("searchMode");
    }
    if (
      !url.searchParams.get("q")?.trim() ||
      url.searchParams.get("searchMode") === "live" ||
      (cursor && !cursor.startsWith("s:"))
    )
      return live(input, init);
    if (
      !advanced &&
      !cursor &&
      direct &&
      url.searchParams.get("searchMode") !== "index"
    ) {
      const fresh = await direct(input, init);
      if (fresh) return fresh;
    }
    let reason: "unavailable" | "filter" = "unavailable";
    try {
      const response = await fetcher(
        `/api/catalog/search?${url.searchParams}`,
        init,
      );
      if (response.status === 400) throw new InvalidSearchPage();
      if (response.status === 429) throw new SearchBusy();
      reason = response.status === 422 ? "filter" : "unavailable";
      if (response.ok) {
        const result = await response.json();
        if (
          result.debug ||
          (result.sourceMode === "index" &&
            Array.isArray(result.courses) &&
            result.searchInfo?.engine)
        )
          return result;
      }
    } catch (error) {
      if (
        init?.signal?.aborted ||
        error instanceof InvalidSearchPage ||
        error instanceof SearchBusy ||
        cursor
      )
        throw error;
    }
    if (init?.signal?.aborted) throw init.signal.reason;
    // A pinned generation cannot be replaced by live results mid-pagination.
    if (advanced)
      throw new Error(
        "Field filters need the indexed catalog, which is unavailable. Retry shortly.",
      );
    if (cursor) throw new Error("Search index unavailable for this page");
    const result = await live(input, init);
    return result.searchInfo
      ? {
          ...result,
          searchInfo: { ...result.searchInfo, fallbackReason: reason },
        }
      : result;
  };
}
class InvalidSearchPage extends Error {
  constructor() {
    super("Search page no longer matches this query. Start the search again.");
  }
}

class SearchBusy extends Error {
  constructor() {
    super("Search is busy. Try again shortly.");
  }
}
