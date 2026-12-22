"use client";
import { requestConfirmation } from "@/components/ui/confirmation";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { useDraftGuard } from "@/components/forms/draft-guard";
import { calendarEventSchema, type CalendarEvent } from "@/lib/calendar/model";
import { newYorkTime } from "@/lib/calendar/schedules";
import type { Locale } from "@/lib/i18n";
import { DateField } from "./date-field";
import { ReminderSettings } from "./reminder-settings";
const day = (value: string) =>
  value.length === 10
    ? value
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(value));
const time = (value: string, fallback: string) =>
  value.length === 10
    ? fallback
    : new Intl.DateTimeFormat("en-GB", {
        timeZone: "America/New_York",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(value));
const shift = (value: string) =>
  new Date(Date.parse(value + "T12:00:00Z") + 86400000)
    .toISOString()
    .slice(0, 10);
export function CalendarEventEditor({
  event,
  locale,
  onSave,
  onRemove,
  onCopy,
  onDirtyChange,
  readOnly = false,
  stale = false,
}: {
  event: CalendarEvent;
  locale: Locale;
  onSave: (event: CalendarEvent) => Promise<boolean>;
  onRemove?: () => Promise<boolean>;
  onCopy?: () => Promise<boolean>;
  onDirtyChange: (dirty: boolean) => void;
  readOnly?: boolean;
  stale?: boolean;
}) {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const initial = {
    title: event.title,
    description: event.description,
    location: event.location,
    start: day(event.start),
    end: day(event.end),
    from: time(event.start, "09:00"),
    to: time(event.end, "10:00"),
    allDay: event.allDay,
    category: event.category,
    reminders: event.reminders as number[] | undefined,
  };
  const [draft, setDraft] = useState(initial),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  useDraftGuard(dirty && !readOnly);
  function update(next: Partial<typeof draft>) {
    const value = { ...draft, ...next };
    setDraft(value);
    onDirtyChange(JSON.stringify(value) !== JSON.stringify(initial));
  }
  const options = (value: string) =>
    [
      ...new Set([
        value,
        ...Array.from(
          { length: 96 },
          (_, index) =>
            `${String(Math.floor(index / 4)).padStart(2, "0")}:${String((index % 4) * 15).padStart(2, "0")}`,
        ),
      ]),
    ].sort();
  const instant = (date: string, value: string) => {
    const [hour, minute] = value.split(":").map(Number);
    return newYorkTime(date, hour * 60 + minute);
  };
  return (
    <form
      className="flex min-h-0 flex-1 flex-col text-meta text-muted-foreground"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || stale || readOnly) return;
        setMessage("");
        const parsed = calendarEventSchema.safeParse({
          ...event,
          title: draft.title.trim(),
          description: draft.description,
          location: draft.location,
          allDay: draft.allDay,
          category: draft.category,
          reminders: draft.reminders,
          start: draft.allDay ? draft.start : instant(draft.start, draft.from),
          end: draft.allDay ? draft.end : instant(draft.end, draft.to),
        });
        if (
          !parsed.success ||
          !draft.title.trim() ||
          (draft.allDay && draft.end <= draft.start)
        ) {
          setMessage(
            t("Check the title and date range.", "请检查标题与日期范围。"),
          );
          return;
        }
        setBusy(true);
        try {
          if (!(await onSave(parsed.data)))
            setMessage(
              t(
                "Could not save. Check available storage.",
                "保存失败，请检查存储空间。",
              ),
            );
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain p-5 max-sm:p-4 [&_[data-choice-select]]:min-h-10 [&_[data-choice-select]]:w-full [&_[data-choice-select]]:min-w-0 [&_label]:min-w-0 [&_label]:gap-1.5 [&_label:not(:has([type=checkbox],[role=switch]))]:grid [&_label>span]:inline-flex [&_label>span]:items-center [&_label>span]:gap-1.5">
        {readOnly && (
          <p className="rounded-[8px] p-[10px_12px] text-meta [background:color-mix(in_srgb,_#d9ba6b_12%,_var(--surface))] [border:1px_solid_#dacba3]">
            {t(
              "Subscribed events follow their source. Create an editable copy to make changes.",
              "订阅事件随来源更新。创建可编辑副本后可自行修改。",
            )}
          </p>
        )}
        <label>
          <span>
            {!readOnly && (
              <Iconify
                iconify="lucide:pencil"
                size={14}
                className="text-primary"
              />
            )}
            {t("Title", "标题")}
          </span>
          <input
            required
            autoFocus={!readOnly}
            className="min-h-11 w-full min-w-0 border-b-2 border-border py-1 text-course-title font-semibold text-foreground placeholder:font-normal focus:border-primary focus-visible:outline-none"
            placeholder={
              readOnly
                ? undefined
                : t("Give your event a title…", "填写日程标题…")
            }
            value={draft.title}
            maxLength={500}
            disabled={readOnly}
            onChange={(e) => update({ title: e.target.value })}
          />
        </label>
        <section className="grid gap-3 rounded-lg bg-muted/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-1">
            {" "}
            <label className="inline-flex min-h-9 w-fit cursor-pointer items-center gap-3 text-control text-foreground">
              <Switch
                checked={draft.allDay}
                disabled={readOnly}
                onCheckedChange={(allDay) =>
                  update({
                    allDay,
                    end: allDay ? shift(draft.end) : draft.start,
                  })
                }
              />
              {t("All day", "全天")}
            </label>
            <span className="text-meta text-muted-foreground">
              {t("Eastern time", "美国东部时间")}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 max-[360px]:grid-cols-1">
            <label>
              {t("Start date", "开始日期")}
              <DateField
                locale={locale}
                value={draft.start}
                label={t("Start date", "开始日期")}
                disabled={readOnly}
                onChange={(start) =>
                  update({
                    start,
                    ...(draft.end < start ||
                    (draft.allDay && draft.end === start)
                      ? { end: draft.allDay ? shift(start) : start }
                      : {}),
                  })
                }
              />
            </label>
            <label>
              {t("End date", "结束日期")}
              <DateField
                locale={locale}
                value={draft.end}
                label={t("End date", "结束日期")}
                disabled={readOnly}
                onChange={(end) => update({ end })}
              />
            </label>
          </div>
          {draft.allDay ? (
            <p className="course-credits preview-summary-label helper-text m-0 text-meta text-muted-foreground">
              {t(
                "The end date is not included.",
                "全天日程不包含结束日期当天。",
              )}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 max-[360px]:grid-cols-1">
              {(["from", "to"] as const).map((field) => (
                <label key={field}>
                  <span>
                    <Iconify iconify="lucide:clock3" size={12} />
                    {field === "from"
                      ? t("Start time", "开始时间")
                      : t("End time", "结束时间")}
                  </span>
                  <ChoiceSelect
                    disabled={readOnly}
                    value={draft[field]}
                    onValueChange={(value) => update({ [field]: value })}
                  >
                    {options(draft[field]).map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </ChoiceSelect>
                </label>
              ))}
            </div>
          )}
        </section>{" "}
        <label>
          {t("Type", "类型")}
          <ChoiceSelect
            disabled={readOnly}
            value={draft.category}
            onValueChange={(category) =>
              update({ category: category as CalendarEvent["category"] })
            }
          >
            {["class", "assignment", "exam", "holiday", "event"].map(
              (category, index) => (
                <option key={category} value={category}>
                  {locale === "zh"
                    ? ["课程", "作业", "考试", "假日", "个人日程"][index]
                    : category}
                </option>
              ),
            )}
          </ChoiceSelect>
        </label>
        <label>
          <span>
            <Iconify iconify="lucide:map-pin" size={12} />
            {t("Location or online meeting", "地点或线上会议")}
          </span>
          <input
            className="min-h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-control text-foreground focus:border-primary max-sm:text-base"
            placeholder={
              readOnly
                ? undefined
                : t("Room or meeting link…", "教室或会议链接…")
            }
            value={draft.location}
            maxLength={500}
            disabled={readOnly}
            onChange={(e) => update({ location: e.target.value })}
          />
        </label>
        <label>
          {t("Description", "介绍")}
          <textarea
            rows={3}
            className="min-h-11 w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-control text-foreground focus:border-primary max-sm:text-base"
            placeholder={
              readOnly
                ? undefined
                : t("Add notes or an agenda…", "添加备注或议程…")
            }
            value={draft.description}
            maxLength={4000}
            disabled={readOnly}
            onChange={(e) => update({ description: e.target.value })}
          />
        </label>
        <ReminderSettings
          locale={locale}
          value={draft.reminders}
          onChange={(reminders) => update({ reminders })}
          inherit
          disabled={readOnly}
        />
        {event.session && (
          <p className="course-credits preview-summary-label helper-text m-0 text-meta text-muted-foreground">
            {event.session} · {t("Eastern time", "美国东部时间")}
          </p>
        )}
      </div>
      {stale && (
        <p
          role="alert"
          className="bg-amber-50 px-4 py-3 text-control text-amber-950"
        >
          {t(
            "This event or its calendar changed elsewhere. Copy your edits before reopening it.",
            "日程或所属日历已在其他位置变更。请先复制草稿内容，再重新打开。",
          )}
        </p>
      )}
      {message && !stale && (
        <p
          role="alert"
          className="rounded-[8px] p-[10px_12px] text-meta [background:color-mix(in_srgb,_#d9ba6b_12%,_var(--surface))] [border:1px_solid_#dacba3]"
        >
          {message}
        </p>
      )}
      <div className="ui-components-calendar-calendar-forms-actions flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        {!readOnly && (
          <Button
            type="submit"
            className="order-last ms-auto min-h-11"
            disabled={busy || stale}
          >
            <Iconify iconify="lucide:save" size={14} />
            {t("Save event", "保存日程")}
          </Button>
        )}
        {!readOnly && onRemove && (
          <Button
            variant="ghost"
            className="min-h-11 text-destructive"
            type="button"
            disabled={busy || stale}
            onClick={async () => {
              if (
                !(await requestConfirmation(
                  t("Remove this event?", "确定移除此日程？"),
                ))
              )
                return;
              setBusy(true);
              try {
                if (!(await onRemove()))
                  setMessage(t("Could not remove event", "移除失败"));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Iconify iconify="lucide:trash2" size={14} />
            {t("Remove", "移除")}
          </Button>
        )}
        {readOnly && onCopy && (
          <Button
            type="button"
            className="min-h-11"
            disabled={busy || stale}
            onClick={async () => {
              setBusy(true);
              try {
                if (!(await onCopy()))
                  setMessage(t("Could not copy calendar", "复制失败"));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Iconify iconify="lucide:copy" size={14} />
            {t("Create an editable calendar copy", "创建可编辑的日历副本")}
          </Button>
        )}
      </div>
    </form>
  );
}
