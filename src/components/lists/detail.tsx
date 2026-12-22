import { requestConfirmation } from "@/components/ui/confirmation";
import { StudyReader } from "./study-reader";
import { ReadingGroup } from "./reading-group";
import { PublicationNotice } from "@/components/user-data/publication-notice";
import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Community } from "@/components/community/community";
import { SeasonMark } from "@/components/planning/semester-visuals";
import { FeedbackButton } from "@/components/feedback/feedback";
import {
  ShareLinkField,
  copyShareField,
  confirmShareAction,
} from "@/components/sharing/share-link-field";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { PageHeader, SectionHeading } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { SearchField } from "@/components/ui/search-field";
import { suggestions } from "@/lib/lists/suggestions";
import {
  semesterCode,
  filterGroups,
  type ReadingOrder,
} from "@/lib/lists/editor";
import type { ListDetail, ListSummary, ListMutation } from "@/lib/lists/model";
import { notify } from "@/lib/notify";
import { sharingDate } from "@/lib/saved/share-links";
import { postList, failure, useListRead } from "./client";
import { TimetablePrint } from "./notebooks";
import { History } from "./history";
import { DeleteListDialog, RemovedList } from "./trash";
import { Proposal } from "./proposal";
import { Compare } from "./compare";
import { ListEditor } from "./editor";
import {
  Cover,
  RichText,
  ListByline,
  ListLink,
  Problem,
  audience,
  listHref,
} from "./shared";

function ShareList({
  row,
  locale,
  close,
}: {
  row: ListDetail;
  locale: Locale;
  close: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const url = location.origin + listHref(row.id);
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <WorkspaceDialog
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={t("Share list", "分享课单")}
      description={audience(row, locale)}
      className="rounded-xl bg-[#fffdf8] [&_h2+p]:line-clamp-2 [&_h2+p]:text-control [&_input]:rounded-md [&_input]:bg-white"
      closeLabel={t("Close", "关闭")}
      detectFormChanges={false}
    >
      <div className="mb-4 flex min-w-0 items-center gap-4 border-b border-dashed border-[#cac1bb] pb-4">
        <Cover value={row.cover} size={80} />
        <div className="min-w-0 space-y-2">
          <h3 className="text-card-title font-bold wrap-anywhere sm:text-section-title">
            {row.title}
          </h3>
          <ListByline row={row} locale={locale} />
        </div>
      </div>
      <PublicationNotice locale={locale} />
      <p className="mb-1.5 text-control font-semibold">
        {t("List link", "课单链接")}
      </p>
      <ShareLinkField
        ref={field}
        label={t("List link", "课单链接")}
        value={url}
      />
      <div className="mt-4 flex flex-wrap justify-end gap-2 [&_button]:min-h-11 max-sm:[&_button]:flex-1">
        <Button
          onClick={() =>
            void copyShareField(field.current, locale, {
              resource: "list",
              id: row.id,
            })
          }
        >
          <Iconify iconify="lucide:copy" />
          {t("Copy link", "复制链接")}
        </Button>
        {typeof navigator.share === "function" && (
          <Button
            variant="outline"
            onClick={async () => {
              try {
                if (
                  !(await confirmShareAction(locale, {
                    resource: "list",
                    id: row.id,
                    channel: "system-share",
                  })) ||
                  !field.current?.isConnected ||
                  field.current.value !== url
                )
                  return;
                await navigator.share({ title: row.title, url });
              } catch (e) {
                if (!(e instanceof DOMException && e.name === "AbortError"))
                  notify(t("Copy the link to share it.", "请复制链接以分享。"));
              }
            }}
          >
            <Iconify iconify="lucide:share2" />
            {t("Share via…", "系统分享")}
          </Button>
        )}
      </div>
    </WorkspaceDialog>
  );
}

function ListIntroduction({
  row,
  locale,
}: {
  row: ListDetail;
  locale: Locale;
}) {
  const [open, setOpen] = useState(false);
  const [clipped, setClipped] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const title = text(locale, "About this list", "课单简介");
  useEffect(() => {
    const element = preview.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setClipped(element.scrollHeight > element.clientHeight + 1),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [row.content.description]);
  return (
    <div className="min-w-0">
      <h2 className="mb-2 flex min-h-7 items-center gap-2 text-card-title font-bold">
        <Iconify
          iconify="lucide:align-left"
          className="text-primary"
          size={18}
        />
        {title}
      </h2>
      <div className="line-clamp-4" ref={preview}>
        <RichText value={row.content.description} />
      </div>
      {clipped && (
        <Button
          type="button"
          size="sm"
          variant="link"
          className="min-h-11 px-0!"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          {text(locale, "Full description", "完整简介")}
          <Iconify iconify="lucide:chevron-right" />
        </Button>
      )}
      {open && (
        <WorkspaceDialog
          open
          onOpenChange={setOpen}
          title={title}
          description={row.title}
          closeLabel={text(locale, "Close", "关闭")}
          detectFormChanges={false}
        >
          <RichText value={row.content.description} />
        </WorkspaceDialog>
      )}
    </div>
  );
}

export function ListView({
  id,
  locale,
  verified,
  nickname,
  onRecovered,
}: {
  id: string;
  locale: Locale;
  verified: boolean;
  nickname: string;
  onRecovered: () => void;
}) {
  const router = useRouter();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [targetTerm, setTargetTerm] = useState("");
  const [order, setOrder] = useState<ReadingOrder>("author");
  const [query, setQuery] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const [editing, setEditing] = useState<ListDetail>();
  const [compare, setCompare] = useState<ListSummary>();
  const [history, setHistory] = useState(false);
  const [proposal, setProposal] = useState(false);
  const [share, setShare] = useState<string | null>(null);
  const [submitting, setBusy] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const [opening, setOpening] = useState("");
  const [deleting, setDeleting] = useState<ListDetail>();
  const [removed, setRemoved] = useState<ListDetail>();
  const inFlight = useRef(false);
  const busy = submitting || navigating || !!deleting || !!removed;
  const [error, setError] = useState("");
  const {
    data: row,
    error: readError,
    refresh,
  } = useListRead<ListDetail>(
    "id=" + encodeURIComponent(id),
    !!editing || !!compare || history || proposal || busy,
  );
  function done() {
    setHistory(false);
    setProposal(false);
    setEditing(undefined);
    setCompare(undefined);
    setError("");
    refresh();
    window.scrollTo(0, 0);
  }
  async function act(input: ListMutation) {
    if (busy || inFlight.current || !row || row.id !== id) return;
    if (!verified) {
      setError("unauthorized");
      return;
    }
    if (
      input.action === "detach" &&
      !(await requestConfirmation(
        t(
          "Disconnect from the original and make this list private? This ends sync and open proposals, and removes followers. Your courses and history stay here.",
          "确定脱离原课单并转为私有？同步和待审核提议会结束，收藏者将失去访问权。课程与历史记录保留。",
        ),
      ))
    )
      return;
    if (
      input.action === "decline" &&
      !(await requestConfirmation(
        t(
          "Decline this proposal? The public copy will remain available.",
          "拒绝改进提议？公开的副本仍然可见。",
        ),
      ))
    )
      return;
    if (
      input.action === "follow" &&
      !input.follow &&
      row.archived &&
      !(await requestConfirmation(
        t(
          "Remove this archived list? You will lose access.",
          "移除归档课单后将无法再次查看，确认移除？",
        ),
      ))
    )
      return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await postList(input);
      if (input.action === "fork") {
        if (result.id === id) throw new Error("conflict");
        setOpening(result.id);
        startNavigation(() => router.push(listHref(result.id)));
        return;
      }
      if (input.action === "follow" && row.archived) {
        router.replace("/lists");
        return;
      }
      notify(
        input.action === "follow"
          ? input.follow
            ? t(
                "Saved. Updates will appear automatically.",
                "已收藏，后续更新会自动显示。",
              )
            : t("Removed from saved lists.", "已取消收藏。")
          : t("Changes saved.", "更改已保存。"),
        "success",
      );
      refresh();
    } catch (e) {
      setError(failure(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  if (removed)
    return (
      <RemovedList row={removed} locale={locale} onRecovered={onRecovered} />
    );
  if (opening && navigating)
    return (
      <section className="mx-auto my-10 max-w-xl rounded-xl bg-[#eef8f4] px-5 py-6 text-center text-[#1b5147]">
        <p role="status" className="mb-3 font-medium">
          {t(
            "Private copy created. Your original is unchanged.",
            "私有副本已创建，原课单未变动。",
          )}
        </p>
        <Button asChild variant="outline">
          <Link href={listHref(opening)}>
            {t("Open private copy", "打开私有副本")}
          </Link>
        </Button>
      </section>
    );
  if (editing)
    return (
      <ListEditor
        row={editing}
        locale={locale}
        cancel={done}
        saved={(next) => {
          done();
          if (next !== id) router.push(listHref(next));
        }}
      />
    );
  if (!row)
    return (
      <div className="mx-auto max-w-[1056px] py-6">
        <PageHeader
          title={t("Course list", "课单")}
          actions={
            <Button variant="link" asChild>
              <Link href="/lists">
                <Iconify iconify="lucide:arrow-left" />
                {t("All lists", "全部课单")}
              </Link>
            </Button>
          }
        />
        {readError ? (
          <Problem code={readError} locale={locale} retry={refresh} />
        ) : (
          <div
            role="status"
            className="flex items-center gap-6 motion-safe:animate-pulse"
          >
            <span className="sr-only">
              {t("Loading list…", "正在读取课单…")}
            </span>
            <div className="aspect-square w-1/4 bg-[#eae5df]" />
            <div className="grid flex-1 gap-4">
              <div className="h-8 w-4/5 bg-[#eae5df]" />
              <div className="h-4 w-1/2 bg-[#eae5df]" />
            </div>
          </div>
        )}
      </div>
    );
  const target = { kind: "list" as const, id: row.id, label: row.title };
  const groups = filterGroups(row.content.groups, query, order);
  const terms = suggestions("term", "", locale);
  const { version } = row;
  const visible = row.visibility === "public";
  const hasSidebar = Boolean(row.content.description || row.parent || visible);

  return (
    <>
      <div
        className="relative isolate -mx-4 mb-6 overflow-hidden bg-[#282233] px-4 pb-5 text-[#fff8ec] sm:-mx-6 sm:mb-8 sm:px-6 sm:pb-8 xl:-mx-8 xl:px-8 2xl:-mx-10 2xl:px-10 [&_[data-slot=button]]:focus-visible:outline-[#ffe4c6]"
        style={{
          backgroundColor:
            row.cover.kind === "icon"
              ? `color-mix(in srgb, ${row.cover.background} 24%, #201b2b)`
              : undefined,
        }}
      >
        <div className="mx-auto max-w-[1056px]">
          <div className="mb-3 flex min-h-12 items-center justify-between gap-x-2 sm:mb-5 sm:min-h-14">
            <Button
              variant="link"
              asChild
              className="min-h-11 px-0! text-[#ffebcc]"
            >
              <Link href="/lists">
                <Iconify iconify="lucide:arrow-left" />
                {t("All lists", "全部课单")}
              </Link>
            </Button>
            <div className="flex items-center gap-3 text-meta text-[#f0e5e4] tabular-nums [&_button]:-mr-2 [&_button]:size-11 [&_button]:rounded-full [&_button]:text-inherit [&_button]:hover:bg-white/15">
              <span className="hidden sm:inline">
                v{row.version} · {sharingDate(row.updatedAt, locale)}
              </span>
              {visible && <FeedbackButton target={target} compact />}
            </div>
          </div>
          <div className="grid grid-cols-[27%_minmax(0,1fr)] items-center gap-x-[10%] gap-y-3 sm:grid-cols-[minmax(136px,19%)_minmax(0,1fr)] sm:gap-x-[9%] sm:gap-y-4">
            <div className="relative isolate sm:row-span-2">
              <div
                aria-hidden
                className="absolute top-[7%] left-[48%] -z-10 w-[72%] rotate-[9deg] drop-shadow-md"
              >
                <TimetablePrint />
              </div>
              <Cover value={row.cover} size={240} fluid />
            </div>
            <div className="min-w-0 sm:self-end">
              {row.owned && (
                <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-white/12 px-2 py-1 font-semibold text-[#fff1cf]">
                    <Iconify
                      iconify={
                        row.forkMode ? "lucide:git-branch" : "lucide:book-open"
                      }
                      size={15}
                    />
                    {row.forkMode
                      ? visible
                        ? t("Public copy", "公开副本")
                        : t("Private copy", "私有副本")
                      : t("Original list", "主课单")}
                  </span>
                  {row.forkMode && row.parent && (
                    <Link
                      href={listHref(row.parent.id)}
                      className="inline-flex min-h-9 items-center gap-1 underline decoration-white/60 underline-offset-4"
                    >
                      {t("View original", "查看原课单")}
                      <Iconify iconify="lucide:arrow-right" size={14} />
                    </Link>
                  )}
                </div>
              )}
              <PageHeader
                title={
                  <span className="wrap-anywhere break-keep">{row.title}</span>
                }
                className="mb-2 sm:mb-3 [&_h1]:text-[1.375rem] [&_h1]:leading-[1.18] [&_h1]:font-bold [&_h1]:text-inherit sm:[&_h1]:text-[2rem] lg:[&_h1]:text-[2.5rem] [&>div]:max-w-full"
              />
              <p className="text-meta wrap-anywhere text-[#f1e3d7] sm:mb-3 sm:text-control">
                {audience(row, locale)}
              </p>
              {!!row.tags?.length && (
                <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-meta font-medium text-[#ffdfa2] sm:mb-3">
                  {row.tags.map((tag) => (
                    <li key={tag} className="min-w-0 wrap-anywhere">
                      #{tag}
                    </li>
                  ))}
                </ul>
              )}
              <div className="hidden sm:block">
                <ListByline row={row} locale={locale} />
              </div>
            </div>
            <div className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[#f1e3d7] sm:hidden">
              <ListByline row={row} locale={locale} />
              <p className="text-meta text-[#f0e5e4] tabular-nums">
                v{row.version} · {sharingDate(row.updatedAt, locale)}
              </p>
            </div>
            <div className="col-span-full flex min-w-0 flex-wrap items-center gap-2 sm:col-start-2 sm:col-end-3 sm:gap-3 sm:self-start [&_[data-slot=button]]:min-h-11 max-sm:[&_[data-slot=button]]:px-3! [&_[data-variant=default]]:bg-[#ffe9c9] [&_[data-variant=default]]:text-[#282131] [&_[data-variant=default]]:hover:bg-white [&_[data-variant=ghost]]:text-white [&_[data-variant=ghost]]:hover:bg-white/15 [&_[data-variant=outline]]:border-white/40 [&_[data-variant=outline]]:bg-transparent [&_[data-variant=outline]]:text-inherit [&_[data-variant=outline]]:hover:bg-white/10 [&_a]:rounded-full [&_button]:rounded-full">
              {row.owned ? (
                <Button
                  disabled={busy}
                  onClick={() => {
                    setEditing(row);
                    window.scrollTo(0, 0);
                  }}
                >
                  <Iconify iconify="lucide:pencil" />
                  {t("Edit list", "编辑课单")}
                </Button>
              ) : verified ? (
                <Button
                  variant={row.following ? "outline" : "default"}
                  aria-pressed={row.following}
                  disabled={busy}
                  onClick={() =>
                    void act({ action: "follow", id, follow: !row.following })
                  }
                >
                  <Iconify
                    iconify={row.following ? "lucide:check" : "lucide:bookmark"}
                  />
                  {row.following
                    ? t("Saved", "已收藏")
                    : t("Save & follow", "收藏并跟随")}
                </Button>
              ) : (
                <Button asChild>
                  <Link href="/account">
                    {t("Sign in to save", "登录后收藏")}
                  </Link>
                </Button>
              )}
              {row.owned && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setHistory(true)}
                >
                  <Iconify iconify="lucide:history" />
                  {t("History", "历史")}
                </Button>
              )}
              {verified && (visible || row.archived) && (
                <Button
                  variant="outline"
                  disabled={busy}
                  aria-label={t("Make private copy", "创建私有副本")}
                  title={t("Make private copy", "创建私有副本")}
                  onClick={() =>
                    void act({ action: "fork", id, version, author: nickname })
                  }
                >
                  <Iconify iconify="lucide:git-branch" />
                  <span className="hidden md:inline">
                    {t("Make private copy", "创建私有副本")}
                  </span>
                  <span className="md:hidden">{t("Copy", "私有副本")}</span>
                </Button>
              )}
              {visible && (
                <Button
                  variant="outline"
                  title={t("Share", "分享")}
                  aria-label={t("Share", "分享")}
                  disabled={busy}
                  onClick={async (e) => {
                    const trigger = e.currentTarget;
                    setBusy(true);
                    try {
                      if (
                        (await confirmShareAction(locale, {
                          resource: "list",
                          id: row.id,
                          channel: "show-link",
                        })) &&
                        trigger.isConnected
                      )
                        setShare(row.id);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <Iconify iconify="lucide:share2" />
                  <span className="max-sm:hidden">{t("Share", "分享")}</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-[1056px] max-sm:pr-4 sm:max-xl:pr-2">
        {row.archived && (
          <StateNotice>
            {t(
              "The creator removed this list. Your saved version is read-only.",
              "创建人已删除课单。你收藏的版本仅供查看。",
            )}
          </StateNotice>
        )}
        {(error || readError) && (
          <Problem
            locale={locale}
            code={error || readError!}
            retry={() => {
              setError("");
              refresh();
            }}
          />
        )}
        {!!row.proposals.length && (
          <section className="mb-6 border-y border-[#cbbec9] py-3">
            <SectionHeading>
              {t("Open proposals", "待审核提议")} ({row.proposals.length})
            </SectionHeading>
            <ul className="divide-y divide-[#ded7ce]">
              {row.proposals.map((child) => (
                <li
                  key={child.id}
                  className="flex flex-wrap items-center gap-3 py-3"
                >
                  <div className="min-w-0 flex-1 basis-64">
                    <ListLink row={child} locale={locale} compact />
                    {child.message && (
                      <p className="mt-2 border-l-2 border-[#cbbec9] pl-3 text-control wrap-anywhere whitespace-pre-wrap">
                        {child.message}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busy} onClick={() => setCompare(child)}>
                      <Iconify iconify="lucide:git-compare-arrows" />
                      {t("Review proposal", "查看提议")}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void act({
                          action: "decline",
                          id,
                          sourceId: child.id,
                          sourceVersion: child.version,
                        })
                      }
                    >
                      {t("Decline", "拒绝")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {row.content.study && (
          <StudyReader
            key={row.id + "-" + row.version}
            study={row.content.study}
            title={row.content.title}
            locale={locale}
          />
        )}
        <div
          className={
            hasSidebar
              ? "grid min-w-0 gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(278px,30%)]"
              : "min-w-0"
          }
        >
          {hasSidebar && (
            <div className="contents lg:col-start-2 lg:row-start-1 lg:block lg:divide-y lg:divide-[#ded7ce] lg:self-start lg:border-l lg:border-[#ded7ce] lg:pl-7 lg:[&>*+*]:mt-5 lg:[&>*:not(:last-child)]:pb-5">
              {row.content.description && (
                <ListIntroduction row={row} locale={locale} />
              )}
              {row.parent && (
                <section className="grid min-w-0 gap-2.5 max-lg:border-t max-lg:border-dashed max-lg:border-[#d7cabc] max-lg:pt-4">
                  <h2 className="flex min-h-7 w-full items-center gap-2 text-card-title font-bold">
                    <Iconify
                      iconify="lucide:git-branch"
                      size={17}
                      className="text-primary"
                    />
                    {t("Source and updates", "来源与更新")}
                  </h2>
                  <div className="min-w-0 text-control wrap-anywhere">
                    {t("Based on ", "原课单 ")}
                    <Link
                      className="font-semibold text-primary underline-offset-4 hover:underline"
                      href={listHref(row.parent.id)}
                    >
                      {row.parent.title}
                    </Link>
                    {row.hasUpdates && (
                      <div className="mt-1.5 inline-flex w-full items-center gap-1.5 text-meta font-medium text-[#165a49]">
                        <Iconify
                          iconify="lucide:git-commit-horizontal"
                          size={16}
                        />
                        {t("New version available", "原课单有更新")} · v
                        {row.parent.version}
                      </div>
                    )}
                  </div>
                  {row.owned && (
                    <div className="flex flex-wrap items-center gap-2">
                      {row.hasUpdates && (
                        <Button
                          className="min-h-11 px-3!"
                          size="sm"
                          disabled={busy}
                          onClick={() => setCompare(row.parent!)}
                        >
                          <Iconify iconify="lucide:git-compare-arrows" />
                          {t("Review updates", "查看更新")}
                        </Button>
                      )}
                      {row.proposed && row.proposalMessage && (
                        <p className="basis-full text-control wrap-anywhere">
                          {row.proposalMessage}
                        </p>
                      )}
                      {visible && !row.proposed && !row.hasChanges ? (
                        <span className="basis-full text-meta text-muted-foreground">
                          {t(
                            "No new changes to propose.",
                            "暂无可提交的改动。",
                          )}
                        </span>
                      ) : visible ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            row.proposed
                              ? void act({ action: "withdraw", id, version })
                              : setProposal(true)
                          }
                        >
                          {row.proposed
                            ? t("Withdraw proposal", "撤回提议")
                            : t("Propose changes", "提交改进")}
                        </Button>
                      ) : (
                        <span className="basis-full text-meta text-muted-foreground">
                          {t(
                            "Publish your copy to propose changes.",
                            "公开副本后可向原作者提交改进。",
                          )}
                        </span>
                      )}
                    </div>
                  )}
                </section>
              )}
              {visible && (
                <section className="order-last min-w-0 max-lg:border-t max-lg:border-[#ded7ce] max-lg:pt-4">
                  <h2 className="mb-2 flex min-h-7 items-center gap-2 text-card-title font-bold">
                    <Iconify
                      iconify="lucide:message-circle"
                      size={17}
                      className="text-primary"
                    />
                    {t("Discussion", "课单讨论")}
                  </h2>
                  <Community target={target} />
                </section>
              )}
            </div>
          )}
          <div className="@container/browse min-w-0 space-y-5 lg:col-start-1 lg:row-start-1">
            {row.itemCount > 0 && (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-control @2xl/browse:grid-cols-[minmax(0,1fr)_auto_auto] @2xl/browse:gap-x-3">
                <label className="flex min-w-0 cursor-text items-center gap-2 rounded-xl border border-[#dcd6cf] bg-white px-3 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
                  <Iconify
                    iconify="lucide:search"
                    size={17}
                    className="shrink-0 text-muted-foreground"
                  />
                  <SearchField
                    aria-label={t("Search this list", "课单内搜索")}
                    value={query}
                    onValueChange={setQuery}
                    className="min-h-11 w-full min-w-0 bg-transparent outline-none! placeholder:text-muted-foreground"
                    placeholder={t("Search list", "课单内搜索")}
                  />
                </label>
                <Button
                  size="sm"
                  variant="ghost"
                  className="min-h-11 rounded-lg text-muted-foreground aria-pressed:bg-[#fff0cc] aria-pressed:text-[#674517]"
                  aria-pressed={showNotes}
                  onClick={() => setShowNotes(!showNotes)}
                >
                  <Iconify iconify="lucide:pencil" />
                  {showNotes
                    ? t("Hide notes", "隐藏批注")
                    : t("Show notes", "显示批注")}
                </Button>
                <div className="col-span-full flex min-w-0 flex-wrap items-center justify-between gap-x-1 @2xl/browse:col-span-1 @2xl/browse:gap-x-2">
                  <ChoiceSelect
                    value={targetTerm}
                    onValueChange={setTargetTerm}
                    aria-label={t("Catalog semester", "查课学期")}
                    optionIcon={(value) => (
                      <SeasonMark term={value} size={24} />
                    )}
                    className="min-h-11! max-w-full border-transparent bg-transparent px-1! text-control hover:bg-muted"
                  >
                    <option value="">{t("Original terms", "原始学期")}</option>
                    {terms.map((term) => (
                      <option key={term.value} value={semesterCode(term.value)}>
                        {term.value}
                      </option>
                    ))}
                  </ChoiceSelect>
                  <ChoiceSelect
                    aria-label={t("Sort courses", "课程排序")}
                    value={order}
                    onValueChange={(v) => setOrder(v as ReadingOrder)}
                    className="min-h-11! max-w-full border-transparent bg-transparent px-1! text-control hover:bg-muted"
                  >
                    <option value="author">
                      {t("Original order", "原始排序")}
                    </option>
                    <option value="rated">{t("Top rated", "评分优先")}</option>
                    <option value="code">{t("Course code", "课程代码")}</option>
                  </ChoiceSelect>
                </div>
                {!!targetTerm && (
                  <p className="col-span-full text-meta text-muted-foreground">
                    {t(
                      "Course links search this semester. Original sections may not be offered.",
                      "课程链接将查询所选学期。原班次当期不一定开设。",
                    )}
                  </p>
                )}
              </div>
            )}
            {query.trim() && !groups.length && (
              <StateNotice>
                {t("No matching courses or notes.", "没有匹配的课程或批注。")}
              </StateNotice>
            )}
            {groups.map((group, groupIndex) => (
              <ReadingGroup
                key={group.id}
                group={group}
                groupIndex={groupIndex}
                row={row}
                locale={locale}
                targetTerm={targetTerm}
                showNotes={showNotes}
              />
            ))}
            {!row.content.study && !row.content.groups.length && (
              <StateNotice>{t("No groups yet.", "暂无分区。")}</StateNotice>
            )}
          </div>
        </div>
        {!!row.children.length && (
          <section className="mt-8 border-t border-[#d7cabc] pt-5">
            <SectionHeading>
              {t("Independent forks", "独立衍生课单")}
            </SectionHeading>
            <ul className="divide-y divide-border">
              {row.children.map((child) => (
                <li
                  key={child.id}
                  className="flex flex-wrap items-center gap-2 py-2"
                >
                  <ListLink row={child} locale={locale} compact />
                </li>
              ))}
            </ul>
          </section>
        )}
        {row.owned && row.forkMode && (
          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#d7cabc] pt-3">
            <span className="text-meta text-muted-foreground">
              {!row.parent
                ? t(
                    "Original unavailable · This copy stays off the lists homepage until detached and published.",
                    "原课单不可用。副本需主动脱离并重新公开，才会列在课单首页。",
                  )
                : !visible
                  ? t(
                      "Private copy · Only you can see it",
                      "私有副本 · 仅自己可见",
                    )
                  : row.proposed
                    ? t(
                        "Awaiting review · Not listed under the original",
                        "等待审核 · 暂不列在原课单下方",
                      )
                    : row.forkMode === "contribution"
                      ? t(
                          "Contribution only · Public by link",
                          "仅用于贡献 · 可通过公开链接查看",
                        )
                      : row.hasChanges
                        ? t(
                            "Independent fork · Listed under the original",
                            "独立衍生课单 · 列在原课单下方",
                          )
                        : t(
                            "No independent changes · Not listed under the original",
                            "暂无独立改动 · 不列在原课单下方",
                          )}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11"
              disabled={busy}
              onClick={() => void act({ action: "detach", id, version })}
            >
              <Iconify iconify="lucide:git-branch" />
              {t("Detach as private list", "脱离并转为私有")}
            </Button>
          </div>
        )}
        {row.owned && (
          <Button
            size="sm"
            variant="ghost"
            className="mt-6 min-h-11 px-0! text-destructive"
            disabled={busy}
            onClick={() => {
              if (!inFlight.current && row.id === id) setDeleting(row);
            }}
          >
            <Iconify iconify="lucide:trash2" />
            {row.forkMode
              ? t("Delete this copy", "删除这份副本")
              : t("Delete original list", "删除主课单")}
          </Button>
        )}
      </div>
      {deleting && (
        <DeleteListDialog
          locale={locale}
          row={deleting}
          close={() => setDeleting(undefined)}
          removed={() => {
            setRemoved(deleting);
            setDeleting(undefined);
            window.scrollTo(0, 0);
          }}
        />
      )}
      {history && row.owned && (
        <History
          row={row}
          locale={locale}
          close={() => setHistory(false)}
          restored={done}
        />
      )}
      {proposal && row.owned && (
        <Proposal
          row={row}
          locale={locale}
          close={() => setProposal(false)}
          sent={done}
        />
      )}
      {share === row.id && visible && (
        <ShareList row={row} locale={locale} close={() => setShare(null)} />
      )}
      {compare && (
        <Compare
          row={row}
          locale={locale}
          source={compare}
          close={() => setCompare(undefined)}
          merged={done}
        />
      )}
    </>
  );
}
