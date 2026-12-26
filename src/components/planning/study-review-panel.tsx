"use client";
import { readStudyView, rememberStudyView } from "@/lib/planning/study-display";
import { useId, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import type { StudyAssessment, Finding } from "@/lib/planning/study-assessment";
import { periodLabel, type StudyPlan } from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";
import { useRiskActivity, type RiskTools } from "./use-study-risk";
import { eventLabel, RiskOutcome } from "./study-risk-actions";
import { StudyRiskList } from "./study-risk-list";

import {
  reasons,
  sections,
  type Group,
} from "@/lib/planning/study-finding-copy";

const limitNames = {
  time: ["Time limit", "时间上限"],
  nodes: ["Node limit", "节点上限"],
  component: ["Component limit", "关联班次上限"],
  candidate: ["Candidate limit", "候选数量上限"],
  beam: ["Search width limit", "搜索宽度上限"],
  route: ["Route limit", "路线数量上限"],
  memory: ["Memory limit", "内存上限"],
  catalog_partial: ["Incomplete catalog", "目录不完整"],
  missing_evidence: ["Missing evidence", "资料不全"],
} as const;
const groupIcons: Record<Group, string> = {
  entry: "lucide:badge-check",
  offerings: "lucide:book-open",
  campus: "lucide:building2",
  degree: "lucide:graduation-cap",
  meetings: "lucide:calendar-days",
  search: "lucide:search",
};
function termLabel(value: string, locale: Locale) {
  return semesterLabel(periodLabel(value), locale);
}
function conclusion(model: StudyAssessment, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { search, coverage, certainty, witnessEndTerm: end } = model;
  if (search.result === "cancelled")
    return t("Cancelled. No new schedule.", "已取消，本次没有新方案");
  if (search.result === "invalid_input")
    return t("Correct the planning inputs", "请修正规划条件");
  if (coverage === "invalid")
    return t("Resolve the conflict before saving", "已有安排有冲突，请先处理");
  if (
    search.result === "infeasible" &&
    ["exhaustive", "bound"].includes(search.proof) &&
    !model.limits.length
  )
    return search.scope === "degree"
      ? t(
          "No schedule fits the checked degree requirements in this range",
          "核对范围内没有覆盖这些学位要求的排法",
        )
      : t(
          "No schedule fits this route in the selected terms",
          "当前学期范围内，这条路线排不下",
        );
  if (coverage === "partial")
    return t("Requirements outside this schedule", "课表外的专业要求");
  if (end && (coverage === "unknown" || certainty === "insufficient")) {
    const when = termLabel(end, locale);
    return t("Draft through " + when, "课表预排至 " + when);
  }
  if (coverage === "unknown" || certainty === "insufficient")
    return t("Schedule and degree coverage", "课表与学位要求");
  if (certainty === "conditional" && end) {
    const when = termLabel(end, locale);
    return t("Tentative schedule through " + when, "预排至 " + when);
  }
  if (coverage === "covered" && certainty === "verified_in_scope")
    return t("The checked requirements are covered", "已覆盖本次核对范围");
  return t("Scheduling assumptions", "安排依据");
}

export type ReviewJump = (
  term: string,
  source: HTMLElement,
  course?: string,
) => void;
export function StudyReviewPanel({
  model,
  tools,
  preview,
  locale,
  jump,
}: {
  tools?: RiskTools;
  model: StudyAssessment;
  preview: StudyPlan;
  locale: Locale;
  jump: ReviewJump;
}) {
  const id = useId();
  const { pending } = useRiskActivity(tools, "automatic");
  const [open, changeOpen] = useState(
    () => readStudyView("studyChecks", "closed") === "open",
  );
  const [critical, changeCritical] = useState(
    () => readStudyView("studyFocus", "all") === "critical",
  );
  const setOpen = (active: boolean) => {
    rememberStudyView("studyChecks", active ? "open" : "closed");
    changeOpen(active);
  };
  const setCritical = (active: boolean) => {
    rememberStudyView("studyFocus", active ? "critical" : "all");
    changeCritical(active);
  };
  const [term, setTerm] = useState("");
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { counts, search, limits } = model;
  // A forecast is useful context on the course. Keep it in the evidence
  // and exports without turning it into a separate task for every term.
  const findings = model.findings.filter((f) => f.code !== "forecast_only");
  const bounded =
    preview.limited ||
    search.outputTruncated ||
    limits.some((x) => !["catalog_partial", "missing_evidence"].includes(x));
  const visible = findings.filter(
    (f) =>
      (!critical ||
        f.severity === "block" ||
        f.severity === "risk" ||
        [
          "credit_shortfall",
          "degree_unmapped",
          "prerequisite_unmet",
          "specialization_pending",
          "load_exceeded",
        ].includes(f.code)) &&
      (!term ||
        f.terms.includes(term) ||
        (!f.terms.length &&
          model.ledger.occurrences.some(
            (c) => f.courses.includes(c.code) && term === c.term,
          ))),
  );
  const impacts =
    tools?.rows.filter(
      (r) =>
        (!term || term === r.term) &&
        (!critical || r.outcome !== "witness_on_time"),
    ) ?? [];
  const flags = limits.map((k) => t(limitNames[k][0], limitNames[k][1]));
  if (search.outputTruncated)
    flags.push(t("Output truncated", "结果仅部分展示"));
  if (bounded && !flags.length)
    flags.push(t("Limit reason unavailable", "未记录限制原因"));
  const show = (finding: Finding) => {
    const [, en, zh] = reasons[finding.code];
    return t(en, zh);
  };
  const blocked = model.coverage === "invalid";
  const verified =
    model.coverage === "covered" && model.certainty === "verified_in_scope";
  const openFromShortcut = () => {
    setTerm("");
    setCritical(false);
    setOpen(true);
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  };
  return (
    <section
      className="@container/review min-w-0 scroll-mt-[calc(var(--app-header-height)+8rem)] rounded-xl border border-border bg-card text-control wrap-anywhere"
      data-study-assessment={model.coverage}
      aria-labelledby={id + "-title"}
    >
      <div
        className={
          open
            ? "min-w-0"
            : "grid min-w-0 has-[ul>li]:@min-[800px]/review:grid-cols-[minmax(17rem,2fr)_minmax(0,3fr)]"
        }
      >
        <div
          className={
            "flex min-w-0 flex-col justify-center gap-2 p-3 @min-[640px]/review:p-4 " +
            (blocked
              ? "rounded-xl bg-accent/60"
              : verified
                ? "rounded-xl bg-success-soft/60"
                : "rounded-xl bg-muted/50")
          }
        >
          <h4
            id={id + "-title"}
            aria-live="polite"
            className="m-0 flex min-w-0 items-start gap-2.5 text-section-title font-semibold text-balance"
          >
            <Iconify
              iconify={
                blocked
                  ? "lucide:triangle-alert"
                  : verified
                    ? "lucide:circle-check"
                    : "lucide:list-checks"
              }
              className={
                blocked
                  ? "mt-1 shrink-0 text-destructive"
                  : verified
                    ? "mt-1 shrink-0 text-success"
                    : "mt-1 shrink-0 text-[#155e55]"
              }
              size={20}
            />
            {conclusion(model, locale)}
          </h4>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <button
              type="button"
              aria-controls={id}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className="@container/summary flex min-h-11 min-w-0 flex-1 basis-96 cursor-pointer flex-wrap items-baseline gap-y-2 rounded-md py-1 text-left text-meta text-muted-foreground tabular-nums hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="inline-flex flex-wrap items-center gap-2 font-medium">
                <span className="rounded-md bg-background px-2 py-1">
                  {t("Conditions", "课程条件")} · {counts.checks}
                </span>
                {counts.gaps > 0 && (
                  <span className="rounded-md bg-warning-soft px-2 py-1 text-warning">
                    {t("Open items", "未排入")} · {counts.gaps}
                  </span>
                )}
              </span>
              {(bounded || flags.length > 0) && (
                <span className="flex basis-full items-start gap-1.5 text-warning">
                  <Iconify
                    iconify="lucide:circle-alert"
                    className="mt-0.5 shrink-0"
                    size={14}
                  />
                  <span>
                    {[
                      ...(bounded ? [t("Search incomplete", "搜索受限")] : []),
                      ...flags,
                    ].join(" · ")}
                  </span>
                </span>
              )}
            </button>
            <Button
              variant="outline"
              className="min-h-11 max-w-full gap-2 whitespace-normal text-[#155e55] max-sm:w-full"
              data-review-toggle=""
              aria-expanded={open}
              aria-controls={id}
              onClick={() => setOpen(!open)}
              type="button"
            >
              {open
                ? t("Hide checks", "收起核对项")
                : t("Review issues", "查看核对项")}
              <span className="rounded-sm bg-[#e5f3ef] px-1.5 py-0.5 text-meta font-semibold tabular-nums">
                {findings.length}
              </span>
              <Iconify
                iconify={open ? "lucide:chevron-up" : "lucide:chevron-down"}
                size={16}
              />
            </Button>
          </div>
        </div>
        {!open && (
          <StudyRiskList
            {...{ model, preview, locale, jump, show, tools }}
            review={openFromShortcut}
          />
        )}
      </div>
      <div
        id={id}
        hidden={!open}
        data-review-center=""
        tabIndex={-1}
        className="min-w-0 scroll-mt-[calc(var(--app-header-height)+8rem)] rounded-b-xl border-t border-border px-3 pb-2 focus-visible:outline-2 focus-visible:outline-ring @min-[640px]/review:px-4"
      >
        <div className="flex flex-wrap items-center gap-2 py-3">
          <Button
            type="button"
            className="min-h-11 max-w-full whitespace-normal aria-pressed:border-[#155e55]/40 aria-pressed:bg-[#e5f3ef] aria-pressed:text-[#155e55]"
            data-review-critical=""
            variant={critical ? "secondary" : "outline"}
            aria-pressed={critical}
            onClick={() => setCritical(!critical)}
          >
            <Iconify iconify="lucide:list-filter" size={16} />
            {t("Focus on the target", "只看影响目标的项目")}
          </Button>
          <select
            data-review-filter=""
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            className="min-h-11 max-w-full min-w-0 rounded-md border border-border bg-card px-2 text-control focus-visible:outline-2 focus-visible:outline-ring"
            aria-label={t("Filter checks by term", "按学期筛选核对项")}
          >
            <option value="">{t("All terms", "全部学期")}</option>
            {preview.terms.map((r) => (
              <option key={r.term} value={r.term}>
                {termLabel(r.term, locale)}
              </option>
            ))}
          </select>
          <span
            role="status"
            className="ms-auto text-meta text-muted-foreground tabular-nums"
          >
            {visible.length} / {findings.length}
          </span>
        </div>
        {pending === "auto" && (
          <p role="status" className="m-0 py-2 text-meta text-muted-foreground">
            {t("Checking key courses…", "正在试算关键课程…")}
          </p>
        )}
        {impacts.length > 0 && (
          <section className="mb-2">
            <h5 className="m-0 flex items-center gap-2 rounded-md bg-secondary px-3 py-2 text-card-title font-semibold">
              <Iconify iconify="lucide:calendar-clock" size={18} />
              {t("Course timing checks", "课程时机试算")}{" "}
              <span className="ms-auto text-meta tabular-nums">
                {impacts.length}
              </span>
            </h5>
            <div className="divide-y divide-border/70">
              {impacts.map((r) => (
                <div
                  key={[r.course, r.term, r.event, r.destinationTerm].join("/")}
                  className="grid min-w-0 items-center gap-x-3 @min-[620px]/review:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)]"
                >
                  <button
                    type="button"
                    data-review-course={r.course}
                    className="inline-flex min-h-11 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-[#155e55] tabular-nums hover:bg-[#e5f3ef] focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={(e) => jump(r.term, e.currentTarget, r.course)}
                  >
                    <Iconify
                      iconify="lucide:arrow-up-right"
                      size={15}
                      className="shrink-0"
                    />
                    <span>
                      <strong>{r.course}</strong> · {termLabel(r.term, locale)}
                    </span>
                  </button>
                  <button
                    aria-label={r.course + " · " + eventLabel(r.event, locale)}
                    type="button"
                    data-review-risk-term={r.term}
                    onClick={(event) =>
                      jump("timing", event.currentTarget, r.course)
                    }
                    className="grid min-h-11 w-full min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring @min-[680px]/review:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]"
                  >
                    <span className="col-start-1 text-meta text-muted-foreground @min-[680px]/review:col-auto">
                      {eventLabel(r.event, locale)}
                      {r.destinationTerm &&
                        " " + termLabel(r.destinationTerm, locale)}
                    </span>
                    <RiskOutcome row={r} locale={locale} />
                    <Iconify
                      iconify="lucide:chevron-right"
                      className="col-start-2 row-span-3 row-start-1 text-[#155e55] @min-[680px]/review:col-auto @min-[680px]/review:row-auto"
                      size={16}
                    />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}
        {!visible.length && !impacts.length && (
          <p className="m-0 py-3 text-muted-foreground">
            {t("No checks match this filter.", "当前筛选条件下没有核对项。")}
          </p>
        )}
        {(Object.keys(sections) as Group[]).map((group) => {
          const list = visible.filter((f) => reasons[f.code][0] === group);
          if (!list.length) return null;
          // Show identical checks together without mixing terms, severities
          // or multi-course conflicts. Counts still include every finding.
          const rowsByReason = Map.groupBy(list, (f) =>
            f.courses.length > 1
              ? f.id
              : JSON.stringify([f.code, f.severity, f.terms, f.courses.length]),
          );
          return (
            <section key={group} className="pb-2">
              <h5 className="m-0 flex items-center gap-2 rounded-md bg-secondary px-3 py-2 text-card-title font-semibold">
                <Iconify iconify={groupIcons[group]} size={18} />
                {t(sections[group][0], sections[group][1])}{" "}
                <span className="ms-auto text-meta tabular-nums">
                  {list.length}
                </span>
              </h5>
              <ul className="m-0 grid min-w-0 list-none divide-y divide-border/70 p-0">
                {Array.from(rowsByReason.values(), (grouped) => {
                  const [f] = grouped;
                  const courses = new Set(
                    grouped.flatMap((finding) => finding.courses),
                  );
                  const rows = model.ledger.occurrences.filter(
                    (c) =>
                      courses.has(c.code) &&
                      (!f.terms.length || f.terms.includes(c.term)) &&
                      (!term || term === c.term),
                  );
                  return (
                    <li
                      key={f.id}
                      className="grid min-w-0 items-center gap-x-4 gap-y-1 px-2 py-2 @min-[620px]/review:grid-cols-[minmax(10rem,2fr)_minmax(0,3fr)]"
                    >
                      <div className="font-medium">
                        {f.severity === "block" && (
                          <strong className="text-destructive">
                            {t("Blocked", "冲突")} ·{" "}
                          </strong>
                        )}
                        {show(f)}
                        {grouped.length > 1 && " · " + grouped.length}
                        {f.terms.length > 0 && (
                          <span className="block text-meta text-muted-foreground">
                            {f.terms
                              .map((v) => termLabel(v, locale))
                              .join(" · ")}
                          </span>
                        )}
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 empty:hidden">
                        {rows.map((r) => (
                          <button
                            type="button"
                            key={r.term + "-" + r.position}
                            data-review-course={r.code}
                            className="inline-flex min-h-11 min-w-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-left font-medium text-[#155e55] tabular-nums hover:bg-[#e5f3ef] focus-visible:outline-2 focus-visible:outline-ring"
                            onClick={(event) =>
                              jump(r.term, event.currentTarget, r.code)
                            }
                          >
                            {r.code}
                            {!f.terms.length &&
                              " · " + termLabel(r.term, locale)}
                            <Iconify
                              iconify="lucide:arrow-up-right"
                              size={14}
                              className="shrink-0"
                            />
                          </button>
                        ))}
                        {Array.from(courses)
                          .filter((code) => !rows.some((c) => c.code === code))
                          .map((c) => (
                            <span
                              key={c}
                              className="rounded-sm bg-muted px-2 py-1 text-meta tabular-nums"
                            >
                              {c}
                            </span>
                          ))}
                        {!courses.size && f.code === "search_incomplete" && (
                          <span>{flags.join(" · ")}</span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </section>
  );
}
