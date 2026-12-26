"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ExportPreview, type ExportFile } from "@/components/ui/export-preview";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Plan } from "@/lib/planning/model";
import { scenarioId, studyPlanStamp } from "@/lib/planning/study-session";
import { readStudyView, rememberStudyView } from "@/lib/planning/study-display";
import { studyFeatures } from "@/lib/planning/study-features";
import { studyExport } from "@/lib/planning/study-export";
import { studyExportV2 } from "@/lib/planning/study-export-v2";
import {
  semesterExport,
  scheduleForStudy,
  type ScheduleDocument,
} from "@/lib/planning/semester-export";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import { usePlanningCatalog } from "./course-catalog";

type StudyProps = { input: StudyInput; preview: StudyPlan; locale: Locale };
type BoardProps = {
  plan: Plan;
  locale: Locale;
  disabled?: boolean;
  className?: string;
};

export function StudyExport(props: StudyProps) {
  return <PlanExport {...props} />;
}
export function SemesterExport(props: BoardProps) {
  return <PlanExport {...props} />;
}

function PlanExport(props: StudyProps | BoardProps) {
  const { locale } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [open, setOpen] = useState(false);
  const { reader } = usePlanningCatalog();
  const study = "input" in props;
  const plan = study ? props.input.plan : props.plan;
  const label = t("Export plan", "导出规划");
  const empty = t(
    "No dated courses in this view. Include completed courses or assign a semester first.",
    "当前范围没有已安排学期的课程。可勾选已修课程，或先安排学期。",
  );
  const unavailable = !study && !plan.semesters.some((s) => s.courses.length);
  const snapshot = !open
    ? ""
    : study
      ? props.preview.key + ":" + scenarioId(props.preview)
      : studyPlanStamp(plan);

  function build(language: Locale, full: boolean): ExportFile | null {
    const legacy = study
      ? studyExport(props.input, props.preview, language)
      : null;
    const compact = full || !study;
    let sheet: ScheduleDocument | undefined;
    const schedule = () =>
      (sheet ??= study
        ? scheduleForStudy(
            studyExportV2(props.input, props.preview, language),
            full ? props.input : undefined,
            reader.peek,
          )
        : semesterExport(plan, language, full, reader.peek));
    const terms = legacy && !full ? legacy.terms : schedule().terms;
    if (!terms.length && compact) return null;
    const omitted = full ? schedule().omittedUndated : 0;
    return {
      file:
        (study ? "WahO-Study-Plan" : "WahO-Semester-Plan") +
        (full ? "-Full" : "") +
        (terms.length ? "-" + terms[0].term + "-" + terms.at(-1)!.term : ""),
      alt: t("Study plan preview", "学业规划预览"),
      detail: omitted
        ? t(
            omitted + " records without a clear semester are excluded.",
            omitted + " 条记录缺少明确学期，未列入课表。",
          )
        : undefined,
      versions: compact
        ? undefined
        : [
            { key: "v2", label: t("Detailed v2", "详细版 v2") },
            { key: "v1", label: t("Compatible v1", "兼容版 v1") },
          ],
      json: (version) =>
        !study || full
          ? schedule()
          : version === "v1"
            ? legacy
            : studyExportV2(props.input, props.preview, language),
      imageSize: [2200, 1700],
      png: terms.length
        ? async (signal) => {
            const { studyImages } =
              await import("@/lib/planning/study-export-sheet");
            signal.throwIfAborted();
            return studyImages(schedule(), language, signal);
          }
        : undefined,
      pdf:
        studyFeatures.nativeStudyPdf && terms.length
          ? async (signal) => {
              const [{ createStudyPdf }, { previewStudyPdf }] =
                await Promise.all([
                  import("@/lib/planning/study-pdf"),
                  import("@/lib/planning/study-pdf-preview"),
                ]);
              signal.throwIfAborted();
              const blob = await createStudyPdf(schedule(), signal);
              const images = await previewStudyPdf(blob, signal);
              return { blob, images };
            }
          : undefined,
    };
  }
  return (
    <>
      <Button
        data-study-export={study ? "" : undefined}
        data-semester-export={study ? undefined : ""}
        type="button"
        aria-haspopup="dialog"
        aria-label={label}
        title={label}
        className={
          study
            ? "min-h-11 gap-2 rounded-lg bg-[#165c59] px-4 text-control font-semibold text-white shadow-sm hover:bg-[#114c48] focus-visible:ring-2 focus-visible:ring-ring @max-[580px]/ref:ml-auto @max-[360px]/ref:px-2"
            : cn(
                "shrink-0 gap-1.5 border-teal-800/30 text-teal-900 hover:bg-teal-50 max-[600px]:size-10 max-[600px]:p-0",
                props.className,
              )
        }
        disabled={!study && (props.disabled || unavailable)}
        size={study ? "default" : "sm"}
        variant={study ? "default" : "outline"}
        onClick={() => setOpen(true)}
      >
        <Iconify iconify="lucide:download" size={16} />
        <span className={study ? undefined : "max-[600px]:sr-only"}>
          {label}
        </span>
      </Button>
      <ExportPreview
        open={open}
        onOpenChange={setOpen}
        locale={locale}
        description={t(
          "Dated courses only. Grades, personal notes and source reports stay private.",
          "仅导出有明确学期的课程，不含成绩、私人笔记和报告原文。",
        )}
        empty={empty}
        snapshot={snapshot}
        build={build}
        initial={() => ({
          language: readStudyView("studyLanguage", locale),
          format: readStudyView("studyFormat", "json"),
          version: readStudyView("studyJson", "v2"),
        })}
        remember={({ format, version, language }) => {
          if (format) rememberStudyView("studyFormat", format);
          if (language) rememberStudyView("studyLanguage", language);
          if (version === "v1" || version === "v2")
            rememberStudyView("studyJson", version);
        }}
        option={(checked, change) => (
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-control font-medium">
            <Checkbox
              data-export-completed=""
              checked={checked}
              onCheckedChange={change}
            />
            {t(
              "Full schedule · include completed courses",
              "完整课表 · 含已修课程",
            )}
          </label>
        )}
      />
    </>
  );
}
