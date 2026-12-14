import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import type { ListDetail, ListSummary } from "@/lib/lists/model";
import { postList, failure, explain } from "./client";
import { Cover, listHref } from "./shared";

type Props = { locale: Locale; row: ListSummary };

function identity(row: ListSummary, locale: Locale) {
  const kind = row.trashed?.kind ?? row.lineage;
  const visibility = row.trashed?.visibility ?? row.visibility;
  return [
    kind === "fork"
      ? text(locale, "Copy", "副本")
      : text(locale, "Original", "主课单"),
    visibility === "public"
      ? text(locale, "Public", "公开")
      : text(locale, "Private", "私有"),
    "v" + row.version,
    text(
      locale,
      row.itemCount + (row.itemCount === 1 ? " item" : " items"),
      row.itemCount + " 项",
    ),
  ].join(" · ");
}

function Book({ row, locale }: Props) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Cover value={row.cover} size={56} />
      <div className="min-w-0">
        <div className="mb-1 text-meta font-medium text-muted-foreground">
          {identity(row, locale)}
        </div>
        <p className="text-card-title leading-snug font-semibold wrap-anywhere">
          {row.title}
        </p>
      </div>
    </div>
  );
}

export function DeleteListDialog({
  row,
  locale,
  close,
  removed,
}: {
  row: ListDetail;
  locale: Locale;
  close: () => void;
  removed: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const copy = !!row.forkMode;
  const latch = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function move() {
    if (latch.current) return;
    latch.current = true;
    setBusy(true);
    setError("");
    try {
      await postList({
        action: "delete",
        id: row.id,
        version: row.version,
        confirmKind: copy ? "fork" : "original",
      });
      removed();
    } catch (e) {
      latch.current = false;
      setBusy(false);
      setError(failure(e));
    }
  }
  return (
    <WorkspaceDialog
      open
      title={
        copy
          ? t("Move this copy to trash?", "将这份副本移入回收站？")
          : t("Move the original to trash?", "将主课单移入回收站？")
      }
      description={
        copy
          ? t(
              "The original and other copies will stay where they are.",
              "只移除这份副本，原课单和其他副本不受影响。",
            )
          : t(
              "This is your original list. Existing copies will remain independent.",
              "你正在操作主课单。已创建的副本会保留。",
            )
      }
      closeLabel={t("Close", "关闭")}
      detectFormChanges={false}
      onOpenChange={(open) => {
        if (!open && !latch.current) close();
      }}
      className="rounded-xl bg-[#fffdf8] sm:max-w-[480px]"
    >
      <div className="my-4 rounded-xl border border-[#e4d9c9] bg-[#fbf6ef] p-3">
        <Book row={row} locale={locale} />
      </div>
      <div className="space-y-2 text-control leading-relaxed text-[#584f55]">
        <p>
          {t(
            "Only you can recover it for 30 days. Its link and revision history stay with it.",
            "30 天内只有你能恢复这份课单。恢复后沿用原链接，保留有效期内的版本记录。",
          )}
        </p>
        {row.visibility === "public" && (
          <p>
            {t(
              "It will disappear from public view. Existing followers can still read their saved version.",
              "移除后不再公开展示，已经收藏的读者仍能查看只读版本。",
            )}
          </p>
        )}
        {(row.proposed || row.proposals.length > 0) && (
          <p className="font-medium text-amber-900">
            {t(
              "Open proposals will close and will need to be submitted again.",
              "待处理提议会关闭。恢复后需重新提交。",
            )}
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-control text-destructive">
          {explain(error, locale)}
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-end gap-2 [&_button]:min-h-11">
        <Button variant="outline" disabled={busy} onClick={close}>
          {t("Keep list", "保留课单")}
        </Button>
        <Button
          className="bg-[#a42c43] text-white hover:bg-[#881e38]"
          disabled={busy || error === "conflict" || error === "not_found"}
          onClick={() => void move()}
        >
          <Iconify iconify="lucide:trash2" />
          {busy ? t("Moving…", "正在移入…") : t("Move to trash", "移入回收站")}
        </Button>
      </div>
    </WorkspaceDialog>
  );
}

function Restore({
  row,
  locale,
  onRecovered,
  undo = false,
}: Props & { onRecovered: () => void; undo?: boolean }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const latch = useRef(false);
  const [error, setError] = useState("");
  const visibility = row.trashed?.visibility ?? row.visibility;
  async function recover(next: ListSummary["visibility"]) {
    if (latch.current) return;
    latch.current = true;
    setBusy(true);
    setError("");
    try {
      await postList({
        action: "recover",
        id: row.id,
        version: row.version,
        visibility: next,
      });
      setOpen(false);
      notify(t("List restored.", "课单已恢复。"), "success");
      onRecovered();
    } catch (e) {
      latch.current = false;
      setBusy(false);
      setError(failure(e));
    }
  }
  const problem = error && (
    <p role="alert" className="mt-2 text-control text-destructive">
      {explain(error, locale)}
    </p>
  );
  return (
    <div className="min-w-0">
      <Button
        variant={undo ? "default" : "outline"}
        className="min-h-11"
        disabled={busy}
        onClick={() =>
          undo || visibility === "private"
            ? void recover(visibility)
            : setOpen(true)
        }
      >
        <Iconify iconify="lucide:rotate-ccw" />
        {busy
          ? t("Restoring…", "正在恢复…")
          : undo
            ? t("Undo delete", "撤销删除")
            : t("Restore", "恢复")}
      </Button>
      {!open && problem}
      {open && (
        <WorkspaceDialog
          open
          title={t("Restore this list", "恢复课单")}
          description={t(
            "This list was public. Choose who can read it after recovery.",
            "这份课单原先公开。请选择恢复后的可见范围。",
          )}
          onOpenChange={(next) => {
            if (!latch.current) setOpen(next);
          }}
          closeLabel={t("Close", "关闭")}
          detectFormChanges={false}
          className="rounded-xl bg-[#fffdf8] sm:max-w-[480px]"
        >
          <div className="my-4">
            <Book row={row} locale={locale} />
          </div>
          <p className="text-control text-muted-foreground">
            {t(
              "Restoring as public reactivates the link and existing follows. A private restore removes followers and their archived access. Closed proposals stay closed.",
              "恢复公开会重新开放原链接并保留关注关系。恢复为私有会移除关注关系和读者的归档访问权。已关闭的提议不会重新开启。",
            )}
          </p>
          {problem}
          <div className="mt-5 flex flex-wrap justify-end gap-2 [&_button]:min-h-11">
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {t("Cancel", "取消")}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void recover("private")}
            >
              {t("Restore privately", "恢复为私有")}
            </Button>
            <Button disabled={busy} onClick={() => void recover("public")}>
              {t("Restore as public", "恢复公开")}
            </Button>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}

export function RemovedList({
  row,
  locale,
  onRecovered,
}: {
  row: ListDetail;
  locale: Locale;
  onRecovered: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <section className="mx-auto mt-6 max-w-xl space-y-4 rounded-2xl border border-[#c8dcd6] bg-[#f3faf7] p-5 sm:mt-14 sm:p-7">
      <h1
        role="status"
        className="flex items-center gap-2 text-section-title font-semibold text-[#22574a]"
      >
        <Iconify iconify="lucide:check-circle2" />
        {row.forkMode
          ? t("Copy moved to trash", "副本已移入回收站")
          : t("Original moved to trash", "主课单已移入回收站")}
      </h1>
      <Book row={row} locale={locale} />
      <p className="text-control leading-relaxed text-[#49635c]">
        {row.forkMode && t("The original is unchanged. ", "原课单未变动。")}
        {row.visibility === "public"
          ? t(
              "Undo restores public access. You can choose a private restore in Trash for 30 days.",
              "撤销会恢复公开访问。30 天内也可以在回收站选择恢复为私有。",
            )
          : t(
              "You have 30 days to recover this private list.",
              "30 天内可恢复这份私有课单。",
            )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Restore row={row} locale={locale} undo onRecovered={onRecovered} />
        {row.parent && (
          <Button asChild variant="outline" className="min-h-11">
            <Link href={listHref(row.parent.id)}>
              {t("View original", "查看原课单")}
            </Link>
          </Button>
        )}
        <Button asChild variant="ghost" className="min-h-11">
          <Link href="/lists?scope=trash">{t("Open trash", "查看回收站")}</Link>
        </Button>
        <Button asChild variant="ghost" className="min-h-11">
          <Link href="/lists?scope=mine">{t("My lists", "我创建的")}</Link>
        </Button>
      </div>
    </section>
  );
}

export function TrashResults({
  lists,
  locale,
  filtered,
  onRecovered,
}: {
  lists: ListSummary[];
  locale: Locale;
  filtered: boolean;
  onRecovered: (id: string) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const fmt = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <section aria-label={t("Recently deleted lists", "最近删除的课单")}>
      <h2 className="mb-1 flex items-center gap-2 text-section-title font-semibold">
        <Iconify iconify="lucide:trash2" />
        {t("Trash", "回收站")}
      </h2>
      <p className="mb-4 text-control text-muted-foreground">
        {t(
          "Only you can see this page. You have 30 days to restore a list to its original link.",
          "仅你能查看这里的记录。30 天内可恢复课单，原链接保持不变。",
        )}
      </p>
      {!lists.length ? (
        <p
          role="status"
          className="rounded-xl border border-dashed border-border p-6 text-center text-control text-muted-foreground"
        >
          {filtered
            ? t("No matching lists in trash.", "回收站里没有匹配的课单。")
            : t("Trash is empty.", "回收站为空。")}
        </p>
      ) : (
        <ul className="divide-y divide-[#e3dbd2] border-y border-[#e3dbd2]">
          {lists.map(
            (row) =>
              row.trashed && (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 max-sm:pr-6 sm:gap-x-6 sm:pr-5 xl:pr-0"
                >
                  <div className="min-w-0 grow basis-60">
                    <Book row={row} locale={locale} />
                  </div>
                  <p className="min-w-0 grow text-meta leading-relaxed text-muted-foreground sm:grow-0">
                    <span className="block">
                      {t("Deleted ", "删除于 ")}
                      <time dateTime={row.trashed.deletedAt}>
                        {fmt.format(new Date(row.trashed.deletedAt))}
                      </time>
                    </span>
                    <span className="block font-medium text-[#805029]">
                      {t("Recover until ", "可恢复至 ")}
                      <time dateTime={row.trashed.expiresAt}>
                        {fmt.format(new Date(row.trashed.expiresAt))}
                      </time>
                    </span>
                  </p>
                  <Restore
                    row={row}
                    locale={locale}
                    onRecovered={() => onRecovered(row.id)}
                  />
                </li>
              ),
          )}
        </ul>
      )}
    </section>
  );
}
