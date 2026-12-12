"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePreferences } from "@/hooks/use-preferences";
import { MessageCircle, Trash2 } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { StateNotice } from "@/components/ui/workspace-panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FeedbackButton } from "@/components/feedback/feedback";
import { text } from "@/lib/i18n";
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
  const tagNames = {
    note: t("Advice", "建议"),
    recommend: t("Recommend", "推荐"),
    caution: t("Heads-up", "避雷"),
  };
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
              ? { ...next, items: [...current.items, ...next.items] }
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
      <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
        {preview && scores}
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
          className="gap-1.5 tabular-nums has-[>svg]:px-2"
        >
          <MessageCircle size={16} />
          {t("Discuss", "讨论")}
          {data && data.total > 0 ? <span>{data.total}</span> : null}
        </Button>
        <FeedbackButton target={target} compact />
      </div>
      {!open && issue}
      <WorkspaceDialog
        open={open}
        title={title}
        description={label}
        closeLabel={t("Close", "关闭")}
        dirty={!!body.trim() || tag !== "note"}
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
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {scores}
        </div>
        {official && (
          <p className="mt-1 text-meta text-muted-foreground">
            {t(
              "Your vote only changes the WahO! counts.",
              "投票只改变本站票数。",
            )}
          </p>
        )}
        {issue}
        {loading && (
          <StateNotice>{t("Loading comments…", "正在载入评论…")}</StateNotice>
        )}
        {data?.access && (
          <>
            {data.access === "publish" && ownerId ? (
              <form
                className="mt-4 grid gap-2.5"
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
                  });
                }}
              >
                <ToggleGroup
                  type="single"
                  size="sm"
                  aria-label={t("Comment type", "评论类型")}
                  value={tag}
                  disabled={saving}
                  onValueChange={(value) => {
                    if (value) {
                      setTag(value as Tag);
                      nonce.current = null;
                    }
                  }}
                >
                  {tags.map((item) => (
                    <ToggleGroupItem value={item} key={item}>
                      {tagNames[item]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <label className="grid gap-1.5 font-medium">
                  {t("Your comment", "你的评论")}
                  <Textarea
                    className="min-h-24 font-normal"
                    autoComplete="off"
                    maxLength={commentLimit}
                    rows={3}
                    value={body}
                    disabled={saving}
                    placeholder={t(
                      "Share a specific experience. Leave out names and contact details.",
                      "分享一次具体经历，避免留下姓名和联系方式。",
                    )}
                    onChange={(event) => {
                      setBody(event.target.value);
                      nonce.current = null;
                    }}
                  />
                </label>
                <span className="text-meta text-muted-foreground">
                  {t(
                    "Your account is hidden from readers. Moderators can identify you.",
                    "其他读者看不到你的账号，管理员可核查发布者。",
                  )}
                </span>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-meta text-muted-foreground tabular-nums">
                    {body.length} / {commentLimit}
                  </span>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!body.trim() || busy}
                  >
                    {t("Post comment", "发布评论")}
                  </Button>
                </div>
              </form>
            ) : (
              <p className="mt-4 rounded-md bg-muted px-3 py-2.5 text-control">
                <Link
                  href="/account"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {data.access === "verify"
                    ? t("Verify your university email", "验证学校邮箱")
                    : t("Sign in", "登录")}
                </Link>{" "}
                {data.access === "verify"
                  ? t("to post an anonymous comment.", "后可匿名发表评论。")
                  : t(
                      "with a verified university email to post. Guests can vote.",
                      "并验证学校邮箱后可匿名评论，访客可投票。",
                    )}
              </p>
            )}
            <h3 className="mt-5 mb-2 text-card-title font-semibold">
              {t("Comments", "评论")}{" "}
              <span className="font-normal text-muted-foreground tabular-nums">
                {data.total}
              </span>
            </h3>
            {!data.total && (
              <p className="text-control text-muted-foreground">
                {t("No comments yet.", "暂无评论。")}
              </p>
            )}
            <ol className="m-0 list-none divide-y divide-border p-0">
              {data.items.map((item) => (
                <li key={item.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
                    <span
                      data-caution={item.tag === "caution"}
                      className="rounded-sm bg-muted px-2 py-1 font-medium text-foreground data-[caution=true]:bg-accent data-[caution=true]:text-primary"
                    >
                      {tagNames[item.tag]}
                    </span>
                    <time dateTime={item.createdAt}>
                      {new Date(item.createdAt).toLocaleDateString(
                        locale === "zh" ? "zh-CN" : "en-US",
                        { dateStyle: "medium" },
                      )}
                    </time>
                    {item.mine && <span>{t("Yours", "我的评论")}</span>}
                  </div>
                  <p
                    className="my-2 text-body wrap-anywhere whitespace-pre-wrap"
                    dir="auto"
                  >
                    {item.body}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <VoteControls
                      locale={locale}
                      votes={item.votes}
                      label={t("comment", "评论")}
                      busy={busy}
                      comment
                      submit={(value) => vote(value, item.id)}
                    />
                    <div className="flex items-center gap-1">
                      {item.mine && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          disabled={busy}
                          onClick={() => {
                            if (
                              window.confirm(
                                t("Delete your comment?", "确定删除这条评论？"),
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
                </li>
              ))}
            </ol>
            {data.next && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void load(true, data.next)}
              >
                {t("More comments", "更多评论")}
              </Button>
            )}
          </>
        )}
      </WorkspaceDialog>
    </div>
  );
}
