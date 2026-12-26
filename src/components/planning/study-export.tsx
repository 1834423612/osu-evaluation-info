"use client";
import { readStudyView, rememberStudyView } from "@/lib/planning/study-display";

import Image from "next/image.js";
import { scenarioId } from "@/lib/planning/study-session";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { text, type Locale } from "@/lib/i18n";
import { studyExport, type StudyDocument } from "@/lib/planning/study-export";
import { studyFeatures } from "@/lib/planning/study-features";
import { studyExportV2 } from "@/lib/planning/study-export-v2";
import { studyExportV1Schema } from "@/lib/planning/study-export-schema";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";

type Props = { input: StudyInput; preview: StudyPlan; locale: Locale };
type Format = "pdf" | "png" | "json";
type Version = "v1" | "v2";
type Sheet = { plan: StudyDocument; images: string[] | null; blob?: Blob };

export function StudyExport({ input, preview, locale }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        data-study-export
        type="button"
        className="min-h-11 gap-2 rounded-lg bg-[#165c59] px-4 text-control font-semibold text-white shadow-sm hover:bg-[#114c48] focus-visible:ring-2 focus-visible:ring-ring @max-[580px]/ref:ml-auto @max-[360px]/ref:px-2"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Iconify iconify="lucide:download" size={16} />
        {t("Export plan", "导出规划")}
      </Button>
      <WorkspaceDialog
        open={open}
        onOpenChange={setOpen}
        title={t("Export preview", "导出预览")}
        description={t(
          "Includes courses in this plan. Grades and original reports stay private.",
          "文件仅含本次规划的课程与安排，不含成绩或报告原文。",
        )}
        closeLabel={t("Close", "关闭")}
        detectFormChanges={false}
        className="w-[min(980px,calc(100vw-32px))]"
      >
        {open && (
          <Preview
            key={preview.key + ":" + scenarioId(preview) + ":" + locale + ":v2"}
            input={input}
            preview={preview}
            locale={locale}
          />
        )}
      </WorkspaceDialog>
    </>
  );
}

function Preview(props: Props) {
  // Late risk replies belong to the next opening. Each format in this dialog
  // describes the same immutable assignment and set of public findings.
  const [{ input, preview, locale }] = useState(props);
  const t = (en: string, zh: string) => text(locale, en, zh);
  const plan = useMemo(() => {
    try {
      return studyExport(input, preview, locale);
    } catch {
      return null;
    }
  }, [input, preview, locale]);
  if (!plan)
    return (
      <p role="alert" className="rounded-lg bg-muted p-4 text-control">
        {t(
          "This preview could not be verified. Close the dialog and recalculate before exporting.",
          "当前预览未通过核验。请关闭窗口，重新排课后再导出。",
        )}
      </p>
    );
  return <Formats {...{ input, preview, locale, plan }} />;
}
function Formats({
  input,
  preview,
  locale,
  plan,
}: Props & { plan: StudyDocument }) {
  const downloads = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      downloads.current?.abort();
    },
    [],
  );
  const t = (en: string, zh: string) => text(locale, en, zh);

  const [format, setFormat] = useState<Format>(() => {
    const preferred = readStudyView("studyFormat", "json");
    if (
      !plan.terms.length ||
      (preferred === "pdf" && !studyFeatures.nativeStudyPdf)
    )
      return "json";
    return preferred;
  });
  const [request, setRequest] = useState<{ version: Version }>({
    version: readStudyView("studyJson", "v2"),
  });
  const { version } = request;
  const [saves, setSaves] = useState<
    Partial<Record<Version | "pdf" | "png", "saving" | "failed">>
  >({});
  const [sheets, setSheets] = useState<Partial<Record<"pdf" | "png", Sheet>>>(
    {},
  );
  const key = format === "json" ? version : format;
  const saving = saves[key] === "saving";
  const error = saves[key] === "failed";
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [viewed, setViewed] = useState<{ sheet: Sheet; page: number }>();
  const json = useMemo(() => {
    if (format !== "json") return null;
    try {
      const data =
        request.version === "v2"
          ? studyExportV2(input, preview, locale)
          : studyExportV1Schema.parse(plan);
      return JSON.stringify(data, null, 2);
    } catch {
      // Never silently replace a rejected detailed document with legacy data.
      return null;
    }
  }, [format, request, input, preview, locale, plan]);
  const render = format === "json" ? undefined : sheets[format];
  const images = render?.plan === plan ? render.images : undefined;
  const current = Math.min(page, (images?.length ?? 1) - 1);
  const canSave =
    !!json ||
    (!!images &&
      viewed?.sheet === render &&
      viewed?.page === current &&
      (format === "png" || !!render?.blob));
  useEffect(() => {
    if (format === "json" || images !== undefined) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function prepare(): Promise<Sheet> {
      if (format === "pdf") {
        if (!studyFeatures.nativeStudyPdf) throw Error("pdf_disabled");
        const doc = studyExportV2(input, preview, locale);
        const [{ createStudyPdf }, { previewStudyPdf }] = await Promise.all([
          import("@/lib/planning/study-pdf"),
          import("@/lib/planning/study-pdf-preview"),
        ]);
        signal.throwIfAborted();
        const blob = await createStudyPdf(doc, signal);
        const images = await previewStudyPdf(blob, signal);
        return { blob, images, plan };
      }
      const { studyImages } = await import("@/lib/planning/study-export-sheet");
      signal.throwIfAborted();
      return { plan, images: await studyImages(plan, locale, signal) };
    }
    function finish(sheet: Sheet) {
      if (!signal.aborted) setSheets((prev) => ({ ...prev, [format]: sheet }));
    }
    void prepare().then(finish, () => finish({ plan, images: null }));
    return () => controller.abort();
  }, [plan, input, preview, locale, format, images]);

  async function download() {
    if (saving || !canSave || downloads.current) return;
    const task = new AbortController();
    downloads.current = task;
    setSaves((prev) => ({ ...prev, [key]: "saving" }));
    try {
      const { saveSchedule, saveBlob } = await import("@/lib/timetable/export");
      task.signal.throwIfAborted();
      const file =
        "WahO-Study-Plan" +
        (plan.terms.length
          ? "-" +
            plan.terms[0].term +
            "-" +
            plan.terms[plan.terms.length - 1].term
          : "");
      if (format === "json" && json)
        saveBlob(
          new Blob([json], { type: "application/json;charset=utf-8" }),
          file + "-" + version + ".json",
        );
      else if (format === "pdf" && render?.blob)
        saveBlob(render.blob, file + ".pdf");
      else if (format === "png" && images)
        await saveSchedule({ images, file }, "png", current);
      if (!task.signal.aborted)
        setSaves((prev) => ({ ...prev, [key]: undefined }));
    } catch {
      if (!task.signal.aborted)
        setSaves((prev) => ({ ...prev, [key]: "failed" }));
    } finally {
      if (downloads.current === task) downloads.current = null;
    }
  }
  const imageAlt = t("Study plan preview", "学业规划预览");
  const label = format.toUpperCase();
  return (
    <div className="grid min-w-0 gap-3" data-telemetry-private>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          aria-label={t("File format", "文件格式")}
          value={format}
          onValueChange={(value) => {
            if (
              (studyFeatures.nativeStudyPdf && value === "pdf") ||
              value === "png" ||
              value === "json"
            ) {
              if (value !== format) {
                setPage(0);
                setZoom(false);
                setViewed(undefined);
                rememberStudyView("studyFormat", value);
                setFormat(value);
              }
            }
          }}
          className="max-sm:w-full"
        >
          {(["pdf", "png", "json"] as const)
            .filter((f) => f !== "pdf" || studyFeatures.nativeStudyPdf)
            .map((key) => (
              <ToggleGroupItem
                key={key}
                value={key}
                disabled={saving || (key !== "json" && !plan.terms.length)}
                className="min-h-11 max-sm:flex-1"
              >
                {key.toUpperCase()}
              </ToggleGroupItem>
            ))}
        </ToggleGroup>
        {format === "json" ? (
          <ToggleGroup
            type="single"
            value={version}
            aria-label={t("JSON version", "JSON 版本")}
            onValueChange={(value) => {
              if (value === "v1" || value === "v2") {
                rememberStudyView("studyJson", value);
                setRequest({ version: value });
              }
            }}
            className="max-sm:w-full"
          >
            <ToggleGroupItem
              disabled={saving}
              value="v2"
              className="min-h-11 max-sm:flex-1"
            >
              {t("Detailed v2", "详细版 v2")}
            </ToggleGroupItem>
            <ToggleGroupItem
              disabled={saving}
              value="v1"
              className="min-h-11 max-sm:flex-1"
            >
              {t("Compatible v1", "兼容版 v1")}
            </ToggleGroupItem>
          </ToggleGroup>
        ) : (
          <span className="text-meta text-muted-foreground">
            {format === "pdf"
              ? t("All pages · US Letter", "全部页面 · 美式信纸")
              : t("Image of this page", "当前页图片")}
          </span>
        )}
      </div>
      {json ? (
        <pre
          tabIndex={0}
          role="region"
          aria-label={t("JSON preview", "JSON 预览")}
          data-vaul-no-drag
          key={version}
          className="m-0 max-h-[clamp(10rem,calc(92dvh-25rem),52dvh)] min-w-0 overflow-auto overscroll-contain rounded-lg border border-border bg-background p-3 font-mono text-meta leading-relaxed wrap-anywhere whitespace-pre-wrap select-text"
        >
          {json}
        </pre>
      ) : images ? (
        <div
          key={format + current}
          data-vaul-no-drag
          tabIndex={0}
          role="region"
          aria-label={imageAlt}
          className="max-h-[52dvh] min-w-0 overflow-auto overscroll-contain rounded-lg border border-border bg-white"
        >
          <Image
            data-study-pdf-page={format === "pdf" ? current + 1 : undefined}
            unoptimized
            loading="eager"
            src={images[current]}
            onLoad={() => render && setViewed({ sheet: render, page: current })}
            onError={() =>
              setSheets((prev) => ({
                ...prev,
                [format]: { plan, images: null },
              }))
            }
            alt={imageAlt + " · " + (current + 1) + " / " + images.length}
            width={format === "pdf" ? 1224 : 2200}
            height={format === "pdf" ? 1584 : 1700}
            className={
              zoom
                ? "h-auto w-[1100px] max-w-none select-auto [-webkit-touch-callout:default]"
                : "mx-auto h-auto max-h-[52dvh] w-auto max-w-full object-contain select-auto [-webkit-touch-callout:default]"
            }
          />
        </div>
      ) : (
        <div
          role="status"
          className="grid min-h-44 place-items-center gap-2 rounded-lg bg-muted p-4 text-control"
        >
          {images === null || format === "json" ? (
            <>
              <span>
                {format === "pdf"
                  ? t(
                      "Couldn’t prepare the searchable PDF. Retry or choose JSON or PNG above.",
                      "未能生成可搜索的 PDF。请重试，或在上方改选 JSON 或 PNG。",
                    )
                  : t("Couldn’t load the preview.", "预览生成失败。")}
              </span>
              <Button
                type="button"
                variant="outline"
                data-pdf-retry={format === "pdf" ? "" : undefined}
                onClick={() => {
                  if (format === "json") setRequest({ version });
                  else setSheets((prev) => ({ ...prev, [format]: undefined }));
                }}
              >
                {format === "pdf"
                  ? t("Retry PDF", "重试 PDF")
                  : t("Retry preview", "重新生成预览")}
              </Button>
            </>
          ) : (
            t("Preparing preview…", "正在生成预览…")
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        {!json && images && (
          <>
            {images.length > 1 && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label={t("Previous page", "上一页")}
                  disabled={saving || !current}
                  onClick={() => setPage(current - 1)}
                >
                  <Iconify iconify="lucide:chevron-left" size={16} />
                </Button>
                <span
                  aria-live="polite"
                  className="px-2 text-control tabular-nums"
                >
                  {current + 1} / {images.length}
                </span>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label={t("Next page", "下一页")}
                  disabled={saving || current + 1 === images.length}
                  onClick={() => setPage(current + 1)}
                >
                  <Iconify iconify="lucide:chevron-right" size={16} />
                </Button>
              </div>
            )}
            <Button
              type="button"
              variant="ghost"
              aria-pressed={zoom}
              onClick={() => setZoom(!zoom)}
              className="max-sm:ml-auto"
            >
              {zoom ? t("Fit page", "适应屏幕") : t("Zoom in", "放大预览")}
            </Button>
          </>
        )}
        <Button
          type="button"
          className="ml-auto min-h-11 max-sm:w-full"
          disabled={saving || !canSave}
          onClick={() => void download()}
        >
          <Iconify iconify="lucide:download" size={16} />
          {saving
            ? t("Preparing…", "正在生成…")
            : t("Download ", "下载 ") +
              label +
              (format === "json" ? " " + version : "")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="m-0 text-control text-destructive">
          {t("Download failed. Try again.", "下载失败，请重试。")}
        </p>
      )}
    </div>
  );
}
