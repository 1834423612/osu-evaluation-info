"use client";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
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
import { countLabel, type Locale } from "@/lib/i18n";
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
  stale = false,
  onSave,
  onRemove,
}: {
  value: UserCalendar;
  onChange: (calendar: UserCalendar) => void;
  calendars: UserCalendar[];
  locale: Locale;
  stale?: boolean;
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
      className="grid min-w-0 gap-4.5 text-meta text-foreground max-sm:gap-2.5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy || stale) return;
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
        disabled={busy || stale}
        className="ui-components-calendar-calendar-settings-fields m-0 grid min-w-0 gap-4.5 border-0 p-0 max-sm:gap-2.5"
      >
        <div
          className="ui-components-calendar-calendar-settings-preview flex items-center gap-[13px] border-b border-border pb-3 data-[color=amber]:[--calendar-tone:#b0883a] data-[color=blue]:[--calendar-tone:#4784bb] data-[color=mint]:[--calendar-tone:#398675] data-[color=rose]:[--calendar-tone:#bd5777] data-[color=violet]:[--calendar-tone:#8b69b0] max-sm:gap-2"
          data-color={value.color}
        >
          <span className="grid size-11.5 shrink-0 place-items-center rounded-[12px] bg-[color-mix(in_srgb,var(--calendar-tone)_13%,var(--surface))] text-[var(--calendar-tone)] max-sm:size-8 max-sm:[&_svg]:size-4">
            <Icon size={24} />
          </span>
          <div className="min-w-0">
            <strong className="block text-body wrap-anywhere max-sm:text-control">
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
        <label className="grid min-w-0 gap-[7px] text-meta font-medium max-sm:gap-1">
          {t("Calendar name", "日历名称")}
          <input
            className="box-border w-full min-w-0 border-b border-foreground/40 bg-transparent py-2 text-control font-normal text-foreground hover:border-primary focus:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-sm:py-1.5"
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
        <label className="grid min-w-0 gap-[7px] text-meta font-medium max-sm:gap-1">
          {t("Description (optional)", "介绍（选填）")}
          <textarea
            className="box-border min-h-18 w-full min-w-0 resize-y border-b border-foreground/40 bg-transparent py-2 text-control font-normal text-foreground hover:border-primary focus:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-sm:min-h-12 max-sm:py-1.5"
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
        <div className="flex flex-wrap gap-[16px_24px] max-sm:gap-3">
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-[9px] flex items-center gap-1.5 text-meta text-muted-foreground max-sm:mb-1">
              {t("Icon", "图标")}
            </legend>
            <RadioGroup
              className="flex flex-wrap gap-1.5 max-sm:gap-1"
              value={value.icon}
              onValueChange={(icon) =>
                onChange({ ...value, icon: icon as UserCalendar["icon"] })
              }
              aria-label={t("Calendar icon", "日历图标")}
            >
              {Object.entries(icons).map(([key, Item], index) => (
                <RadioGroupItem
                  className="grid size-10 place-items-center rounded-full border-transparent text-foreground hover:bg-muted data-[state=checked]:border-primary data-[state=checked]:bg-accent max-sm:size-8"
                  key={key}

                  value={key}
                  aria-label={
                    (locale === "zh"
                      ? ["日历", "课程", "学业", "星标"]
                      : ["Calendar", "Book", "Graduation", "Star"])[index]
                  }
                >
                  <Item size={17} />
                </RadioGroupItem>
              ))}
            </RadioGroup>
          </fieldset>
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-[9px] flex items-center gap-1.5 text-meta text-muted-foreground max-sm:mb-1">
              {t("Color", "颜色")}
            </legend>
            <RadioGroup
              className="flex flex-wrap gap-1.5 max-sm:gap-1"
              value={value.color}
              onValueChange={(color) =>
                onChange({ ...value, color: color as UserCalendar["color"] })
              }
              aria-label={t("Calendar color", "日历颜色")}
            >
              {(["rose", "blue", "mint", "violet", "amber"] as const).map(
                (color, index) => (
                  <RadioGroupItem
                    key={color}

                    className="grid size-10 place-items-center rounded-full bg-[var(--calendar-tone)] text-white data-[color=amber]:[--calendar-tone:#b0883a] data-[color=blue]:[--calendar-tone:#4784bb] data-[color=mint]:[--calendar-tone:#398675] data-[color=rose]:[--calendar-tone:#bd5777] data-[color=violet]:[--calendar-tone:#8b69b0] data-[state=checked]:ring-2 data-[state=checked]:ring-ring data-[state=checked]:ring-offset-2 max-sm:size-8"
                    data-color={color}
                    value={color}
                    aria-label={
                      (locale === "zh"
                        ? ["玫瑰", "天空", "薄荷", "淡紫", "琥珀"]
                        : ["Rose", "Sky", "Mint", "Violet", "Amber"])[index]
                    }
                  >
                    {value.color === color ? (
                      <Iconify iconify="lucide:check" size={14} />
                    ) : null}
                  </RadioGroupItem>
                ),
              )}
            </RadioGroup>
          </fieldset>
        </div>
        <ReminderSettings
          locale={locale}
          value={value.reminders ?? []}
          onChange={(reminders) => onChange({ ...value, reminders })}
        />
        <label className="ui-components-calendar-calendar-settings-option flex min-w-0 cursor-pointer items-start gap-2.5 border-b border-border py-2.5 text-control font-normal has-checked:bg-[#edf7f2]/70 [&>span]:min-w-0 [&>span]:wrap-anywhere">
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
            <legend className="mb-[9px] flex items-center gap-1.5 text-meta text-muted-foreground max-sm:mb-1">
              <Iconify iconify="lucide:layers" size={15} />
              {t("Choose source calendars", "选择组合来源")}
            </legend>
            {calendars
              .filter((calendar) => calendar.id !== value.id)
              .map((calendar) => (
                <label
                  key={calendar.id}
                  className="ui-components-calendar-calendar-settings-option flex min-w-0 cursor-pointer items-start gap-2.5 border-b border-border py-2.5 text-control font-normal has-checked:bg-[#edf7f2]/70 [&>span]:min-w-0 [&>span]:wrap-anywhere"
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
                        : countLabel(
                            locale,
                            calendar.events.length,
                            "event",
                            "events",
                            "项日程",
                          )}
                    </small>
                  </span>
                </label>
              ))}
          </fieldset>
        ) : (
          <p className="filter-match-count m-0 flex gap-[7px] text-meta leading-[1.7] text-muted-foreground max-sm:gap-1">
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
      {stale ? (
        <p
          role="alert"
          className="bg-amber-50 px-4 py-3 text-control text-amber-950"
        >
          {t(
            "This calendar changed elsewhere. Reopen it to review the latest version.",
            "日历已在其他位置变更。请重新打开并查看最新版本。",
          )}
        </p>
      ) : error ? (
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
