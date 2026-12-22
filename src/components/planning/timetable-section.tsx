"use client";
import { useId, useState } from "react";
import { SectionPicker } from "@/components/timetable/section-picker";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import type { CatalogSection } from "@/lib/catalog/types";
import {
  saveTimetableSections,
  timetableSelection,
  type Registration,
} from "@/lib/calendar/timetable";
import type { Plan } from "@/lib/planning/model";
import {
  type sectionOptions,
  timetableUrl,
  type SectionPlan,
} from "@/lib/planning/section-links";
import { meetingSlots } from "@/lib/planning/simulation";
import { timeSlot, weekdayNames } from "@/lib/timetable/week";
import { text, type Locale } from "@/lib/i18n";

export type SectionLink = {
  seat: Registration;
  source?: SectionPlan;
  plan: Plan;
  update: (fn: (p: Plan) => Plan) => void;
};
function sectionTime(section: CatalogSection, locale: Locale) {
  const week = weekdayNames(locale);
  const byTime = new Map<string, Set<string>>();
  for (const slot of meetingSlots(section.meetings)) {
    const key = timeSlot(slot);
    const days = byTime.get(key) ?? new Set<string>();
    days.add(week[slot.day]);
    byTime.set(key, days);
  }
  const times = Array.from(
    byTime,
    ([time, days]) => [...days].join("/") + " " + time,
  );
  return (
    times.join(" · ") ||
    (/distance learning|online|^DL$/i.test(section.instructionMode)
      ? text(locale, "Online", "线上")
      : text(locale, "Time TBA", "时间待定"))
  );
}

export function TimetableSection({
  link,
  options,
  locale,
  loading,
}: {
  link: SectionLink;
  options: ReturnType<typeof sectionOptions>;
  locale: Locale;
  loading: boolean;
}) {
  const { plan, source, seat, update } = link;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const description = useId();
  const [editor, setEditor] = useState<{
    data: NonNullable<typeof options>;
    selection: string;
  } | null>(null);
  const [error, setError] = useState(false);
  const sections = options ? [...options.selected] : [];
  const locked = new Set([...(options?.locked ?? [])].map((s) => s.component));
  const canPick = options?.available.some((s) => !locked.has(s.component));
  const explicit = seat.choices.length > 0 || seat.sections.length > 0;
  const preview = !seat.registered;
  const missing = !!options?.unresolved && explicit;
  const label = explicit
    ? t("Review sections", "核对班次")
    : t("Pick sections", "选择班次");
  const summary = preview ? t("Preview", "预排") : t("Timetable", "课表");
  const action = canPick ? label : t("Open timetable", "打开课表");
  function open() {
    if (options) {
      setEditor({
        data: options,
        selection: timetableSelection(plan, seat.term, true),
      });
      setError(false);
    }
  }
  const numbers = [
    ...new Set([...seat.choices.map((n) => "#" + n), ...seat.sections]),
  ];
  const details = explicit || seat.registered;
  const content = (
    <>
      <Iconify
        iconify="lucide:calendar-days"
        size={14}
        className="mt-0.5 shrink-0"
      />
      <span id={description} className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
          <span className="font-semibold">{details ? summary : label}</span>
          {details &&
            !sections.length &&
            (numbers.length ? (
              <span className="font-medium wrap-anywhere tabular-nums">
                {numbers.join(" · ")}
              </span>
            ) : (
              <span>
                {canPick
                  ? label
                  : loading
                    ? t("Loading…", "读取中…")
                    : t("Check sections", "待核对")}
              </span>
            ))}
          {missing && (
            <span className="text-amber-800">
              {t("Check choices", "请核对")}
            </span>
          )}
          {details && sections.length === 1 && (
            <span className="font-medium wrap-anywhere tabular-nums">
              {sections[0].section} · #{sections[0].classNumber}
            </span>
          )}
        </span>
        {details &&
          sections.map((s) => (
            <span key={s.classNumber} className="text-slate-600 tabular-nums">
              {sections.length > 1 && (
                <span className="font-medium">
                  {s.component} {s.section} · #{s.classNumber} ·{" "}
                </span>
              )}
              {sectionTime(s, locale)}
            </span>
          ))}
      </span>
      <Iconify
        iconify="lucide:chevron-right"
        size={14}
        className="mt-0.5 shrink-0"
      />
    </>
  );
  if (!details && !canPick) return null;
  const style = details
    ? "mt-1.5 flex h-auto min-h-9 w-full items-start gap-1.5 rounded-lg bg-sky-50 px-2 py-1.5 text-left text-meta leading-relaxed font-normal whitespace-normal text-sky-900 hover:bg-sky-100 max-sm:h-auto max-sm:py-1.5"
    : "inline-flex h-auto min-h-8 max-w-full items-start gap-1.5 rounded-md px-1 py-1.5 text-meta leading-relaxed font-normal whitespace-normal text-slate-600 hover:bg-slate-100 max-sm:h-auto";
  return (
    <div data-plan-section={seat.code} data-telemetry-private>
      {canPick ? (
        <Button
          type="button"
          variant="ghost"
          className={style}
          aria-label={seat.code + " · " + action}
          aria-describedby={description}
          onClick={open}
        >
          {content}
        </Button>
      ) : (
        <a
          className={style}
          href={timetableUrl(seat.term, source, preview, seat)}
          aria-label={seat.code + " · " + action}
          aria-describedby={description}
        >
          {content}
        </a>
      )}
      {editor && (
        <SectionPicker
          data={editor.data}
          locale={locale}
          mode={preview ? "preview" : "registered"}
          source={source?.title}
          onClose={() => setEditor(null)}
          onApply={(ids) => {
            try {
              update((p) =>
                saveTimetableSections(
                  p,
                  seat.term,
                  editor.selection,
                  seat.code,
                  seat.campus,
                  ids,
                  true,
                ),
              );
            } catch {
              setError(true);
            }
            setEditor(null);
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-meta text-destructive">
          {t(
            "Your plan changed. Check the current sections and try again.",
            "规划有更新，请核对最新班次后重试。",
          )}
        </p>
      )}
    </div>
  );
}
