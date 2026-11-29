"use client";
import type { SimulationChoice } from "@/lib/planning/simulation";
import { sessionWeeks } from "@/lib/calendar/session-weeks";
import type { AcademicDay } from "@/lib/calendar/academic";
import type { Locale } from "@/lib/i18n";
export function SessionTimeline({
  choices,
  academic,
  selected,
  onSelect,
  locale,
}: {
  choices: SimulationChoice[];
  academic: AcademicDay[];
  selected: string;
  onSelect: (date: string) => void;
  locale: Locale;
}) {
  const { weeks, rows } = sessionWeeks(choices);
  if (!weeks.length) return null;
  const duration = weeks.length * 7 * 86400000,
    start = Date.parse(weeks[0]);
  const current = selected || weeks[0];
  const dateLabel = (date: string) =>
    new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
    }).format(new Date(date + "T12:00:00Z"));
  return (
    <section
      className="m-[10px_0] rounded-[9px] p-2.5 [border:1px_solid_var(--line)] [&_p]:m-[8px_0_0] [&_p]:text-meta [&_p]:text-muted-foreground"
      aria-label={
        locale === "zh" ? "学期周次与课程安排" : "Academic weeks and sessions"
      }
    >
      <div className="flex gap-[3px] overflow-x-auto pb-1.5 [&_b]:text-meta [&_button]:grid [&_button]:[flex:1_0_35px] [&_button]:cursor-pointer [&_button]:[justify-items:center] [&_button]:gap-[3px] [&_button]:rounded-[6px] [&_button]:p-[6px_2px] [&_button]:text-foreground [&_button]:[background:var(--subtle-surface)] [&_button]:[border:1px_solid_transparent] [&_button[aria-pressed='true']]:border-primary [&_button[aria-pressed='true']]:[background:color-mix(in_srgb,_var(--primary)_7%,_var(--surface))] [&_small]:text-meta [&_small]:whitespace-nowrap [&_small]:text-muted-foreground">
        {weeks.map((week, index) => (
          <button
            key={week}
            aria-pressed={current === week}
            onClick={() => onSelect(week)}
            title={`${week} · ${academic
              .filter(
                (day) =>
                  day.date <=
                    new Date(Date.parse(week) + 6 * 86400000)
                      .toISOString()
                      .slice(0, 10) && day.end >= week,
              )
              .map((day) => day.title)
              .join(" · ")}`}
          >
            <b>{index + 1}</b>
            <small>{dateLabel(week)}</small>
          </button>
        ))}
      </div>
      <div className="mt-1.5 grid gap-1">
        {rows.map((row, index) => (
          <div
            key={index}
            className="grid grid-cols-[115px_minmax(0,_1fr)] items-center gap-2 max-[600px]:grid-cols-[85px_minmax(0,_1fr)] [&_>_div]:relative [&_>_div]:h-4 [&_>_div]:overflow-hidden [&_>_div]:rounded-[4px] [&_>_div]:[background:var(--subtle-surface)] [&_>_span]:text-meta [&_b]:absolute [&_b]:top-0 [&_b]:bottom-0 [&_b]:box-border [&_b]:[background:#fff4] [&_b]:[border:1px_solid_var(--muted)] [&_i]:absolute [&_i]:top-1 [&_i]:h-2 [&_i]:[background:repeating-linear-gradient(_135deg,_#b8d7ec_0,_#b8d7ec_5px,_#d0e4f1_5px,_#d0e4f1_10px_)] [&_i]:[border-left:2px_solid_#648dad] [&_small]:block [&_small]:max-w-[115px] [&_small]:overflow-hidden [&_small]:text-meta [&_small]:text-ellipsis [&_small]:whitespace-nowrap [&_small]:text-muted-foreground max-[600px]:[&_small]:max-w-[85px]"
          >
            <span title={`${row.session} · ${row.start} — ${row.end}`}>
              {row.key}
              <small>{row.session}</small>
            </span>
            <div>
              <i
                style={{
                  left:
                    Math.max(
                      0,
                      ((Date.parse(row.start) - start) / duration) * 100,
                    ) + "%",
                  width:
                    Math.max(
                      0.5,
                      ((Date.parse(row.end) -
                        Date.parse(row.start) +
                        86400000) /
                        duration) *
                        100,
                    ) + "%",
                }}
              />
              <b
                style={{
                  left: ((Date.parse(current) - start) / duration) * 100 + "%",
                  width: ((7 * 86400000) / duration) * 100 + "%",
                }}
              />
            </div>
          </div>
        ))}
      </div>
      <p>
        {dateLabel(current)} —{" "}
        {dateLabel(
          new Date(Date.parse(current) + 6 * 86400000)
            .toISOString()
            .slice(0, 10),
        )}
      </p>
    </section>
  );
}
