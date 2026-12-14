import { publicationFetch } from "../../lib/user-data/publication-fetch.ts";
import { browserUuid } from "@/lib/uuid";
import type { Mutation, Topic, Discussion, Votes } from "@/lib/community/model";
import { text, type Locale } from "@/lib/i18n";

let transientDevice: string | undefined;
export function voteDevice() {
  const key = "waho:vote-device:v1";
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      typeof saved?.id === "string" &&
      /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/.test(saved.id) &&
      Number(saved.expires) > Date.now()
    )
      return saved.id as string;
    const id = browserUuid();
    localStorage.setItem(
      key,
      JSON.stringify({ id, expires: Date.now() + 90 * 86400000 }),
    );
    return id;
  } catch {
    return (transientDevice ??= browserUuid());
  }
}

async function result<T>(response: Response): Promise<T> {
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? "unavailable");
  return data;
}
export async function readDiscussion(
  target: Topic,
  details: boolean,
  cursor: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ kind: target.kind, id: target.id });
  if (details) params.set("details", "1");
  if (cursor) params.set("cursor", cursor);
  return result<Discussion>(
    await fetch("/api/community?" + params, {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    }),
  );
}
export async function changeDiscussion(
  input: Mutation,
  ownerId: string | null,
) {
  if (input.action !== "vote" && !ownerId) throw Error("account_changed");
  return result<{ votes?: Votes }>(
    await publicationFetch("/api/community", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(ownerId ? { "X-Waho-Account": ownerId } : {}),
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(15000),
    }),
  );
}
export function communityError(locale: Locale, error: string) {
  switch (error) {
    case "rate_limited":
      return text(
        locale,
        "Too many actions. Try again in a minute.",
        "操作过于频繁，请稍后再试。",
      );
    case "device_vote":
      return text(
        locale,
        "This browser has already voted. Use the original account or browser session to change it.",
        "此浏览器已有投票，请用原账号或原浏览器会话修改。",
      );
    case "not_found":
      return text(
        locale,
        "This discussion or comment is no longer available.",
        "此讨论或评论已不可用。",
      );
    case "invalid_term":
      return text(
        locale,
        "That term is no longer available for this discussion. Choose another term or All terms.",
        "这个学期已不可用，请选择其他学期或不限学期。",
      );
    case "invalid":
      return text(
        locale,
        "Use plain text without HTML or control characters.",
        "请输入纯文本，请勿使用 HTML 或控制字符。",
      );
    case "account_changed":
      return text(
        locale,
        "The signed-in account changed. Reopen this discussion before posting.",
        "登录账号已变更，请重新打开讨论后再发布。",
      );
    case "unauthorized":
    case "institution_required":
      return text(
        locale,
        "Sign in and verify your university email to post.",
        "请登录并验证学校邮箱后再发布。",
      );
    default:
      return text(
        locale,
        "Could not reach the discussion. Try again.",
        "暂时无法载入讨论，请重试。",
      );
  }
}
