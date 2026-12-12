import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Community } from "@/components/community/community";
import { FeedbackButton } from "@/components/feedback/feedback";
import {
  ShareLinkField,
  copyShareField,
} from "@/components/sharing/share-link-field";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { PageHeader, SectionHeading } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { itemLink } from "@/lib/lists/editor";
import type {
  ListDetail,
  ListItem,
  ListSummary,
  ListMutation,
} from "@/lib/lists/model";
import { notify } from "@/lib/notify";
import { sharingDate } from "@/lib/saved/share-links";
import { postList, failure, useListRead } from "./client";
import { TimetablePrint } from "./notebooks";
import { Compare } from "./compare";
import { ListEditor } from "./editor";
import {
  Cover,
  RichText,
  ListByline,
  ListLink,
  Problem,
  itemContext,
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
      <p className="mb-1.5 text-control font-semibold">
        {t("List link", "课单链接")}
      </p>
      <ShareLinkField
        ref={field}
        label={t("List link", "课单链接")}
        value={url}
      />
      <div className="mt-4 flex flex-wrap justify-end gap-2 [&_button]:min-h-11 max-sm:[&_button]:flex-1">
        <Button onClick={() => void copyShareField(field.current, locale)}>
          <Iconify iconify="lucide:copy" />
          {t("Copy link", "复制链接")}
        </Button>
        {typeof navigator.share === "function" && (
          <Button
            variant="outline"
            onClick={async () => {
              try {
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

function Item({
  item,
  index,
  row,
  locale,
}: {
  item: ListItem;
  index: number;
  row: ListDetail;
  locale: Locale;
}) {
  const [open, setOpen] = useState(false);
  const code = item.subject + " " + item.catalogNumber;
  const target = {
    kind: "list-item" as const,
    id: row.id + ":" + item.id,
    label: code + " " + item.title,
  };
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <li className="group/course relative grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-2 py-4 sm:grid-cols-[1.25rem_minmax(0,1fr)_6.25rem_5.5rem] sm:items-center sm:gap-x-3">
      <span className="self-start pt-1 text-meta font-medium text-[#68616b] tabular-nums sm:self-center sm:pt-0">
        {String(index + 1).padStart(2, "0")}
      </span>
      <div className="col-start-2 row-span-2 row-start-1 min-w-0 wrap-anywhere sm:row-span-1">
        <div className="flex flex-col gap-x-3 sm:flex-row sm:flex-wrap sm:items-baseline">
          <strong className="text-card-title font-bold tracking-tight">
            {code}
          </strong>
          <span className="text-control">{item.title}</span>
        </div>
        <div className="mt-1 text-meta text-[#655d66] tabular-nums">
          {itemContext(item, locale)}
        </div>
      </div>
      <span className="col-start-3 row-start-1 inline-flex min-h-6 items-center justify-center gap-1 text-meta font-semibold tabular-nums">
        {item.score && (
          <>
            <span className="hidden gap-0.5 sm:flex" aria-hidden>
              {[1, 2, 3, 4, 5].map((n) => (
                <Iconify
                  key={n}
                  iconify="lucide:star"
                  className={
                    n <= item.score!
                      ? "text-[#ac670d] [&_path]:fill-[#eda12b]"
                      : "text-[#948c80]"
                  }
                  size={15}
                />
              ))}
            </span>
            <Iconify
              iconify="lucide:star"
              className="text-[#ac670d] sm:hidden [&_path]:fill-[#eda12b]"
              size={15}
            />
            <span className="sr-only">{t("Creator rating", "作者评分")}</span>
            <span className="sm:sr-only">{item.score}/5</span>
          </>
        )}
      </span>
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        aria-controls={"details-" + item.id}
        className="col-start-3 row-start-2 min-h-11 gap-1 rounded-md text-[#5f5661] group-hover/course:text-primary after:absolute after:inset-x-0 after:top-0 after:bottom-0 aria-expanded:text-primary aria-expanded:after:hidden max-sm:px-1.5! sm:col-start-4 sm:row-start-1 sm:px-2!"
        onClick={() => setOpen(!open)}
      >
        {open ? t("Less", "收起") : t("Details", "详情")}
        <Iconify
          iconify="lucide:chevron-down"
          className={
            open
              ? "rotate-180 motion-safe:transition-transform"
              : "motion-safe:transition-transform"
          }
        />
      </Button>
      <div
        id={"details-" + item.id}
        hidden={!open}
        className="col-span-full min-w-0 sm:col-start-2 sm:col-end-[-1]"
      >
        {open && (
          <>
            {item.note && (
              <div className="mt-3 flex items-start gap-3 border-y border-dashed border-[#d8c6a2] bg-[#fff6df] px-3 py-3 text-[#593f1c]">
                <Iconify
                  iconify="lucide:pencil"
                  size={16}
                  className="mt-0.5 shrink-0"
                />
                <p className="max-w-[70ch] text-control leading-relaxed wrap-anywhere whitespace-pre-wrap">
                  {item.note}
                </p>
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4">
              <Button
                asChild
                variant="link"
                size="sm"
                className="min-h-11 px-0!"
              >
                <Link href={itemLink(item)} prefetch={false}>
                  {item.classNumber
                    ? t("View section", "查看班次")
                    : t("View course", "查看课程")}
                  <Iconify iconify="lucide:arrow-up-right" />
                </Link>
              </Button>
              {row.visibility === "public" && <Community target={target} />}
            </div>
          </>
        )}
      </div>
    </li>
  );
}

export function ListView({
  id,
  locale,
  verified,
}: {
  id: string;
  locale: Locale;
  verified: boolean;
}) {
  const router = useRouter();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [editing, setEditing] = useState<ListDetail>();
  const [compare, setCompare] = useState<ListSummary>();
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const {
    data: row,
    error: readError,
    refresh,
  } = useListRead<ListDetail>(
    "id=" + encodeURIComponent(id),
    !!editing || !!compare || busy,
  );
  function done() {
    setEditing(undefined);
    setCompare(undefined);
    setError("");
    refresh();
    window.scrollTo(0, 0);
  }
  async function act(input: ListMutation) {
    if (busy || !row) return;
    if (!verified) {
      setError("unauthorized");
      return;
    }
    if (
      input.action === "delete" &&
      !window.confirm(
        t(
          "Delete this list? Readers who saved it can keep an archived version.",
          "删除课单？已收藏的读者可继续查看归档版本。",
        ),
      )
    )
      return;
    if (
      input.action === "decline" &&
      !window.confirm(
        t(
          "Decline this proposal? The public copy will remain available.",
          "拒绝改进提议？公开的副本仍然可见。",
        ),
      )
    )
      return;
    if (
      input.action === "follow" &&
      !input.follow &&
      row.archived &&
      !window.confirm(
        t(
          "Remove this archived list? You will lose access.",
          "移除归档课单后将无法再次查看，确认移除？",
        ),
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = await postList(input);
      if (input.action === "fork") {
        router.push(listHref(result.id));
        return;
      }
      if (
        input.action === "delete" ||
        (input.action === "follow" && row.archived)
      ) {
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
      setBusy(false);
    }
  }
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
  const { version } = row;
  const visible = row.visibility === "public";
  const hasSidebar = Boolean(row.content.description || row.parent || visible);
  const proposals = new Set(row.proposals.map((p) => p.id));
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
              {verified && (visible || row.archived) && (
                <Button
                  variant="outline"
                  disabled={busy}
                  aria-label={t("Make private copy", "创建私有副本")}
                  title={t("Make private copy", "创建私有副本")}
                  onClick={() => void act({ action: "fork", id, version })}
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
                  onClick={() => setShare(true)}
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
                <div className="min-w-0">
                  <h2 className="mb-3 flex min-h-7 items-center gap-2 text-card-title font-bold">
                    <Iconify
                      iconify="lucide:align-left"
                      className="text-primary"
                      size={18}
                    />
                    {t("About this list", "课单简介")}
                  </h2>
                  <RichText value={row.content.description} />
                </div>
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
                      {visible ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void act({
                              action: row.proposed ? "withdraw" : "propose",
                              id,
                              version,
                            })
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
          <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
            {row.content.groups.map((group, groupIndex) => (
              <section key={group.id}>
                <div className="flex items-center gap-3 border-b-2 border-[#352b39] pb-2.5">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-[#f9e6e6] text-meta font-bold text-primary tabular-nums">
                    {String(groupIndex + 1).padStart(2, "0")}
                  </span>
                  <h2 className="min-w-0 flex-1 text-section-title font-bold wrap-anywhere">
                    {group.title}
                  </h2>
                  <span className="shrink-0 text-meta text-[#665f65] tabular-nums">
                    {group.items.length}{" "}
                    {t(group.items.length === 1 ? "item" : "items", "项")}
                  </span>
                </div>
                <ol className="divide-y divide-[#ddd7d0]">
                  {group.items.map((item, index) => (
                    <Item
                      key={item.id}
                      item={item}
                      row={row}
                      index={index}
                      locale={locale}
                    />
                  ))}
                </ol>
                {!group.items.length && (
                  <p className="mt-3 text-control text-muted-foreground">
                    {t("No courses yet.", "暂无课程。")}
                  </p>
                )}
              </section>
            ))}
            {!row.content.groups.length && (
              <StateNotice>{t("No groups yet.", "暂无分区。")}</StateNotice>
            )}
          </div>
        </div>
        {!!row.children.length && (
          <section className="mt-8 border-t border-[#d7cabc] pt-5">
            <SectionHeading>
              {t("Public versions", "公开的衍生课单")}
            </SectionHeading>
            <ul className="divide-y divide-border">
              {row.children.map((child) => (
                <li
                  key={child.id}
                  className="flex flex-wrap items-center gap-2 py-2"
                >
                  <ListLink row={child} locale={locale} compact />
                  {visible && row.owned && proposals.has(child.id) && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => setCompare(child)}
                      >
                        {t("Review proposal", "查看提议")}
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        variant="outline"
                        onClick={() =>
                          void act({
                            action: "decline",
                            id,
                            sourceId: child.id,
                          })
                        }
                      >
                        {t("Decline", "拒绝")}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {row.owned && (
          <Button
            size="sm"
            variant="ghost"
            className="mt-6 min-h-11 px-0! text-destructive"
            disabled={busy}
            onClick={() => void act({ action: "delete", id, version })}
          >
            <Iconify iconify="lucide:trash2" />
            {t("Delete list", "删除课单")}
          </Button>
        )}
      </div>
      {share && visible && (
        <ShareList row={row} locale={locale} close={() => setShare(false)} />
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
