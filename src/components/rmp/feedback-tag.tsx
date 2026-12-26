import type { ComponentProps, CSSProperties } from "react";
import { feedbackTagTone, type FeedbackTone } from "@/lib/rmp/insights";
import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { cn } from "@/lib/utils";

export function feedbackPaint(tone: FeedbackTone) {
  const palette = {
    praise: "SSLE",
    mixed: "difficulty",
    concern: "caution",
    neutral: "missing",
  } as const;
  return ratingPaint(palette[tone]);
}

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
  const tone = feedbackTagTone(tag);
  return (
    <span
      {...props}
      data-tone={tone}
      data-count={count}
      style={
        {
          ...feedbackPaint(tone),
          "--tag-fill": `${Math.min(16, 5 + 2 * frequency)}%`,
          "--tag-border": `${Math.min(55, 28 + 4 * frequency)}%`,
          "--tag-ink-mix": `${Math.max(70, 100 - 4 * frequency)}%`,
          ...style,
        } as CSSProperties
      }
      className={cn(
        "inline-flex max-w-full items-baseline gap-1 rounded-md border border-[color-mix(in_srgb,var(--rating-fill)_var(--tag-border),var(--surface))] bg-[color-mix(in_srgb,var(--rating-fill)_var(--tag-fill),var(--surface))] px-1.5 py-0.5 align-middle text-meta leading-tight wrap-anywhere text-[color:color-mix(in_srgb,var(--rating-ink)_var(--tag-ink-mix),var(--ink))]",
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
