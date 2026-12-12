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
import { WorkspacePanel, StateNotice } from "@/components/ui/workspace-panel";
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
      description={row.title}
      closeLabel={t("Close", "关闭")}
      detectFormChanges={false}
    >
      <ShareLinkField
        ref={field}
        label={t("List link", "课单链接")}
        value={url}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => void copyShareField(field.current, locale)}>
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
    <li className="grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-2 py-3 sm:grid-cols-[2rem_8rem_minmax(0,1fr)_auto_auto] sm:items-center">
      <span className="pt-0.5 text-meta text-muted-foreground tabular-nums">
        {String(index + 1).padStart(2, "0")}
      </span>
      <strong className="min-w-0 text-control wrap-anywhere">{code}</strong>
      <div className="col-start-2 row-start-2 min-w-0 text-control wrap-anywhere sm:col-auto sm:row-auto">
        <span>{item.title}</span>
        <div className="mt-0.5 text-meta text-muted-foreground">
          {itemContext(item, locale)}
        </div>
      </div>
      <span className="col-start-3 row-start-1 inline-flex items-center justify-end gap-1 text-control font-medium tabular-nums sm:col-auto sm:row-auto">
        {item.score && (
          <>
            <Iconify iconify="lucide:star" className="text-primary" size={15} />
            <span className="sr-only">{t("Creator rating", "作者评分")}</span>
            {item.score}/5
          </>
        )}
      </span>
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        aria-controls={"details-" + item.id}
        className="col-start-3 row-start-2 sm:col-auto sm:row-auto"
        onClick={() => setOpen(!open)}
      >
        {open ? t("Less", "收起") : t("Details", "详情")}
        <Iconify iconify={open ? "lucide:chevron-up" : "lucide:chevron-down"} />
      </Button>
      <div
        id={"details-" + item.id}
        hidden={!open}
        className="col-span-full min-w-0 rounded-lg bg-muted p-3 sm:col-start-2 sm:col-end-[-1]"
      >
        {open && (
          <>
            {item.note && (
              <p className="mb-2 text-control wrap-anywhere whitespace-pre-wrap">
                {item.note}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={itemLink(item)} prefetch={false}>
                  {item.classNumber
                    ? t("View section", "查看班次")
                    : t("View course", "查看课程")}
                  <Iconify iconify="lucide:arrow-up-right" />
                </Link>
              </Button>
              {row.visibility === "public" && (
                <FeedbackButton compact target={target} />
              )}
            </div>
            {row.visibility === "public" && <Community target={target} />}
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
      <>
        <PageHeader title={t("Course list", "课单")} />
        <Button variant="link" asChild>
          <Link href="/lists">{t("All lists", "全部课单")}</Link>
        </Button>
        {readError ? (
          <Problem code={readError} locale={locale} retry={refresh} />
        ) : (
          <StateNotice>{t("Loading list…", "正在读取课单…")}</StateNotice>
        )}
      </>
    );
  const target = { kind: "list" as const, id: row.id, label: row.title };
  const { version } = row;
  const visible = row.visibility === "public";
  const proposals = new Set(row.proposals.map((p) => p.id));
  return (
    <>
      <Button variant="link" asChild className="mb-2 px-0">
        <Link href="/lists">
          <Iconify iconify="lucide:arrow-left" />
          {t("All lists", "全部课单")}
        </Link>
      </Button>
      <div className="mb-6 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 sm:gap-5">
        <div className="max-sm:[&>*]:size-20!">
          <Cover value={row.cover} size={116} />
        </div>
        <div className="min-w-0">
          <PageHeader
            title={<span className="wrap-anywhere">{row.title}</span>}
            description={audience(row, locale)}
            className="mb-2 wrap-anywhere sm:mb-2"
          />
          <div className="mb-3 flex flex-wrap gap-3">
            <ListByline row={row} locale={locale} />
            <span className="text-meta text-muted-foreground">
              v{row.version} · {sharingDate(row.updatedAt, locale)}
            </span>
          </div>
        </div>
        <div className="col-span-full min-w-0">
          {row.content.description && (
            <RichText value={row.content.description} />
          )}
          <div className="mt-2 flex flex-wrap gap-2">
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
                onClick={() => void act({ action: "fork", id, version })}
              >
                <Iconify iconify="lucide:git-branch" />
                {t("Make private copy", "创建私有副本")}
              </Button>
            )}
            {visible && (
              <>
                <Button variant="outline" onClick={() => setShare(true)}>
                  <Iconify iconify="lucide:share2" />
                  {t("Share", "分享")}
                </Button>
                <FeedbackButton target={target} compact />
              </>
            )}
          </div>
        </div>
      </div>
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
      {row.parent && (
        <WorkspacePanel className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 text-control wrap-anywhere">
            {t("Based on ", "原课单 ")}
            <Link
              className="font-semibold text-primary hover:underline"
              href={listHref(row.parent.id)}
            >
              {row.parent.title}
            </Link>
            {row.hasUpdates && (
              <div className="mt-1 text-meta text-muted-foreground">
                {t("New version available", "原课单有更新")} · v
                {row.parent.version}
              </div>
            )}
          </div>
          {row.owned && (
            <div className="flex flex-wrap items-center gap-2">
              {row.hasUpdates && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => setCompare(row.parent!)}
                >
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
                <span className="text-meta text-muted-foreground">
                  {t(
                    "Publish your copy to propose changes.",
                    "公开副本后可向原作者提交改进。",
                  )}
                </span>
              )}
            </div>
          )}
        </WorkspacePanel>
      )}
      {row.content.groups.map((group) => (
        <WorkspacePanel key={group.id}>
          <SectionHeading
            actions={
              <span className="text-meta font-normal text-muted-foreground tabular-nums">
                {group.items.length}
              </span>
            }
          >
            <span className="wrap-anywhere">{group.title}</span>
          </SectionHeading>
          <ol className="divide-y divide-border border-t border-border">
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
        </WorkspacePanel>
      ))}
      {!row.content.groups.length && (
        <StateNotice>{t("No groups yet.", "暂无分区。")}</StateNotice>
      )}
      {visible && (
        <WorkspacePanel>
          <SectionHeading>{t("Discussion", "课单讨论")}</SectionHeading>
          <Community target={target} />
        </WorkspacePanel>
      )}
      {!!row.children.length && (
        <WorkspacePanel>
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
                        void act({ action: "decline", id, sourceId: child.id })
                      }
                    >
                      {t("Decline", "拒绝")}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </WorkspacePanel>
      )}
      {row.owned && (
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          disabled={busy}
          onClick={() => void act({ action: "delete", id, version })}
        >
          <Iconify iconify="lucide:trash2" />
          {t("Delete list", "删除课单")}
        </Button>
      )}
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
