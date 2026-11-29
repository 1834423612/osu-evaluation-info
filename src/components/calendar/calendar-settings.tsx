"use client";
import { useState } from "react";
import {
  Iconify,
  CalendarDays,
  BookOpen,
  GraduationCap,
  Star,
} from "@/components/ui/icons";
import type { UserCalendar } from "@/lib/calendar/model";
import { availableSourceIds } from "@/lib/calendar/model";
import type { Locale } from "@/lib/i18n";
import { ReminderSettings } from "./reminder-settings";
const icons = {
  calendar: CalendarDays,
  book: BookOpen,
  graduation: GraduationCap,
  star: Star,
};
export function CalendarSettings({
  value,
  onChange,
  calendars,
  locale,
  onSave,
  onRemove,
}: {
  value: UserCalendar;
  onChange: (calendar: UserCalendar) => void;
  calendars: UserCalendar[];
  locale: Locale;
  onSave: () => Promise<void>;
  onRemove?: () => Promise<void>;
}) {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const [busy, setBusy] = useState(false),
    [removing, setRemoving] = useState(false),
    [error, setError] = useState(false);
  const Icon = icons[value.icon];
  const sourceIds = availableSourceIds(value, calendars);
  return (
    <form
      className="grid min-w-0 gap-4.5 text-meta text-foreground"
      onSubmit={async (event) => {
        event.preventDefault();
        setError(false);
        setBusy(true);
        try {
          await onSave();
        } catch {
          setError(true);
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset
        disabled={busy}
        className="ui-components-calendar-calendar-settings-fields m-0 grid min-w-0 gap-4.5 border-0 p-0"
      >
        <div
          className="ui-components-calendar-calendar-settings-preview flex items-center gap-[13px] rounded-[12px] p-4 [background:color-mix(in_srgb,_var(--calendar-tone)_5%,_var(--surface))] [border:1px_solid_var(--line)] data-[color=amber]:[--calendar-tone:#b0883a] data-[color=blue]:[--calendar-tone:#4784bb] data-[color=mint]:[--calendar-tone:#398675] data-[color=rose]:[--calendar-tone:#bd5777] data-[color=violet]:[--calendar-tone:#8b69b0]"
          data-color={value.color}
        >
          <span className="grid size-11.5 shrink-0 place-items-center rounded-[12px] bg-[color-mix(in_srgb,var(--calendar-tone)_13%,var(--surface))] text-[var(--calendar-tone)]">
            <Icon size={24} />
          </span>
          <div className="min-w-0">
            <strong className="block text-body wrap-anywhere">
              {value.title || t("Untitled calendar", "未命名日历")}
            </strong>
            <small className="mt-[5px] block text-meta text-muted-foreground">
              {value.kind === "combined"
                ? t("Combined sources", "组合多个日历来源")
                : value.kind === "feed"
                  ? t("Live subscription", "持续更新的订阅")
                  : t("Your events and schedule", "你的课程、活动与提醒")}
            </small>
          </div>
        </div>
        <label className="grid min-w-0 gap-[7px] text-meta font-medium">
          {t("Calendar name", "日历名称")}
          <input
            className="box-border w-full min-w-0 rounded-[9px] border border-border bg-card p-[10px_12px] text-meta font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            name="calendar-title"
            required
            autoComplete="off"
            maxLength={120}
            placeholder={t("e.g. Spring classes…", "例如：春季课程安排…")}
            value={value.title}
            onChange={(event) =>
              onChange({ ...value, title: event.target.value })
            }
          />
        </label>
        <label className="grid min-w-0 gap-[7px] text-meta font-medium">
          {t("Description (optional)", "介绍（选填）")}
          <textarea
            className="box-border min-h-18 w-full min-w-0 resize-y rounded-[9px] border border-border bg-card p-[10px_12px] text-meta font-normal text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            name="calendar-description"
            maxLength={1000}
            placeholder={t(
              "What belongs in this calendar?",
              "这份日历用来安排什么？",
            )}
            value={value.description}
            onChange={(event) =>
              onChange({ ...value, description: event.target.value })
            }
          />
        </label>
        <div className="flex flex-wrap gap-[16px_24px]">
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-[9px] flex items-center gap-1.5 text-meta text-muted-foreground">
              {t("Icon", "图标")}
            </legend>
            <div
              className="flex flex-wrap gap-1.5"
              role="radiogroup"
              aria-label={t("Calendar icon", "日历图标")}
            >
              {Object.entries(icons).map(([key, Item], index) => (
                <button
                  className="inline-flex size-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card p-0 text-foreground hover:border-[color-mix(in_srgb,var(--primary)_40%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-[0.55] aria-checked:outline-2 aria-checked:outline-offset-2 aria-checked:outline-[color-mix(in_srgb,var(--primary)_55%,transparent)]"
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={value.icon === key}
                  aria-label={
                    (locale === "zh"
                      ? ["日历", "课程", "学业", "星标"]
                      : ["Calendar", "Book", "Graduation", "Star"])[index]
                  }
                  onClick={() =>
                    onChange({ ...value, icon: key as UserCalendar["icon"] })
                  }
                >
                  <Item size={17} />
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-[9px] flex items-center gap-1.5 text-meta text-muted-foreground">
              {t("Color", "颜色")}
            </legend>
            <div
              className="flex flex-wrap gap-1.5"
              role="radiogroup"
              aria-label={t("Calendar color", "日历颜色")}
            >
              {(["rose", "blue", "mint", "violet", "amber"] as const).map(
                (color, index) => (
                  <button
                    key={color}
                    type="button"
                    className="ui-components-calendar-calendar-settings-swatch inline-flex size-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-full border-[3px] border-[var(--surface)] bg-[var(--calendar-tone)] p-0 text-white shadow-[0_0_0_1px_var(--line)] hover:border-card hover:bg-[var(--calendar-tone)] hover:text-white hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-[0.55] aria-checked:outline-2 aria-checked:outline-offset-2 aria-checked:outline-[color-mix(in_srgb,var(--primary)_55%,transparent)] data-[color=amber]:[--calendar-tone:#b0883a] data-[color=blue]:[--calendar-tone:#4784bb] data-[color=mint]:[--calendar-tone:#398675] data-[color=rose]:[--calendar-tone:#bd5777] data-[color=violet]:[--calendar-tone:#8b69b0]"
                    data-color={color}
                    role="radio"
                    aria-checked={value.color === color}
                    aria-label={
                      (locale === "zh"
                        ? ["玫瑰", "天空", "薄荷", "淡紫", "琥珀"]
                        : ["Rose", "Sky", "Mint", "Violet", "Amber"])[index]
                    }
                    onClick={() => onChange({ ...value, color })}
                  >
                    {value.color === color ? (
                      <Iconify iconify="lucide:check" size={14} />
                    ) : null}
                  </button>
                ),
              )}
            </div>
          </fieldset>
        </div>
        <ReminderSettings
          locale={locale}
          value={value.reminders ?? []}
          onChange={(reminders) => onChange({ ...value, reminders })}
        />
        <label className="ui-components-calendar-calendar-settings-option flex min-w-0 cursor-pointer items-start gap-2.5 rounded-[9px] border border-border p-3 text-meta font-normal [label+&]:mt-1.5">
          <input
            className="mt-px size-[17px] shrink-0 accent-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            type="checkbox"
            checked={value.includeAcademic}
            onChange={(event) =>
              onChange({ ...value, includeAcademic: event.target.checked })
            }
          />
          <span>
            {t("Show OSU academic dates", "叠加 OSU 官方校历")}
            <small className="mt-[3px] block text-meta text-muted-foreground">
              {t(
                "Holidays, no-class dates and exam periods appear alongside your events.",
                "在你的日程中同时展示假期、停课日期和考试周期。",
              )}
            </small>
          </span>
        </label>
        {value.kind === "combined" ? (
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-[9px] flex items-center gap-1.5 text-meta text-muted-foreground">
              <Iconify iconify="lucide:layers" size={15} />
              {t("Choose source calendars", "选择组合来源")}
            </legend>
            {calendars
              .filter((calendar) => calendar.id !== value.id)
              .map((calendar) => (
                <label
                  key={calendar.id}
                  className="ui-components-calendar-calendar-settings-option flex min-w-0 cursor-pointer items-start gap-2.5 rounded-[9px] border border-border p-3 text-meta font-normal [label+&]:mt-1.5"
                >
                  <input
                    className="mt-px size-[17px] shrink-0 accent-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    type="checkbox"
                    checked={sourceIds.includes(calendar.id)}
                    disabled={
                      !sourceIds.includes(calendar.id) && sourceIds.length >= 30
                    }
                    onChange={(event) =>
                      onChange({
                        ...value,
                        sourceIds: event.target.checked
                          ? [...sourceIds, calendar.id]
                          : sourceIds.filter((id) => id !== calendar.id),
                      })
                    }
                  />
                  <span>
                    {calendar.title}
                    <small className="mt-[3px] block text-meta text-muted-foreground">
                      {calendar.kind === "official"
                        ? t(
                            "Official source · updates automatically",
                            "官方来源 · 自动更新",
                          )
                        : `${calendar.events.length} ${t("events", "项日程")}`}
                    </small>
                  </span>
                </label>
              ))}
          </fieldset>
        ) : (
          <p className="filter-match-count m-0 flex gap-[7px] text-meta leading-[1.7] text-muted-foreground">
            <Iconify
              className="mt-0.5 shrink-0"
              iconify="lucide:info"
              size={14}
            />
            {t(
              "After saving, add events or save a semester simulation to your calendars.",
              "保存后可添加日程，也可从学期模拟保存完整课表。",
            )}
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-3.5 [border-top:1px_solid_var(--line)]">
          <button
            type="submit"
            className="ui-components-calendar-calendar-settings-primary inline-flex min-h-10 min-w-30 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-primary bg-primary p-[9px_12px] text-control text-white hover:bg-[color-mix(in_srgb,var(--primary)_90%,black)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-[0.55]"
            disabled={busy}
          >
            {busy ? t("Saving…", "正在保存…") : t("Save calendar", "保存日历")}
          </button>
          {onRemove ? (
            <button
              className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card p-[9px_12px] text-control text-foreground hover:border-[color-mix(in_srgb,var(--primary)_40%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-[0.55]"
              type="button"
              disabled={busy}
              onClick={() => setRemoving(!removing)}
            >
              {t("Remove calendar", "移除日历")}
            </button>
          ) : null}
        </div>
        {removing && onRemove ? (
          <div className="rounded-[8px] p-3 text-meta [border:1px_solid_var(--line)]">
            <p className="mt-0 mb-2.5 leading-[1.6]">
              {t(
                "Remove this calendar and its own events? Source calendars remain available.",
                "移除此日历及其中的自建日程？组合来源日历仍会保留。",
              )}
            </p>
            <button
              className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-border bg-card p-[9px_12px] text-control text-foreground hover:border-[color-mix(in_srgb,var(--primary)_40%,var(--line))] hover:bg-[var(--subtle-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-[0.55]"
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(false);
                try {
                  await onRemove();
                } catch {
                  setError(true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t("Confirm removal", "确认移除")}
            </button>
          </div>
        ) : null}
      </fieldset>
      {error ? (
        <p role="alert">
          {t(
            "Could not save changes. Your draft is still here; try again.",
            "未能保存更改，草稿已保留，请重试。",
          )}
        </p>
      ) : null}
    </form>
  );
}
