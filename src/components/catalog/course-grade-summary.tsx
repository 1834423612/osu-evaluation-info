"use client";

import { Popover } from "radix-ui";
import { Button } from "@/components/ui/button";
import { useDialogLayer } from "@/components/ui/dialog-layer";
import { Iconify } from "@/components/ui/icons";
import type { CatalogCourse } from "@/lib/catalog/types";
import { gradeFill } from "@/lib/history/grade-colors";
import { gradeSignal } from "@/lib/history/grade-signal";
import { GradeCue, describeGrade } from "./grade-cue";
import { gradeMeaning, gradePolicyUrl } from "@/lib/history/grade-labels";
import type { GradeSummary, HistoryCampus } from "@/lib/history/offerings";
import { fetchCourseSummary } from "@/lib/history/offerings-client";
import { safeHistoryUrl } from "@/lib/history/source-link";
import {
  campusOption,
  countLabel,
  localizedCampus,
  text,
  type Locale,
} from "@/lib/i18n";
import {
  hasHistoryConflict,
  historyKey,
  useCourseHistory,
} from "./history-preview";
import { termKey } from "./history-sources";

type Props = {
  campus: string;
  code: string;
  /** Exclusive STRM cutoff. Never attach another campus's grades to this course. */
  term: string;
  locale: Locale;
  career?: string;
};

export function CatalogGradeSummary({
  course,
  locale,
}: {
  course: CatalogCourse;
  locale: Locale;
}) {
  const { campus, code, career } = historyKey(course);
  return campus ? (
    <CourseGradeSummary
      {...{ campus, code, career, locale }}
      term={course.termCode}
    />
  ) : null;
}

export function CourseGradeSummary({
  campus,
  code,
  term,
  locale,
  career,
}: Props) {
  const site = campusOption(campus)?.value.toUpperCase() as
    HistoryCampus | undefined;
  const key = code.trim().replace(/\s+/g, " ").toUpperCase();
  if (
    !site ||
    !/^1\d{2}[248]$/.test(term) ||
    !/^[A-Z][A-Z0-9-]{0,19} \d{3,5}(?:\.\d{1,3})?[A-Z]{0,2}$/.test(key) ||
    (career && !["UGRD", "GRAD", "PROF", "LAW"].includes(career))
  )
    return null;
  return (
    <SummaryRequest
      key={[site, key, term, career].join("/")}
      campus={site}
      code={key}
      term={term}
      locale={locale}
      career={career}
    />
  );
}

function SummaryRequest({
  campus,
  code,
  term,
  locale,
  career,
}: Props & { campus: HistoryCampus }) {
  const row = useCourseHistory(
    fetchCourseSummary,
    campus,
    code,
    career,
    false,
    term,
  );
  if (
    !row ||
    row === "unavailable" ||
    hasHistoryConflict(row) ||
    !row.gradeSummary ||
    row.gradeSummary.term >= term
  )
    return null;
  return (
    <ReleaseButton {...{ campus, code, locale }} data={row.gradeSummary} />
  );
}

function ReleaseButton({
  data,
  campus,
  code,
  locale,
}: Pick<Props, "campus" | "code" | "locale"> & { data: GradeSummary }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const layer = useDialogLayer(8500);
  const term = termKey(data.term);
  const reported = countLabel(locale, data.reported, "mark", "marks", "条记录");
  const site = localizedCampus(campus, locale);
  const title = t("Past grades", "历史成绩");
  const labels = {
    A: "A / A−",
    B: "B+ / B / B−",
    C: "C+ / C / C−",
    D: "D+ / D",
    E: "E",
  };
  const groups = Object.entries(data.bands).map(([key, count]) => ({
    key,
    label: labels[key as keyof typeof labels],
    count,
    fill: gradeFill(key),
  }));
  const signal = gradeSignal(data.bands, data.reported, data.withdrawals);
  const letters = signal.letters;
  const cue = describeGrade(signal, locale);
  const absent = t("No count", "未列数字");
  const unavailable = t("Not included", "未提供");
  return (
    <Popover.Root modal>
      <Popover.Trigger asChild>
        <Button
          type="button"
          size="xs"
          variant="ghost"
          className="relative z-[1] h-auto min-h-8 max-w-full flex-wrap gap-x-1.5 px-1.5 text-meta font-medium text-foreground tabular-nums hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={[
            code,
            site,
            title,
            term,
            reported,
            cue?.label,
            cue?.explanation,
          ]
            .filter(Boolean)
            .join(" · ")}
          data-grade-summary={code}
        >
          <span className="font-semibold @max-[26rem]/details:sr-only">
            {t("Grades", "成绩")}
          </span>
          <span className="text-muted-foreground">{term}</span>
          {letters > 0 && (
            <span
              aria-hidden
              data-grade-strip=""
              className="inline-flex h-3 w-14 items-stretch overflow-hidden rounded-sm @max-[26rem]/details:w-12"
            >
              {groups.map((g) =>
                g.count ? (
                  <span key={g.key} style={{ flexGrow: g.count, ...g.fill }} />
                ) : null,
              )}
            </span>
          )}
          <span className="inline-flex items-center gap-0.5">
            <GradeCue signal={signal} locale={locale} />
            <span className={cue ? "sr-only" : undefined}>{reported}</span>
            <Iconify iconify="lucide:chevron-right" size={13} aria-hidden />
          </span>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          data-grade-release={data.term}
          aria-label={title + " · " + code}
          sideOffset={6}
          collisionPadding={12}
          style={{ zIndex: layer.content }}
          className="[max-height:var(--radix-popover-content-available-height)] w-[min(22rem,var(--radix-popover-content-available-width))] max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-card p-4 text-left text-control text-foreground shadow-lg outline-none"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-card-title font-bold wrap-anywhere">
                {code} · {term}
              </h3>
              <p className="mt-0.5 text-meta text-muted-foreground">
                {site} ·{" "}
                {countLabel(
                  locale,
                  data.sections,
                  "section",
                  "sections",
                  "个班次",
                )}{" "}
                · {reported}
              </p>
            </div>
            <Popover.Close asChild>
              <Button
                size="icon-sm"
                variant="ghost"
                className="-mt-1 -mr-1"
                aria-label={t("Close", "关闭")}
              >
                <Iconify iconify="lucide:x" size={16} />
              </Button>
            </Popover.Close>
          </div>
          {cue && (
            <div className="mt-3">
              <GradeCue signal={signal} locale={locale} explain />
            </div>
          )}
          <p className="mt-3 text-meta font-medium">
            {letters
              ? t(
                  "Share of " + letters + " A–E grades",
                  "按 " + letters + " 条 A–E 成绩计算占比",
                )
              : t("No A–E distribution available", "暂无 A–E 成绩分布")}
          </p>
          {letters > 0 && (
            <dl className="mt-2 grid grid-cols-[auto_minmax(1.5rem,1fr)_auto_auto] items-center gap-x-2 gap-y-1 text-meta tabular-nums">
              {groups.map(({ key, label, count, fill }) => (
                <div
                  className="col-span-full grid grid-cols-subgrid items-center"
                  key={key}
                  data-grade-band={key}
                  data-grade-count={count ?? undefined}
                >
                  <dt>{label}</dt>
                  {count === null ? (
                    <dd className="col-span-3 text-right text-muted-foreground">
                      {absent}
                    </dd>
                  ) : (
                    <>
                      <dd
                        className="h-2.5 overflow-hidden rounded-sm bg-muted"
                        aria-hidden
                      >
                        <div
                          className="h-full rounded-sm"
                          style={{
                            width: (100 * count) / letters + "%",
                            ...fill,
                          }}
                        />
                      </dd>
                      <dd className="text-right font-semibold">{count}</dd>
                      <dd className="text-right text-muted-foreground">
                        {((100 * count) / letters).toFixed(1)}%
                      </dd>
                    </>
                  )}
                </div>
              ))}
            </dl>
          )}
          <div className="mt-3 grid grid-cols-2 items-baseline gap-x-3 rounded-lg bg-muted px-3 py-2 text-meta tabular-nums">
            <div
              data-grade-band="W"
              className="col-span-2 flex flex-wrap items-center justify-between gap-x-1"
            >
              <span>{t("W · Withdrew", "W · 退课")} </span>
              <strong>
                {data.includesW ? (data.withdrawals ?? absent) : unavailable}
              </strong>
            </div>
            <div
              data-grade-band="other"
              className="col-span-2 mt-1.5 grid grid-cols-subgrid border-t border-border pt-1.5"
            >
              {data.otherLabels?.length ? (
                <details className="group/marks col-span-2">
                  <summary className="flex cursor-pointer list-none items-center gap-1 rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
                    {t("Other marks", "其他成绩")}
                    <Iconify
                      iconify="lucide:chevron-down"
                      size={14}
                      className="group-open/marks:rotate-180"
                    />
                    <strong className="ml-auto">{data.other}</strong>
                  </summary>
                  <dl data-grade-glossary className="mt-2 space-y-1">
                    {data.otherLabels.map((key) => (
                      <div key={key} className="flex gap-2">
                        <dt className="shrink-0 font-medium">{key}</dt>
                        <dd className="text-muted-foreground">
                          {gradeMeaning(key, locale)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <a
                    href={gradePolicyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block underline underline-offset-2"
                  >
                    {t("OSU transcript key", "OSU 成绩单说明")}{" "}
                    <Iconify
                      iconify="lucide:external-link"
                      size={13}
                      className="inline align-[-0.1em]"
                    />
                  </a>
                </details>
              ) : (
                <div className="col-span-2 flex justify-between gap-1">
                  <span>{t("Other marks", "其他成绩")}</span>
                  <strong>
                    {data.other ?? (data.includesW ? absent : unavailable)}
                  </strong>
                </div>
              )}
            </div>
          </div>
          <p className="mt-3 border-t border-border pt-2 text-meta leading-relaxed text-muted-foreground">
            {t(
              "Course totals across published sections, independent of teacher ratings.",
              "统计该校区已公开的课程班次，结果与教师评分分开。",
            )}{" "}
            {data.includesW
              ? t(
                  "Early drops may leave no W. Blank counts are unknown.",
                  "提前退课可能没有 W 记录。空白项按未知处理。",
                )
              : t("This release covers A–E only.", "该批次仅公开 A–E。")}
          </p>
          {data.sources.map(
            (url, i) =>
              safeHistoryUrl("grade", url) && (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 block text-meta font-medium wrap-anywhere text-foreground underline underline-offset-2"
                >
                  The Ohio State University, via{" "}
                  <span className="whitespace-nowrap">
                    Grades LLC
                    {data.sources.length > 1 ? " · " + (i + 1) : ""}{" "}
                    <Iconify
                      className="inline-block align-[-0.1em]"
                      iconify="lucide:external-link"
                      size={13}
                    />
                  </span>
                </a>
              ),
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
