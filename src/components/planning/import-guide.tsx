"use client";
import { useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type { Plan } from "@/lib/planning/model";
import {
  importCoverage,
  type ImportProfile,
} from "@/lib/planning/import-profile";
import { reportNames, type ReportKind } from "@/lib/planning/export-steps";
import { reportSources } from "@/lib/planning/report-sources";
import { text, type Locale } from "@/lib/i18n";
import { ReportDemo } from "./report-demo";
import { ReportManager } from "./report-manager";

const kinds = ["student", "official", "planned"] as const;
const look = {
  student: ["lucide:calendar-days", "bg-[#e4eef9] text-[#285980]"],
  official: ["lucide:list-checks", "bg-[#dff1ec] text-[#1d665e]"],
  planned: ["lucide:route", "bg-[#eee8f9] text-[#665188]"],
};

export function ImportGuide({
  plan,
  locale,
  choose,
  account,
  disabled,
  title,
  backup,
  onRemove,
}: {
  plan: Plan;
  locale: Locale;
  choose: (profile: ImportProfile) => void;
  account: string | null;
  disabled: boolean;
  title: string;
  backup: () => void;
  onRemove: (expected: Plan, id: string | null) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const coverage = useMemo(() => importCoverage(plan), [plan]);
  const sources = useMemo(() => reportSources(plan), [plan]);
  const [selected, select] = useState<ReportKind>(
    coverage.student && !coverage.official ? "official" : "student",
  );
  const demo = useRef<HTMLDivElement>(null);
  const guideId = useId();
  const details = {
    student: t(
      "Courses, semesters, transfer and exam credits.",
      "课程、学期安排、转学分和考试学分。",
    ),
    official: t(
      "Your declared program and its degree requirements.",
      "已申报专业的毕业要求和选课条件。",
    ),
    planned: t(
      "Optional for another major or future courses.",
      "选填，用于目标专业或未来课程。",
    ),
  };
  function selectGuide(id: ReportKind) {
    select(id);
    const node = demo.current;
    if (node && node.getBoundingClientRect().top > window.innerHeight * 0.5) {
      node.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
  }
  return (
    <div data-report-guide className="@container min-w-0 pb-3">
      <section
        aria-label={t("BDP reports", "BDP 报告")}
        data-analytics-area="planning_reports"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
          <div>
            <h2 className="text-section-title font-semibold">
              {t("Import from Buckeye Degree Planner", "从 BDP 导入报告")}
            </h2>
            <p className="mt-1 text-control text-muted-foreground">
              {t(
                "Start with Student Plan and Official. Select a report below to watch the export steps.",
                "通常只需 Student Plan 和 Official。选择下方报告，查看导出演示。",
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline">
              <a
                href="https://degreeplanner.osu.edu/app/home"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("Open BDP", "打开 BDP")}
                <Iconify iconify="lucide:external-link" />
              </a>
            </Button>
            <Button
              data-report-upload="auto"
              disabled={disabled}
              onClick={() => choose("auto")}
            >
              <Iconify iconify="lucide:file-up" />
              {t("Import PDFs", "导入 PDF")}
            </Button>
          </div>
        </div>
        <div className="grid min-w-0 gap-4 @min-[53rem]:grid-cols-[minmax(21rem,0.84fr)_minmax(0,1.16fr)] @min-[68rem]:gap-6">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="divide-y divide-border rounded-xl border border-border bg-card">
              {kinds.map((id) => {
                const count = sources.filter((s) => s.kind === id).length;
                const complete = coverage[id];
                const outline = count > 0 && !complete;
                const active = selected === id;
                const name = reportNames[id];
                const mode =
                  id === "student"
                    ? ""
                    : id === "official"
                      ? "Expanded"
                      : "Standard / Expanded";
                const status =
                  count === 0
                    ? t("Not imported", "未导入")
                    : (outline
                        ? t("Overview", "仅概览")
                        : t("Imported", "已导入")) +
                      (count > 1
                        ? t(" · " + count, " · " + count + " 份")
                        : "");
                const action = count
                  ? t("Update", "更新")
                  : t("Import", "导入");
                return (
                  <div
                    key={id}
                    className={cn(
                      "relative flex min-w-0 items-center gap-1 rounded-none first:rounded-t-xl last:rounded-b-xl",
                      active &&
                        "bg-accent/55 before:absolute before:inset-y-3 before:left-0 before:w-[3px] before:rounded-r-sm before:bg-primary",
                    )}
                  >
                    <button
                      type="button"
                      data-report-pick={id}
                      aria-controls={guideId}
                      aria-pressed={active}
                      onClick={() => selectGuide(id)}
                      className="group flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-lg p-3 pr-0 text-left @min-[26rem]:gap-3 @min-[26rem]:pl-4 @min-[53rem]:py-4"
                    >
                      <span
                        className={cn(
                          "hidden size-9 shrink-0 items-center justify-center rounded-lg @min-[22rem]:inline-flex",
                          look[id][1],
                        )}
                      >
                        <Iconify iconify={look[id][0]} size={20} />
                      </span>
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <strong className="text-card-title font-semibold group-hover:text-primary">
                            {name}
                          </strong>
                          {mode && (
                            <span className="text-meta text-muted-foreground">
                              {mode}
                            </span>
                          )}
                        </span>
                        <span className="text-control text-muted-foreground">
                          {details[id]}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1",
                              complete
                                ? "text-success"
                                : outline
                                  ? "text-warning"
                                  : "text-muted-foreground",
                            )}
                          >
                            <Iconify
                              iconify={
                                complete
                                  ? "lucide:circle-check"
                                  : outline
                                    ? "lucide:circle-alert"
                                    : "lucide:circle"
                              }
                              size={14}
                            />
                            {status}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 font-medium group-hover:underline",
                              active ? "text-primary" : "text-foreground",
                            )}
                          >
                            <Iconify iconify="lucide:play" size={13} />
                            {t("Export guide", "导出步骤")}
                          </span>
                        </span>
                      </span>
                    </button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disabled}
                      data-report-upload={id}
                      aria-label={action + " " + name + " PDF"}
                      onClick={() => choose(id)}
                      className="mr-3 @min-[26rem]:mr-4"
                    >
                      <Iconify
                        iconify="lucide:file-up"
                        className="hidden @min-[26rem]:block"
                      />
                      {action}
                    </Button>
                  </div>
                );
              })}
            </div>
            <div className="flex items-start gap-2 text-meta leading-relaxed text-muted-foreground max-[639px]:hidden">
              <Iconify
                iconify="lucide:shield-check"
                size={17}
                className="mt-0.5 shrink-0 text-success"
              />
              <p>
                {t(
                  "PDFs are read on this device. Select up to 12 at once. Content determines the report type. Grades are private.",
                  "PDF 在此设备读取，可一次选择 12 份。系统按正文识别类型，成绩仅保留在私密规划中。",
                )}
              </p>
            </div>
          </div>
          <div id={guideId} ref={demo} className="min-w-0 scroll-mt-40">
            <ReportDemo key={selected} kind={selected} locale={locale} />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-meta leading-relaxed text-muted-foreground">
          <span className="sm:hidden">
            {t(
              "PDFs stay on this device. Select up to 12. Grades stay private.",
              "PDF 在本机读取，可一次选择 12 份。成绩不会随规划分享。",
            )}
          </span>
          <span>
            {t(
              "Text PDFs only · 20 MB per file · 60 MB per batch",
              "仅支持文字版 PDF · 每份 20 MB 以内 · 合计不超过 60 MB",
            )}
          </span>
          <a
            href="https://registrar.osu.edu/buckeye-degree-planner/student-guide/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-8 items-center gap-1 text-primary hover:underline"
          >
            {t("OSU student guide", "OSU 官方指南")}
            <Iconify iconify="lucide:external-link" size={14} />
          </a>
        </div>
        {coverage.unlabelled && (
          <p className="mb-1 text-control text-warning" role="status">
            {t(
              "Check the report marked “Audit type unknown” under Sources & backup.",
              "请展开“来源与备份”，检查标有“审核类型待核对”的报告。",
            )}
          </p>
        )}
      </section>
      <ReportManager
        {...{
          account,
          locale,
          plan,
          title,
          sources,
          disabled,
          backup,
          onRemove,
        }}
      />
    </div>
  );
}
