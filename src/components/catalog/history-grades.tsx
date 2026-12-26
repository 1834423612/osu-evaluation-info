import { useId, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { HistoryChart } from "@/lib/history/selection";
import { gradeColor, gradeFill } from "@/lib/history/grade-colors";
import { gradeSignal, groupMarks } from "@/lib/history/grade-signal";
import { GradeCue } from "./grade-cue";
import { gradeMeaning, gradePolicyUrl } from "@/lib/history/grade-labels";
import type { HistoryDetail } from "@/lib/history/offerings";
import { text, type Locale } from "@/lib/i18n";
import { NewTabIcon } from "./history-sources";

const letters = ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "E"];

type Grade = { label: string; count: number | null; share: number | null };

function LetterGrades({ grades, bars }: { grades: Grade[]; bars: boolean }) {
  // Keep the compact list on a 100% scale. The chart labels its own rounded
  // maximum so sparse distributions remain readable in a narrow drawer.
  const peak = Math.max(0, ...grades.map((g) => g.share ?? 0));
  const maximum = bars ? Math.max(10, Math.ceil(peak / 10) * 10) : 100;
  return (
    <div
      data-grade-view={bars ? "bars" : "list"}
      className="min-w-0 rounded-lg border border-[var(--dw-line)] bg-[var(--dw-bg)] px-2.5 py-2 text-meta tabular-nums @min-[30rem]/details:px-4"
    >
      {bars && (
        <div
          aria-hidden="true"
          className="mr-[6.75rem] ml-8 flex justify-between pb-1 text-muted-foreground"
        >
          <span>0</span>
          <span>{maximum / 2}%</span>
          <span>{maximum}%</span>
        </div>
      )}
      <dl className="grid min-w-0">
        {grades.map(({ label, count, share }) => {
          const width = share === null ? 0 : share / maximum;
          const color = gradeColor(label, true);
          return (
            <div
              key={label}
              data-history-mark={label}
              className={
                "grid min-w-0 grid-cols-[2rem_minmax(0,1fr)] items-center hover:bg-[var(--dw-surface)] " +
                (bars ? "min-h-9" : "min-h-7")
              }
            >
              <dt className="font-semibold" style={{ color }}>
                {label}
              </dt>
              <dd className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)_3rem_3.5rem] items-center text-right">
                <span
                  aria-hidden="true"
                  className={
                    bars
                      ? "relative mr-1 flex h-full items-center border-x border-[var(--dw-line)] before:absolute before:inset-y-0 before:left-1/2 before:border-l before:border-dashed before:border-[var(--dw-line)]"
                      : "mr-1 h-2 rounded-xs bg-[var(--dw-surface)]"
                  }
                >
                  {share !== null && (
                    <span
                      data-grade-bar=""
                      className={
                        "relative block origin-left motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out " +
                        (bars ? "h-5 w-full rounded-r-sm" : "h-full rounded-xs")
                      }
                      style={{
                        ...gradeFill(label),
                        transform: "scaleX(" + width + ")",
                      }}
                    />
                  )}
                </span>
                <span className="font-medium">{count ?? "—"}</span>
                <span className="text-muted-foreground">
                  {share === null ? null : share.toFixed(1) + "%"}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function Distribution({
  row,
  locale,
  selection,
}: {
  row: HistoryDetail;
  locale: Locale;
  selection?: HistoryChart;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const otherId = useId();
  const [localDefinitions, toggleLocal] = useState(false);
  const explain = selection?.explain ?? localDefinitions;
  const { marks, lettersAE } = row;
  if (!marks || !Object.keys(marks).length) return null;
  const denominator = lettersAE && lettersAE > 0 ? lettersAE : null;
  const grades = letters
    .filter((label) => Object.hasOwn(marks, label))
    .map((label) => {
      const count = marks[label];
      return {
        label,
        count,
        share:
          denominator !== null && count !== null
            ? (100 * count) / denominator
            : null,
      };
    });
  const other = Object.keys(marks).filter((label) => !letters.includes(label));
  const title = t("Grade distribution", "成绩分布");
  const chart = !!grades.length && denominator !== null;
  const signal = gradeSignal(groupMarks(marks), row.reportedTotal, marks.W);
  return (
    <section
      data-history-distribution=""
      className="grid min-w-0 gap-2 border-t border-[var(--dw-line)] pt-3"
    >
      <Tabs
        defaultValue="list"
        value={selection?.view}
        onValueChange={(next) => {
          if (next === "list" || next === "bars") selection?.setView(next);
        }}
        data-swipe-ignore=""
        className="min-w-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div>
            <h4 className="flex items-center gap-2 text-card-title font-semibold">
              <Iconify
                iconify="lucide:chart-column"
                size={18}
                className="text-[var(--dw-green)]"
              />
              {title}
            </h4>
            <p className="text-meta text-muted-foreground">
              {denominator
                ? t(
                    "Share of " + denominator + " A–E grades",
                    "占 " + denominator + " 份 A–E 成绩的比例",
                  )
                : t(
                    "No usable A–E total. Counts only.",
                    "A–E 无有效总数，仅显示人次。",
                  )}
            </p>
          </div>
          {chart && (
            <TabsList
              aria-label={t("Distribution view", "成绩分布视图")}
              className="flex-nowrap bg-[var(--dw-surface)]"
            >
              <TabsTrigger
                value="list"
                className="min-h-9 shrink-0 text-meta! font-medium! whitespace-nowrap data-[state=active]:text-[var(--dw-green)]"
              >
                <Iconify iconify="lucide:list" size={15} />
                {t("List", "列表")}
              </TabsTrigger>
              <TabsTrigger
                value="bars"
                className="min-h-9 shrink-0 text-meta! font-medium! whitespace-nowrap data-[state=active]:text-[var(--dw-green)]"
              >
                <Iconify
                  iconify="lucide:chart-column"
                  className="rotate-90"
                  size={15}
                />
                {t("Bars", "条形图")}
              </TabsTrigger>
            </TabsList>
          )}
        </div>
        {chart && signal.letters === denominator && (
          <GradeCue signal={signal} locale={locale} explain />
        )}
        {chart ? (
          <>
            <TabsContent value="list">
              <LetterGrades grades={grades} bars={false} />
            </TabsContent>
            <TabsContent value="bars">
              <LetterGrades grades={grades} bars />
            </TabsContent>
          </>
        ) : grades.length ? (
          <LetterGrades grades={grades} bars={false} />
        ) : null}
      </Tabs>
      {!!other.length && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <h5 className="text-control font-semibold">
              {t("Other marks · counts only", "其他成绩 · 仅列人次")}
            </h5>
            <button
              type="button"
              aria-expanded={explain}
              aria-controls={otherId}
              data-mark-definitions=""
              className="inline-flex min-h-9 items-center gap-1 rounded-sm text-meta! font-medium! text-[var(--dw-blue)] hover:underline"
              onClick={() => (selection?.setExplain ?? toggleLocal)(!explain)}
            >
              <Iconify iconify="lucide:book-open" size={15} />
              {explain
                ? t("Hide definitions", "收起释义")
                : t("Show definitions", "查看释义")}
              <Iconify
                iconify={explain ? "lucide:chevron-up" : "lucide:chevron-down"}
                size={14}
              />
            </button>
          </div>
          <dl
            id={otherId}
            className={
              "grid min-w-0 gap-x-2 gap-y-1 text-meta tabular-nums " +
              (explain
                ? "grid-cols-1 @min-[32rem]/details:grid-cols-2"
                : "grid-cols-2 @min-[32rem]/details:grid-cols-4")
            }
          >
            {other.map((label) => (
              <div
                key={label}
                data-history-mark={label}
                className="grid min-h-7 grid-cols-[minmax(4rem,auto)_minmax(0,1fr)] items-baseline gap-x-1.5 rounded-sm bg-[var(--dw-surface)] px-2 py-1"
              >
                <dt
                  className="font-medium text-muted-foreground"
                  title={gradeMeaning(label, locale)}
                >
                  {label}
                </dt>
                <dd className="m-0 font-semibold">{marks[label] ?? "—"}</dd>
                <dd
                  data-mark-definition=""
                  className={
                    explain
                      ? "col-span-full pb-1 text-muted-foreground"
                      : "sr-only"
                  }
                >
                  {gradeMeaning(label, locale)}
                </dd>
              </div>
            ))}
          </dl>
          {explain && (
            <a
              href={gradePolicyUrl}
              target="_blank"
              rel="noreferrer"
              className="w-fit py-1 text-meta font-medium text-[var(--dw-blue)]! underline! underline-offset-4"
            >
              {t("OSU transcript key", "OSU 成绩单符号说明")}
              <NewTabIcon />
            </a>
          )}
        </>
      )}
      {Object.values(marks).includes(null) && (
        <p className="text-meta text-muted-foreground">
          {t(
            "A dash marks a blank cell. Zero is shown as 0.",
            "横线表示原表空白，零值显示为 0。",
          )}
        </p>
      )}
    </section>
  );
}
