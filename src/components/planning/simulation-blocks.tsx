import { useId, useState } from "react";
import { RadioGroup } from "radix-ui";
import { Button } from "@/components/ui/button";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { BlockedTime } from "@/lib/planning/simulation";
import { simulationTime as timeLabel } from "./simulation-status";

const times = Array.from({ length: 97 }, (_, i) => i * 15);

export function SimulationBlocks({
  locale,
  days,
  blocked,
  onChange,
}: {
  locale: Locale;
  days: string[];
  blocked: BlockedTime[];
  onChange: (next: BlockedTime[]) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const hint = useId();
  const [day, setDay] = useState("0");
  const [start, setStart] = useState("720");
  const [end, setEnd] = useState("780");
  const covered = (from: number, to: number) =>
    blocked.some(
      (b) => b.days.includes(Number(day)) && b.start <= from && b.end >= to,
    );
  const invalid = Number(end) <= Number(start);
  const full = blocked.length >= 30;
  const applied = !invalid && covered(Number(start), Number(end));
  const message = full
    ? t(
        "Remove a time before adding more. The limit is 30.",
        "已达 30 条上限，请先移除一个时段。",
      )
    : invalid
      ? t("End time must be later than start time.", "结束时间应晚于开始时间。")
      : applied
        ? t("This time is already blocked.", "这个时段已在避开范围内。")
        : "";
  const add = (from: number, to: number) =>
    onChange([...blocked, { days: [Number(day)], start: from, end: to }]);

  return (
    <section className="min-w-0">
      <h3 className="flex items-center gap-1.5 text-card-title font-semibold">
        <Iconify iconify="lucide:calendar-clock" size={16} />
        {t("Avoid days or times", "避开指定时间")}
      </h3>
      <p className="mt-1 text-meta text-muted-foreground" id={hint}>
        {t(
          "Choose a weekday, then block a time or the whole day.",
          "先选星期，再添加要避开的时段或全天。",
        )}
      </p>
      <RadioGroup.Root
        value={day}
        onValueChange={setDay}
        orientation="horizontal"
        className="mt-3 grid grid-cols-7 gap-0.5 rounded-lg border border-border bg-card p-0.5"
        aria-label={t("Day to avoid", "避开星期")}
        aria-describedby={hint}
      >
        {days.map((label, i) => {
          const hasBlock = blocked.some((b) => b.days.includes(i));
          return (
            <RadioGroup.Item
              key={label}
              type="button"
              value={String(i)}
              aria-description={
                hasBlock ? t("Has blocked times", "已有避开时段") : undefined
              }
              className="relative grid min-h-10 min-w-0 cursor-pointer place-items-center rounded-md text-meta font-medium text-foreground hover:bg-muted focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[state=checked]:bg-blue-800 data-[state=checked]:font-semibold data-[state=checked]:text-white"
            >
              {label}
              {hasBlock && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 h-1 w-3 rounded-full bg-emerald-700 [[aria-checked=true]>&]:bg-emerald-200"
                />
              )}
            </RadioGroup.Item>
          );
        })}
      </RadioGroup.Root>
      <div
        role="status"
        aria-label={t("Time being edited", "当前编辑时段")}
        className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta tabular-nums"
      >
        <span
          className={
            applied
              ? "font-medium text-emerald-800"
              : "font-medium text-blue-800"
          }
        >
          {applied ? t("Blocked", "已避开") : t("Draft", "待添加")}
        </span>
        <strong className="font-semibold">
          {days[Number(day)]} {timeLabel(Number(start))}–
          {timeLabel(Number(end))}
        </strong>
      </div>
      <div className="mt-2 grid grid-cols-2 items-center gap-2">
        <label className="flex min-w-0 flex-wrap items-center gap-1 text-meta text-muted-foreground">
          {t("From", "从")}
          <ChoiceSelect
            className="text-meta"
            aria-label={t("Start time", "开始时间")}
            value={start}
            onValueChange={setStart}
          >
            {times.slice(0, -1).map((n) => (
              <option key={n} value={n}>
                {timeLabel(n)}
              </option>
            ))}
          </ChoiceSelect>
        </label>
        <label className="flex min-w-0 flex-wrap items-center gap-1 text-meta text-muted-foreground">
          {t("To", "至")}
          <ChoiceSelect
            className="text-meta"
            aria-label={t("End time", "结束时间")}
            value={end}
            onValueChange={setEnd}
          >
            {times.slice(1).map((n) => (
              <option key={n} value={n}>
                {timeLabel(n)}
              </option>
            ))}
          </ChoiceSelect>
        </label>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-10 min-w-0 gap-1 border-blue-200 bg-blue-50 px-1 text-meta whitespace-normal text-blue-900 hover:bg-blue-100"
          disabled={!!message}
          onClick={() => add(Number(start), Number(end))}
        >
          <Iconify iconify="lucide:plus" size={14} />
          {t("Block time", "避开时段")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-10 min-w-0 gap-1 px-1 text-meta whitespace-normal"
          disabled={full || covered(0, 1440)}
          onClick={() => add(0, 1440)}
        >
          <Iconify iconify="lucide:calendar-days" size={14} />
          {t("Block day", "避开全天")}
        </Button>
      </div>
      {message && (
        <p role="status" className="mt-2 text-meta text-muted-foreground">
          {message}
        </p>
      )}
      <div
        role="group"
        aria-label={t("Blocked times", "已避开时段")}
        className="mt-3 border-t border-border pt-2"
      >
        {!blocked.length ? (
          <p className="flex items-center gap-1.5 text-meta text-muted-foreground">
            <Iconify iconify="lucide:circle" size={14} />
            {t("No times blocked", "尚未避开任何时段")}
          </p>
        ) : (
          <>
            <p className="flex items-center gap-1.5 text-meta font-semibold text-emerald-800">
              <Iconify iconify="lucide:circle-check" size={15} />
              {t("Blocked times", "已避开时段")} · {blocked.length}
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {blocked.map((b, i) => {
                const name =
                  b.days.map((d) => days[d]).join("/") +
                  " " +
                  timeLabel(b.start) +
                  "–" +
                  timeLabel(b.end);
                return (
                  <button
                    type="button"
                    key={i}
                    className="inline-flex min-h-10 min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 text-left text-meta font-medium wrap-anywhere text-emerald-900 tabular-nums hover:border-destructive/50 hover:text-destructive focus-visible:outline-2 focus-visible:outline-primary"
                    onClick={() => onChange(blocked.filter((_, j) => j !== i))}
                    aria-label={t("Remove ", "移除 ") + name}
                  >
                    {name}
                    <Iconify
                      iconify="lucide:x"
                      size={14}
                      className="shrink-0"
                    />
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
