"use client";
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
        "enrollment-watch-control flex w-[fit-content] max-w-full min-w-0 flex-wrap items-center gap-[8px_14px] text-foreground max-[600px]:[order:1] max-[600px]:w-full max-[600px]:[flex:1_1_100%] max-[600px]:justify-between",
        compact &&
          !enabled &&
          "w-auto gap-1 max-[600px]:order-none max-[600px]:w-auto max-[600px]:flex-none",
        className,
      )}
    >
      <label
        className={cn(
          "enrollment-watch-toggle inline-flex min-w-0 [flex:1_1_190px] cursor-pointer items-center gap-[9px] max-[600px]:[flex:1_1_180px]",
          toggleClassName,
        )}
      >
        <input
          className="relative h-6 w-10 [flex:0_0_40px] cursor-pointer [appearance:none] rounded-[999px] bg-secondary [border:1px_solid_var(--line)] [transition:background-color_var(--motion-fast)_var(--ease-out-ui),_border-color_var(--motion-fast)_var(--ease-out-ui)] focus-visible:[outline:2px_solid_var(--ring)] focus-visible:outline-offset-[2px] [&::after]:absolute [&::after]:top-0.5 [&::after]:left-0.5 [&::after]:h-4.5 [&::after]:w-4.5 [&::after]:rounded-full [&::after]:bg-white [&::after]:[box-shadow:0_1px_2px_#10182033] [&::after]:[content:''] [&::after]:[transition:transform_var(--motion-fast)_var(--ease-out-ui)] [&:checked]:border-primary [&:checked]:bg-primary [&:checked::after]:[transform:translateX(16px)]"
          type="checkbox"
          role="switch"
          data-analytics-action="enrollment_watch_toggle"
          data-analytics-label="enrollment_watch"
          checked={enabled}
          onChange={(event) => onEnabledChange(event.currentTarget.checked)}
          aria-describedby={hintId}
        />
        <span className="enrollment-watch-copy grid min-w-0 gap-0.5 leading-[1.35]">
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
            "enrollment-watch-frequency filter-match-count inline-flex min-w-0 items-center gap-1.5 text-meta text-muted-foreground max-[600px]:ml-auto max-[600px]:[flex:0_0_auto]",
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
