"use client";
import { requestConfirmation } from "@/components/ui/confirmation";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePreferences } from "@/hooks/use-preferences";
import { cn } from "@/lib/utils";
import { IntentMark, intentLabel } from "./intent-mark";
import { CommentTranslation } from "./comment-translation";
import {
  MessageCircle,
  Trash2,
  Send,
  LockKeyhole,
  Pencil,
  ChevronDown,
} from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { StateNotice } from "@/components/ui/workspace-panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FeedbackButton } from "@/components/feedback/feedback";
import { localizedTermCode, text } from "@/lib/i18n";
import { authClient } from "@/lib/auth/client";
import { browserUuid } from "@/lib/uuid";
import {
  commentLimit,
  tags,
  type Discussion,
  type CommunityTarget,
  type Mutation,
  type Tag,
  type Votes,
} from "@/lib/community/model";
import { VoteControls, type OfficialVotes } from "./vote-controls";
import {
  readDiscussion,
  changeDiscussion,
  communityError,
  voteDevice,
} from "./client";

type Props = {
  target: CommunityTarget;
  official?: OfficialVotes;
  compact?: boolean;
};
export function Community(props: Props) {
  const { data: session, refetch } = authClient.useSession();
  const ownerId = session?.user.emailVerified ? session.user.id : null;
  // Remount on account changes so editor text, nonce, ownership flags and
  // in-flight replies cannot transfer to another account on the same device.
  return (
    <DiscussionPanel
      key={JSON.stringify([ownerId, props.target.kind, props.target.id])}
      ownerId={ownerId}
      refreshSession={refetch}
      {...props}
    />
  );
}

function DiscussionPanel({
  target,
  official,
  compact,
  ownerId,
  refreshSession,
}: Props & {
  ownerId: string | null;
  refreshSession: () => unknown;
}) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { kind, id, label } = target;
  const preview = !!official || !compact;
  const wrapper = useRef<HTMLDivElement>(null);
  const pending = useRef<AbortController | null>(null);
  const nonce = useRef<string | null>(null);
  const [data, setData] = useState<Discussion | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [body, setBody] = useState("");
  const [tag, setTag] = useState<Tag>("note");
  const [termCode, setTermCode] = useState("");
  const fixedTerm = kind === "section" ? id.split(":")[0] : undefined;
  const contextLabel = (code?: string) =>
    code ? localizedTermCode(code, locale) : t("All terms", "不限学期");
  const load = useCallback(
    async (details: boolean, cursor: string | null = null) => {
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      setLoading(true);
      setError("");
      try {
        const next = await readDiscussion(
          { kind, id },
          details,
          cursor,
          controller.signal,
        );
        if (!controller.signal.aborted)
          setData((current) =>
            cursor && current
              ? {
                  ...next,
                  terms: next.terms ?? current.terms,
                  items: [...current.items, ...next.items],
                }
              : next,
          );
      } catch (err) {
        if (!controller.signal.aborted) {
          if (!cursor) setData(null);
          if (details)
            setError(err instanceof Error ? err.message : "unavailable");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [kind, id],
  );

  useEffect(() => {
    const element = wrapper.current;
    let observer: IntersectionObserver | undefined;
    if (preview && element) {
      // Only a visible vote strip needs counts. Compact entries fetch on demand.
      const show = () => {
        if (!pending.current) void load(false);
      };
      if (typeof IntersectionObserver === "undefined") queueMicrotask(show);
      else {
        observer = new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              observer?.disconnect();
              show();
            }
          },
          { rootMargin: "80px" },
        );
        observer.observe(element);
      }
    }
    return () => {
      observer?.disconnect();
      pending.current?.abort();
      pending.current = null;
    };
  }, [preview, load]);

  useEffect(() => {
    // Only the open editor checks for cross-tab session changes on resume.
    if (!open) return;
    const refresh = () => {
      if (!document.hidden) void refreshSession();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [open, refreshSession]);

  const resetDraft = () => {
    setBody("");
    setTag("note");
    setTermCode("");
    nonce.current = null;
  };
  async function mutate(input: Mutation) {
    if (saving || loading) return;
    setSaving(true);
    setError("");
    try {
      const { votes } = await changeDiscussion(input, ownerId);
      if (input.action === "vote" && votes) {
        setData(
          (current) =>
            current &&
            (input.commentId
              ? {
                  ...current,
                  items: current.items.map((item) =>
                    item.id === input.commentId ? { ...item, votes } : item,
                  ),
                }
              : { ...current, votes }),
        );
      } else {
        if (input.action === "comment") resetDraft();
        await load(true);
      }
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message === "account_changed" || err.message === "unauthorized")
      ) {
        resetDraft();
        setData(null);
        void refreshSession();
      }
      setError(err instanceof Error ? err.message : "unavailable");
    } finally {
      setSaving(false);
    }
  }
  function vote(value: Votes["mine"], commentId: string | null = null) {
    void mutate({
      action: "vote",
      target: { kind, id },
      device: voteDevice(),
      value,
      commentId,
    });
  }
  const busy = saving || loading;
  const scores = (
    <VoteControls
      locale={locale}
      label={label}
      official={official}
      votes={data?.votes}
      busy={busy}
      submit={(value) => vote(value)}
    />
  );
  const title = t("Community discussion", "站内讨论");
  const issue = error && (
    <StateNotice tone="error">
      {communityError(locale, error)}{" "}
      <Button
        type="button"
        size="sm"
        variant="link"
        onClick={() => void load(open)}
        disabled={busy}
      >
        {t("Refresh", "刷新")}
      </Button>
    </StateNotice>
  );
  return (
    <div
      ref={wrapper}
      data-community={kind}
      className="filter-match-count max-w-full min-w-0 text-control"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground max-[520px]:gap-x-1">
        {preview && scores}
        <div className="inline-flex max-w-full flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            aria-haspopup="dialog"
            onClick={() => {
              setData(
                (current) =>
                  current && {
                    ...current,
                    items: [],
                    next: null,
                    access: undefined,
                  },
              );
              setOpen(true);
              void load(true);
            }}
            aria-label={title + " · " + label}
            className="gap-1.5 border border-amber-300 bg-amber-50 text-control font-semibold! text-amber-950 tabular-nums hover:bg-amber-100 hover:text-amber-950 has-[>svg]:px-2 max-sm:text-meta"
          >
            <MessageCircle className="text-amber-800" size={16} />
            {t("Discuss", "讨论")}
            {data && data.total > 0 ? <span>{data.total}</span> : null}
          </Button>
          <FeedbackButton target={target} inline />
        </div>
      </div>
      {!open && issue}
      <WorkspaceDialog
        open={open}
        className={cn(
          "w-[min(656px,calc(100vw_-_32px))] rounded-lg bg-[#fffefa] text-[#2b2925]",
          "[&_[data-slot=drawer-grip]]:bg-[#7ca89e] [&>[data-slot=drawer-handle]]:rounded-none! [&>[data-slot=drawer-handle]]:bg-[#e7f4f1]! [&>[data-slot=drawer-handle]]:opacity-100!",
          "[&>div:has(>h2)]:border-none [&>div:has(>h2)]:bg-[#e7f4f1] [&>div:has(>h2)]:py-5 [&>div:has(>h2)]:text-[#17473e] max-[600px]:[&>div:has(>h2)]:pt-0 max-[600px]:[&>div:has(>h2)]:pb-4",
          "[&>div:has(>h2)]:before:absolute [&>div:has(>h2)]:before:inset-y-0 [&>div:has(>h2)]:before:left-0 [&>div:has(>h2)]:before:w-1.5 [&>div:has(>h2)]:before:bg-[#218574]",
          "[&>div:has(>h2)>button]:top-1/2 [&>div:has(>h2)>button]:-translate-y-1/2 [&>div:has(>h2)>button]:focus-visible:outline-[#206d60] max-[600px]:[&>div:has(>h2)>button]:-mt-2 [&>div:has(>h2)>button:hover]:bg-[#cde9df] [&>div:has(>h2)>button:hover]:text-[#183b35]",
          "max-[600px]:[&>div:has(>h2)]:px-4 [&>div:has(>h2)+div]:pt-4 max-[600px]:[&>div:has(>h2)+div]:px-4! max-[600px]:[&>div:has(>h2)+div]:pt-3! [&>div:has(>h2)>h2]:tracking-tight [&>div:has(>h2)>p]:mt-1 [&>div:has(>h2)>p]:mr-10 [&>div:has(>h2)>p]:max-h-[15dvh] [&>div:has(>h2)>p]:overflow-y-auto [&>div:has(>h2)>p]:text-[#206d60]",
        )}
        title={title}
        description={label}
        closeLabel={t("Close", "关闭")}
        dirty={!!body.trim() || tag !== "note" || !!termCode}
        detectFormChanges={false}
        onOpenChange={(next) => {
          if (saving) return;
          setOpen(next);
          if (!next) {
            resetDraft();
            setError("");
          }
        }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 max-sm:gap-x-3">
          {scores}
          {official && (
            <span className="text-meta text-[#6c6255] sm:ml-auto">
              {t(
                "Your vote only changes WahO! counts.",
                "投票只改变本站票数。",
              )}
            </span>
          )}
        </div>
        {issue}
        {loading && (
          <p role="status" className="py-4 text-control text-muted-foreground">
            {t("Loading comments…", "正在载入评论…")}
          </p>
        )}
        {data?.access && (
          <>
            {data.access === "publish" && ownerId ? (
              <form
                className="mt-3 border-y border-[#e2d7c1] bg-[#fffaf0]"
                onSubmit={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (busy || !body.trim()) return;
                  nonce.current ??= browserUuid();
                  void mutate({
                    action: "comment",
                    target: { kind, id },
                    nonce: nonce.current,
                    body,
                    tag,
                    ...(termCode ? { termCode } : {}),
                  });
                }}
              >
                <ToggleGroup
                  type="single"
                  size="sm"
                  spacing={1}
                  aria-label={t("Comment type", "评论类型")}
                  value={tag}
                  disabled={saving}
                  onValueChange={(value) => {
                    if (value) {
                      setTag(value as Tag);
                      nonce.current = null;
                    }
                  }}
                  className={cn(
                    "grid w-full grid-cols-3 items-stretch gap-1 rounded-none border-b border-[#e5dac6] px-2 pt-1 sm:flex sm:gap-2 sm:px-4",
                    locale === "en" && "max-sm:grid-cols-[0.9fr_1.2fr_1fr]",
                  )}
                >
                  {tags.map((item) => (
                    <ToggleGroupItem
                      value={item}
                      key={item}
                      className={cn(
                        "group/intent min-h-11 min-w-0 gap-1.5 rounded-none border-b-[3px] border-transparent px-2 text-control font-medium text-[#665b4f] hover:bg-[#ffedc3] data-[state=on]:bg-transparent data-[state=on]:font-semibold max-sm:gap-1 max-sm:px-0 max-sm:text-meta",
                        locale === "en" &&
                          "max-[400px]:flex-col max-[400px]:gap-0.5 max-[400px]:py-1",
                        item === "note"
                          ? "data-[state=on]:border-[#d78915] data-[state=on]:text-[#69400d]"
                          : item === "recommend"
                            ? "data-[state=on]:border-[#087266] data-[state=on]:text-[#075f55]"
                            : "data-[state=on]:border-[#bd3251] data-[state=on]:text-[#962440]",
                      )}
                    >
                      <span className="flex opacity-75 group-hover/intent:opacity-100 group-data-[state=on]/intent:opacity-100 motion-safe:transition-opacity">
                        <IntentMark small tag={item} />
                      </span>
                      {intentLabel(item, locale)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                {fixedTerm || data.terms?.length ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#e5dac6] bg-[#fdfbf4] px-3 py-2 sm:px-5">
                    <span className="text-control font-medium text-[#564d40]">
                      {t("Applies to", "适用学期")}
                    </span>
                    {fixedTerm ? (
                      <strong className="text-control text-[#075f55]">
                        {contextLabel(fixedTerm)}
                      </strong>
                    ) : (
                      <ChoiceSelect
                        aria-label={t("Applies to", "适用学期")}
                        className="min-h-9 min-w-32 rounded-md border-[#d2c8b4] bg-white text-control text-[#194e48] max-sm:min-h-10"
                        disabled={saving}
                        value={termCode}
                        onValueChange={(value) => {
                          setTermCode(value);
                          nonce.current = null;
                        }}
                      >
                        <option value="">{contextLabel()}</option>
                        {data.terms?.map((code) => (
                          <option key={code} value={code}>
                            {contextLabel(code)}
                          </option>
                        ))}
                      </ChoiceSelect>
                    )}
                    {termCode && (
                      <span className="text-meta text-[#655f54]">
                        {t(
                          "Visible in every term with this label.",
                          "其他学期也能看到这条评论及标签。",
                        )}
                      </span>
                    )}
                  </div>
                ) : null}
                <label className="relative block cursor-text pt-2 before:absolute before:inset-y-0 before:left-6 before:w-px before:bg-[#d58d7d] focus-within:bg-[#fffbee] focus-within:ring-2 focus-within:ring-[#b42743]/50 focus-within:ring-inset focus-within:before:w-0.5 focus-within:before:bg-[#b42743]">
                  <Pencil
                    aria-hidden
                    size={14}
                    className="absolute top-2.5 left-[5px] text-[#9b3651]"
                  />
                  <span className="mb-1 block pl-9 text-meta font-semibold text-[#7b3546]">
                    {t("Your comment", "你的评论")}
                  </span>
                  <Textarea
                    autoComplete="off"
                    maxLength={commentLimit}
                    rows={3}
                    value={body}
                    disabled={saving}
                    className="block min-h-21 resize-y rounded-none border-0 bg-transparent [background-image:repeating-linear-gradient(transparent_0,transparent_calc(1.75rem_-_1px),#e0dac7_calc(1.75rem_-_1px),#e0dac7_1.75rem)] bg-local py-0 pr-4 pl-9 text-body leading-7! text-[#302d28] caret-[#a12746] placeholder:text-[#716652] focus-visible:outline-none max-sm:min-h-21 max-sm:py-0 max-sm:pr-3 max-sm:pl-9"
                    placeholder={
                      tag === "caution"
                        ? t(
                            "What should other students watch out for?",
                            "有哪些细节需要同学们提前留意？",
                          )
                        : tag === "recommend"
                          ? t(
                              "What worked well, and for whom?",
                              "哪些地方值得推荐？适合什么样的同学？",
                            )
                          : t(
                              "What would you tell a classmate?",
                              "选课之前，你最想提醒同学什么？",
                            )
                    }
                    onChange={(event) => {
                      setBody(event.target.value);
                      nonce.current = null;
                    }}
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3 pr-4 pl-9 max-sm:pr-3">
                  <span className="text-meta text-[#716652] tabular-nums">
                    {body.length} / {commentLimit}
                  </span>
                  <Button
                    type="submit"
                    size="sm"
                    className="rounded-md bg-[#176756] text-white hover:bg-[#0e5144] disabled:opacity-65 has-[>svg]:px-3 max-sm:min-h-11"
                    disabled={!body.trim() || busy}
                  >
                    <Send size={15} className="text-[#c2fae6]" />
                    {t("Post comment", "发布评论")}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-3 border-y border-[#e8daba] bg-[#fff5da] px-4 py-3.5">
                <LockKeyhole size={19} className="text-[#785020]" />
                <p className="min-w-0 flex-1 text-control text-[#574d3f]">
                  <Link
                    href="/account"
                    className="font-semibold text-[#794405] underline decoration-[#cb8b27] underline-offset-4"
                  >
                    {data.access === "verify"
                      ? t("Verify your university email", "验证学校邮箱")
                      : t("Sign in", "登录")}
                  </Link>{" "}
                  {data.access === "verify"
                    ? t("to post anonymously.", "后可匿名发表评论。")
                    : t(
                        "with a verified university email to post. Guests can vote.",
                        "并验证学校邮箱后可匿名评论，访客可投票。",
                      )}
                </p>
              </div>
            )}
            <PublicationNotice
              locale={locale}
              commenting={data.access === "publish" && !!ownerId}
            />
            <div className="mt-6 flex flex-wrap items-baseline gap-2 border-b-2 border-[#8eb7ac] pb-2">
              <h3 className="text-card-title font-semibold">
                {t("Comments", "评论")}
              </h3>
              <span className="text-card-title font-medium text-[#805515] tabular-nums">
                {data.total}
              </span>
              {data.total > 1 && (
                <span className="ml-auto text-meta text-muted-foreground">
                  {t("Newest first", "最新在前")}
                </span>
              )}
            </div>
            {!data.total && (
              <div className="flex items-center gap-3 py-6 text-control text-[#665e53]">
                <IntentMark tag="note" />
                {t(
                  "No comments yet. What would you add?",
                  "这里还没有评论，你有什么建议？",
                )}
              </div>
            )}
            <ol className="m-0 list-none divide-y divide-[#e6dfd3] p-0">
              {data.items.map((item) => (
                <li
                  key={item.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 py-5 max-sm:gap-2 max-sm:py-4"
                >
                  <IntentMark tag={item.tag} />
                  <div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-[#70695e]">
                      <span
                        className={cn(
                          "text-control font-semibold",
                          item.tag === "recommend"
                            ? "text-[#08655b]"
                            : item.tag === "caution"
                              ? "text-[#a32445]"
                              : "text-[#80500d]",
                        )}
                      >
                        {intentLabel(item.tag, locale)}
                      </span>
                      <span
                        data-comment-term={fixedTerm ?? item.termCode ?? "all"}
                        className={cn(
                          "inline-flex items-center rounded-md px-2 py-0.5 font-medium",
                          fixedTerm || item.termCode
                            ? "bg-[#def3ed] text-[#0b584d]"
                            : "bg-[#f2efe8] text-[#625c51]",
                        )}
                      >
                        {contextLabel(fixedTerm ?? item.termCode)}
                      </span>
                      {item.mine && (
                        <span className="inline-flex items-center gap-1">
                          <Pencil size={13} />
                          {t("Yours", "我的评论")}
                        </span>
                      )}
                      <time
                        className="ml-auto whitespace-nowrap tabular-nums"
                        dateTime={item.createdAt}
                      >
                        {new Date(item.createdAt).toLocaleDateString(
                          locale === "zh" ? "zh-CN" : "en-US",
                          { dateStyle: "medium" },
                        )}
                      </time>
                    </div>
                    <CommentTranslation text={item.body} locale={locale} />
                    <div className="mt-2 -ml-2 flex flex-wrap items-center justify-between gap-1 text-muted-foreground [&_button[data-size=icon-sm]]:size-9">
                      <VoteControls
                        locale={locale}
                        votes={item.votes}
                        label={t("comment", "评论")}
                        busy={busy}
                        submit={(value) => vote(value, item.id)}
                      />
                      <div className="flex items-center gap-1">
                        {item.mine && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-meta hover:text-destructive"
                            disabled={busy}
                            onClick={async () => {
                              if (
                                await requestConfirmation(
                                  t(
                                    "Delete your comment?",
                                    "确定删除这条评论？",
                                  ),
                                )
                              )
                                void mutate({
                                  action: "remove",
                                  target: { kind, id },
                                  commentId: item.id,
                                });
                            }}
                          >
                            <Trash2 />
                            {t("Delete", "删除")}
                          </Button>
                        )}
                        <FeedbackButton
                          compact
                          target={{ kind: "comment", id: item.id, label }}
                        />
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            {data.next && (
              <div className="flex justify-center border-t border-[#e6dfd3] pt-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-[#70521d]"
                  disabled={busy}
                  onClick={() => void load(true, data.next)}
                >
                  {t("More comments", "更多评论")}
                  <ChevronDown />
                </Button>
              </div>
            )}
          </>
        )}
      </WorkspaceDialog>
    </div>
  );
}
