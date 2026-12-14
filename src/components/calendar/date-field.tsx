"use client";
import { useState } from "react";
import { Popover } from "radix-ui";
import { Iconify } from "@/components/ui/icons";
import { ChoiceSelect } from "@/components/ui/choice-select";
import type { Locale } from "@/lib/i18n";
export function DateField({
  value,
  onChange,
  label,
  locale,
  disabled = false,
  rangeLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  locale: Locale;
  disabled?: boolean;
  rangeLabel?: string;
}) {
  const [open, setOpen] = useState(false),
    [month, setMonth] = useState(value.slice(0, 7));
  const [year, number] = month.split("-").map(Number),
    first = new Date(Date.UTC(year, number - 1, 1)),
    offset = (first.getUTCDay() + 6) % 7;
  const move = (step: number) =>
    setMonth(
      new Date(Date.UTC(year, number - 1 + step, 1)).toISOString().slice(0, 7),
    );
  const weekdays =
    locale === "zh"
      ? ["一", "二", "三", "四", "五", "六", "日"]
      : ["M", "T", "W", "T", "F", "S", "S"];
  const years = [
    ...new Set([
      year,
      ...Array.from({ length: 81 }, (_, index) => 2020 + index),
    ]),
  ].sort((a, b) => a - b);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setMonth(value.slice(0, 7));
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={
            rangeLabel
              ? "inline-flex min-h-9 min-w-0 cursor-pointer items-center gap-1 rounded-md px-1 text-meta font-semibold whitespace-nowrap tabular-nums hover:bg-muted hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
              : "ui-components-calendar-calendar-forms-dateTrigger inline-flex min-h-10 w-full cursor-pointer items-center justify-start gap-1.5 rounded-md border border-border bg-card px-2 py-2 text-control font-medium text-foreground tabular-nums hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-55"
          }
          aria-label={rangeLabel ? `${label} · ${rangeLabel}` : label}
        >
          {!rangeLabel && <Iconify iconify="lucide:calendar-days" size={14} />}
          {rangeLabel ?? value}
          {rangeLabel && <Iconify iconify="lucide:chevron-down" size={14} />}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={8}
          className="rr-block z-[8505] max-h-[var(--radix-popover-content-available-height)] w-[min(300px,_calc(100vw_-_24px))] overflow-y-auto rounded-[12px] bg-card p-2.5 text-foreground [box-shadow:0_12px_30px_#0002] [border:1px_solid_var(--line)]"
          data-telemetry-private
          aria-label={label}
        >
          <div className="mb-2 grid grid-cols-[28px_minmax(0,_1fr)_minmax(0,_1fr)_28px] items-center gap-1 [&_>_[role='combobox']]:w-full [&_>_[role='combobox']]:text-meta [&_>_button]:min-w-0 [&_>_button]:cursor-pointer [&_>_button]:rounded-[6px] [&_>_button]:bg-card [&_>_button]:p-[5px] [&_>_button]:text-foreground [&_>_button]:[border:1px_solid_var(--line)]">
            <button
              type="button"
              aria-label={locale === "zh" ? "上个月" : "Previous month"}
              onClick={() => move(-1)}
            >
              <Iconify iconify="lucide:chevron-left" size={14} />
            </button>
            <ChoiceSelect
              aria-label={locale === "zh" ? "月份" : "Month"}
              value={number}
              onValueChange={(next) =>
                setMonth(`${year}-${next.padStart(2, "0")}`)
              }
            >
              {Array.from({ length: 12 }, (_, index) => (
                <option key={index} value={index + 1}>
                  {new Intl.DateTimeFormat(
                    locale === "zh" ? "zh-CN" : "en-US",
                    { timeZone: "UTC", month: "short" },
                  ).format(new Date(Date.UTC(2026, index, 1)))}
                </option>
              ))}
            </ChoiceSelect>
            <ChoiceSelect
              aria-label={locale === "zh" ? "年份" : "Year"}
              value={year}
              onValueChange={(next) =>
                setMonth(`${next}-${String(number).padStart(2, "0")}`)
              }
            >
              {years.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </ChoiceSelect>
            <button
              type="button"
              aria-label={locale === "zh" ? "下个月" : "Next month"}
              onClick={() => move(1)}
            >
              <Iconify iconify="lucide:chevron-right" size={14} />
            </button>
          </div>
          <div className="grid grid-cols-[repeat(7,_minmax(0,_1fr))] gap-0.5 [&_button]:[aspect-ratio:1] [&_button]:cursor-pointer [&_button]:rounded-[6px] [&_button]:bg-card [&_button]:text-meta [&_button]:text-foreground [&_button]:[border:1px_solid_transparent] [&_button:focus-visible]:[outline:2px_solid_var(--primary)] [&_button:focus-visible]:outline-offset-[1px] [&_button:hover]:border-border [&_button:hover]:[background:var(--subtle-surface)] [&_button[aria-pressed='true']]:border-primary [&_button[aria-pressed='true']]:bg-primary [&_button[aria-pressed='true']]:text-white [&_button[data-outside='true']]:text-muted-foreground [&_button[data-outside='true']]:opacity-[0.55] [&_small]:p-[5px_0] [&_small]:text-center [&_small]:text-meta [&_small]:text-muted-foreground">
            {weekdays.map((day, index) => (
              <small key={index}>{day}</small>
            ))}
            {Array.from({ length: 42 }, (_, index) => {
              const date = new Date(
                  Date.UTC(year, number - 1, index - offset + 1),
                ),
                key = date.toISOString().slice(0, 10);
              return (
                <button
                  type="button"
                  key={key}
                  aria-label={key}
                  aria-pressed={value === key}
                  data-outside={date.getUTCMonth() !== number - 1}
                  onClick={() => {
                    onChange(key);
                    setOpen(false);
                  }}
                >
                  {date.getUTCDate()}
                </button>
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
