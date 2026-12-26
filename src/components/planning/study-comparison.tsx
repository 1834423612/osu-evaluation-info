"use client";
import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import type { StudyEdit } from "@/lib/planning/study-adjustments";
import type { StudyPortfolio } from "@/lib/planning/study-portfolio";
import { diffPlans, type StudyDiff } from "@/lib/planning/study-diff";
import { LockControls, PartialAdoption } from "./study-scenario-edits";

export type ComparisonTools = {
  portfolio?: StudyPortfolio;
  loading: boolean;
  activeId?: string;
  changed?: StudyDiff;
  canUndo: boolean;
  compare: () => void;
  select: (id: string) => void;
  adjust: (edits: StudyEdit[]) => Promise<string | null>;
  undo: () => void;
  cancel: () => void;
  edits: StudyEdit[];
  unavailable?: boolean;
  readOnly?: boolean;
};
type Props = {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
  tools: ComparisonTools;
};
type Option = StudyPortfolio["options"][number];

const countChanges = (diff: StudyDiff) =>
  new Set(
    [...diff.added, ...diff.removed, ...diff.moved, ...diff.campusChanged].map(
      (p) => p.code,
    ),
  ).size;
const signed = (n: number) => (n > 0 ? "+" : "") + Number(n.toFixed(3));

export function StudyChanges({
  diff,
  locale,
}: {
  diff: StudyDiff;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (s: string) => localizedTermCode(s, locale);
  const unknown = t("Unverified", "待核实");
  const settings: Record<string, string> = {
    adjustments: t("Course locks", "课程锁定"),
    visitMode: t("Columbus visits", "主校修读"),
    history: t("Offering history", "历史记录"),
    program: t("Program", "专业"),
    publication: t("Catalog version", "目录版本"),
    sequence: t("Suggested sequence", "建议顺序"),
    limit: t("Credit limit", "学分上限"),
    preferredLimit: t("Workload preference", "学分偏好"),
    start: t("Starting term", "起始学期"),
    count: t("Plan length", "学期数"),
    entryPath: t("Application path", "申请身份"),
    specialization: t("Specialization", "专业方向"),
    summer: t("Summer terms", "暑期"),
    campus: t("Campus", "校区"),
    campuses: t("Campus changes", "转校计划"),
    regional: t("Regional offerings", "分校课程"),
    forecast: t("Forecasts", "预测开课"),
    heavyLimit: t("Demanding courses", "高负荷上限"),
    degree: t("Degree settings", "学位设置"),
  };
  const rows = [
    [t("Added", "新增"), diff.added.map((p) => p.code + " · " + term(p.term))],
    [
      t("Removed", "移除"),
      diff.removed.map((p) => p.code + " · " + term(p.term)),
    ],
    [
      t("Moved", "换期"),
      diff.moved.map((p) => p.code + " · " + term(p.from) + " → " + term(p.to)),
    ],
    [
      t("Campus changed", "校区变化"),
      diff.campusChanged.map((p) => p.code + " · " + p.from + " → " + p.to),
    ],
    [
      t("Term credits", "学期负荷变化"),
      diff.termLoadDelta
        .filter((change) => change.delta !== 0)
        .map(
          (p) =>
            term(p.term) +
            " · " +
            (p.delta === null ? unknown : signed(p.delta)),
        ),
    ],
    [t("New checks", "新增待核"), diff.newUnverified],
    [t("Timing risk changes", "时机风险变化"), diff.riskChanged ?? [unknown]],
    [
      t("Conditions changed", "条件变化"),
      [
        ...new Set(
          diff.assumptionChanged.map(
            (key) => settings[key] ?? t("Other conditions", "其他条件"),
          ),
        ),
      ],
    ],
    [
      t("Campus days change", "到校日变化"),
      [diff.workdayDelta === null ? unknown : signed(diff.workdayDelta)],
    ],
    [t("Locks preserved", "保留锁定"), [String(diff.unchangedLocks)]],
  ] as const;
  return (
    <dl
      data-study-diff=""
      className="m-0 grid min-w-0 gap-x-6 gap-y-3 rounded-lg bg-muted/50 p-3 text-meta leading-relaxed tabular-nums @min-[640px]/comparison:grid-cols-2"
    >
      {rows.map(([label, values]) =>
        values.length ? (
          <div key={label} className="grid min-w-0 content-start gap-1">
            <dt className="font-semibold">{label}</dt>
            <dd className="m-0 grid min-w-0 gap-1 wrap-anywhere text-muted-foreground">
              {values.map((value, i) => (
                <span key={i}>{value}</span>
              ))}
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

function Metrics({
  option,
  options,
  locale,
}: {
  option: Option;
  options: Option[];
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { visits, lastWindows, workdays, peak, unknown } = option.metrics;
  const values = [
    [t("Cross-campus", "跨校课程"), visits, "visits"],
    [t("Last windows", "最后窗口"), lastWindows, "lastWindows"],
    [t("Peak credits", "峰值学分"), Number(peak.toFixed(3)), "peak"],
    [
      workdays !== null && option.metrics.workTerm
        ? localizedTermCode(option.metrics.workTerm, locale) +
          " · " +
          t("Peak campus days per week", "每周最多到校日")
        : t("Days on campus", "到校日"),
      workdays,
      "workdays",
    ],
    [t("Open checks", "待核项目"), unknown, "unknown"],
  ] as const;
  return (
    <dl className="m-0 grid min-w-0 gap-x-5 gap-y-2 px-1 py-2 text-meta @min-[680px]/comparison:grid-cols-[1fr_1fr_1fr_1.5fr_1fr] @min-[680px]/comparison:px-3">
      {values.map(([label, value, metric]) => {
        const peak = Math.max(
          0,
          ...options.map(({ metrics }) => metrics[metric] ?? 0),
        );
        return (
          <div
            key={metric}
            className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 @min-[680px]/comparison:grid-cols-1 @min-[680px]/comparison:grid-rows-[1fr_auto_auto]"
          >
            <dt className="self-start text-muted-foreground">{label}</dt>
            <dd
              className={
                "m-0 font-semibold tabular-nums @min-[680px]/comparison:text-card-title" +
                (value === null ? " text-warning" : "")
              }
            >
              {value ?? t("Unverified", "待核实")}
            </dd>
            {options.length > 1 && (
              <dd
                aria-hidden="true"
                className={
                  "col-span-full m-0 h-1 overflow-hidden rounded-sm bg-secondary " +
                  (!peak || value === null ? "invisible" : "")
                }
              >
                <span
                  className="block h-full rounded-sm bg-[#398276]"
                  style={{
                    width:
                      (peak && value !== null ? (100 * value) / peak : 0) + "%",
                  }}
                />
              </dd>
            )}
          </div>
        );
      })}
    </dl>
  );
}

function Difference({
  diff,
  locale,
  children,
  open = false,
}: {
  diff: StudyDiff;
  locale: Locale;
  children?: React.ReactNode;
  open?: boolean;
}) {
  return (
    <details className="grid min-w-0 gap-2 pb-1" open={open}>
      <summary className="min-h-11 cursor-pointer rounded-md px-1 py-3 text-meta font-medium text-[#155e55] hover:underline focus-visible:outline-2 focus-visible:outline-ring">
        {text(locale, "View changes", "查看变化")} · +{diff.added.length} / −
        {diff.removed.length} · {text(locale, "Moved", "换期")}{" "}
        {diff.moved.length} · {text(locale, "New checks", "新增待核")}{" "}
        {diff.newUnverified.length}
      </summary>
      <div className="grid min-w-0 gap-3 pb-2">
        <StudyChanges diff={diff} locale={locale} />
        {children}
      </div>
    </details>
  );
}

export function StudyComparison({ input, preview, locale, tools }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { portfolio, loading, edits } = tools;
  const id = useId();
  const [showLocks, setShowLocks] = useState(false);
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const busy = pending || loading || !!tools.readOnly;
  const reset = () => setFailure("");
  async function apply(edits: StudyEdit[]) {
    if (running.current || busy) return;
    running.current = true;
    setPending(true);
    reset();
    try {
      const message = await tools.adjust(edits);
      if (message) setFailure(message);
    } catch {
      setFailure(
        t(
          "Recalculation failed. Your previous preview is intact.",
          "重新排课失败，已保留上一次预览。",
        ),
      );
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  const groups = useMemo(() => {
    const rows = (portfolio?.options ?? []).map((option, index) => ({
      option,
      index,
      diff: diffPlans(preview, option.preview, input, input),
    }));
    return [
      rows.filter(({ option }) => !option.declaredChanges.length),
      rows.filter(({ option }) => option.declaredChanges.length),
    ];
  }, [input, portfolio, preview]);
  const objective = {
    regional:
      input.catalog.campus === "COL"
        ? t("Home campus first", "本校优先")
        : t("Regional campus first", "留分校优先"),
    timing: t("More timing flexibility", "按期更稳"),
    work: t("Work schedule", "工作日优先"),
  };
  const compare = () => {
    reset();
    tools.compare();
  };
  const common = { input, preview, locale, busy, edits, apply };
  const limited = portfolio?.limited || portfolio?.reason === "incomplete";
  return (
    <section
      data-study-comparison=""
      data-telemetry-private=""
      aria-labelledby={id}
      className="@container/comparison grid min-w-0 scroll-mt-36 gap-2 rounded-xl border border-border bg-card p-3 @min-[600px]/ref:p-4"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="grid min-w-0 flex-1 basis-52 gap-1">
          <h3
            id={id}
            className="m-0 flex items-center gap-2 text-card-title font-semibold"
          >
            <Iconify
              iconify="lucide:route"
              size={17}
              className="shrink-0 text-[#155e55]"
            />
            {t("Compare schedules", "方案比较")}
          </h3>
          <span className="text-meta leading-relaxed text-muted-foreground">
            {t(
              "Preview changes here. Your saved schedule stays untouched.",
              "在这里试算和切换，原课表不会改变。",
            )}
          </span>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 [&>button]:min-h-11">
          {loading ? (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={tools.cancel}
            >
              {t("Cancel", "取消")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={compare}
              className="border-transparent bg-[#155e55] text-white hover:bg-[#104d46]"
              data-compare-start=""
            >
              <Iconify iconify="lucide:git-compare-arrows" size={16} />
              {tools.unavailable
                ? t("Retry", "重试")
                : portfolio
                  ? t("Compare again", "重新比较")
                  : t("Find alternatives", "试算其他排法")}
            </Button>
          )}
          {(!!preview.picks.length || !!edits.length) && (
            <Button
              type="button"
              variant="outline"
              data-lock-toggle=""
              aria-expanded={showLocks}
              aria-controls={id + "-locks"}
              disabled={busy}
              onClick={() => setShowLocks(!showLocks)}
            >
              <Iconify iconify="lucide:lock" size={15} />
              {t("Locks", "锁定课程")}
              {edits.length ? " · " + edits.length : ""}
            </Button>
          )}
          {tools.canUndo && (
            <Button
              type="button"
              variant="ghost"
              data-comparison-undo=""
              disabled={busy}
              onClick={() => {
                reset();
                tools.undo();
              }}
            >
              <Iconify iconify="lucide:rotate-ccw" size={15} />
              {t("Undo", "撤销")}
            </Button>
          )}
        </div>
      </div>
      <div
        role="status"
        className="grid min-w-0 gap-1 text-meta leading-relaxed empty:hidden"
      >
        {(pending || loading) && (
          <span>
            {pending
              ? t("Recalculating the whole schedule…", "正在重新核对整份课表…")
              : t("Comparing schedules…", "正在比较排法…")}
          </span>
        )}
        {tools.unavailable && !busy && (
          <span className="text-warning">
            {t(
              "Could not compare schedules. Your preview is unchanged.",
              "暂时无法比较，原预览已保留。",
            )}
          </span>
        )}
        {limited && (
          <span className="text-warning">
            {t(
              "Limited search. Other schedules may exist.",
              "搜索受限，可能还有其他排法。",
            )}
          </span>
        )}
        {!limited && portfolio?.reason === "same" && (
          <span>
            {t(
              "The available preferences produced the same schedule.",
              "当前条件下可比较的偏好得到同一排法。",
            )}
          </span>
        )}
      </div>
      {failure && (
        <p
          role="alert"
          className="m-0 rounded-md bg-warning-soft px-3 py-2 text-control text-warning"
        >
          {failure}
        </p>
      )}
      <div id={id + "-locks"} hidden={!showLocks}>
        {showLocks && <LockControls {...common} />}
      </div>
      {tools.changed && <Difference diff={tools.changed} locale={locale} />}
      {groups.map((rows, hypothesis) =>
        rows.length ? (
          <div
            key={hypothesis}
            data-study-hypothesis={hypothesis ? "" : undefined}
            className="grid min-w-0 gap-1 border-t border-border pt-3"
          >
            <h4 className="m-0 flex flex-wrap items-center gap-2 text-control font-semibold">
              {hypothesis
                ? t("Changed assumptions", "改变假设试算")
                : t("Same conditions", "同条件方案")}
              {portfolio && portfolio.options.length > 1 && (
                <span className="ms-auto text-meta font-normal text-muted-foreground">
                  {t(
                    "Bars compare each metric across schedules.",
                    "横条按同一指标比较各方案。",
                  )}
                </span>
              )}
            </h4>
            <ol className="m-0 grid min-w-0 list-none divide-y divide-border p-0">
              {rows.map(({ option, index, diff }) => {
                const selected = option.scenarioId === tools.activeId;
                const count = countChanges(diff);
                const title =
                  t("Schedule ", "方案 ") + String.fromCharCode(65 + index);
                return (
                  <li
                    key={option.scenarioId}
                    className="grid min-w-0 gap-1 py-3"
                  >
                    {!!hypothesis && (
                      <p className="m-0 text-meta wrap-anywhere text-warning">
                        {option.declaredChanges.join(" · ")}
                      </p>
                    )}
                    <button
                      type="button"
                      data-study-option={option.scenarioId}
                      aria-pressed={selected}
                      disabled={busy}
                      className={
                        "flex min-h-11 min-w-0 cursor-pointer flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg border px-3 py-2 text-left text-control focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default " +
                        (selected
                          ? "border-success/30 bg-success-soft text-success"
                          : "border-transparent bg-muted hover:border-[#155e55]")
                      }
                      onClick={() => {
                        if (!selected) {
                          reset();
                          tools.select(option.scenarioId);
                        }
                      }}
                    >
                      <span className="min-w-0 flex-1 basis-44 font-medium wrap-anywhere">
                        <strong>{title}</strong>
                        {option.objectives.map((key) => " · " + objective[key])}
                      </span>
                      <span className="inline-flex items-center gap-1 text-meta font-medium">
                        {selected
                          ? t("Viewing", "正在查看")
                          : t(
                              count +
                                (count === 1
                                  ? " course changed"
                                  : " courses changed"),
                              count + " 门变化",
                            )}
                        <Iconify
                          iconify={
                            selected ? "lucide:check" : "lucide:chevron-right"
                          }
                          size={15}
                        />
                      </span>
                    </button>
                    <Metrics
                      option={option}
                      options={portfolio?.options ?? []}
                      locale={locale}
                    />
                    {!selected && (
                      <Difference diff={diff} locale={locale}>
                        {!hypothesis && (
                          <PartialAdoption
                            key={preview.key + option.scenarioId}
                            {...common}
                            option={option.preview}
                            diff={diff}
                          />
                        )}
                      </Difference>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null,
      )}
      {!!portfolio?.trials?.length && (
        <div
          data-study-trials=""
          className="grid min-w-0 gap-1.5 border-t border-border pt-3 text-meta"
        >
          <h4 className="m-0 font-semibold">
            {t("Earlier terms checked", "提前修读试算")}
          </h4>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {portfolio.trials.map(({ code, from, term, campus, status }) => (
              <li
                key={[code, from, term, campus].join("|")}
                className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 tabular-nums"
              >
                <span>
                  <strong>{code}</strong> · {localizedTermCode(from, locale)} →{" "}
                  {localizedTermCode(term, locale)} · {campus}
                </span>
                <span
                  className={
                    status === "found"
                      ? "font-medium text-foreground"
                      : "text-warning"
                  }
                >
                  {status === "found"
                    ? t("Schedule found", "试算可行")
                    : status === "locked"
                      ? t("Locked", "已锁定")
                      : t("Not found within search limit", "预算内未找到")}
                </span>
              </li>
            ))}
          </ul>
          <p className="m-0 text-muted-foreground">
            {t(
              "Preview only. A backup term is not guaranteed. Open a course to review earlier placements.",
              "仅供试算，提前修读不保证另有备选。可点开课程条查看提前重排选项。",
            )}
          </p>
        </div>
      )}
    </section>
  );
}
