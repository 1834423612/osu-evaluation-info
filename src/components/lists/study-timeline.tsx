import { useEffect, useRef, useState } from "react";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { StudyCourse } from "@/lib/lists/model";
import { moveSemester, termTotals } from "@/lib/lists/studio";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { TermChoice } from "./study-course-editor";

type Props = {
  courses: StudyCourse[];
  period: string;
  locale: Locale;
  move: (term: string) => void;
  change: (patch: { courses: StudyCourse[] }) => void;
};

export function SemesterRail({
  courses,
  period,
  locale,
  move,
}: Omit<Props, "change">) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const ref = useRef<HTMLDivElement>(null);
  const totals = termTotals(courses);
  if (!totals.some((x) => x.term === period)) {
    totals.push({ term: period, hours: 0 });
    totals.sort((a, b) => a.term.localeCompare(b.term));
  }
  useEffect(() => {
    const el = ref.current,
      selected = el?.querySelector<HTMLButtonElement>('[aria-current="step"]');
    if (!selected || !el) return;
    const delta =
      selected.getBoundingClientRect().left - el.getBoundingClientRect().left;
    if (delta < 0 || delta + selected.clientWidth > el.clientWidth)
      el.scrollLeft += delta - (el.clientWidth - selected.clientWidth) / 2;
  }, [period, totals.length]);
  if (totals.length < 2) return null;
  const max = Math.max(18, ...totals.map((x) => x.hours));
  return (
    <div
      data-study-rail=""
      className="sticky top-[calc(var(--app-header-height)+3.75rem)] z-10 flex min-w-0 items-center gap-1 border-b border-[#dedbd5] bg-[#fffdf8] py-1 sm:top-[calc(var(--app-header-height)+4.25rem)] [@media(max-height:580px)]:static"
    >
      <div
        ref={ref}
        role="group"
        aria-label={t("Semester credits", "各学期学分")}
        className="flex min-w-0 flex-1 snap-x [scrollbar-width:thin] gap-1 overflow-x-auto"
      >
        {totals.map(({ term, hours }) => (
          <button
            type="button"
            key={term}
            aria-current={term === period ? "step" : undefined}
            aria-label={
              localizedTermCode(term, locale) +
              " · " +
              hours +
              t(" credits", " 学分")
            }
            onClick={() => move(term)}
            className="group/period flex min-h-11 min-w-[4.75rem] flex-1 snap-start flex-col justify-center gap-1 rounded-lg px-2 text-meta whitespace-nowrap text-[#50415b] tabular-nums transition-colors hover:bg-[#f2edf4] focus-visible:outline-offset-[-2px] aria-[current=step]:bg-[#352941] aria-[current=step]:text-white"
          >
            <span className="flex w-full items-center justify-between gap-1">
              <span>
                {locale !== "en"
                  ? term.slice(1, 3) +
                    { 2: "春", 4: "夏", 8: "秋" }[term.slice(-1)]
                  : { 2: "SP", 4: "SU", 8: "AU" }[term.slice(-1)] +
                    term.slice(1, 3)}
              </span>
              <strong>{hours || "–"}</strong>
            </span>
            <span className="block h-1 w-full overflow-hidden rounded-full bg-black/10 group-aria-[current=step]/period:bg-white/25">
              <span
                style={{ width: (hours / max) * 100 + "%" }}
                className={
                  "block h-full rounded-full group-aria-[current=step]/period:bg-[#ffdb96] " +
                  (term.endsWith("8")
                    ? "bg-[#d68b4d]"
                    : term.endsWith("2")
                      ? "bg-[#44a083]"
                      : "bg-[#638ec3]")
                }
              />
            </span>
          </button>
        ))}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        aria-label={t("Back to plan settings", "返回编排设置")}
        onClick={() =>
          ref.current
            ?.closest("[data-study-editor]")
            ?.scrollIntoView({ block: "start" })
        }
      >
        <Iconify iconify="lucide:arrow-up" />
      </Button>
    </div>
  );
}

export function RescheduleSemester({
  courses,
  period,
  locale,
  move,
  change,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [to, pick] = useState("");
  const count = courses.filter((c) => c.period === period).length;
  const existing = courses.filter((c) => c.period === to).length;
  const name = t("Move semester", "整学期改期");
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="min-h-10 px-1! text-meta text-teal-800"
        onClick={() => pick(period)}
      >
        <Iconify iconify="lucide:calendar-clock" size={16} />
        {name}
      </Button>
      {!!to && (
        <WorkspaceDialog
          open
          onOpenChange={() => pick("")}
          title={name}
          description={
            localizedTermCode(period, locale) +
            " · " +
            count +
            t(" courses", " 门课")
          }
          closeLabel={t("Close", "关闭")}
          detectFormChanges={false}
        >
          <div className="grid min-w-0 gap-3">
            <label className="grid gap-1 text-control font-medium">
              {t("Destination semester", "改至学期")}
              <TermChoice
                value={to}
                onChange={pick}
                label={t("Destination semester", "改至学期")}
                locale={locale}
              />
            </label>
            <p role="status" className="text-control text-muted-foreground">
              {to !== period && existing > 0
                ? t(
                    "Merge with " + existing + " existing courses. ",
                    "将与已有的 " + existing + " 门课合并。",
                  )
                : ""}
              {t(
                "Notes and alternatives stay with each course. Check offerings in the new term.",
                "保留批注和备选。新学期开课情况需复核。",
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => pick("")}>
                {t("Cancel", "取消")}
              </Button>
              <Button
                type="button"
                disabled={to === period}
                onClick={() => {
                  change({ courses: moveSemester(courses, period, to) });
                  pick("");
                  move(to);
                }}
              >
                {t(
                  "Move " + count + (count === 1 ? " course" : " courses"),
                  "移动 " + count + " 门课",
                )}
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </>
  );
}
