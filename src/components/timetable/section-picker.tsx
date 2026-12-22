"use client";

import { useState } from "react";
import { WorkspaceDialog } from "@/components/ui/workspace-dialog";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { SearchField } from "@/components/ui/search-field";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { text, type Locale } from "@/lib/i18n";
import { type CatalogSection } from "@/lib/catalog/types";
import { type timetableOptions } from "@/lib/calendar/timetable";
import { simulationMeetings, meetingSlots } from "@/lib/planning/simulation";
import { timeSlot, weekdayNames } from "@/lib/timetable/week";
import { cn } from "@/lib/utils";

type Options = NonNullable<ReturnType<typeof timetableOptions>>;
export type PickSections = (code: string, campus: string) => void;
function summary(section: CatalogSection, locale: Locale) {
  const names = weekdayNames(locale);
  const times = simulationMeetings(section.meetings).flatMap((m) => {
    const slots = meetingSlots([m]);
    if (!slots.length) return [];
    return [
      slots.map((slot) => names[slot.day]).join(locale === "zh" ? "、" : "/") +
        " " +
        timeSlot(slots[0]),
    ];
  });
  const online = /distance learning|online|^DL$/i.test(section.instructionMode);
  return {
    time:
      [...new Set(times)].join(" · ") ||
      (online
        ? text(locale, "Online · no fixed time", "线上 · 无固定时间")
        : text(locale, "Time not posted", "时间待公布")),
    detail: [
      section.instructors
        .map((i) => i.name)
        .filter(Boolean)
        .join(", "),
      section.session === "Regular Academic Term" ? "" : section.session,
      section.instructionMode,
      ...new Set(section.meetings.map((m) => m.location).filter(Boolean)),
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
export function SectionPicker({
  data,
  locale,
  source,
  mode = "registered",
  saving = false,
  onClose,
  onApply,
}: {
  data: Options;
  locale: Locale;
  /** Name of an explicitly selected independent plan. Omit for the main plan. */
  source?: string;
  mode?: "preview" | "registered";
  saving?: boolean;
  onClose: () => void;
  onApply: (choices: string[]) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [query, setQuery] = useState("");
  const components = [...new Set(data.available.map((s) => s.component))];
  const fixed = new Set([...data.locked].map((s) => s.component));
  const groups = components.filter((g) => !fixed.has(g));
  const [group, change] = useState(
    () =>
      groups.find((g) => ![...data.selected].some((s) => s.component === g)) ??
      groups[0],
  );
  const [picked, choose] = useState(
    () =>
      new Map(
        [...data.selected]
          .filter((s) => !data.locked.has(s))
          .map((s) => [s.component, s.classNumber]),
      ),
  );
  const options = data.available
    .filter((s) => s.component === group)
    .map((s) => ({ s, ...summary(s, locale) }))
    .filter(({ s, time, detail }) =>
      [s.section, s.classNumber, detail, time]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    );
  const numbers = [...picked.values()];
  const changed =
    numbers.slice().sort().join("|") !== [...data.choices].sort().join("|");
  const missing = groups.filter((g) => !picked.has(g));
  return (
    <WorkspaceDialog
      open
      title={data.code + " · " + t("Confirm sections", "确认班次")}
      description={[
        data.campus,
        source ?? t("Main plan", "主规划"),
        mode === "preview" && !data.registered
          ? t(
              "Planned only. Picking a section does not register you.",
              "仅供预排，选班次不会注册课程。",
            )
          : mode === "preview" && source === undefined
            ? t(
                "This registered course also updates your main schedule.",
                "这是主规划已注册课程，修改也会更新已注册课表。",
              )
            : t(
                "Match the class numbers in Buckeye Link.",
                "请按 Buckeye Link 的注册记录核对班号。",
              ),
      ].join(" · ")}
      onOpenChange={(v) => {
        if (!v && !saving) onClose();
      }}
      closeLabel={t("Close", "关闭")}
      detectFormChanges={false}
    >
      <div className="grid min-w-0 gap-3" data-telemetry-private>
        {!!data.locked.size && (
          <p className="text-meta text-emerald-800">
            {t("From your record", "原记录") +
              " · " +
              [...data.locked]
                .map((s) => s.component + " #" + s.classNumber)
                .join(" · ")}
          </p>
        )}
        {data.partial && (
          <p className="text-meta text-amber-900">
            {t(
              "Partial roster. Check missing classes in Buckeye Link.",
              "班次记录不完整，请在 Buckeye Link 核对。",
            )}
          </p>
        )}
        {groups.length > 1 && (
          <ChoiceSelect
            aria-label={t("Class component", "班次类型")}
            value={group}
            onValueChange={(g) => {
              change(g);
              setQuery("");
            }}
          >
            {groups.map((g) => (
              <option key={g} value={g}>
                {g || t("Class", "课程")} ·{" "}
                {picked.get(g) ? "#" + picked.get(g) : t("Choose", "待选")}
              </option>
            ))}
          </ChoiceSelect>
        )}
        <SearchField
          appearance="field"
          aria-label={t("Find a section", "查找班次")}
          placeholder={t(
            "Class number, instructor or time",
            "班号、教师或上课时间",
          )}
          value={query}
          onValueChange={setQuery}
        />
        <div
          role="group"
          aria-label={group || t("Sections", "班次")}
          className="grid max-h-[min(42dvh,380px)] min-w-0 gap-1.5 overflow-y-auto overscroll-contain p-1"
        >
          {options.map(({ s, time, detail }) => {
            const active = picked.get(group) === s.classNumber;
            return (
              <Button
                key={s.classNumber}
                variant="outline"
                aria-pressed={active}
                className={cn(
                  "h-auto min-w-0 items-start justify-start gap-2.5 rounded-xl px-3 py-2.5 text-left whitespace-normal max-sm:h-auto max-sm:py-2.5",
                  active &&
                    "border-emerald-700 bg-emerald-50 text-emerald-950 hover:bg-emerald-100",
                )}
                onClick={() => {
                  const next = new Map(picked);
                  if (active) next.delete(group);
                  else next.set(group, s.classNumber);
                  choose(next);
                }}
              >
                <Iconify
                  iconify={active ? "lucide:circle-check" : "lucide:circle"}
                  className={
                    active
                      ? "mt-0.5 text-emerald-700"
                      : "mt-0.5 text-muted-foreground"
                  }
                />
                <span className="grid min-w-0 flex-1 gap-1 leading-snug wrap-anywhere">
                  <span className="font-semibold tabular-nums">{time}</span>
                  <span className="text-meta">
                    {[s.component, s.section, "#" + s.classNumber]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="text-meta font-normal text-muted-foreground">
                    {detail}
                  </span>
                </span>
              </Button>
            );
          })}
          {!options.length && (
            <p
              role="status"
              className="py-4 text-center text-control text-muted-foreground"
            >
              {t(
                "No matching sections. Try another number.",
                "未找到匹配的班次，请更换关键词。",
              )}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-meta text-muted-foreground">
            {numbers.map((n) => "#" + n).join(" · ") ||
              t("No extra sections", "尚未补选")}
          </span>
          {missing.length && numbers.length && missing[0] !== group ? (
            <Button
              size="sm"
              onClick={() => {
                change(missing[0]);
                setQuery("");
              }}
            >
              {t("Next", "下一项") + " · " + missing[0]}
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={saving || !changed || numbers.length > 12}
              onClick={() => onApply(numbers)}
            >
              {source !== undefined
                ? t("Save to this plan", "保存到此方案")
                : t("Save to main plan", "保存到主规划")}
            </Button>
          )}
        </div>
      </div>
    </WorkspaceDialog>
  );
}
