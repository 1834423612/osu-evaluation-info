"use client";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useId } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ENROLLMENT_WATCH_INTERVALS,
  type EnrollmentWatchInterval,
} from "@/hooks/use-preferences";
import { text, type Locale } from "@/lib/i18n";
export function EnrollmentWatchControl({
  compact = false,
  enabled,
  intervalSeconds,
  locale,
  onEnabledChange,
  onIntervalChange,
  className,
  toggleClassName,
  frequencyClassName,
}: {
  compact?: boolean;
  enabled: boolean;
  intervalSeconds: EnrollmentWatchInterval;
  locale: Locale;
  onEnabledChange: (enabled: boolean) => void;
  className?: string;
  toggleClassName?: string;
  frequencyClassName?: string;
  onIntervalChange: (interval: EnrollmentWatchInterval) => void;
}) {
  const hintId = useId();
  const intervalLabel = text(locale, "Refresh interval", "刷新间隔");
  return (
    <div
      className={cn(
        "enrollment-watch-control grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 text-foreground",
        compact && "gap-x-2 gap-y-0 border-y border-border py-1.5",
        className,
      )}
    >
      <label
        className={cn(
          "enrollment-watch-toggle col-start-1 row-start-1 inline-flex min-h-8 min-w-0 cursor-pointer items-start gap-[9px]",
          compact && "max-[540px]:col-span-full",
          toggleClassName,
        )}
      >
        <Switch
          className="mt-1.5"
          aria-label={text(locale, "Seat watch", "抢课模式")}
          data-analytics-action="enrollment_watch_toggle"
          data-analytics-label="enrollment_watch"
          checked={enabled}
          onCheckedChange={onEnabledChange}
          aria-describedby={hintId}
        />
        <span className="enrollment-watch-copy grid min-w-0 gap-0.5 pt-1.5 leading-[1.35]">
          <strong className="text-meta font-semibold whitespace-nowrap">
            {text(locale, "Seat watch", "抢课模式")}
          </strong>
          <small
            className={
              compact && !enabled
                ? "sr-only"
                : "text-meta leading-[1.45] text-muted-foreground max-[600px]:max-w-70"
            }
            id={hintId}
          >
            {enabled
              ? text(
                  locale,
                  "Select sections in details, then start watching",
                  "在详情勾选班次后，点击开始监控",
                )
              : text(
                  locale,
                  "When disabled, only checks once for available seats",
                  "未开启时只自动查询一次是否有空位",
                )}
          </small>
        </span>
      </label>
      {enabled ? (
        <label
          className={cn(
            "enrollment-watch-frequency filter-match-count col-start-2 row-start-1 inline-flex min-w-0 flex-wrap items-center justify-end gap-1.5 text-meta text-muted-foreground",
            compact
              ? "max-[540px]:col-span-full max-[540px]:row-start-2 max-[540px]:ml-[49px] max-[540px]:justify-self-start"
              : "max-[600px]:col-span-full max-[600px]:row-start-2 max-[600px]:justify-self-start",
            frequencyClassName,
          )}
        >
          <span>{intervalLabel}</span>
          <Select
            value={String(intervalSeconds)}
            onValueChange={(value) =>
              onIntervalChange(Number(value) as EnrollmentWatchInterval)
            }
          >
            <SelectTrigger
              size="sm"
              aria-label={intervalLabel}
              className="enrollment-watch-interval h-8 w-20.5 min-w-20.5 bg-white px-2 text-meta text-foreground"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {ENROLLMENT_WATCH_INTERVALS.map((seconds) => (
                <SelectItem key={seconds} value={String(seconds)}>
                  {text(locale, `${seconds} sec`, `${seconds} 秒`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      ) : null}
    </div>
  );
}
