import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale, countLabel } from "@/lib/i18n";
import { compareSchedules, summaryOf } from "@/lib/lists/pathway-comparison";
import {
  materialize,
  type Pathway,
  type Variant,
  type PathwayTerm,
} from "@/lib/lists/pathway-schedule";
import { OptionMark, optionLabel, shortTerm } from "./pathway-option";

type Props = {
  data: Pathway;
  locale: Locale;
  variant: Variant;
  compare?: Variant;
  onChoose: (v: Variant) => void;
};

function hint(
  locale: Locale,
  v: Variant,
  base: PathwayTerm[],
  terms: PathwayTerm[],
) {
  if (v.transfer)
    return text(locale, "Transfer · ", "外修 · ") + v.transfer.target;
  const totals = summaryOf(terms);
  if (!totals.summerCount) return text(locale, "No summers", "暑期留空");
  const added = totals.hours - summaryOf(base).hours;
  if (added > 0)
    return text(locale, "Prep +" + added + " cr", "预备课 +" + added + " 学分");
  const [easiest] = compareSchedules(base, terms)
    .terms.filter((t) => t.delta < 0)
    .sort((a, b) => a.delta - b.delta);
  if (!easiest)
    return countLabel(
      locale,
      totals.summerCourses,
      "summer class",
      "summer classes",
      "门暑课",
    );
  return (
    shortTerm(easiest.key, locale) +
    " −" +
    Math.abs(easiest.delta) +
    text(locale, " cr", " 学分")
  );
}

function AllOptions({ data, variant, compare, locale, onChoose }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const current = compare ?? variant;
  const base = materialize(data, "standard");
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1 text-meta font-medium text-[#5942ac] hover:bg-violet-50">
          <Iconify size={15} iconify="lucide:layout-grid" />
          {t("All", "全部")} {data.variants.length}
        </button>
      </SheetTrigger>
      <SheetContent className="w-full max-w-xl gap-0 bg-white">
        <SheetHeader className="max-[600px]:pt-0">
          <SheetTitle className="text-section-title">
            {compare
              ? t("Compare with", "选择对比方案")
              : t("Choose a pathway", "选择课单版本")}
          </SheetTitle>
          <SheetDescription>
            {t(data.title, data.titleZh)} ·{" "}
            {t("Differences from the four-year plan", "与四年基准课单相比")}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-6">
          {[false, true].map((external) => {
            const list = data.variants.filter((v) => !!v.transfer === external);
            if (!list.length) return null;
            return (
              <section key={String(external)}>
                <h3 className="mt-3 mb-2 text-meta font-semibold text-slate-600">
                  {external
                    ? t("Summer transfer", "暑期外修")
                    : t("Pace and preparation", "学期节奏与基础准备")}
                </h3>
                <div className="grid gap-2">
                  {list.map((v) => {
                    const pinned = !!compare && v === variant;
                    const schedule = materialize(data, v.id);
                    const total = summaryOf(schedule);
                    const title = t(v.title, v.titleZh);
                    return (
                      <SheetClose asChild key={v.id}>
                        <button
                          aria-pressed={current === v}
                          disabled={pinned}
                          onClick={() => onChoose(v)}
                          className="flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left hover:border-indigo-300 disabled:cursor-default disabled:bg-emerald-50 aria-pressed:border-[#7460c9] aria-pressed:bg-[#f6f4ff]"
                        >
                          <OptionMark theme={v.theme} />
                          <span className="grid min-w-0 flex-1 gap-1 text-control">
                            <strong className="font-semibold text-balance">
                              {title}
                            </strong>
                            <span className="text-meta text-slate-600">
                              {pinned
                                ? t("Current", "当前课单")
                                : hint(locale, v, base, schedule)}
                              {total.summerCount > 0 &&
                                " · " +
                                  countLabel(
                                    locale,
                                    total.summerCourses,
                                    "summer class",
                                    "summer classes",
                                    "门暑课",
                                  )}
                            </span>
                          </span>
                          {v === current && (
                            <Iconify
                              iconify="lucide:circle-check"
                              size={18}
                              className="shrink-0 text-[#5842ac]"
                            />
                          )}
                        </button>
                      </SheetClose>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// A native scroll region works with touch, a trackpad and keyboard. Buttons
// page through the same region without selecting an item on the reader's behalf.
export function PathwaySwitcher({
  data,
  locale,
  variant,
  compare,
  onChoose,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const track = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const active = compare ?? variant;
  const base = materialize(data, "standard");
  useEffect(() => {
    const node = track.current;
    if (!node) return;
    const measure = () => {
      const start = node.scrollLeft < 2,
        end = node.scrollLeft + node.clientWidth >= node.scrollWidth - 2;
      setEnds((old) =>
        old.start === start && old.end === end ? old : { start, end },
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", measure);
    };
  }, []);
  useEffect(() => {
    const node = track.current;
    const item = node?.querySelector<HTMLButtonElement>(
      'button[aria-pressed="true"]',
    );
    if (!item || !node) return;
    const a = node.getBoundingClientRect(),
      b = item.getBoundingClientRect();
    if (b.right > a.right || b.left < a.left)
      node.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  }, [active.id]);
  function step(dir: number) {
    const node = track.current;
    if (node)
      node.scrollBy({
        left: dir * (node.clientWidth * 0.8),
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  return (
    <section aria-labelledby="versions-heading" className="min-w-0">
      <div className="flex min-h-11 items-center gap-2">
        <h2 id="versions-heading" className="text-card-title font-semibold">
          {compare
            ? t("Compare with", "选择对比方案")
            : t("Pathways", "课单版本")}
        </h2>
        <AllOptions
          data={data}
          variant={variant}
          compare={compare}
          locale={locale}
          onChoose={onChoose}
        />
        <div
          className={
            "ml-auto flex shrink-0 " +
            (ends.start && ends.end ? "invisible" : "")
          }
        >
          {[-1, 1].map((dir) => (
            <Button
              key={dir}
              variant="ghost"
              size="icon"
              className="size-11 rounded-full"
              aria-label={
                dir < 0
                  ? t("Previous options", "上一组版本")
                  : t("More options", "下一组版本")
              }
              disabled={dir < 0 ? ends.start : ends.end}
              onClick={() => step(dir)}
            >
              <Iconify
                iconify={
                  dir < 0 ? "lucide:chevron-left" : "lucide:chevron-right"
                }
              />
            </Button>
          ))}
        </div>
      </div>
      <div
        ref={track}
        role="group"
        aria-labelledby="versions-heading"
        className="-mx-1 flex snap-x snap-proximity [scrollbar-width:none] gap-2 overflow-x-auto overscroll-x-contain px-1 py-1 sm:gap-3"
        onKeyDown={(event) => {
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>(
              "button:not(:disabled)",
            ),
          );
          const i = buttons.indexOf(event.target as HTMLButtonElement);
          if (i < 0) return;
          const next =
            event.key === "ArrowLeft"
              ? i - 1
              : event.key === "ArrowRight"
                ? i + 1
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? buttons.length - 1
                    : undefined;
          if (next === undefined) return;
          event.preventDefault();
          buttons[next]?.focus();
        }}
      >
        {data.variants.map((v) => {
          const selected = v.id === active.id,
            pinned = !!compare && v.id === variant.id;
          const label = optionLabel(v, locale);
          const detail = hint(locale, v, base, materialize(data, v.id));
          const title = t(v.title, v.titleZh);
          return (
            <button
              key={v.id}
              data-variant={v.id}
              type="button"
              aria-label={title + " · " + detail}
              title={title}
              aria-pressed={selected}
              disabled={pinned}
              onClick={() => onChoose(v)}
              className={
                "relative flex min-h-[84px] w-[9.8rem] shrink-0 snap-start items-center gap-2 rounded-xl border px-2.5 py-3 text-left outline-offset-2 motion-safe:transition-colors sm:w-[12.2rem] sm:gap-3 sm:px-3 " +
                (selected
                  ? "border-[#6654c5] bg-[#f1efff] text-[#382987] ring-1 ring-[#6654c5]"
                  : pinned
                    ? "border-[#81b2a9] bg-[#e5f8f3] text-[#0e665c]"
                    : "cursor-pointer border-[#dedfe8] bg-white hover:border-[#9894c8] hover:bg-[#fafaff]")
              }
            >
              <OptionMark size={32} theme={v.theme} />
              <span className="grid min-w-0 gap-1">
                <span className="pr-1 text-control leading-tight font-semibold text-balance">
                  {label}
                </span>
                <span className="text-meta leading-tight text-[#605d75] tabular-nums">
                  {pinned ? t("Current", "当前课单") : detail}
                </span>
              </span>
              {selected && (
                <span className="absolute top-1.5 right-1.5 grid size-4 place-items-center rounded-full bg-[#5d4ac4] text-white">
                  <Iconify size={12} iconify="lucide:check" strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
