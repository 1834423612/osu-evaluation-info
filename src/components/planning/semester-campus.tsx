"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CampusSelect } from "@/components/ui/campus-select";
import { Iconify } from "@/components/ui/icons";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { localizedCampus, text, type Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import type { Campus } from "@/lib/planning/reference-model";
import { parseCampus } from "@/lib/planning/reference-placement";
import {
  semesterCampusInfo,
  setSemesterCampus,
  setSemesterCampuses,
} from "@/lib/planning/schedule";
import { semesterLabel } from "@/lib/planning/workspace";
import { cn } from "@/lib/utils";

type Props = {
  plan: Plan;
  locale: Locale;
  update: (fn: (p: Plan) => Plan) => void;
};
type Info = ReturnType<typeof semesterCampusInfo>;
function sourceLabel(source: Info["source"], locale: Locale) {
  switch (source) {
    case "selected":
      return text(locale, "Confirmed", "已确认");
    case "semester":
      return text(locale, "PDF term", "学期 PDF");
    case "profile":
      return text(locale, "PDF profile", "资料 PDF");
    case "conflict":
      return text(locale, "Check campus", "校区冲突");
    case "default":
      return text(locale, "Choose", "待选");
  }
}

export function BoardCampus({
  plan,
  locale,
  term,
  update,
}: Props & { term: string }) {
  const { source, selected, suggested } = semesterCampusInfo(plan, term);
  const value = selected ?? suggested;
  const campusLabel = text(locale, "Campus", "校区");
  return (
    <div
      data-board-campus={term}
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"
      data-telemetry-private
    >
      <CampusSelect
        locale={locale}
        className={cn(
          "h-9 gap-1 px-2 text-meta font-semibold data-[size=default]:min-h-9",
          source === "selected"
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : source === "profile" || source === "semester"
              ? "border-sky-200 bg-sky-50 text-sky-900"
              : "border-amber-300 bg-amber-50 text-amber-900",
        )}
        aria-label={`${semesterLabel(term, locale)} ${text(locale, "campus", "校区")}`}
        triggerLabel={
          value
            ? campusLabel + " · " + sourceLabel(source, locale)
            : source === "conflict"
              ? sourceLabel(source, locale)
              : campusLabel
        }
        placeholder={!value ? text(locale, "Choose", "待选") : undefined}
        value={value ?? ""}
        onValueChange={(value) =>
          update((p) => setSemesterCampus(p, term, parseCampus(value)))
        }
      />
    </div>
  );
}

type TermRow = { term: string; info: Info };
export function ReviewCampuses({
  plan,
  locale,
  terms,
  update,
}: Props & { terms: string[] }) {
  const [open, setOpen] = useState(false);
  if (
    !terms.length ||
    !plan.documents.some((d) => d.source !== "manual" && !d.transferTranscript)
  )
    return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const rows = terms.map((term) => ({
    term,
    info: semesterCampusInfo(plan, term),
  }));
  const pending = rows.filter((r) => !r.info.selected);
  const profile = pending.find((r) => r.info.source === "profile")?.info
    .suggested;
  const needsChoice = pending.some((r) => !r.info.suggested);
  const manualOverride = rows.some(
    ({ info }) =>
      info.selected && info.suggested && info.selected !== info.suggested,
  );
  const infoText = () => {
    if (needsChoice)
      return t(
        "Choose missing campuses. Searches use Columbus until then.",
        "部分学期校区待选，选定前按哥伦布查课。",
      );
    if (manualOverride)
      return t(
        "Your campus choices differ from the PDF and have been kept.",
        "部分校区与 PDF 不同，已保留原有选择。",
      );
    if (!pending.length) return t("Term campuses confirmed", "学期校区已确认");
    if (profile)
      return t(
        `BDP profile · ${localizedCampus(profile, locale)}. Check each term.`,
        `BDP 资料校区为${localizedCampus(profile, locale)}，请核对各学期。`,
      );
    return t(
      "Campuses from your PDF. Check each term.",
      "已应用 PDF 中的校区，请核对各学期。",
    );
  };
  return (
    <div
      data-telemetry-private
      data-review-campuses
      className={cn(
        "mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-control",
        !pending.length
          ? "border-border bg-card text-muted-foreground"
          : needsChoice
            ? "border-amber-200 bg-amber-50 text-amber-950"
            : "border-sky-200 bg-sky-50 text-sky-950",
      )}
    >
      <div
        role="status"
        className="flex min-w-0 flex-1 basis-56 items-center gap-2"
      >
        <Iconify
          iconify={pending.length ? "lucide:map-pin" : "lucide:check-circle-2"}
          size={17}
          className="shrink-0"
        />
        <span>{infoText()}</span>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="ml-auto"
        onClick={() => setOpen(true)}
      >
        {t("Review campuses", "核对校区")}
      </Button>
      {open && (
        <CampusDialog
          plan={plan}
          locale={locale}
          update={update}
          rows={rows}
          close={() => setOpen(false)}
        />
      )}
    </div>
  );
}
function CampusDialog({
  plan,
  locale,
  update,
  rows,
  close,
}: Props & { rows: TermRow[]; close: () => void }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [edits, setEdits] = useState<Record<string, Campus>>({});
  const [bulk, setBulk] = useState<Campus>();
  const [filled, setFilled] = useState<Campus>();
  const canFill = ({ info }: TermRow) =>
    !info.selected && info.source !== "semester";
  const choice = (row: TermRow) =>
    edits[row.term] ??
    (canFill(row) && filled
      ? filled
      : (row.info.selected ?? row.info.suggested));
  const missing = rows.filter((row) => !choice(row)).length;
  const changed = rows.some(
    (row) => choice(row) && choice(row) !== row.info.campus,
  );
  const resets = rows.some(
    (row) =>
      choice(row) &&
      choice(row) !== row.info.campus &&
      Object.keys(plan.schedule.sectionChoices?.[row.term] ?? {}).length > 0,
  );
  function confirm() {
    const choices: Record<string, Campus> = {};
    for (const row of rows) {
      const value = choice(row);
      if (!value) return;
      choices[row.term] = value;
    }
    update((p) => setSemesterCampuses(p, choices));
    close();
  }
  return (
    <WorkspaceDialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
      title={t("Term campuses", "确认学期校区")}
      closeLabel={t("Close", "关闭")}
      description={t(
        "Bulk fill keeps term-specific PDF campuses and manual choices.",
        "批量填入会保留 PDF 单独标注的学期和手动选择。",
      )}
      dirty={!!filled || !!Object.keys(edits).length}
      detectFormChanges={false}
    >
      <div data-telemetry-private>
        {rows.some(canFill) && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-2">
            <CampusSelect
              locale={locale}
              aria-label={t("Campus for multiple terms", "批量设置校区")}
              placeholder={t("Choose campus", "选择校区")}
              value={bulk ?? ""}
              onValueChange={(v) => setBulk(parseCampus(v))}
              className="min-w-32 flex-1 px-2 text-control"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={!bulk}
              onClick={() => setFilled(bulk)}
            >
              {t("Fill unconfirmed", "填入未确认学期")}
            </Button>
          </div>
        )}
        <div className="divide-y divide-border">
          {rows.map((row) => {
            const { term, info } = row;
            const label = semesterLabel(term, locale);
            const value = choice(row);
            const different =
              info.evidence.length > 1 ||
              (info.suggested && value !== info.suggested);
            return (
              <div
                key={term}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,51%)] items-center gap-x-2 gap-y-1 py-2"
              >
                <div className="text-control font-semibold">
                  {label}
                  <div
                    className={cn(
                      "text-meta font-normal",
                      value ? "text-muted-foreground" : "text-amber-800",
                    )}
                  >
                    {edits[term]
                      ? t("Manual", "手动选择")
                      : canFill(row) && filled
                        ? t("Bulk fill", "批量填入")
                        : info.source === "default"
                          ? t("Choose campus", "请选择校区")
                          : sourceLabel(info.source, locale)}
                  </div>
                </div>
                <CampusSelect
                  locale={locale}
                  aria-label={`${label} ${t("campus", "校区")}`}
                  placeholder={t("Choose", "请选择")}
                  value={value ?? ""}
                  onValueChange={(v) =>
                    setEdits((current) => ({
                      ...current,
                      [term]: parseCampus(v),
                    }))
                  }
                  className={cn(
                    "w-full gap-1 px-2 text-control",
                    !value && "border-amber-400 bg-amber-50 text-amber-900",
                  )}
                />
                {different && (
                  <span className="col-span-2 text-meta text-amber-800">
                    PDF ·{" "}
                    {info.evidence
                      .map((c) => localizedCampus(c, locale))
                      .join(" / ")}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className="sticky bottom-0 z-10 border-t border-border bg-card pt-3">
          {changed && (
            <p className="mb-2 text-meta text-muted-foreground">
              {resets
                ? t(
                    "Changing campuses resets selected sections and estimates in those terms.",
                    "切换校区将重置对应学期的已选班次和学分估算。",
                  )
                : t(
                    "Changing campuses refreshes course estimates for those terms.",
                    "切换校区后将重新核对对应学期的课程学分。",
                  )}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span role="status" className="text-meta text-muted-foreground">
              {missing
                ? t(`${missing} to choose`, `还有 ${missing} 个学期待选`)
                : t(`${rows.length} terms`, `共 ${rows.length} 个学期`)}
            </span>
            <Button disabled={!!missing} onClick={confirm}>
              {t("Confirm campuses", "确认校区")}
            </Button>
          </div>
        </div>
      </div>
    </WorkspaceDialog>
  );
}
