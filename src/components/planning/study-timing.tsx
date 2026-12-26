"use client";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { RouteTiming } from "@/lib/planning/reference-optimizer-domains";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import {
  periodLabel,
  type StudyInput,
  type StudyPlan,
  type CompletionImpact,
} from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";
import { SeasonMark, SubjectMark } from "./semester-visuals";
import { PlanningEvidence } from "./planning-evidence";
import type { RiskTools } from "./use-study-risk";
import { HistorySummary } from "./study-course-history";
import { SeasonalEvidence } from "./seasonal-evidence";
import { RiskActions } from "./study-risk-actions";
import { runTimingWorker } from "./study-worker-client";

type Props = {
  tools?: RiskTools;
  focusOnOpen?: React.RefObject<string | null>;
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
  active: boolean;
};

function termLabel(period: string, locale: Locale) {
  return semesterLabel(periodLabel(period), locale);
}

function byConstraint(a: RouteTiming, b: RouteTiming) {
  return (
    a.offerings - b.offerings ||
    b.unlocks.length - a.unlocks.length ||
    a.code.localeCompare(b.code, "en")
  );
}

function TimingLimit({ row, locale }: { row: RouteTiming; locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const count = row.offerings;
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-meta font-medium tabular-nums " +
        (count === 0
          ? "bg-accent text-accent-foreground"
          : count === 1
            ? "bg-warning-soft text-warning"
            : "bg-[#e9f2fa] text-[#245777]")
      }
    >
      <Iconify
        iconify={count === 0 ? "lucide:triangle-alert" : "lucide:hourglass"}
        size={15}
      />
      {row.strictCycle
        ? t("Prerequisite cycle", "先修要求冲突")
        : count === 0
          ? t("No matching term", "无可选学期")
          : count === 1
            ? t("At most 1 term", "最多 1 个学期")
            : t(`Up to ${count} terms`, `最多 ${count} 个学期`)}
    </span>
  );
}

// This is an upper bound for one route, not an enrollment guarantee. Keep the
// tightest window beside the courses even when the comparison sheet is closed.
export function TermTiming({
  preview,
  term,
  locale,
}: Pick<Props, "preview" | "locale"> & { term: string }) {
  if (!preview.search || preview.blockedByExisting || !preview.timing?.length)
    return null;
  const picked = new Set(
    preview.picks.filter((p) => p.term === term).map((p) => p.code),
  );
  const [first] = preview.timing
    .filter((row) => picked.has(row.code))
    .sort(byConstraint);
  if (!first) return null;
  return (
    <div
      data-study-term-timing={term}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-meta wrap-anywhere"
    >
      <TimingLimit row={first} locale={locale} />
      <strong className="font-semibold tabular-nums">{first.code}</strong>
      {first.latest && (
        <span className="text-muted-foreground tabular-nums">
          {text(locale, "Last candidate on this route", "当前路线最后候选期")}{" "}
          {termLabel(first.latest, locale)}
        </span>
      )}
    </div>
  );
}

export function StudyTiming(props: Props) {
  const { locale, preview } = props;
  if (!preview.search || preview.blockedByExisting) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { evaluated, oversized, unfinished } = preview.search;
  const picked = new Map(preview.picks.map((p) => [p.code, p.term]));
  for (const row of props.tools?.automatic ?? [])
    if (!picked.has(row.course)) picked.set(row.course, row.term);
  const rows = [...(preview.timing ?? [])].sort(byConstraint);
  const first = rows.find((r) => picked.has(r.code));
  const when = first && picked.get(first.code);
  const title = t("Course timing", "课程时机");
  return (
    <PlanningEvidence
      title={title}
      description={t(
        "Skip to reschedule. Missed courses must wait.",
        "移出可提前，错过只能补修。",
      )}
      trigger={
        <Button
          type="button"
          variant="outline"
          data-study-timing=""
          className="h-auto min-h-12 w-full min-w-0 flex-wrap justify-between gap-x-4 gap-y-2 rounded-xl px-3 py-3 text-left whitespace-normal hover:bg-muted max-sm:h-auto max-sm:py-3"
        >
          <span className="inline-flex items-center gap-2 text-card-title font-semibold">
            <Iconify
              iconify="lucide:calendar-clock"
              className="size-5 text-[#155e55]"
            />
            {title}
          </span>
          {first && when && (
            <span className="order-last flex min-w-0 basis-full flex-wrap items-center gap-x-2 gap-y-1.5 text-control font-normal wrap-anywhere tabular-nums @min-[760px]/ref:order-none @min-[760px]/ref:flex-1 @min-[760px]/ref:basis-auto @min-[760px]/ref:border-s @min-[760px]/ref:border-border @min-[760px]/ref:ps-4">
              <span className="inline-flex items-center gap-1.5">
                <SeasonMark term={when} size={26} />
                {t("Suggested", "建议")} {termLabel(when, locale)}
              </span>
              <strong className="font-semibold">{first.code}</strong>
              <TimingLimit row={first} locale={locale} />
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-control font-medium text-[#155e55]">
            {first ? t("Compare", "对比学期") : t("Routes", "查看路线")}
            <Iconify iconify="lucide:chevron-right" size={16} />
          </span>
        </Button>
      }
    >
      <div className="mb-3 grid gap-1 text-meta text-muted-foreground">
        <p className="m-0 flex items-center gap-1.5 font-medium text-foreground tabular-nums">
          <Iconify iconify="lucide:route" size={16} />
          {t(
            `${evaluated} ${evaluated === 1 ? "route" : "routes"} checked`,
            `已查 ${evaluated} 条路线`,
          )}
        </p>
        {!!(oversized + unfinished) && (
          <p className="m-0 text-warning">
            {t(
              `Skipped ${oversized} oversized routes and left ${unfinished} incomplete.`,
              `${oversized} 条路线规模超限，另有 ${unfinished} 条尚未算完。`,
            )}
          </p>
        )}
        <p className="m-0 leading-relaxed">
          {t(
            "Term counts are upper bounds for this route. Workload, other courses and unpublished offerings can narrow them. Comparisons check other routes too.",
            "可选学期数是当前路线的上限。课业负担、其他课程和未发布的开课安排都可能缩小范围。对比时也会检查其他路线。",
          )}
        </p>
      </div>
      <TimingRows {...props} rows={rows} picked={picked} />
    </PlanningEvidence>
  );
}

// This child unmounts with the sheet. Its worker and results cannot change
// the preview, the selected links or a confirmed row in the underlying plan.
function TimingRows({
  tools,
  focusOnOpen,
  input,
  preview,
  locale,
  active,
  rows,
  picked,
}: Props & { rows: RouteTiming[]; picked: Map<string, string> }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focusOnOpen?.current) return;
    const frame = requestAnimationFrame(() => {
      const requested = focusOnOpen.current;
      focusOnOpen.current = null;
      const target = Array.from(
        list.current?.querySelectorAll<HTMLButtonElement>(
          "[data-study-defer]",
        ) ?? [],
      ).find((button) => button.dataset.studyDefer === requested);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusOnOpen]);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<CompletionImpact | null>(null);
  async function compare(code: string, at: number) {
    controller.current?.abort();
    setError("");
    setResult(null);
    if (pending === code) {
      setPending("");
      return;
    }
    const c = new AbortController();
    controller.current = c;
    setPending(code);
    try {
      const next = await runTimingWorker(input, { code, at }, c.signal);
      if (!c.signal.aborted) setResult(next);
    } catch {
      if (!c.signal.aborted) setError(code);
    } finally {
      if (!c.signal.aborted) setPending("");
    }
  }
  if (!rows.length && !picked.size)
    return (
      <p className="my-3">
        {t(
          "No courses to compare in this preview.",
          "当前预览没有可对比的课程。",
        )}
      </p>
    );
  // The worker takes an index in the original terms array. Keep that index
  // when empty groups are omitted and unplaced courses appear at the end.
  const groups = [...preview.terms.map((r) => r.term), undefined];
  const seasons = new Map(
    [...preview.picks, ...(preview.reservations ?? [])].map((p) => [p.code, p]),
  );
  function seasonalEvidence(code: string) {
    const choice = seasons.get(code);
    return (
      <>
        {choice?.history && (
          <HistorySummary evidence={choice.history} locale={locale} />
        )}
        {choice?.offeringHistory && (
          <SeasonalEvidence
            evidence={choice.offeringHistory}
            campus={choice.campus ?? input.catalog.campus}
            locale={locale}
          />
        )}
      </>
    );
  }
  return (
    <div className="grid min-w-0 gap-4" ref={list}>
      {groups.map((when, index) => {
        const items = rows.filter((row) => picked.get(row.code) === when);
        const extra = Array.from(picked).filter(
          ([code, period]) =>
            period === when && !rows.some((r) => r.code === code),
        );
        if (!items.length && !extra.length) return null;
        const count = items.length + extra.length;
        return (
          <section
            key={when ?? "unplaced"}
            data-study-timing-term={when ?? "unplaced"}
            className="min-w-0"
          >
            <h3 className="m-0 flex flex-wrap items-center gap-2 rounded-lg bg-muted px-2 py-2 text-card-title font-semibold tabular-nums">
              {when ? (
                <>
                  <SeasonMark term={when} size={30} />
                  <span>{termLabel(when, locale)}</span>
                  <span className="text-meta font-normal text-muted-foreground">
                    {t("Suggested", "建议学期")}
                  </span>
                </>
              ) : (
                <>
                  <Iconify iconify="lucide:calendar-clock" size={18} />
                  {t("Not scheduled", "暂未排入")}
                </>
              )}
              <span className="ml-auto text-meta font-medium text-muted-foreground max-[350px]:sr-only">
                {t(
                  `${count} ${count === 1 ? "course" : "courses"}`,
                  `${count} 门`,
                )}
              </span>
            </h3>
            <ul className="m-0 list-none divide-y divide-border p-0">
              {tools &&
                extra.map(([code, term]) => (
                  <li key={code} className="grid min-w-0 gap-3 py-4">
                    <h4 className="m-0 flex items-center gap-2 text-course-title font-semibold tabular-nums">
                      <SubjectMark subject={code} size={32} />
                      {code}
                    </h4>
                    {seasonalEvidence(code)}
                    <RiskActions
                      {...{ tools, code, term, locale }}
                      locked={!preview.picks.some((p) => p.code === code)}
                    />
                  </li>
                ))}
              {items.map((row) => {
                const { code } = row;
                const check = result?.code === code ? result : null;
                return (
                  <li key={code} className="grid min-w-0 gap-3 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="m-0 flex min-w-0 items-center gap-2 text-course-title font-semibold wrap-anywhere tabular-nums">
                        <SubjectMark subject={code} size={32} />
                        {code}
                      </h4>
                      <TimingLimit row={row} locale={locale} />
                    </div>
                    <TimingWindow row={row} locale={locale} />
                    {when && seasonalEvidence(code)}
                    {when && tools && (
                      <RiskActions
                        {...{ tools, code, locale }}
                        term={when}
                        locked={input.options.adjustments?.some(
                          (e) => e.kind !== "pool" && e.code === code,
                        )}
                      />
                    )}
                    {when && (
                      <Button
                        variant="ghost"
                        type="button"
                        data-study-route-estimate={code}
                        disabled={active}
                        className="h-auto min-h-11 w-full justify-start text-left whitespace-normal hover:text-[#155e55] max-sm:h-auto"
                        onClick={() => void compare(code, index)}
                      >
                        <Iconify
                          iconify={
                            pending === code
                              ? "lucide:x"
                              : "lucide:git-compare-arrows"
                          }
                          className="text-[#155e55]"
                        />
                        {pending === code
                          ? t("Cancel comparison", "取消对比")
                          : t(
                              `Compare route timing without ${code} this term`,
                              `仅对比本期不选 ${code} 的路线时间`,
                            )}
                      </Button>
                    )}
                    <div role="status" className="text-meta empty:sr-only">
                      {error === code && (
                        <p className="m-0 text-destructive">
                          {t(
                            "Couldn’t compare. Try again.",
                            "未能完成对比，请重试。",
                          )}
                        </p>
                      )}
                      {pending === code &&
                        t(
                          "Checking alternatives on this device…",
                          "正在本机检查替代路线…",
                        )}
                      {check && <Comparison check={check} locale={locale} />}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function TimingWindow({ row, locale }: { row: RouteTiming; locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const together = row.sameTerm.filter((c) => c !== row.code);
  return (
    <div className="grid min-w-0 gap-2 text-meta text-muted-foreground tabular-nums">
      {row.strictCycle ? (
        <p className="m-0 text-warning">
          {t(
            "A prerequisite cycle blocks this route.",
            "先修要求形成循环，当前路线无法排完。",
          )}{" "}
          {row.sameTerm.join(", ")}
        </p>
      ) : row.earliest && row.earliest === row.latest ? (
        <span className="flex flex-wrap items-center justify-between gap-x-2 rounded-md bg-warning-soft px-2 py-2 text-warning">
          {t("Only candidate on this route", "当前路线唯一候选学期")}{" "}
          <strong className="font-medium text-foreground">
            {termLabel(row.earliest, locale)}
          </strong>
        </span>
      ) : row.earliest && row.latest ? (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-1.5 rounded-lg bg-muted/60 px-2.5 py-2">
          <span className="grid min-w-0 gap-0.5">
            {t("Earliest", "最早")}
            <strong className="font-semibold text-foreground">
              {termLabel(row.earliest, locale)}
            </strong>
          </span>
          <span className="grid min-w-0 gap-0.5 text-center">
            {!!row.slack && (
              <span>
                {t(
                  `${row.slack} ${row.slack === 1 ? "term" : "terms"} apart`,
                  `相隔 ${row.slack} 个学期`,
                )}
              </span>
            )}
            <span
              className="flex items-center text-muted-foreground"
              aria-hidden="true"
            >
              <span className="size-1.5 rounded-full bg-current" />
              <span className="grow border-t border-dashed border-current" />
              <Iconify
                iconify="lucide:chevron-right"
                size={12}
                className="-ms-1.5 shrink-0"
              />
            </span>
          </span>
          <span className="grid min-w-0 gap-0.5 text-right">
            {t("Last candidate", "最后候选期")}
            <strong className="font-semibold text-foreground">
              {termLabel(row.latest, locale)}
            </strong>
          </span>
        </div>
      ) : (
        <p className="m-0 text-warning">
          {t(
            "No term supports this entire route in the current window.",
            "当前范围内未找到能支持整条路线的学期。",
          )}
        </p>
      )}
      {!row.strictCycle && !!together.length && (
        <div className="flex items-start gap-1.5">
          <Iconify
            iconify="lucide:link2"
            size={16}
            className="shrink-0 text-[#604883]"
          />
          <span>
            {t("Take together with ", "须同学期修读 ")}
            <strong className="font-medium text-foreground">
              {together.join(", ")}
            </strong>
          </span>
        </div>
      )}
      {!!row.unlocks.length && (
        <div className="flex items-start gap-1.5">
          <Iconify
            iconify="lucide:git-branch"
            size={16}
            className="shrink-0 text-[#245777]"
          />
          <span className="grid min-w-0 gap-1">
            {t("Later on this route ", "当前路线的后续课 ")}
            <strong className="flex flex-wrap gap-1.5 font-medium text-foreground">
              {row.unlocks.map((code) => (
                <span
                  key={code}
                  className="inline-block rounded-sm bg-[#e9f2fa] px-1.5 py-0.5 text-[#245777]"
                >
                  {code}
                </span>
              ))}
            </strong>
          </span>
        </div>
      )}
    </div>
  );
}

function Comparison({
  check,
  locale,
}: {
  check: CompletionImpact;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const complete = check.current.term && check.later.term;
  return (
    <div
      data-study-route-estimate-result=""
      className={
        "grid gap-2 rounded-lg p-3 " +
        (complete && check.delay === 0
          ? "bg-success-soft text-success"
          : "bg-warning-soft text-warning")
      }
    >
      <div className="flex items-start gap-2 font-medium">
        <Iconify
          iconify={
            complete && check.delay === 0
              ? "lucide:circle-check"
              : "lucide:circle-alert"
          }
          className="shrink-0"
          size={18}
        />
        {!complete
          ? t(
              "No complete comparison found in this window. Try a longer range.",
              "在当前时间范围内未找到两份完整方案，请尝试扩大范围。",
            )
          : check.delay === null
            ? t(
                "These are estimates. The earliest finish is uncertain.",
                "仅为估计，尚不能确认最早完成时间。",
              )
            : check.delay === 0
              ? t(
                  "The earliest completion term stays the same.",
                  "最早排完课程的学期不变。",
                )
              : t(
                  `This set of courses takes at least ${check.delay} more ${check.delay === 1 ? "term" : "terms"}.`,
                  `这组课程至少晚 ${check.delay} 个学期排完。`,
                )}
      </div>
      {check.current.term && check.later.term && (
        <>
          <dl className="m-0 grid grid-cols-2 gap-x-3 text-foreground tabular-nums">
            <div>
              <dt>{t("Current finish", "原条件下排完课程")}</dt>
              <dd className="m-0 text-control font-semibold">
                {termLabel(check.current.term, locale)}
              </dd>
            </div>
            <div>
              <dt>{t("If skipped", "去掉本次选择后")}</dt>
              <dd className="m-0 text-control font-semibold">
                {termLabel(check.later.term, locale)}
              </dd>
            </div>
          </dl>
          {!!check.changed.length && (
            <span>
              {t("Changed courses", "变动课程")} · {check.changed.join(", ")}
            </span>
          )}
        </>
      )}
    </div>
  );
}
