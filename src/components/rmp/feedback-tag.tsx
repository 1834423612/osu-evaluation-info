import type { ComponentProps, CSSProperties } from "react";
import { feedbackTagTone } from "@/lib/rmp/insights";
import { cn } from "@/lib/utils";

/** Keep the original RMP tag as the tone source even when the visible text is translated. */
export function RmpFeedbackTag({
  tag,
  count,
  showCount = true,
  style,
  className,
  children,
  ...props
}: ComponentProps<"span"> & {
  tag: string;
  count?: number;
  showCount?: boolean;
}) {
  const frequency = Math.log2(Math.max(1, count ?? 1));
  return (
    <span
      {...props}
      data-tone={feedbackTagTone(tag)}
      data-count={count}
      style={
        {
          "--tag-fill": `${Math.min(16, 5 + 2 * frequency)}%`,
          "--tag-border": `${Math.min(55, 28 + 4 * frequency)}%`,
          "--tag-ink-mix": `${Math.max(70, 100 - 4 * frequency)}%`,
          ...style,
        } as CSSProperties
      }
      className={cn(
        "inline-flex max-w-full items-baseline gap-1 rounded-md border border-[color-mix(in_srgb,var(--tag-color)_var(--tag-border),var(--surface))] bg-[color-mix(in_srgb,var(--tag-color)_var(--tag-fill),var(--surface))] px-1.5 py-0.5 align-middle text-meta leading-tight wrap-anywhere text-[color:color-mix(in_srgb,var(--tag-color)_var(--tag-ink-mix),var(--ink))] [--tag-color:var(--color-slate-700)] data-[tone=concern]:[--tag-color:var(--color-rose-800)] data-[tone=mixed]:[--tag-color:var(--color-amber-800)] data-[tone=praise]:[--tag-color:var(--color-emerald-800)]",
        className,
      )}
    >
      {children ?? tag}
      {showCount && count !== undefined && (
        <b className="shrink-0 font-semibold whitespace-nowrap tabular-nums">
          {count}
        </b>
      )}
    </span>
  );
}
