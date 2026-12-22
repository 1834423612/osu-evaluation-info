import { publicationFetch } from "../../lib/user-data/publication-fetch.ts";
import { useEffect, useState } from "react";
import { authenticatedAccount } from "@/lib/saved/scope";
import { text, type Locale } from "@/lib/i18n";
import type {
  ListContent,
  ListSummary,
  MergePreview,
  ListMutation,
} from "@/lib/lists/model";

export type ListFields = {
  content: ListContent;
  visibility: ListSummary["visibility"];
  author: string;
};
const channelName = "waho:lists:changed";
type Preview = Extract<ListMutation, { action: "preview" }>;

async function request<T>(url: string, init: RequestInit): Promise<T> {
  const response = await publicationFetch(url, { ...init, cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error ?? "unavailable");
  return body;
}
// Never infer consent from a profile display name or a failed request.
export async function defaultByline(nickname: string) {
  if (!nickname) return "";
  try {
    const { profile } = await request<{ profile: { show_nickname: boolean } }>(
      "/api/account/institution",
      { signal: AbortSignal.timeout(5000) },
    );
    return profile?.show_nickname === true ? nickname : "";
  } catch {
    return "";
  }
}
export function postList(action: Preview): Promise<MergePreview>;
export function postList(action: ListMutation): Promise<{ id: string }>;
export async function postList(action: ListMutation | Preview) {
  const account = authenticatedAccount();
  if (!account) throw Error("unauthorized");
  const submission =
    action.action === "fork"
      ? { ...action, author: await defaultByline(action.author ?? "") }
      : action;
  if (account !== authenticatedAccount()) throw Error("unauthorized");
  const result = await request<MergePreview | { id: string }>("/api/lists", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Waho-Account": account },
    body: JSON.stringify(submission),
    signal: AbortSignal.timeout(30000),
  });
  if (account !== authenticatedAccount()) throw Error("unauthorized");
  if (action.action !== "preview" && typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel(channelName);
      // Send only an invalidation. Other tabs use their own authenticated reads.
      channel.postMessage("refresh");
      channel.close();
    } catch {
      /* Browsers that block cross-tab events use the visibility/poll fallback. */
    }
  }
  return result;
}

export function failure(error: unknown) {
  return error instanceof Error ? error.message : "unavailable";
}

export function explain(code: string, locale: Locale) {
  switch (code) {
    case "unauthorized":
      return text(
        locale,
        "Sign in with a verified account.",
        "请先登录已验证的账号。",
      );
    case "institution_required":
      return text(
        locale,
        "Verify a school email before publishing.",
        "发布前请先验证学校邮箱。",
      );
    case "not_found":
      return text(
        locale,
        "This list is unavailable or private.",
        "课单暂不可见或已设为私有。",
      );
    case "no_changes":
      return text(locale, "No new changes to apply.", "暂无可应用的改动。");
    case "conflict":
      return text(
        locale,
        "This list changed. Check the latest version before saving.",
        "课单有新版本，请先查看最新内容。",
      );
    case "term_required":
      return text(
        locale,
        "Choose a semester or select Any term.",
        "请选择学期或切换至不限学期推荐。",
      );
    case "invalid":
      return text(
        locale,
        "Check the title, cover and course details.",
        "请检查标题、封面和课程信息。",
      );
    case "too_large":
      return text(
        locale,
        "This list is too large. Shorten the notes or split it up.",
        "课单过大，请缩短批注或拆分课单。",
      );
    case "budget":
    case "rate_limited":
    case "rate_limit":
      return text(
        locale,
        "Too many requests. Try again later.",
        "操作频繁，请稍后再试。",
      );
    default:
      return text(
        locale,
        "Could not reach course lists. Try again.",
        "暂时无法读取或保存课单，请重试。",
      );
  }
}

// Poll only while visible. An inactive editor never receives a background overwrite.
export function useListRead<T>(query: string, paused = false) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{
    query: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (paused) return;
    const controller = new AbortController();
    let tag: string | null = null;
    let busy = false,
      pending = false;
    async function refresh() {
      if (controller.signal.aborted) return;
      if (busy) {
        pending = true;
        return;
      }
      busy = true;
      try {
        const response = await fetch("/api/lists?" + query, {
          cache: "no-store",
          headers: tag ? { "If-None-Match": tag } : undefined,
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(20000),
          ]),
        });
        if (response.status === 304 && tag) return;
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error ?? "unavailable");
        if (!controller.signal.aborted && !pending) {
          tag = response.headers.get("etag");
          setState({ query, data });
        }
      } catch (e) {
        tag = null;
        const error = failure(e);
        if (!controller.signal.aborted) setState({ query, error });
      } finally {
        busy = false;
        if (pending) {
          pending = false;
          void refresh();
        }
      }
    }
    let invalidated = false;
    const invalidate = () => {
      if (document.hidden) invalidated = true;
      else {
        invalidated = false;
        void refresh();
      }
    };
    const onVisibility = () => {
      if (invalidated && !document.hidden) invalidate();
    };
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) invalidate();
    };
    const poll = () => {
      if (!busy && !document.hidden) void refresh();
    };
    void refresh();
    const timer = setInterval(poll, query.startsWith("id=") ? 10000 : 30000);
    let channel: BroadcastChannel | undefined;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel(channelName);
        channel.onmessage = (event) => {
          if (event.data === "refresh") invalidate();
        };
      } catch {
        /* Fall back to polling. */
      }
    }
    window.addEventListener("pageshow", onRestore);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller.abort();
      clearInterval(timer);
      channel?.close();
      window.removeEventListener("pageshow", onRestore);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [query, paused, revision]);
  return {
    data: state?.query === query ? state.data : undefined,
    error: state?.query === query ? state.error : undefined,
    refresh: () => setRevision((value) => value + 1),
  };
}
