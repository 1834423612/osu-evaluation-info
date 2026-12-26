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
import { fillExportTitles } from "@/lib/planning/export-titles";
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
  const label = study
    ? t("Export recommendations", "导出推荐课表")
    : t("Export saved schedule", "导出已排课表");
  const source = study
    ? t(
        "Current recommendations and existing courses, including unsaved changes.",
        "包含本次推荐和已有安排，含尚未保存的调整。",
      )
    : t(
        "Only courses in this plan. Unsaved recommendations stay out.",
        "仅包含这份资料中已安排的课程，不含尚未保存的推荐。",
      );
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

  async function build(
    language: Locale,
    full: boolean,
    signal: AbortSignal,
  ): Promise<ExportFile | null> {
    const compact = full || !study;
    const detailed = study
      ? studyExportV2(props.input, props.preview, language)
      : null;
    const sheet: ScheduleDocument =
      study && detailed
        ? scheduleForStudy(
            detailed,
            full ? props.input : undefined,
            reader.peek,
          )
        : semesterExport(plan, language, full, reader.peek);
    const { terms } = sheet;
    if (!terms.length && compact) return null;
    const needsSavedStatus =
      !compact &&
      terms.some((row) =>
        row.courses.some(
          (c) => c.status === "existing" && !c.title && c.campus,
        ),
      );
    await fillExportTitles(
      terms,
      signal,
      fetch,
      needsSavedStatus
        ? semesterExport(plan, language, false, reader.peek).terms
        : [],
    );
    // Both detailed exports use the same row order as the preview. Fill only
    // the public label, never change the original hours or evidence.
    function withTitles<
      T extends Pick<ReturnType<typeof studyExport>, "terms">,
    >(doc: T) {
      doc.terms.forEach((row, i) =>
        row.courses.forEach((c, j) => {
          const resolved = terms[i]?.courses[j];
          if (resolved?.code === c.code && resolved.campus === c.campus) {
            c.title = resolved.title;
            if (resolved.titleTerm) c.titleTerm = resolved.titleTerm;
          }
        }),
      );
      return doc;
    }
    const omitted = full ? sheet.omittedUndated : 0;
    return {
      file:
        (study ? "WahO-Study-Plan" : "WahO-Semester-Plan") +
        (full ? "-Full" : "") +
        (terms.length ? "-" + terms[0].term + "-" + terms.at(-1)!.term : ""),
      alt: label,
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
        !study || full || !detailed
          ? sheet
          : version === "v1"
            ? withTitles(studyExport(props.input, props.preview, language))
            : withTitles(detailed),
      imageSize: [2200, 1700],
      png: terms.length
        ? async (signal) => {
            const { studyImages } =
              await import("@/lib/planning/study-export-sheet");
            signal.throwIfAborted();
            return studyImages(sheet, language, signal);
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
              const blob = await createStudyPdf(sheet, signal);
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
        title={source}
        className={
          study
            ? "order-3 h-9 min-h-9 gap-1.5 rounded-lg bg-[#165c59] px-3 text-control font-semibold text-white hover:bg-[#114c48] focus-visible:ring-2 focus-visible:ring-ring @max-[540px]/ref:px-2 @max-[540px]/ref:text-meta @max-[316px]/ref:w-9 @max-[316px]/ref:shrink-0 @max-[316px]/ref:gap-0"
            : cn(
                "shrink-0 gap-1.5 border-teal-800/30 text-teal-900 hover:bg-teal-50 max-[600px]:h-10 max-[600px]:min-w-10 max-[600px]:gap-1 max-[600px]:px-1.5",
                props.className,
              )
        }
        disabled={!study && (props.disabled || unavailable)}
        size={study ? "default" : "sm"}
        variant={study ? "default" : "outline"}
        onClick={() => setOpen(true)}
      >
        <Iconify iconify="lucide:download" size={16} />
        {!study && (
          <span
            aria-hidden
            className="hidden text-meta max-[600px]:inline max-[359px]:hidden"
          >
            {t("Saved", "已排")}
          </span>
        )}
        {study && (
          <span className="hidden @min-[316px]/ref:@max-[540px]/ref:inline">
            {t("Export draft", "导出推荐")}
          </span>
        )}
        <span
          className={study ? "@max-[540px]/ref:sr-only" : "max-[600px]:sr-only"}
        >
          {label}
        </span>
      </Button>
      <ExportPreview
        open={open}
        onOpenChange={setOpen}
        locale={locale}
        description={source}
        title={label}
        empty={empty}
        snapshot={snapshot}
        build={build}
        initial={() => ({
          language: readStudyView("studyLanguage", locale),
          format: "pdf",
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
