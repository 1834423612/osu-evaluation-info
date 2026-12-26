"use client";
import { archiveFilename } from "@/lib/timetable/export-name";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  CircleAlert,
  Download,
  GitBranch,
  Layers,
  X,
} from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import type { ImportProfile } from "@/lib/planning/import-profile";
import {
  standaloneBackup,
  type ImportIssue,
  type ImportLimit,
} from "@/lib/planning/import-limits";

export type Recovery =
  | {
      kind: "batch";
      target: string | null;
      limits: ImportLimit[];
      files: File[];
      profile: ImportProfile | null;
      batches: number;
    }
  | {
      kind: "results";
      target: string | null;
      issues: ImportIssue[];
      plans: Map<number, Plan>;
      imported: number;
      archive?: Blob;
    };

const labels: Record<ImportLimit["key"], [string, string]> = {
  files: ["Files in this batch", "本批文件数"],
  bytes: ["Batch size", "本批总大小"],
  size: ["PDF size", "PDF 大小"],
  json: ["Backup size", "备份大小"],
  pages: ["Pages", "页数"],
  seconds: ["Processing time (s)", "处理时间（秒）"],
  content: ["Text lines", "文本行数"],
  courses: ["Courses per list", "单个课程列表的课程数"],
  documents: ["Reports and sources", "报告与资料数"],
  programs: ["Programs and sections", "专业与附属栏目数"],
  requirements: ["Requirements", "要求条目数"],
  alternatives: ["Options per requirement", "单项要求的备选课数"],
  semesters: ["Semester and credit lists", "学期与学分列表数"],
  allocations: ["Course assignments", "课程与要求关联数"],
  scenarios: ["Independent plans", "独立方案数"],
  terms: ["Scheduled terms", "已安排学期数"],
  groups: ["Course groups", "课程组数"],
  calendars: ["Calendars", "日历数"],
  placements: ["Course placements", "学期安排数"],
  hiddenPrograms: ["Hidden programs", "隐藏专业数"],
  hiddenUnassignedIds: ["Hidden courses", "隐藏课程数"],
  credits: ["Credits", "学分"],
  courseIds: ["Courses per group", "单组课程数"],
  page: ["Page number", "页码"],
  title: ["Title length", "标题长度"],
  items: ["List entries", "列表条目数"],
  text: ["Text length", "文字长度"],
  value: ["Reported value", "报告数值"],
};

function Limits({ limits, locale }: { limits: ImportLimit[]; locale: Locale }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const format = new Intl.NumberFormat(locale === "zh" ? "zh-CN" : "en-US");
  return (
    <ul className="grid gap-1 tabular-nums">
      {limits.map(({ key, position, actual, maximum }, i) => {
        const bytes = key === "size" || key === "bytes" || key === "json";
        const amount = (n: number) =>
          !bytes
            ? format.format(n)
            : n % (1024 * 1024) === 0
              ? format.format(n / (1024 * 1024)) + " MB"
              : format.format(n) + t(" bytes", " 字节");
        const prefix = position
          ? key === "alternatives"
            ? t("Requirement " + position + " · ", "要求 " + position + " · ")
            : key === "courses"
              ? t("List " + position + " · ", "列表 " + position + " · ")
              : ""
          : "";
        return (
          <li key={i} className="flex flex-wrap items-baseline gap-x-2">
            <span>
              {prefix}
              {t(...labels[key])}
            </span>
            <strong className="font-semibold">{amount(actual)}</strong>
            <span className="text-muted-foreground">
              {t("Limit " + amount(maximum), "上限 " + amount(maximum))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ReportActions({
  file,
  plan,
  locale,
  canCreate,
  create,
}: {
  file: number;
  plan: Plan;
  locale: Locale;
  canCreate: boolean;
  create: (plan: Plan) => string;
}) {
  const [created, setCreated] = useState("");
  const [error, setError] = useState(false);
  const t = (en: string, zh: string) => text(locale, en, zh);
  const backup = useMemo(() => standaloneBackup(plan), [plan]);
  function download() {
    if (!backup) return;
    const url = URL.createObjectURL(backup);
    const link = document.createElement("a");
    link.download = archiveFilename("waho-report-" + file + ".json");
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (created)
    return (
      <p role="status" className="mt-2 font-medium">
        {t(
          "Created “" + created + "”. Select it in the plan picker.",
          "已创建「" + created + "」，可从方案选择器打开。",
        )}
      </p>
    );
  return (
    <div className="mt-2 grid gap-1.5">
      <div className="flex flex-wrap gap-2">
        {canCreate && (
          <Button
            className="h-auto min-h-11 whitespace-normal"
            onClick={() => {
              try {
                setCreated(create(plan));
              } catch {
                setError(true);
              }
            }}
          >
            <GitBranch size={16} />
            {t("Create independent plan", "新建独立方案")}
          </Button>
        )}
        {backup && (
          <Button
            className="h-auto min-h-11 whitespace-normal"
            variant="outline"
            onClick={download}
          >
            <Download size={16} />
            {t("Download this report as JSON", "下载此报告的 JSON 备份")}
          </Button>
        )}
      </div>
      {(!canCreate || error) && (
        <p className="text-meta" role="alert">
          {canCreate
            ? t(
                "Could not create the plan. Check available storage.",
                "暂时无法创建方案，请检查本地存储空间。",
              )
            : t(
                "This workspace already has 20 of 20 independent plans. Back up your work before making room.",
                "独立方案已达上限 20 份。请先备份，再腾出空间。",
              )}
        </p>
      )}
      <p className="max-w-[76ch] text-meta leading-relaxed text-muted-foreground">
        {backup
          ? t(
              "This private file may include grades. Restoring it replaces the entire workspace, including other plans.",
              "此备份可能包含成绩，请妥善保管。恢复备份会替换整个工作区，包括其他规划。",
            )
          : t(
              "This report exceeds the 4 MB backup limit. Use an independent plan or export a smaller PDF.",
              "这份报告超出 4 MB 备份上限。请使用独立方案，或重新导出较小的 PDF。",
            )}
      </p>
    </div>
  );
}

export function ImportRecovery({
  state,
  locale,
  onDismiss,
  onBatch,
  create,
  canCreate,
}: {
  state: Recovery;
  locale: Locale;
  onDismiss: () => void;
  onBatch: (files: File[], profile: ImportProfile | null) => void;
  create: (plan: Plan) => string;
  canCreate: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current
      ?.closest("section")
      ?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [state]);
  const dismiss = () => {
    onDismiss();
    document.getElementById("main-content")?.focus({ preventScroll: true });
  };
  const batch = state.kind === "batch";
  const backupOnly =
    !batch && state.issues.every((i) => i.limits[0]?.key === "json");
  const headingText = batch
    ? t(
        "Split this import into " + state.batches + " batches",
        "将本次导入分成 " + state.batches + " 批",
      )
    : backupOnly
      ? t("Backup exceeds the restore limit", "备份超出恢复上限")
      : t(
          "Files to review (" + state.issues.length + ")",
          "有 " + state.issues.length + " 个文件需要处理",
        );
  const limits =
    !batch &&
    state.issues.some((i) => i.kind === "limit" || i.kind === "capacity");
  const unreadable =
    !batch &&
    state.issues.some((i) => i.kind !== "limit" && i.kind !== "capacity");
  const reasons = {
    capacity: t(
      "The combined plan exceeds its limit",
      "合并后超出当前规划容量",
    ),
    limit: t("This file exceeds a limit", "文件超出限制"),
    empty: t("No courses or requirements found", "未找到课程或毕业要求"),
    format: t("This file is not a PDF", "文件格式不是 PDF"),
    layout: t("BDP layout not recognized", "无法识别 BDP 版式"),
    timeout: t(
      "Processing exceeded 60 seconds. Retry this PDF alone or export one degree at a time with its shared requirements.",
      "处理超过 60 秒。请单独重试这份报告，或按专业分别导出，每份都保留通识等公共要求。",
    ),
    invalid: t("Could not read this file", "无法读取文件"),
  };
  return (
    <section
      className="my-3 min-w-0 scroll-mt-44 rounded-xl border border-border bg-card p-4 text-control leading-relaxed sm:px-5"
      aria-labelledby="import-recovery-heading"
      data-import-recovery
      data-telemetry-private
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          dismiss();
        }
      }}
    >
      <div className="flex items-start gap-2.5">
        {batch ? (
          <Layers size={21} className="mt-0.5 shrink-0 text-primary" />
        ) : (
          <CircleAlert size={21} className="mt-0.5 shrink-0 text-primary" />
        )}
        <div className="min-w-0 flex-1">
          <h2
            id="import-recovery-heading"
            tabIndex={-1}
            ref={heading}
            className="scroll-mt-28 text-base leading-snug font-semibold outline-none"
          >
            {headingText}
          </h2>
          {!batch && state.imported > 0 && (
            <p className="mt-0.5 text-muted-foreground">
              {t(
                "Kept " +
                  state.imported +
                  " successful import" +
                  (state.imported === 1 ? "." : "s."),
                "已保留成功导入的 " + state.imported + " 份报告。",
              )}
            </p>
          )}
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="-me-2 -mt-2"
          aria-label={t("Dismiss import details", "关闭导入详情")}
          onClick={dismiss}
        >
          <X size={18} />
        </Button>
      </div>
      {batch ? (
        <div className="mt-2 grid justify-items-start gap-3 sm:ms-8">
          <Limits limits={state.limits} locale={locale} />
          <p className="max-w-[72ch] text-muted-foreground">
            {t(
              "Files stay in order on this device. Each batch can include up to 12 files totaling 60 MB.",
              "按原顺序在此设备上读取文件，每批最多 12 份、合计 60 MB。",
            )}
          </p>
          <Button
            className="min-h-11"
            onClick={() => onBatch(state.files, state.profile)}
          >
            {t("Import in batches", "自动分批导入")}
          </Button>
        </div>
      ) : (
        <>
          <ol
            className="mt-2 divide-y divide-border border-y border-border [&[tabindex]]:max-h-[48dvh] [&[tabindex]]:overflow-y-auto [&[tabindex]]:overscroll-contain"
            tabIndex={state.issues.length > 3 ? 0 : undefined}
          >
            {state.issues.map((issue) => {
              const plan = state.plans.get(issue.file);
              return (
                <li
                  className="grid gap-1 py-3 pe-1 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-4"
                  key={issue.file}
                >
                  <strong className="font-semibold tabular-nums">
                    {t("File " + issue.file, "文件 " + issue.file)}
                  </strong>
                  <div className="min-w-0">
                    {!backupOnly && (
                      <p className="font-medium">{reasons[issue.kind]}</p>
                    )}
                    {!!issue.limits.length && (
                      <Limits limits={issue.limits} locale={locale} />
                    )}
                    {plan && (
                      <ReportActions
                        file={issue.file}
                        plan={plan}
                        locale={locale}
                        canCreate={canCreate}
                        create={create}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-3 grid max-w-[76ch] gap-1.5 text-muted-foreground">
            {backupOnly && (
              <>
                <p>
                  {t(
                    "A full workspace over 4 MB cannot be restored here. Keep the original. Reimport the source PDFs separately or use a single-report backup from the import panel.",
                    "本站暂时无法直接恢复超过 4 MB 的完整工作区。请保留原文件，按专业分别导入原始 PDF，或使用导入面板提供的单份报告备份。",
                  )}
                </p>
                {state.archive && (
                  <Button
                    className="h-auto min-h-11 justify-self-start whitespace-normal"
                    variant="outline"
                    onClick={() => {
                      if (!state.archive) return;
                      const url = URL.createObjectURL(state.archive);
                      const link = document.createElement("a");
                      link.href = url;
                      link.download = archiveFilename(
                        "waho-private-archive.json",
                      );
                      link.click();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }}
                  >
                    <Download size={16} />
                    {t("Keep a private archive only", "仅下载私密存档")}
                  </Button>
                )}
              </>
            )}
            {limits && !backupOnly && (
              <p>
                {t(
                  "In BDP, use Include Programs to export one major per PDF. Keep GE and other applicable sections selected. Try Standard or Compact for a shorter report.",
                  "在 BDP 的 Include Programs 中按专业分别导出，保留 GE 和其他适用栏目。报告过长时可选 Standard 或 Compact。",
                )}
              </p>
            )}
            {unreadable && (
              <p>
                {t(
                  "Download a fresh text PDF from BDP. Check that you can select the course text before retrying.",
                  "请从 BDP 重新下载文字版 PDF。确认能选中课程文字后再试。",
                )}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
