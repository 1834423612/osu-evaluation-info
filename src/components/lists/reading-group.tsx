import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { useId, useState } from "react";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { courseCodes } from "@/lib/lists/draft-review";
import type { ListDetail } from "@/lib/lists/model";
import type { ListSection, SectionItem } from "@/lib/lists/sections";
import { SeasonMark } from "@/components/planning/semester-visuals";
import { notify } from "@/lib/notify";
import { copyLink } from "@/lib/saved/share-links";
import { CourseHeading, GroupNumber } from "./course-heading";
import { CoursePanel } from "./course-panel";

function CopyCodes({ group, locale }: { group: ListSection; locale: Locale }) {
  const [manual, setManual] = useState("");
  const items = group.items.filter(
    (item) => !item.planned?.code.startsWith("@"),
  );
  if (!items.length) return null;
  const label = text(locale, "Copy codes", "复制课号");
  async function copy() {
    const codes = courseCodes(items);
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
  item: SectionItem;
  targetTerm: string;
  showNotes: boolean;
  index: number;
  row?: ListDetail;
  locale: Locale;
}) {
  const headingId = useId();
  // Mount only the active sheet, keeping it through its exit animation.
  const [present, setPresent] = useState(false);
  const t = (en: string, zh: string) => text(locale, en, zh);
  const score = item.score;
  return (
    <li className="group/course relative min-w-0 scroll-mt-36 py-4">
      <CourseHeading
        item={item}
        index={index}
        locale={locale}
        original={!!targetTerm && targetTerm !== item.term}
        condensed={!!row}
        headingId={headingId}
      >
        {score && (
          <span
            style={ratingPaint("star")}
            className="inline-flex items-center gap-1 text-meta font-semibold tabular-nums"
          >
            <span className="sr-only">{t("Creator rating", "作者评分")}</span>
            <span className="hidden gap-0.5 @lg/entries:flex" aria-hidden>
              {[1, 2, 3, 4, 5].map((n) => (
                <Iconify
                  key={n}
                  iconify="lucide:star"
                  className={
                    n <= score
                      ? "text-[var(--rating-line)] [&_path]:fill-[var(--rating-fill)]"
                      : "text-slate-500"
                  }
                  size={16}
                />
              ))}
            </span>
            <Iconify
              iconify="lucide:star"
              className="text-[var(--rating-line)] @lg/entries:hidden [&_path]:fill-[var(--rating-fill)]"
              size={16}
            />
            <span className="@lg/entries:sr-only">{score}/5</span>
          </span>
        )}
        {row && (
          <Iconify
            iconify="lucide:chevron-right"
            size={20}
            className="mx-1 text-muted-foreground group-focus-within/course:text-primary group-hover/course:text-primary motion-safe:transition-transform motion-safe:group-hover/course:translate-x-0.5"
          />
        )}
      </CourseHeading>
      {showNotes && item.note && (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-[#fff3d8] px-3 py-2.5 text-[#674517] @lg/entries:ml-21">
          <Iconify
            iconify="lucide:pencil"
            size={16}
            className="mt-1 shrink-0"
          />
          <p
            className={`max-w-[70ch] text-control leading-relaxed wrap-anywhere whitespace-pre-wrap ${row ? "line-clamp-3" : ""}`}
          >
            {item.note}
          </p>
        </div>
      )}
      {row && (
        <Sheet
          onOpenChange={(next) => {
            if (next) setPresent(true);
          }}
        >
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label={t("Details", "详情")}
              aria-describedby={headingId}
              className="absolute inset-0 w-full cursor-pointer rounded-xl hover:bg-[#483753]/4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
            />
          </SheetTrigger>
          {present && (
            <CoursePanel
              row={row}
              item={item}
              targetTerm={targetTerm}
              locale={locale}
              onClosed={() => setPresent(false)}
            />
          )}
        </Sheet>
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
  group: ListSection;
  groupIndex: number;
  locale: Locale;
  row?: ListDetail;
  targetTerm?: string;
  showNotes?: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  if (!group.items.length) return null;
  const hours = +group.items
    .reduce((n, c) => n + (c.planned?.hours || 0), 0)
    .toFixed(2);
  return (
    <section
      data-list-section={group.period ?? "custom"}
      className="@container/entries min-w-0"
    >
      <div className="flex min-h-14 items-center gap-2 rounded-xl bg-[#f1edf3] pr-1 pl-3 @lg/entries:gap-3 @lg/entries:px-4">
        <GroupNumber index={groupIndex} />
        {group.period && (
          <span className="hidden @sm/entries:block">
            <SeasonMark term={group.period} size={32} />
          </span>
        )}
        <h2 className="min-w-0 flex-1 py-2 text-card-title font-bold wrap-anywhere text-[#3d3047] @lg/entries:text-section-title">
          <span className="sr-only">
            {t("Group ", "分区 ")}
            {groupIndex + 1} ·{" "}
          </span>
          {group.title.trim() || t("Untitled group", "未命名分区")}
        </h2>
        <span className="shrink-0 text-meta text-muted-foreground tabular-nums last:mr-3">
          {group.period ? (
            <>
              {hours}{" "}
              <span className="hidden @xs/entries:inline">
                {t("credits", "学分")}
              </span>
              <span className="@xs/entries:hidden">{t("cr", "学分")}</span>
            </>
          ) : (
            group.items.length +
            " " +
            t(group.items.length === 1 ? "item" : "items", "项")
          )}
        </span>
        {row && group.items.length > 0 && (
          <CopyCodes group={group} locale={locale} />
        )}
      </div>
      <ol className="divide-y divide-[#e5dfd8] @lg/entries:px-1">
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
    </section>
  );
}
