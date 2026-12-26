import { Fragment, useId, type KeyboardEvent } from "react";
import { Iconify } from "@/components/ui/icons";
import type { HistoryDetail } from "@/lib/history/offerings";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import { termKey } from "./history-sources";

const seasons = ["SP", "SU", "AU"] as const;
const tones = [
  "bg-[var(--dw-green-soft)] text-[var(--dw-green)]",
  "bg-[var(--dw-amber-soft)] text-[var(--dw-amber)]",
  "bg-[var(--dw-blue-soft)] text-[var(--dw-blue)]",
];
const yearOf = (row: HistoryDetail) => Number(termKey(row.term).slice(2));
const pageSize = 5;

// Follow the row or column, skipping missing observations without inventing
// a selectable value for a year that is absent from this source.
function move(event: KeyboardEvent<HTMLDivElement>) {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.dataset.historyCell) return;
  const direction = event.key;
  const vertical = direction === "ArrowDown" || direction === "ArrowUp";
  if (
    !vertical &&
    direction !== "ArrowLeft" &&
    direction !== "ArrowRight" &&
    direction !== "Home" &&
    direction !== "End"
  )
    return;
  const axis = vertical ? "data-calendar-year" : "data-calendar-season";
  const buttons = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
      "[data-history-cell]",
    ),
  ].filter((btn) => btn.getAttribute(axis) === target.getAttribute(axis));
  const selected = buttons.findIndex((b) => b === target);
  const index =
    direction === "Home"
      ? 0
      : direction === "End"
        ? buttons.length - 1
        : selected +
          (direction === "ArrowUp" || direction === "ArrowLeft" ? -1 : 1);
  event.preventDefault();
  buttons[index]?.focus();
}

export function HistoryCalendar({
  rows,
  active,
  year,
  season,
  locale,
  onSeason,
  onTerm,
  count,
}: {
  rows: HistoryDetail[];
  active?: HistoryDetail;
  year: string;
  season: string;
  locale: Locale;
  onSeason: (value: string) => void;
  onTerm: (value: HistoryDetail, resetYear?: boolean) => void;
  count: number;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const help = useId();
  const end = yearOf(rows[0]);
  const pageOf = (row: HistoryDetail) =>
    Math.floor((end - yearOf(row)) / pageSize);
  const page = pageOf(
    active ?? rows.find((row) => yearOf(row) === Number(year)) ?? rows[0],
  );
  const start = end - page * pageSize - pageSize + 1;
  const years = Array.from({ length: pageSize }, (_, i) => start + i);
  const newer = rows.findLast((r) => pageOf(r) < page);
  const older = rows.find((r) => pageOf(r) > page);
  const first = rows.find((r) => pageOf(r) === page);
  const names = [t("Spring", "春季"), t("Summer", "夏季"), t("Autumn", "秋季")];
  function nav(way: "older" | "newer", to?: HistoryDetail) {
    const back = way === "older";
    return (
      <button
        type="button"
        aria-label={
          back ? t("Earlier years", "更早年份") : t("Later years", "更近年份")
        }
        disabled={!to}
        className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-[var(--dw-soft)] enabled:hover:text-foreground disabled:opacity-35"
        onClick={() => {
          if (!to) return;
          const group = rows.filter((r) => pageOf(r) === pageOf(to));
          onTerm(
            group.find((r) => termKey(r.term).startsWith(season)) ?? group[0],
            true,
          );
        }}
      >
        <Iconify
          iconify={back ? "lucide:chevron-left" : "lucide:chevron-right"}
          size={17}
        />
      </button>
    );
  }
  return (
    <div
      data-history-map=""
      className="min-w-0 rounded-lg border border-[var(--dw-line)] bg-[var(--dw-bg)] px-2 pb-2 @min-[30rem]/details:px-3"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 py-1">
        <span
          data-history-count-terms=""
          role="status"
          className="inline-flex items-center gap-1.5 text-meta font-semibold tabular-nums"
        >
          <Iconify
            iconify="lucide:calendar-days"
            className="text-muted-foreground"
            size={15}
          />
          {t(
            count + " " + (count === 1 ? "term" : "terms") + " total",
            "共 " + count + " 个学期",
          )}
        </span>
        <div className="flex shrink-0 items-center gap-0.5 text-meta font-medium tabular-nums">
          {nav("older", older)}
          <span data-calendar-range="">
            {start}–{start + pageSize - 1}
          </span>
          {nav("newer", newer)}
        </div>
      </div>
      <p id={help} className="sr-only">
        {t(
          "Select a season to filter. Use the arrow keys to move between recorded terms, then press Enter to select.",
          "选择季节可筛选。方向键可在有记录的学期之间移动，按回车查看。",
        )}
      </p>
      <div
        role="toolbar"
        aria-label={t("Records by season and year", "按季节和年份查看记录")}
        aria-describedby={help}
        onKeyDown={move}
        className="grid min-w-0 grid-cols-[2.75rem_repeat(5,minmax(0,1fr))] items-stretch gap-1 @min-[32rem]/details:grid-cols-[5.75rem_repeat(5,minmax(0,1fr))] @min-[32rem]/details:gap-x-1.5"
      >
        <button
          type="button"
          className="min-h-8 rounded-md text-meta! font-medium! text-muted-foreground hover:bg-[var(--dw-surface)] aria-pressed:bg-[var(--dw-brand-soft)] aria-pressed:text-primary"
          data-season="all"
          aria-pressed={season === "all"}
          onClick={() => onSeason("all")}
        >
          {t("All", "全部")}
        </button>
        {years.map((y) => (
          <span
            key={y}
            className="grid min-w-0 place-items-center text-meta font-medium text-muted-foreground tabular-nums"
          >
            {y}
          </span>
        ))}
        {seasons.map((s, index) => (
          <Fragment key={s}>
            <button
              type="button"
              data-season={s}
              aria-pressed={s === season}
              aria-label={s + " · " + names[index]}
              onClick={() => onSeason(s === season ? "all" : s)}
              className="flex min-h-9 items-center justify-center gap-1.5 rounded-md text-meta! font-semibold! transition-colors hover:bg-[var(--dw-surface)] aria-pressed:bg-[var(--dw-brand-soft)] aria-pressed:text-primary"
            >
              {s}
              <span className="hidden font-normal @min-[32rem]/details:inline">
                {names[index]}
              </span>
            </button>
            {years.map((y) => {
              const key = s + y;
              const entry = rows.find((r) => termKey(r.term) === key);
              if (!entry)
                return (
                  <span
                    key={key}
                    role="img"
                    data-history-gap=""
                    aria-label={key + " · " + t("No record", "无记录")}
                    className="grid place-items-center rounded-md bg-[var(--dw-surface)] text-muted-foreground"
                  >
                    –
                  </span>
                );
              const checked = entry === active;
              const filtered = season !== "all" && s !== season;
              const label =
                localizedTermCode(entry.term, locale) +
                " · " +
                key +
                (entry.inferred ? t(" · Inferred term", " · 推断学期") : "");
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-pressed={checked}
                  tabIndex={entry === (active ?? first) ? 0 : -1}
                  data-history-cell={entry.term}
                  data-calendar-year={y}
                  data-calendar-season={s}
                  className={
                    "relative grid min-h-9 min-w-0 place-items-center rounded-md transition-colors duration-150 hover:ring-1 hover:ring-[var(--dw-brand)] motion-safe:active:scale-95 " +
                    (checked
                      ? "bg-[var(--dw-brand)] text-[var(--primary-foreground)]"
                      : filtered
                        ? "bg-[var(--dw-surface)] text-muted-foreground"
                        : tones[index])
                  }
                  onClick={() => onTerm(entry)}
                >
                  {checked ? (
                    <Iconify
                      iconify="lucide:check"
                      strokeWidth={2.5}
                      size={18}
                    />
                  ) : (
                    <span
                      className={
                        "size-2.5 rounded-full border-2 border-current " +
                        (filtered ? "" : "bg-current")
                      }
                    />
                  )}
                  {entry.inferred && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-1 text-meta"
                    >
                      *
                    </span>
                  )}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-current" />
          {t("Recorded", "有记录")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true">–</span>
          {t("No record", "无记录")}
        </span>
        {rows.some((r) => pageOf(r) === page && r.inferred) && (
          <span>{t("* Inferred term", "* 推断学期")}</span>
        )}
      </div>
    </div>
  );
}
