"use client";
import { useId, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import type { StudyAssessment, Finding } from "@/lib/planning/study-assessment";
import { periodLabel, type StudyPlan } from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";
import type { RiskTools } from "./use-study-risk";
import { eventLabel, riskOutcome } from "./study-risk-actions";
import { StudyRiskList } from "./study-risk-list";

const sections = {
  entry: ["Eligibility", "修读资格"],
  offerings: ["Offerings and credits", "开课与学分"],
  campus: ["Campus and permission", "校区与许可"],
  degree: ["Degree requirements", "专业要求"],
  meetings: ["Class sections", "班次"],
  search: ["Search limits", "搜索范围"],
} as const;
type Group = keyof typeof sections;
const reasons = {
  forecast_only: [
    "offerings",
    "Check the forecast against the next catalog",
    "目录发布后核对预测课程",
  ],
  rule_conflict: ["entry", "Two rules disagree", "核对适用的规则版本"],
  rule_incomplete: ["entry", "Check the course conditions", "核对修读条件"],
  degree_unmapped: [
    "degree",
    "Check which requirements count in BDP",
    "在 BDP 核对学位要求",
  ],
  entry_pending: ["entry", "Confirm college admission", "确认学院录取状态"],
  specialization_pending: [
    "entry",
    "Confirm when your major takes effect",
    "确认专业生效学期",
  ],
  standing_unknown: [
    "entry",
    "Check credits earned before enrollment",
    "核对此前已获学分",
  ],
  visit_review: [
    "campus",
    "Check visiting campus permission",
    "确认跨校选课许可",
  ],
  visit_blocked: ["campus", "Resolve the campus conflict", "处理跨校冲突"],
  hours_unknown: ["offerings", "Check missing credits", "补充未确认的学分"],
  load_exceeded: [
    "offerings",
    "Check space in the term and the credit limit",
    "核对学期余量与学分上限",
  ],
  last_window: [
    "offerings",
    "Check the last available term",
    "核对最后可选学期",
  ],
  no_alternate_found: [
    "offerings",
    "No other term found yet",
    "尚未找到其他可行学期",
  ],
  search_incomplete: [
    "search",
    "More schedules may be possible",
    "搜索未完成，可能还有其他排法",
  ],
  section_unverified: [
    "meetings",
    "Check times, seats and linked sections",
    "核对班次时间、名额和关联实验",
  ],
  existing_conflict: ["entry", "Check the existing schedule", "核对已有安排"],
  transition_review: [
    "campus",
    "Check when the campus change takes effect",
    "核对转校生效学期",
  ],
  prerequisite_unmet: [
    "entry",
    "Review earlier prerequisites",
    "核对先修课的完成时间",
  ],
  credit_shortfall: [
    "degree",
    "Review the difference from your credit target",
    "核对距离学分目标的差额",
  ],
  source_unavailable: [
    "offerings",
    "Check missing course information",
    "核对缺失的课程资料",
  ],
} as const satisfies Record<Finding["code"], readonly [Group, string, string]>;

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
    return t("Some requirements remain unresolved", "仍有要求未排入或待确认");
  if (end && (coverage === "unknown" || certainty === "insufficient")) {
    const when = termLabel(end, locale);
    return t(
      "Known courses fit through " + when + ". Check full degree requirements.",
      "已知课程可排到 " + when + "，完整学位要求待核对",
    );
  }
  if (coverage === "unknown" || certainty === "insufficient")
    return t(
      "The available records do not confirm full coverage",
      "资料不足，暂无法确认完整覆盖",
    );
  if (certainty === "conditional" && end) {
    const when = termLabel(end, locale);
    return t(
      "Courses fit through " + when + " if the checks below hold",
      "按当前假设可排到 " + when + "，仍需核实",
    );
  }
  if (coverage === "covered" && certainty === "verified_in_scope")
    return t("The checked requirements are covered", "已覆盖本次核对范围");
  return t(
    "Review the assumptions behind this schedule",
    "请核对这份安排的成立条件",
  );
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
  const [open, setOpen] = useState(false);
  const [critical, setCritical] = useState(false);
  const [term, setTerm] = useState("");
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { counts, search, limits, findings } = model;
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
  const openFromShortcut = () => {
    setTerm("");
    setCritical(false);
    setOpen(true);
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  };
  return (
    <section
      className="grid min-w-0 scroll-mt-[calc(var(--app-header-height)+6rem)] gap-1 text-control wrap-anywhere"
      data-study-assessment={model.coverage}
      aria-labelledby={id + "-title"}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h4
          id={id + "-title"}
          aria-live="polite"
          className="m-0 flex min-w-0 flex-1 basis-64 items-start gap-2 text-section-title font-semibold text-balance"
        >
          <Iconify
            iconify={blocked ? "lucide:triangle-alert" : "lucide:list-checks"}
            className={
              blocked
                ? "mt-1 shrink-0 text-destructive"
                : "mt-1 shrink-0 text-primary"
            }
            size={20}
          />
          {conclusion(model, locale)}
        </h4>
        <Button
          variant="outline"
          className="min-h-11 max-w-full whitespace-normal"
          data-review-toggle=""
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          type="button"
        >
          {open
            ? t("Hide checks", "收起核对项")
            : t("Review issues", "查看核对项")}{" "}
          · {counts.distinctIssues}
          <Iconify
            iconify={open ? "lucide:chevron-up" : "lucide:chevron-down"}
            size={16}
          />
        </Button>
      </div>
      <button
        type="button"
        aria-controls={id}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 min-w-0 cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md py-2 text-left text-muted-foreground tabular-nums hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span>
          {t(
            counts.flaggedCourses + " courses to check",
            counts.flaggedCourses + " 门课需核实",
          )}
        </span>
        <span>{t(counts.checks + " checks", counts.checks + " 条检查")}</span>
        {!!counts.gaps && (
          <span>
            {t(counts.gaps + " unresolved", counts.gaps + " 项待解决")}
          </span>
        )}
        {bounded && (
          <strong className="font-medium text-warning">
            {t("Search incomplete", "搜索受限")}
          </strong>
        )}
        {flags.length > 0 && (
          <span className="text-warning">{flags.join(" · ")}</span>
        )}
      </button>
      {!open && (
        <StudyRiskList
          {...{ model, preview, locale, jump, show, tools }}
          review={openFromShortcut}
        />
      )}
      <div
        id={id}
        hidden={!open}
        data-review-center=""
        tabIndex={-1}
        className="min-w-0 scroll-mt-[calc(var(--app-header-height)+6rem)] border-t border-border focus-visible:outline-2 focus-visible:outline-ring"
      >
        <div className="flex flex-wrap items-center gap-2 py-2">
          <Button
            type="button"
            className="min-h-11 max-w-full whitespace-normal"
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
            className="text-meta text-muted-foreground tabular-nums"
          >
            {visible.length} / {findings.length}
          </span>
        </div>
        {tools?.pending === "auto" && (
          <p role="status" className="m-0 py-2 text-meta text-muted-foreground">
            {t("Checking key courses…", "正在试算关键课程…")}
          </p>
        )}
        {impacts.length > 0 && (
          <section className="border-t border-border py-2">
            <h5 className="m-0 py-1 font-semibold">
              {t("Course timing checks", "课程时机试算")} · {impacts.length}
            </h5>
            {impacts.map((r) => (
              <button
                key={r.course + "/" + r.term}
                type="button"
                data-review-risk-term={r.term}
                onClick={(event) =>
                  jump("timing", event.currentTarget, r.course)
                }
                className="flex min-h-11 w-full cursor-pointer flex-wrap items-center gap-x-3 rounded-md py-1 text-left text-meta hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="font-medium text-primary">
                  {r.course} · {termLabel(r.term, locale)}
                </span>
                {eventLabel(r.event, locale)} · {riskOutcome(r, locale)}
              </button>
            ))}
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
          // Preserve every independent finding in the count. Combine identical
          // prompts without a term or course into a single visible row.
          const rowsByReason = Map.groupBy(list, (f) =>
            f.courses.length || f.terms.length ? f.id : f.code + f.severity,
          );
          return (
            <section key={group} className="border-t border-border py-2">
              <h5 className="m-0 py-1 font-semibold">
                {t(sections[group][0], sections[group][1])} · {list.length}
              </h5>
              <ul className="m-0 grid divide-y divide-border">
                {Array.from(rowsByReason.values(), (grouped) => {
                  const [f] = grouped;
                  const rows = model.ledger.occurrences.filter(
                    (c) =>
                      f.courses.includes(c.code) &&
                      (!f.terms.length || f.terms.includes(c.term)) &&
                      (!term || term === c.term),
                  );
                  return (
                    <li
                      key={f.id}
                      className="grid min-w-0 items-center gap-x-2 py-1.5 @min-[620px]/ref:grid-cols-[minmax(10rem,1fr)_minmax(0,2fr)]"
                    >
                      <div>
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
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                        {rows.map((r) => (
                          <button
                            type="button"
                            key={r.term + "-" + r.position}
                            data-review-course={r.code}
                            className="min-h-11 cursor-pointer rounded-md px-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                            onClick={(event) =>
                              jump(r.term, event.currentTarget, r.code)
                            }
                          >
                            {r.code}
                            {!f.terms.length &&
                              " · " + termLabel(r.term, locale)}
                          </button>
                        ))}
                        {f.courses
                          .filter((code) => !rows.some((c) => c.code === code))
                          .map((c) => (
                            <span key={c} className="text-muted-foreground">
                              {c}
                            </span>
                          ))}
                        {!f.courses.length &&
                          f.code === "search_incomplete" && (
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
