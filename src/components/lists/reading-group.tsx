import { useState } from "react";
import Link from "next/link";
import { Community } from "@/components/community/community";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { itemLink } from "@/lib/lists/editor";
import { courseCodes } from "@/lib/lists/draft-review";
import type { ListDetail, ListGroup, ListItem } from "@/lib/lists/model";
import { notify } from "@/lib/notify";
import { copyLink } from "@/lib/saved/share-links";
import { itemContext } from "./shared";

function CopyCodes({ group, locale }: { group: ListGroup; locale: Locale }) {
  const [manual, setManual] = useState("");
  const label = text(locale, "Copy codes", "复制课号");
  async function copy() {
    const codes = courseCodes(group.items);
    if (await copyLink(codes))
      notify(text(locale, "Course codes copied", "已复制课程代码"));
    else setManual(codes);
  }
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={label + " · " + group.title}
        title={label}
        className="min-h-11 min-w-11 gap-1 text-muted-foreground max-sm:px-1!"
        onClick={() => void copy()}
      >
        <Iconify iconify="lucide:copy" size={16} />
        <span className="hidden sm:inline">{label}</span>
      </Button>
      {manual && (
        <WorkspaceDialog
          open
          onOpenChange={() => setManual("")}
          title={label}
          description={text(
            locale,
            "Clipboard unavailable. Select the codes and copy them manually.",
            "无法访问剪贴板，请选中课程代码后手动复制。",
          )}
          closeLabel={text(locale, "Close", "关闭")}
          detectFormChanges={false}
        >
          <textarea
            className="block w-full resize-none rounded-md border border-border p-3 text-body"
            readOnly
            rows={Math.min(manual.split("\n").length + 1, 10)}
            value={manual}
            aria-label={text(locale, "Course codes", "课程代码")}
            onFocus={(e) => e.currentTarget.select()}
          />
        </WorkspaceDialog>
      )}
    </>
  );
}

function Item({
  targetTerm,
  showNotes,
  item,
  index,
  row,
  locale,
}: {
  item: ListItem;
  targetTerm: string;
  showNotes: boolean;
  index: number;
  row?: ListDetail;
  locale: Locale;
}) {
  const [open, setOpen] = useState(false);
  const switched = !!targetTerm && targetTerm !== item.term;
  const code = item.subject + " " + item.catalogNumber;
  const target =
    row?.visibility === "public"
      ? {
          kind: "list-item" as const,
          id: row.id + ":" + item.id,
          label: code + " " + item.title,
        }
      : null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <li className="group/course relative grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-2 py-4 sm:grid-cols-[1.25rem_minmax(0,1fr)_6.25rem_auto] sm:items-center sm:gap-x-3">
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
          {switched && t("Original · ", "原记录 · ")}
          {itemContext(item, locale)}
        </div>
        {showNotes && !open && item.note && (
          <p className="mt-2 border-l-2 border-[#dcb77a] pl-2 text-control whitespace-pre-wrap text-[#593f1c]">
            {item.note}
          </p>
        )}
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
      {row && (
        <>
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-controls={"details-" + item.id}
            className="col-start-3 row-start-2 min-h-11 gap-1 rounded-md text-[#5f5661] group-hover/course:text-primary after:absolute after:inset-x-0 after:top-0 after:bottom-0 aria-expanded:text-primary aria-expanded:after:hidden max-sm:px-1.5! sm:col-start-4 sm:row-start-1 sm:w-[5.5rem] sm:px-2!"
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
                    <Link href={itemLink(item, targetTerm)} prefetch={false}>
                      {switched
                        ? t("Search selected term", "查询所选学期")
                        : item.classNumber
                          ? t("View section", "查看班次")
                          : t("View course", "查看课程")}
                      <Iconify iconify="lucide:arrow-up-right" />
                    </Link>
                  </Button>
                  {target && <Community target={target} />}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </li>
  );
}

export function ReadingGroup({
  group,
  groupIndex,
  locale,
  row,
  targetTerm = "",
  showNotes = true,
}: {
  group: ListGroup;
  groupIndex: number;
  locale: Locale;
  row?: ListDetail;
  targetTerm?: string;
  showNotes?: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <section key={group.id}>
      <div className="flex min-h-12 items-center gap-2 border-b-2 border-[#352b39] pb-1 sm:gap-3">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-[#f9e6e6] text-meta font-bold text-primary tabular-nums">
          {String(groupIndex + 1).padStart(2, "0")}
        </span>
        <h2 className="min-w-0 flex-1 text-section-title font-bold wrap-anywhere">
          {group.title.trim() || t("Untitled group", "未命名分区")}
        </h2>
        <span className="shrink-0 text-meta text-[#665f65] tabular-nums">
          {group.items.length}{" "}
          {t(group.items.length === 1 ? "item" : "items", "项")}
        </span>
        {row && group.items.length > 0 && (
          <CopyCodes group={group} locale={locale} />
        )}
      </div>
      <ol className="divide-y divide-[#ddd7d0]">
        {group.items.map((item, index) => (
          <Item
            key={item.id}
            item={item}
            targetTerm={targetTerm}
            showNotes={showNotes}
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
  );
}
