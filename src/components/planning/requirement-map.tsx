"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { text, type Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import { planningPrograms } from "@/lib/planning/programs";
import {
  auditProgramView,
  type AuditMode,
  type CourseRef,
} from "@/lib/planning/requirement-outline";
import { RequirementChoices } from "./requirement-choices";
import { RequirementTree } from "./requirement-tree";

type Props = {
  plan: Plan;
  locale: Locale;
  addCourse: (course: CourseRef, requirementId: string) => void;
  onReview: () => void;
  inspectCourse?: (course: CourseRef) => void;
  onChooseRequirement?: (id: string) => void;
  remainingOnly?: boolean;
  compact?: boolean;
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
  targetLabel,
}: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [selectedMode, setMode] = useState<AuditMode | null>(null);
  const [selectedProgram, setProgram] = useState("");
  const { modes, mode, choices, program, report } = useMemo(() => {
    const modesByDocument = new Map(
      plan.documents.map((doc) => [doc.id, doc.auditMode]),
    );
    const programs = planningPrograms(plan).map((program) => ({
      program,
      mode: modesByDocument.get(program.documentId) ?? "unknown",
    }));

    const modes: AuditMode[] = ["planned", "official"];
    if (programs.some((entry) => entry.mode === "unknown"))
      modes.push("unknown");
    const mode =
      selectedMode && modes.includes(selectedMode)
        ? selectedMode
        : (modes.find((value) =>
            programs.some((entry) => entry.mode === value),
          ) ?? "planned");
    const choices = programs.filter((entry) => entry.mode === mode);
    const program =
      choices.find((entry) => entry.program.id === selectedProgram)?.program ??
      choices[0]?.program;
    const report = program && auditProgramView(plan, program, locale);
    return { modes, mode, choices, program, report };
  }, [plan, locale, selectedMode, selectedProgram]);
  const suffix = report?.title.match(
    /\s+[-–]\s+([A-Z][A-Z0-9-]*(?:\s+[-–]\s+[A-Z][A-Z0-9-]*)*)$/,
  );
  const metadata = [
    suffix?.[1].split(/\s+[-–]\s+/).join(" · "),
    ...(report?.metadata ?? []),
  ].filter(Boolean);
  const labels = {
    planned: t("Planned", "规划报告"),
    official: t("Official", "正式报告"),
    unknown: t("Other reports", "其他报告"),
  };
  const header = (
    <>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-meta font-medium text-muted-foreground">
          <Iconify iconify="lucide:book-open" size={17} />
          {t("Degree requirements", "学业要求")}
        </span>
        <ToggleGroup
          type="single"
          spacing={1}
          size="sm"
          value={mode}
          aria-label={t("Audit source", "审核来源")}
          className="rounded-lg border border-border bg-card p-1"
          onValueChange={(next) => {
            if (modes.includes(next as AuditMode)) {
              setMode(next as AuditMode);
              setProgram("");
            }
          }}
        >
          {modes.map((value) => (
            <ToggleGroupItem
              key={value}
              value={value}
              className="min-h-10 rounded-md px-3 text-meta data-[state=on]:bg-foreground data-[state=on]:text-background"
            >
              {labels[value]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {report && (
        <div className="min-w-0">
          <h2 className="m-0 text-section-title font-semibold tracking-tight wrap-anywhere">
            {suffix ? report.title.slice(0, suffix.index) : report.title}
          </h2>
          {metadata.length > 0 && (
            <p className="mt-1 mb-0 text-meta wrap-anywhere text-muted-foreground">
              {metadata.join(" · ")}
            </p>
          )}
        </div>
      )}
      {choices.length > 1 && (
        <label className="flex min-w-0 flex-wrap items-center gap-2 text-meta text-muted-foreground">
          {t("Program", "专业或项目")}
          <ChoiceSelect
            aria-label={t("Choose a program", "选择专业")}
            value={program?.id}
            onValueChange={setProgram}
            className="min-h-11 max-w-full text-control"
          >
            {choices.map(({ program: option }) => (
              <option key={option.id} value={option.id}>
                {option.title ?? option.code ?? t("Program", "专业")}
              </option>
            ))}
          </ChoiceSelect>
        </label>
      )}
    </>
  );
  return (
    <section
      aria-label={t("Degree requirements", "学业要求")}
      data-compact={compact}
      data-telemetry-private=""
      data-analytics-area="planning_requirements"
      className="@container min-w-0 rounded-xl border border-border bg-card text-foreground"
    >
      <header className="grid min-w-0 gap-3 rounded-t-xl bg-muted/35 px-4 pt-4 pb-3 @min-[640px]:px-5 @min-[640px]:pt-5">
        {header}
      </header>
      {program && report ? (
        <RequirementTree
          key={program.id}
          rules={report.rules}
          locale={locale}
          addCourse={addCourse}
          inspectCourse={inspectCourse}
          onReview={onReview}
          remainingOnly={remainingOnly}
          targetLabel={targetLabel}
          renderChoices={(rule) =>
            onChooseRequirement ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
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
                inspect={inspectCourse}
              />
            )
          }
        />
      ) : (
        <>
          <div className="grid justify-items-start gap-3 p-5">
            <h2 className="m-0 text-card-title font-semibold">
              {t("No requirements in this report", "这份报告暂无学业要求")}
            </h2>
            <Button type="button" variant="outline" onClick={onReview}>
              {t("Import or review reports", "导入或查看报告")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
