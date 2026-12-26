import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { text, type Locale } from "@/lib/i18n";
import type { ListItem } from "@/lib/lists/model";
import type { SectionItem } from "@/lib/lists/sections";
import { CourseHeading, GroupNumber } from "./course-heading";

export function Order({
  index,
  count,
  locale,
  name,
  move,
  remove,
}: {
  index: number;
  count: number;
  locale: Locale;
  name: string;
  move: (direction: -1 | 1) => void;
  remove: () => void;
}) {
  return (
    <span className="flex shrink-0 items-center text-muted-foreground [&_button]:size-11 [&_svg]:size-[18px]!">
      {count > 1 &&
        ([-1, 1] as const).map((direction) => {
          const label =
            direction < 0
              ? text(locale, "Move up", "上移")
              : text(locale, "Move down", "下移");
          return (
            <Button
              key={direction}
              type="button"
              variant="ghost"
              size="icon-lg"
              disabled={index + direction < 0 || index + direction >= count}
              onClick={() => move(direction)}
              title={label}
              aria-label={label + " " + name}
            >
              <Iconify
                iconify={
                  direction < 0 ? "lucide:chevron-up" : "lucide:chevron-down"
                }
              />
            </Button>
          );
        })}
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        className="hover:text-primary"
        aria-label={text(locale, "Remove ", "移除 ") + name}
        title={text(locale, "Remove", "移除")}
        onClick={remove}
      >
        <Iconify iconify="lucide:trash2" />
      </Button>
    </span>
  );
}

function Rating({
  value,
  locale,
  name,
  change,
}: {
  value: number | null;
  locale: Locale;
  name: string;
  change: (score: number | null) => void;
}) {
  const [over, setOver] = useState(0);
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 max-sm:w-full">
      <ToggleGroup
        type="single"
        aria-label={name + " " + text(locale, "Your rating", "你的评分")}
        value={value?.toString() || ""}
        onValueChange={(next) => {
          setOver(0);
          change(next ? Number(next) : null);
        }}
        spacing={1}
        onPointerLeave={() => setOver(0)}
        style={ratingPaint("star")}
        className="min-w-0 flex-nowrap gap-0"
      >
        {[1, 2, 3, 4, 5].map((score) => {
          const fill = score <= (over || value || 0);
          const label = score + " / 5";
          return (
            <ToggleGroupItem
              key={score}
              value={String(score)}
              aria-label={label}
              title={
                value === score
                  ? text(locale, "Clear rating", "清除评分")
                  : label
              }
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setOver(score);
              }}
              className="min-h-10 w-10 min-w-0 px-0 hover:bg-transparent data-[state=on]:bg-transparent max-[360px]:w-9 max-sm:min-h-11"
            >
              <Iconify
                iconify="lucide:star"
                className={
                  fill
                    ? "size-[21px] text-[var(--rating-line)] [&_path]:fill-[var(--rating-fill)]"
                    : "size-[21px] text-zinc-500"
                }
              />
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
      <span
        className="min-w-[4rem] text-right text-control whitespace-nowrap text-muted-foreground tabular-nums"
        aria-live="polite"
      >
        {value ? value + " / 5" : text(locale, "Unrated", "未评分")}
      </span>
    </div>
  );
}
export function SectionHeader({
  index,
  children,
}: {
  index: number;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-14 min-w-0 items-center gap-1 rounded-xl bg-[#f1edf3] pl-2 @lg/entries:gap-2 @lg/entries:pr-1 @lg/entries:pl-4">
      <GroupNumber index={index} />
      {children}
    </div>
  );
}

export function SectionRow({
  item,
  locale,
  index,
  change,
  children,
  editor,
  showAnnotation = true,
}: {
  item: SectionItem;
  locale: Locale;
  index: number;
  change: (patch: Partial<Pick<ListItem, "note" | "score">>) => void;
  children: ReactNode;
  editor?: ReactNode;
  showAnnotation?: boolean;
}) {
  const code = item.planned?.code ?? item.subject + " " + item.catalogNumber;
  const t = (a: string, b: string) => text(locale, a, b);
  return (
    <li className="grid min-w-0 grid-cols-1 items-start gap-x-3 gap-y-2 py-4 @xl/entries:grid-cols-[minmax(0,1fr)_auto]">
      <CourseHeading item={item} index={index} locale={locale} />
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-1 @lg/entries:gap-x-2 @xl/entries:justify-end">
        {children}
      </div>
      {editor && <div className="col-span-full min-w-0">{editor}</div>}
      {showAnnotation && (
        <div className="col-span-full flex min-w-0 flex-wrap items-start gap-x-4 gap-y-1 @xl/entries:mt-1 @xl/entries:ml-21">
          <label className="flex min-w-0 flex-1 basis-52 cursor-text items-start gap-2 rounded-xl border border-[#e5d4b4] bg-[#fffaef] px-3 focus-within:border-primary focus-within:bg-white focus-within:ring-1 focus-within:ring-primary hover:border-[#ad733d]">
            <Iconify
              className="mt-3 shrink-0 text-muted-foreground"
              iconify="lucide:pencil"
              size={15}
            />
            <textarea
              className="[field-sizing:content] max-h-48 min-h-11 w-full min-w-0 resize-y scroll-mt-44 bg-transparent py-2.5 text-control placeholder:text-muted-foreground focus-visible:outline-none max-sm:text-body"
              rows={1}
              maxLength={1000}
              id={"list-note-" + item.id}
              value={item.note}
              placeholder={t("Recommendation or caution", "推荐理由或避雷提醒")}
              aria-label={code + " " + t("Note", "批注")}
              onChange={(e) => change({ note: e.target.value })}
            />
          </label>
          <Rating
            locale={locale}
            name={code}
            value={item.score}
            change={(score) => change({ score })}
          />
        </div>
      )}
    </li>
  );
}
