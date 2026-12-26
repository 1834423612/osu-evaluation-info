import { HISTORY_DETAIL_PARAMS } from "../history/selection.ts";
import { COURSE_DETAIL_VIEW_PARAMS } from "./course-views.ts";

export function clearDetailParams(params: URLSearchParams) {
  for (const key of HISTORY_DETAIL_PARAMS) params.delete(key);
  for (const key of COURSE_DETAIL_VIEW_PARAMS) params.delete(key);
}

/** In-panel choices belong to the current route entry, not a new Back step. */
export function replaceDetailParams(next: URLSearchParams) {
  const query = next.toString();
  const { location, history } = window;
  if (query === new URLSearchParams(location.search).toString()) return;
  const state = { ...history.state };
  // Pass only caller state to Next's native history integration. Its own
  // markers would make replaceState bypass useSearchParams subscribers.
  delete state.__NA;
  delete state._N;
  delete state.__PRIVATE_NEXTJS_INTERNALS_TREE;
  history.replaceState(
    state,
    "",
    location.pathname + (query ? "?" + query : "") + location.hash,
  );
}
