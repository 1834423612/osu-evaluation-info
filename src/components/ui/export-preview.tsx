"use client";
import Image from "next/image.js";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "./button";
import { Iconify } from "./icons";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";
import { WorkspaceDialog } from "./workspace-dialog";
import { text, type Locale } from "@/lib/i18n";

export type ExportFormat = "pdf" | "png" | "json";
export type ExportFile = {
  file: string;
  json: (version: string) => unknown;
  versions?: { key: string; label: string }[];
  png?: (signal: AbortSignal) => Promise<string[]>;
  pdf?: (signal: AbortSignal) => Promise<{ images: string[]; blob: Blob }>;
  imageSize: [number, number];
  alt: string;
  detail?: string;
};
type Sheet = { images: string[] | null; blob?: Blob };
type Preferences = {
  format: ExportFormat;
  version: string;
  language: Locale;
};
type Config = {
  locale: Locale;
  initial: () => Preferences;
  remember: (selection: Partial<Preferences>) => void;
  build: (
    language: Locale,
    extended: boolean,
    signal: AbortSignal,
  ) => Promise<ExportFile | null>;
  option?: (checked: boolean, change: (on: boolean) => void) => ReactNode;
  empty: string;
};
type Props = Config & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  description: string;
  title: string;
  snapshot: string;
};

// Freeze a single input snapshot when the dialog opens. The chosen file
// language is local to this dialog, independent of navigation and site copy.
export function ExportPreview({
  open,
  onOpenChange,
  description,
  title,
  snapshot,
  ...config
}: Props) {
  const t = (en: string, zh: string) => text(config.locale, en, zh);
  return (
    <WorkspaceDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("Export preview", "导出预览") + " · " + title}
      description={description}
      closeLabel={t("Close", "关闭")}
      detectFormChanges={false}
      className="w-[min(980px,calc(100vw-32px))]"
    >
      {open && <ExportOptions key={snapshot} {...config} />}
    </WorkspaceDialog>
  );
}
function ExportOptions(options: Config) {
  const [{ locale, initial, remember, build, option, empty }] =
    useState(options);
  const [preferences, setPreferences] = useState(initial);
  const [extended, setExtended] = useState(false);
  const [busy, setBusy] = useState(false);
  const { language } = preferences;
  const t = (en: string, zh: string) => text(locale, en, zh);
  function choose(partial: Partial<Preferences>) {
    setPreferences((prev) => ({ ...prev, ...partial }));
    remember(partial);
  }
  return (
    <div data-telemetry-private className="grid min-w-0 gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-border bg-muted/45 px-3 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-meta font-medium text-muted-foreground">
            <Iconify iconify="lucide:languages" size={16} />
            {t("File language", "文件语言")}
          </span>
          <ToggleGroup
            type="single"
            aria-label={t("File language", "文件语言")}
            value={language}
            onValueChange={(value) => {
              if (value === "zh" || value === "en") choose({ language: value });
            }}
          >
            <ToggleGroupItem
              value="en"
              lang="en"
              disabled={busy}
              data-export-language="en"
              className="min-h-10 px-3"
            >
              English
            </ToggleGroupItem>
            <ToggleGroupItem
              value="zh"
              lang="zh-CN"
              disabled={busy}
              data-export-language="zh"
              className="min-h-10 px-3"
            >
              中文
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        {option && (
          <fieldset disabled={busy} className="min-w-0">
            {option(extended, setExtended)}
          </fieldset>
        )}
      </div>
      <PreparedExport
        key={language + "-" + extended}
        {...{ locale, build, extended, preferences, choose, setBusy, empty }}
      />
    </div>
  );
}

function PreparedExport({
  build,
  extended,
  empty,
  ...other
}: Pick<Config, "build" | "empty"> &
  Omit<FormatProps, "payload"> & { extended: boolean }) {
  const { language } = other.preferences;
  const t = (en: string, zh: string) => text(other.locale, en, zh);
  const [payload, setPayload] = useState<
    ExportFile | null | "loading" | "error"
  >("loading");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    build(language, extended, signal).then(
      (file) => {
        if (!signal.aborted) setPayload(file);
      },
      () => {
        if (!signal.aborted) setPayload("error");
      },
    );
    return () => controller.abort();
  }, [build, language, extended]);
  if (payload === "loading")
    return (
      <p
        role="status"
        className="flex items-center gap-2 rounded-lg bg-muted px-4 py-6 text-control"
      >
        <Iconify
          iconify="lucide:loader-circle"
          className="motion-safe:animate-spin"
          size={16}
        />
        {t("Preparing course names…", "正在整理课程名称…")}
      </p>
    );
  if (payload === null || payload === "error")
    return (
      <p
        role={payload === null ? "status" : "alert"}
        className="rounded-lg bg-muted p-4 text-control"
      >
        {payload === null
          ? empty
          : t(
              "This preview could not be verified. Close the dialog and recalculate before exporting.",
              "当前预览未通过核验。请关闭窗口，重新排课后再导出。",
            )}
      </p>
    );
  return <Formats {...other} payload={payload} />;
}

type FormatProps = {
  locale: Locale;
  payload: ExportFile;
  preferences: Preferences;
  choose: (value: Partial<Preferences>) => void;
  setBusy: (v: boolean) => void;
};

function Formats({
  locale,
  payload,
  preferences,
  choose,
  setBusy,
}: FormatProps) {
  const downloads = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      downloads.current?.abort();
    },
    [],
  );
  const t = (en: string, zh: string) => text(locale, en, zh);
  const format = payload[preferences.format] ? preferences.format : "json";
  const version =
    payload.versions?.find((o) => o.key === preferences.version)?.key ??
    payload.versions?.[0]?.key ??
    "";
  const [projection, retry] = useState({ read: payload.json });
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sheets, setSheets] = useState<Partial<Record<"pdf" | "png", Sheet>>>(
    {},
  );
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [viewed, setViewed] = useState<{ sheet: Sheet; page: number }>();
  const json = useMemo(() => {
    if (format !== "json") return null;
    try {
      return JSON.stringify(projection.read(version), null, 2);
    } catch {
      return null;
    }
  }, [format, version, projection]);
  const render = format === "json" ? undefined : sheets[format];
  const images = render?.images;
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
      if (format === "pdf" && payload.pdf) return payload.pdf(signal);
      if (format === "png" && payload.png)
        return { images: await payload.png(signal) };
      throw Error("format_unavailable");
    }
    function finish(sheet: Sheet) {
      if (!signal.aborted)
        setSheets((prev) => ({
          ...prev,
          [format]: sheet.images?.length ? sheet : { images: null },
        }));
    }
    void prepare().then(finish, () => finish({ images: null }));
    return () => controller.abort();
  }, [payload, format, images]);

  async function download() {
    if (saving || !canSave || downloads.current) return;
    const task = new AbortController();
    downloads.current = task;
    setSaving(true);
    setBusy(true);
    setError(false);
    try {
      const { saveSchedule, saveBlob } = await import("@/lib/timetable/export");
      task.signal.throwIfAborted();
      const file = payload.file;
      if (format === "json" && json)
        saveBlob(
          new Blob([json], { type: "application/json;charset=utf-8" }),
          file + (version ? "-" + version : "") + ".json",
        );
      else if (format === "pdf" && render?.blob)
        saveBlob(render.blob, file + ".pdf");
      else if (format === "png" && images)
        await saveSchedule({ images, file }, "png", current);
    } catch {
      if (!task.signal.aborted) setError(true);
    } finally {
      if (downloads.current === task) downloads.current = null;
      if (!task.signal.aborted) {
        setSaving(false);
        setBusy(false);
      }
    }
  }
  const imageAlt = payload.alt;
  const label = format.toUpperCase();
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          aria-label={t("File format", "文件格式")}
          value={format}
          onValueChange={(value) => {
            if (
              (value === "pdf" && payload.pdf) ||
              value === "png" ||
              value === "json"
            ) {
              if (value === format) return;
              setPage(0);
              setZoom(false);
              setViewed(undefined);
              setError(false);
              choose({ format: value });
            }
          }}
          className="max-sm:w-full"
        >
          {(["pdf", "png", "json"] as const)
            .filter((f) => payload[f])
            .map((key) => (
              <ToggleGroupItem
                key={key}
                value={key}
                disabled={saving}
                className="min-h-11 max-sm:flex-1"
              >
                {key.toUpperCase()}
              </ToggleGroupItem>
            ))}
        </ToggleGroup>
        {format === "json" && payload.versions ? (
          <ToggleGroup
            type="single"
            value={version}
            aria-label={t("JSON version", "JSON 版本")}
            onValueChange={(value) => {
              if (payload.versions?.some((v) => v.key === value)) {
                setError(false);
                choose({ version: value });
              }
            }}
            className="max-sm:w-full"
          >
            {payload.versions.map((item) => (
              <ToggleGroupItem
                key={item.key}
                disabled={saving}
                value={item.key}
                className="min-h-11 max-sm:flex-1"
              >
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : (
          <span className="text-meta text-muted-foreground">
            {format === "pdf"
              ? t("All pages · US Letter", "全部页面 · 美式信纸")
              : format === "png"
                ? t("Image of this page", "当前页图片")
                : t("Structured schedule", "结构化课表")}
          </span>
        )}
      </div>
      {payload.detail && (
        <p className="m-0 text-meta text-muted-foreground">{payload.detail}</p>
      )}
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
          className="max-h-[clamp(9rem,calc(92dvh-26rem),52dvh)] min-w-0 overflow-auto overscroll-contain rounded-lg border border-border bg-white"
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
                [format]: { images: null },
              }))
            }
            alt={imageAlt + " · " + (current + 1) + " / " + images.length}
            width={format === "pdf" ? 1224 : payload.imageSize[0]}
            height={format === "pdf" ? 1584 : payload.imageSize[1]}
            className={
              zoom
                ? "h-auto w-[1100px] max-w-none select-auto [-webkit-touch-callout:default]"
                : "mx-auto h-auto max-h-[clamp(9rem,calc(92dvh-26rem),52dvh)] w-auto max-w-full object-contain select-auto [-webkit-touch-callout:default]"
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
                  if (format === "json") retry({ read: payload.json });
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
              (format === "json" && version ? " " + version : "")}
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
