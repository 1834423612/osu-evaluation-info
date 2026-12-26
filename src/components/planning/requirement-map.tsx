"use client";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useId, useMemo, useState } from "react";
import {
  auditChoice,
  auditName,
  AuditRole,
  AuditSections,
} from "./audit-identity";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import { semesterLabel } from "@/lib/planning/workspace";
import { planningPrograms, progressProgram } from "@/lib/planning/programs";
import {
  auditProgramView,
  type AuditMode,
  type CourseRef,
  type Status,
} from "@/lib/planning/requirement-outline";
import { RequirementChoices } from "./requirement-choices";
import { inStudyTrack } from "@/lib/planning/requirement-outline";
import {
  Glyph,
  ProgramTree,
  StatusLabel,
  type StatusControls,
} from "./requirement-tree";

const SavedDegreeReview = dynamic(() =>
  import("./saved-degree-review").then((m) => m.SavedDegreeReview),
);
const modeText: Record<AuditMode, [string, string]> = {
  planned: ["Planned", "规划报告"],
  official: ["Official", "正式报告"],
  unknown: ["Other reports", "其他报告"],
};

type Props = {
  plan: Plan;
  locale: Locale;
  addCourse: (course: CourseRef, requirementId: string) => void;
  onReview: () => void;
  inspectCourse?: (course: CourseRef, requirementId: string) => void;
  onChooseRequirement?: (id: string) => void;
  remainingOnly?: boolean;
  compact?: boolean;
  initialProgram?: string;
  onProgram?: (id: string | undefined) => void;
  targetLabel?: string;
};

export function RequirementMap({
  plan,
  locale,
  addCourse,
  inspectCourse,
  onReview,
  onChooseRequirement,
  remainingOnly,
  compact,
  initialProgram,
  onProgram,
  targetLabel,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [selection, select] = useState<{ mode: AuditMode; id?: string }>();
  const {
    modes,
    mode,
    choices: options,
    referenceOnly,
    program: selected,
    report,
  } = useMemo(() => {
    const modesByDocument = new Map(
      plan.documents.map((doc) => [doc.id, doc.auditMode]),
    );
    const programs = planningPrograms(plan);
    const modeOf = (p: Plan["programs"][number]) =>
      modesByDocument.get(p.documentId) ?? "unknown";
    const modes: AuditMode[] = ["planned", "official"];
    if (programs.some((p) => modeOf(p) === "unknown")) modes.push("unknown");
    const preferred = progressProgram(
      plan,
      selection?.id ?? initialProgram,
      programs,
    );
    const mode =
      selection && modes.includes(selection.mode)
        ? selection.mode
        : preferred
          ? modeOf(preferred)
          : "planned";
    const choices = programs.filter((p) => modeOf(p) === mode);
    const program =
      preferred && modeOf(preferred) === mode ? preferred : choices[0];
    const report = program && auditProgramView(plan, program, locale);
    const referenceOnly = programs.every(
      (p) => modeOf(p) !== "unknown" || !!p.reference,
    );
    return { modes, mode, choices, program, report, referenceOnly };
  }, [plan, locale, initialProgram, selection]);
  const zh = locale === "zh";
  const prefix = useId();
  const [legendOpen, setLegendOpen] = useState(false);
  const program = selected && report && { ...report, id: selected.id, mode };
  const parentIds = new Set(program?.rules.map((rule) => rule.parentId));
  const leaves =
    program?.rules.filter(
      (rule) => !rule.section && inStudyTrack(rule) && !parentIds.has(rule.id),
    ) ?? [];
  const distribution = (
    ["completed", "in-progress", "planned", "remaining", "unknown"] as Status[]
  )
    .map((state) => ({
      state,
      count: leaves.filter((rule) => rule.status === state).length,
    }))
    .filter((part) => part.count > 0);
  function changeMode(value: AuditMode) {
    if (value === mode) return;
    const id = planningPrograms(plan).find(
      (p) =>
        (plan.documents.find((d) => d.id === p.documentId)?.auditMode ??
          "unknown") === value,
    )?.id;
    select({ mode: value, id });
    onProgram?.(id);
    setLegendOpen(false);
  }
  function changeProgram(id: string) {
    select({ mode, id });
    onProgram?.(id);
    setLegendOpen(false);
  }
  function renderHeader(controls?: StatusControls) {
    const statusFilter = controls?.filter;
    return (
      <>
        {!!distribution.length && (
          <div className="grid gap-1 border-b border-border bg-card px-3 py-2 @min-[640px]:px-5">
            <div
              aria-hidden="true"
              className="flex h-1.5 overflow-hidden rounded-full bg-muted"
            >
              {distribution.map(({ state, count }) => (
                <span
                  key={state}
                  data-status={state}
                  style={{ flexGrow: count }}
                  className="h-full basis-0 bg-muted-foreground data-[status=completed]:bg-[var(--positive)] data-[status=in-progress]:bg-amber-500 data-[status=planned]:bg-sky-600 data-[status=remaining]:bg-slate-300 data-[status=unknown]:bg-slate-500"
                />
              ))}
            </div>
            <button
              type="button"
              aria-expanded={legendOpen}
              aria-controls={prefix + "-legend"}
              onClick={() => setLegendOpen(!legendOpen)}
              className="inline-flex min-h-9 items-center gap-2 justify-self-start rounded-md text-meta text-muted-foreground @min-[640px]:hidden"
            >
              {t("Status breakdown", "状态分布")} · {leaves.length}{" "}
              {t("items", "项")}
              <Glyph
                name={legendOpen ? "chevron-up" : "chevron-down"}
                size={14}
              />
            </button>
            <div
              id={prefix + "-legend"}
              role="group"
              aria-label={t(
                "Leaf requirement counts and filters",
                "按末级要求状态筛选",
              )}
              className={
                legendOpen
                  ? "flex flex-wrap items-center gap-x-3 gap-y-1"
                  : "hidden flex-wrap items-center gap-x-3 gap-y-1 @min-[640px]:flex"
              }
            >
              <span className="text-meta text-muted-foreground">
                {t("Individual requirements", "分项要求")} {leaves.length}
              </span>
              {distribution.map(({ state, count }) => (
                <button
                  type="button"
                  key={state}
                  aria-pressed={state === statusFilter}
                  className="inline-flex min-h-9 items-center gap-1 rounded-md px-1 text-meta hover:bg-muted aria-pressed:bg-card aria-pressed:font-semibold"
                  onClick={() => {
                    controls?.chooseStatus(state);
                    setLegendOpen(false);
                  }}
                >
                  <StatusLabel state={state} locale={locale} />
                  <b className="tabular-nums">{count}</b>
                </button>
              ))}
            </div>
          </div>
        )}
        {!compact && selected?.reference && (
          <SavedDegreeReview
            key={selected.id}
            program={selected}
            plan={plan}
            locale={locale}
          />
        )}
      </>
    );
  }
  return (
    <section
      data-analytics-area="planning_requirements"
      data-compact={compact}
      data-telemetry-private=""
      aria-label={t("Degree requirements", "学业要求")}
      className="@container min-w-0 overflow-hidden border-y border-border bg-card text-foreground data-[compact=true]:border-none"
    >
      {/* Keep the selector mounted while the new tree resets its filters. */}
      <header className="grid min-w-0 grid-cols-1 gap-2 border-b border-border bg-[#edf4ee] p-3 @min-[640px]:px-5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          {options.length > 1 && (
            <label className="flex max-w-full min-w-0 items-center gap-2 text-meta whitespace-nowrap text-muted-foreground @min-[640px]:max-w-[60%]">
              {t("Program", "专业或项目")}
              <ChoiceSelect
                aria-label={t("Program", "专业或项目")}
                value={program?.id ?? ""}
                onValueChange={changeProgram}
                className="min-h-10 max-w-full min-w-0 flex-auto justify-between rounded-md border border-border bg-card px-2 text-control text-foreground [&_[data-audit-details]]:hidden"
                renderOption={(id) => {
                  const p = options.find((p) => p.id === id);
                  if (!p) return null;
                  const version = p.reference?.label ?? p.appliedVersion;
                  return (
                    <span className="min-w-0 wrap-anywhere">
                      {auditName(p, locale)}
                      <span
                        data-audit-details
                        className="mt-0.5 flex flex-wrap items-center gap-x-2 text-meta text-muted-foreground"
                      >
                        <AuditRole plan={plan} program={p} locale={locale} />
                        {version && <span>{version}</span>}
                        {p.catalogTerm && (
                          <span>
                            {t("Catalog", "目录")}{" "}
                            {semesterLabel(p.catalogTerm, locale)}
                          </span>
                        )}
                      </span>
                    </span>
                  );
                }}
              >
                {options.map((p) => (
                  <option
                    key={p.id}
                    value={p.id}
                    label={auditChoice(plan, p, locale)}
                  >
                    {auditChoice(plan, p, locale)}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
          )}

          <div
            role="group"
            aria-label={t("Audit source", "审核来源")}
            className="flex flex-wrap items-center gap-1"
          >
            {modes.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === mode}
                onClick={() => changeMode(m)}
                className="min-h-9 border-b-2 border-transparent px-2 text-meta text-muted-foreground hover:bg-card/50 aria-pressed:border-foreground aria-pressed:font-semibold aria-pressed:text-foreground"
              >
                {m === "unknown" && referenceOnly
                  ? t("Program references", "项目参考")
                  : modeText[m][zh ? 1 : 0]}
              </button>
            ))}
          </div>
        </div>
        {program && (
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="m-0 text-card-title font-semibold tracking-tight wrap-anywhere @min-[640px]:text-section-title">
                {program.title.split(" - ")[0] || program.title}
              </h2>
              {selected && (
                <AuditRole plan={plan} program={selected} locale={locale} />
              )}
            </div>
            <p className="mt-1 mb-0 flex flex-wrap gap-x-3 gap-y-0.5 text-meta wrap-anywhere text-muted-foreground">
              {[
                program.title.split(" - ").slice(1).join(" · "),
                ...program.metadata,
              ]
                .filter(Boolean)
                .map((part, index) => (
                  <span key={index}>{part}</span>
                ))}
            </p>
            {selected && (
              <AuditSections plan={plan} program={selected} locale={locale} />
            )}
          </div>
        )}
      </header>
      {program && report ? (
        <ProgramTree
          key={program.id}
          program={program}
          view={{
            locale,
            compact,
            remainingOnly,
            targetLabel,
            addCourse,
            inspectCourse,
            onReview,
            renderHeader,
            renderChoices: (rule) =>
              onChooseRequirement ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onChooseRequirement(rule.id)}
                >
                  {t("Find matching courses", "查找匹配课程")}
                </Button>
              ) : (
                <RequirementChoices
                  title={rule.title}
                  locale={locale}
                  relatedSubjects={report.relatedSubjects}
                  unavailable={report.unavailable}
                  add={(course) => addCourse(course, rule.id)}
                  inspect={
                    inspectCourse && ((code) => inspectCourse(code, rule.id))
                  }
                />
              ),
          }}
        />
      ) : (
        <>
          {renderHeader()}
          <div className="grid justify-items-start gap-3 p-5">
            <h3 className="m-0 text-card-title font-semibold">
              {t("No requirements in this report", "这份报告暂无学业要求")}
            </h3>
            <Button type="button" variant="outline" onClick={onReview}>
              {t("Review imported reports", "查看导入报告")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
