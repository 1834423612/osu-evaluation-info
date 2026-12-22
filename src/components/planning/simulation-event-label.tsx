import { useLayoutEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { CatalogSection } from "@/lib/catalog/types";
import type { Locale } from "@/lib/i18n";
import { simulationAvailability } from "@/lib/planning/simulation-availability";
import { cn } from "@/lib/utils";
import { SeatBadge } from "./simulation-status";

type Caption = {
  code: string;
  start: string;
  end: string;
  location: string;
  title: string;
};

let context: CanvasRenderingContext2D | null | undefined;

// Compare complete lines in the actual UI font. A narrow Wednesday lane
// can take two or three lines where a short lecture only has room for one.
function fitCaption(
  node: HTMLSpanElement,
  { code, start, end, location, title }: Caption,
  icons: number,
) {
  const { width, height } = node.getBoundingClientRect();
  const split = code.lastIndexOf(" ");
  const subject = code.slice(0, split),
    number = code.slice(split + 1);
  const range = start + "–" + end;
  if (context === undefined)
    context = document.createElement("canvas").getContext("2d");
  const canvas = context;
  if (canvas) canvas.font = "600 100px " + getComputedStyle(node).fontFamily;
  const measure = (value: string) =>
    canvas ? canvas.measureText(value).width / 100 : value.length * 0.72;
  const available = width - 4;
  const courseWidth = measure(code),
    numberWidth = measure(number);
  const timeWidth = measure(range);
  const splitWidth = Math.max(measure(subject), numberWidth);
  const status = icons * 1.25;
  const inline = (left: number) => left + timeWidth + 0.5;
  const options = [
    { width: inline(courseWidth), lines: 1, code, time: range },
    { width: Math.max(courseWidth, timeWidth), lines: 2, code, time: range },
    {
      width: Math.max(splitWidth, timeWidth),
      lines: 3,
      code: subject + "\n" + number,
      time: range,
    },
    {
      width: Math.max(splitWidth, measure(start), measure(end)),
      lines: 4,
      code: subject + "\n" + number,
      time: start + "\n" + end,
    },
    { width: inline(numberWidth), lines: 1, code: number, time: range },
    {
      width: Math.max(numberWidth, timeWidth),
      lines: 2,
      code: number,
      time: range,
    },
    {
      width: Math.max(splitWidth, measure(start)),
      lines: 3,
      code: subject + "\n" + number,
      time: start,
    },
    { width: courseWidth, lines: 1, code, time: "" },
    { width: splitWidth, lines: 2, code: subject + "\n" + number, time: "" },
    { width: numberWidth, lines: 1, code: number, time: "" },
  ];
  const sizes = options.map(({ lines, width }) =>
    Math.floor(
      Math.min(13, available / (width + status), (height + 1) / (1.32 * lines)),
    ),
  );
  const best = Math.max(...sizes);
  // Prefer the complete time range when it fits near the largest usable
  // size. Below the chart scale the agenda and accessible name stay available.
  const index = sizes.findIndex(
    (size) => size >= Math.max(7, Math.min(10, best)),
  );
  if (index < 0) return null;
  const fit = options[index];
  const size = sizes[index];
  const extra = [title, location]
    .filter((value) => value && measure(value) * size <= available)
    .slice(0, Math.max(0, Math.floor(height / (size * 1.32)) - fit.lines));
  return { ...fit, size, extra };
}

export function SimulationEventLabel({
  section,
  conflict,
  locale,
  ...caption
}: Caption & {
  section: CatalogSection;
  conflict: boolean;
  locale: Locale;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<ReturnType<typeof fitCaption>>(null);
  const seat = simulationAvailability(section) !== "open";
  const icons = Number(seat) + Number(conflict);
  const { code, start, end, title, location } = caption;
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () =>
      setFit(fitCaption(node, { code, start, end, title, location }, icons));
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [code, start, end, title, location, icons]);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="flex size-full flex-col items-center justify-center px-0.5 text-center leading-[1.25] whitespace-pre tabular-nums"
      style={{ fontSize: fit?.size ?? 7 }}
    >
      <span className="flex w-full items-center justify-center">
        {icons > 0 && (
          <span className="flex shrink-0 items-center gap-px pr-px [&_svg]:size-[1em] [&>span]:p-0 [&>span]:[font-size:inherit]">
            {conflict && (
              <span
                data-event-conflict
                className="inline-flex text-destructive"
              >
                <Iconify iconify="lucide:alert-triangle" size={12} />
              </span>
            )}
            {seat && (
              <SeatBadge section={section} locale={locale} variant="icon" />
            )}
          </span>
        )}
        {fit && (
          <span
            className={cn(
              "flex min-w-0 flex-1 items-center justify-center",
              fit.lines === 1 && fit.time ? "justify-between" : "flex-col",
            )}
          >
            <strong className="font-semibold">{fit.code}</strong>
            {fit.time && <span data-simulation-event-time>{fit.time}</span>}
          </span>
        )}
      </span>
      {fit?.extra.map((value, i) => (
        <span key={i}>{value}</span>
      ))}
    </span>
  );
}
