import type { ReactNode } from "react";
import { text, countLabel, type Locale } from "@/lib/i18n";
import {
  materialize,
  type Pathway,
  type PathwayTerm,
  type Variant,
} from "@/lib/lists/pathway-schedule";
import { summaryOf, compareSchedules } from "@/lib/lists/pathway-comparison";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { PersonalComparison } from "./pathway-personal";
import { LoadChart } from "./pathway-chart";
import { optionLabel } from "./pathway-option";
import { PathwayPanel } from "./pathway-panel";
import { Changes, PlanNotes } from "./pathway-differences";

type Props = {
  locale: Locale;
  data: Pathway;
  variant: Variant;
  terms: PathwayTerm[];
  compare?: Variant;
  compareTerms?: PathwayTerm[];
  onToggle: () => void;
  onAdopt: () => void;
  picking: boolean;
  children: ReactNode;
};
export function PathwayOverview({
  data,
  locale,
  variant,
  terms,
  compare,
  compareTerms,
  onToggle,
  onAdopt,
  picking,
  children,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const baseline = materialize(data, "standard");
  const target = compare
    ? (compareTerms ?? materialize(data, compare.id))
    : terms;
  const difference = compareSchedules(compare ? terms : baseline, target);
  const stats = summaryOf(terms),
    other = summaryOf(target);
  const n = difference.changes.length;
  const changed = countLabel(
    locale,
    n,
    "course changed",
    "courses changed",
    "门课有变动",
  );
  const from = compare
    ? optionLabel(variant, locale)
    : data.authorPlan
      ? optionLabel(data.variants[0], locale)
      : t("Four-year plan", "四年基准");
  const to = optionLabel(compare ?? variant, locale);
  const name = t(variant.title, variant.titleZh);
  const rows = [
    [t("Total credits", "总学分"), stats.hours, other.hours],
    [t("Peak term", "单期最高"), stats.peak, other.peak],
    [t("Summer credits", "暑期学分"), stats.summerHours, other.summerHours],
  ] as const;
  const sources = [
    [
      t("Published", "已发布"),
      data.target?.shifted ? 0 : variant.publishedHours,
      "bg-[#508ae4]",
    ],
    [
      data.authorPlan ? t("Planned", "计划") : t("Projected", "推算"),
      variant.estimatedHours +
        (data.target?.shifted ? variant.publishedHours : 0),
      "bg-[#afbee2]",
    ],
    [t("Transfer pending", "外修待审"), variant.pendingHours, "bg-[#edab4a]"],
    [t("Reserved", "预留"), variant.reservedHours, "bg-[#9f77db]"],
  ] as const;
  return (
    <>
      {picking && (
        <div className="mb-2 border-b border-border pb-2">{children}</div>
      )}
      <div className="grid min-w-0 items-stretch gap-3 border-b border-slate-200 pb-3 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-7 lg:pb-5">
        <div className="@container/load min-w-0">
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-1">
            <h2 className="text-control font-semibold min-[400px]:text-card-title sm:text-section-title">
              {t("Semester load", "学期负荷")}
              <span className="ml-2 text-meta font-normal text-slate-500 max-[400px]:sr-only">
                {t("Credits", "学分")}
              </span>
            </h2>
            <div className="ml-auto flex items-center gap-1">
              <PersonalComparison
                label={optionLabel(variant, locale)}
                locale={locale}
                terms={terms}
              />
              {!picking && data.variants.length > 1 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1 border-[#e1d7cd] bg-background px-2 text-meta"
                  onClick={onToggle}
                >
                  <Iconify iconify="lucide:git-compare-arrows" />
                  {t("Compare plans", "对比方案")}
                </Button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <LoadChart
              comparing={!!compare}
              locale={locale}
              rows={
                compare
                  ? difference.terms
                  : terms.map((current) => ({
                      key: current.key,
                      current,
                      candidate: undefined,
                      countDelta: 0,
                      delta: 0,
                    }))
              }
            />
          </div>
        </div>
        <div
          className="flex min-w-0 flex-col justify-center rounded-xl bg-[#faf7f2] px-3 py-2.5 sm:p-4 lg:mt-1 lg:p-5"
          aria-live="polite"
          aria-atomic="true"
        >
          {compare ? (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1.15fr)] items-center gap-x-2 gap-y-1 text-meta wrap-anywhere tabular-nums lg:gap-y-3">
              <span className="text-slate-600">{t("Plan", "课单")}</span>
              <strong className="text-center text-[#087565]">A · {from}</strong>
              <strong className="text-center text-[#6145bd]">B · {to}</strong>
              <span className="text-slate-600">{t("Courses", "课程数")}</span>
              {[terms, target].map((list, i) => (
                <span
                  key={i}
                  className={
                    i
                      ? "text-center text-control font-semibold text-[#6145bd]"
                      : "text-center text-control font-medium"
                  }
                >
                  {list.reduce(
                    (n, term) =>
                      n + term.items.filter((item) => !item.reserved).length,
                    0,
                  )}
                </span>
              ))}
              {rows.map(([k, a, b]) => (
                <div className="contents" key={k}>
                  <span className="text-slate-600">{k}</span>
                  <span className="text-center text-control font-medium">
                    {a}
                  </span>
                  <span className="text-center text-control font-semibold text-[#6145bd]">
                    {b}
                  </span>
                </div>
              ))}
              <div className="col-span-3 mt-1 flex flex-wrap items-center justify-between gap-1">
                <a
                  className="inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline"
                  href="#plan-differences"
                >
                  {changed}
                  <Iconify iconify="lucide:arrow-down" size={14} />
                </a>
                <Button onClick={onAdopt} className="h-9 rounded-lg text-meta">
                  {t("Use this plan", "使用此方案")}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                <h3 className="text-control font-semibold text-balance wrap-anywhere text-[#4b303b] sm:text-card-title">
                  {name}
                </h3>
                {variant.id !== "standard" || n > 0 ? (
                  <PathwayPanel
                    title={name}
                    description={
                      data.authorPlan
                        ? t("Compared with ", "对比 ") + from
                        : t(
                            "Compared with the four-year plan",
                            "与四年基准课单相比",
                          )
                    }
                    initial={n ? "changes" : "notes"}
                    panels={[
                      ...(n
                        ? [
                            {
                              id: "changes",
                              label: t("Changes", "变动课程"),
                              body: (
                                <Changes
                                  locale={locale}
                                  comparison={difference}
                                  a={from}
                                  b={to}
                                />
                              ),
                            },
                          ]
                        : []),
                      {
                        id: "notes",
                        label: t("Planning notes", "排课说明"),
                        body: <PlanNotes variant={variant} locale={locale} />,
                      },
                    ]}
                  >
                    <button className="inline-flex min-h-11 cursor-pointer items-center gap-0.5 text-meta font-medium text-primary hover:underline">
                      {n ? changed : t("Why this plan", "排课说明")}
                      <Iconify iconify="lucide:chevron-right" size={14} />
                    </button>
                  </PathwayPanel>
                ) : (
                  data.minimum > 0 && (
                    <span className="text-meta text-slate-600">
                      {t("Degree min.", "毕业最低")} {data.minimum}
                    </span>
                  )
                )}
              </div>
              <dl className="mt-2 grid grid-cols-3 divide-x divide-slate-200 text-center lg:my-5">
                {rows.map(([label, value]) => (
                  <div
                    key={label}
                    className="flex flex-col-reverse justify-end gap-0.5"
                  >
                    <dt className="text-meta text-slate-600">{label}</dt>
                    <dd className="text-section-title leading-tight font-semibold tabular-nums sm:text-page-title">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              <div
                className="mt-3 hidden h-2 gap-0.5 overflow-hidden rounded-full lg:flex"
                aria-hidden="true"
              >
                {sources.map(
                  ([label, value, color]) =>
                    value > 0 && (
                      <span
                        key={label}
                        className={color}
                        style={{ flex: value }}
                      />
                    ),
                )}
              </div>
              <ul className="mt-2 hidden flex-wrap gap-x-3 gap-y-1 text-meta text-slate-600 lg:flex">
                {sources.map(
                  ([label, value, color]) =>
                    value > 0 && (
                      <li
                        key={label}
                        className="inline-flex items-center gap-1.5"
                      >
                        <span className={"size-2 rounded-full " + color} />
                        {label} {value}
                      </li>
                    ),
                )}
              </ul>
            </>
          )}
        </div>
      </div>
      {!picking && children}
      {compare && (
        <section
          id="plan-differences"
          className="mt-4 scroll-mt-[calc(var(--app-header-height)+var(--comparison-height)-5rem)] border-t border-slate-200 pt-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h3 className="text-card-title font-semibold">
              {t("What changes", "课程变动")}
            </h3>
            <PathwayPanel
              title={t("Compare plans", "对比方案")}
              description={t("Scheduling notes", "排课说明")}
              initial="b"
              panels={[
                {
                  id: "a",
                  label: t("Current", "当前方案"),
                  body: <PlanNotes locale={locale} variant={variant} />,
                },
                {
                  id: "b",
                  label: t("Alternative", "对比方案"),
                  body: <PlanNotes locale={locale} variant={compare} />,
                },
              ]}
            >
              <Button variant="link" className="min-h-11">
                {t("Planning notes", "排课说明")}
                <Iconify iconify="lucide:chevron-right" />
              </Button>
            </PathwayPanel>
          </div>
          <Changes locale={locale} comparison={difference} a={from} b={to} />
          <p className="mt-2 text-meta text-slate-600">
            {t(
              "Course details below follow the current plan. Using the other plan resets swaps.",
              "下方课程仍为当前课单，采用对比方案会重置换课。",
            )}
          </p>
        </section>
      )}
      <div className="mt-3 grid items-start gap-1.5 text-meta text-muted-foreground">
        <span className="flex flex-wrap gap-x-2 lg:hidden">
          {sources.map(
            ([label, value]) =>
              value > 0 && (
                <span key={label}>
                  {label} {value}
                </span>
              ),
          )}
        </span>
        <span className="block text-pretty">
          <Iconify
            iconify="lucide:info"
            size={15}
            className="mr-1.5 inline align-text-bottom"
          />
          {data.authorPlan
            ? t(
                "Author example · confirm availability and credits.",
                "作者示例 · 请核对开课与学分。",
              )
            : data.target?.shifted
              ? t(
                  "AI example · shifted dates require verification.",
                  "AI 编排示例 · 调整后的开课需复核。",
                )
              : t(
                  "AI example · Offerings after Spring 2027 are projected from past terms.",
                  "AI 编排示例 · 2027 春后按同季开课记录推算。",
                )}
          {(variant.transfer || compare?.transfer) &&
            t(
              " Transfers use OSU credits, which may differ from host credits.",
              " 外修按 OSU 目标学分计，外校学分可能不同。",
            )}
        </span>
        {data.minimum > 0 && (compare || variant.id !== "standard") && (
          <span>
            {t("Degree minimum", "毕业最低要求")} {data.minimum}{" "}
            {t("credits", "学分")}
          </span>
        )}
      </div>
    </>
  );
}
