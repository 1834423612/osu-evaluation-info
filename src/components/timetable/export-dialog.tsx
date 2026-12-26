"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { text, type Locale } from "@/lib/i18n";
import type { Timetable } from "@/lib/calendar/timetable";
import { semesterLabel } from "@/lib/planning/workspace";
import { exportWeek, weekRange, type Week } from "@/lib/timetable/week";
import type { renderSchedule } from "@/lib/timetable/export";
import { notify } from "@/lib/notify";

type View = { table: Timetable; week: Week; locale: Locale; busyOnly: boolean };
export function ExportDialog({
  table,
  week,
  locale,
  busyOnly,
  onClose,
}: View & { onClose: () => void }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [range, setRange] = useState(busyOnly ? "week" : "term");
  const [privacy, setPrivacy] = useState(busyOnly ? "busy" : "courses");
  const wholeTerm = range === "term";
  const isBusy = privacy === "busy";
  return (
    <WorkspaceDialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
      title={t("Export preview", "导出预览")}
      description={
        (wholeTerm
          ? semesterLabel(table.term, locale)
          : weekRange(week.monday, locale)) +
        " · " +
        t("Eastern time", "美东时间")
      }
      closeLabel={t("Close", "关闭")}
      detectFormChanges={false}
      className="w-[min(980px,calc(100vw-32px))]"
    >
      <div className="grid min-w-0 gap-3" data-telemetry-private>
        {!busyOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ToggleGroup
              type="single"
              aria-label={t("Time range", "导出范围")}
              value={range}
              onValueChange={(v) => {
                if (v) setRange(v);
              }}
              className="max-sm:w-full"
            >
              <ToggleGroupItem value="week" className="max-sm:flex-1">
                {t("This week", "本周")}
              </ToggleGroupItem>
              <ToggleGroupItem value="term" className="max-sm:flex-1">
                {t("Whole semester", "整个学期")}
              </ToggleGroupItem>
            </ToggleGroup>
            <ChoiceSelect
              aria-label={t("File contents", "文件内容")}
              value={privacy}
              onValueChange={setPrivacy}
              className="max-sm:w-full"
            >
              <option value="courses">{t("Courses", "课程表")}</option>
              {table.courses.some((c) =>
                c.sections.some((s) => s.classNumber || s.location),
              ) && (
                <option value="details">
                  {t("Include rooms & section details", "含教室及班次详情")}
                </option>
              )}
              <option value="busy">{t("Busy times only", "仅忙碌时段")}</option>
            </ChoiceSelect>
          </div>
        )}
        <Preview
          key={[range, privacy, locale, week.monday].join("-")}
          table={table}
          week={week}
          locale={locale}
          busyOnly={isBusy}
          wholeTerm={wholeTerm}
          details={privacy === "details"}
        />
      </div>
    </WorkspaceDialog>
  );
}

function Preview({
  table,
  week,
  locale,
  busyOnly,
  wholeTerm,
  details,
}: View & { wholeTerm: boolean; details: boolean }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [preview, show] = useState<Awaited<
    ReturnType<typeof renderSchedule>
  > | null>();
  const [page, choose] = useState(0);
  const [zoomed, zoom] = useState(false);
  const [saving, save] = useState(false);
  const [retry, again] = useState(0);
  // Re-render only when the user's schedule, range or redaction changes.
  const monday = week.monday;
  useEffect(() => {
    let active = true;
    void import("@/lib/timetable/export")
      .then(({ renderSchedule }) =>
        active
          ? renderSchedule({
              table,
              week: exportWeek(table, monday, wholeTerm, busyOnly),
              locale,
              busyOnly,
              wholeTerm,
              details,
            })
          : null,
      )
      .then(
        (result) => {
          if (active) show(result);
        },
        () => {
          if (active) show(null);
        },
      );
    return () => {
      active = false;
    };
  }, [table, wholeTerm, busyOnly, locale, retry, monday, details]);
  async function download(format: "pdf" | "png") {
    if (!preview || saving) return;
    save(true);
    try {
      const { saveSchedule } = await import("@/lib/timetable/export");
      await saveSchedule(preview, format, page);
    } catch {
      notify(t("Download failed. Try again.", "下载失败，请重试。"), "error");
    } finally {
      save(false);
    }
  }
  if (!preview)
    return (
      <div
        role="status"
        className="grid min-h-44 place-items-center rounded-xl bg-muted text-control"
      >
        {preview === null ? (
          <Button
            variant="outline"
            onClick={() => {
              show(undefined);
              again((n) => n + 1);
            }}
          >
            {t("Retry preview", "重新生成预览")}
          </Button>
        ) : (
          t("Preparing preview…", "正在生成预览…")
        )}
      </div>
    );
  const count = preview.images.length;
  return (
    <>
      <div
        className="max-h-[57dvh] overflow-auto overscroll-contain rounded-xl border border-border bg-white"
        data-vaul-no-drag
      >
        <Image
          unoptimized
          src={preview.images[page]}
          alt={
            busyOnly
              ? t("Busy times preview", "忙碌时段预览")
              : t("Class schedule preview", "课程表预览")
          }
          width={2200}
          height={1700}
          className={
            zoomed
              ? "h-auto w-[1100px] max-w-none select-auto [-webkit-touch-callout:default]"
              : "mx-auto h-auto max-h-[57dvh] w-auto max-w-full object-contain select-auto [-webkit-touch-callout:default]"
          }
        />
      </div>
      {count > 1 && (
        <div className="flex items-center justify-center gap-3 text-control">
          <Button
            variant="outline"
            size="sm"
            disabled={!page}
            onClick={() => choose(page - 1)}
          >
            {t("Previous", "上一页")}
          </Button>
          {page + 1} / {count}
          <Button
            variant="outline"
            size="sm"
            disabled={page + 1 >= count}
            onClick={() => choose(page + 1)}
          >
            {t("Next", "下一页")}
          </Button>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 sm:hidden">
        <span className="text-meta text-muted-foreground">
          {t("Press and hold to save", "长按图片保存")}
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={zoomed}
          onClick={() => zoom(!zoomed)}
        >
          {zoomed ? t("Fit page", "适应屏幕") : t("Zoom in", "放大预览")}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          disabled={saving}
          size="sm"
          onClick={() => void download("pdf")}
        >
          <span className="max-[360px]:hidden">
            <Iconify iconify="lucide:file-down" size={15} />
          </span>
          {saving ? t("Preparing…", "正在生成…") : "PDF · US Letter"}
        </Button>
        <Button
          disabled={saving}
          variant="outline"
          onClick={() => void download("png")}
          size="sm"
        >
          <Iconify iconify="lucide:download" size={15} />
          {count > 1 ? t("Page PNG", "本页 PNG") : t("Save PNG", "下载 PNG")}
        </Button>
      </div>
    </>
  );
}
