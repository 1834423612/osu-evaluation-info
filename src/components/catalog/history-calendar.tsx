import { Fragment, useId, type KeyboardEvent } from "react";
import { Iconify } from "@/components/ui/icons";
import { catalogTermPhase } from "@/lib/catalog/term-context";
import { cn } from "@/lib/utils";
import type { HistoryDetail } from "@/lib/history/offerings";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import { observationLabel, termKey } from "./history-sources";

const seasons = ["SP", "SU", "AU"] as const;
const tones = {
  grades:
    "border-solid border-[var(--dw-green)] bg-[var(--dw-green-soft)] text-[var(--dw-green)]",
  current:
    "border-2 border-[var(--dw-amber)] bg-[var(--dw-amber-soft)] text-[var(--dw-amber)]",
  next: "border-2 border-[var(--dw-blue)] bg-[var(--dw-blue-soft)] text-[var(--dw-blue)]",
  catalog:
    "border-dashed border-[var(--dw-blue)] bg-[var(--dw-bg)] text-[var(--dw-blue)]",
  observed: "border-transparent bg-[var(--dw-surface)] text-[var(--dw-muted)]",
  inactive:
    "border-dashed border-[var(--dw-line)] bg-[var(--dw-surface)] text-[var(--dw-muted)]",
};
type Kind = keyof typeof tones;
function termKind(row: HistoryDetail, asOf: Date): Kind {
  if (row.evidence === "cancelled" || row.evidence === "listed_zero")
    return "inactive";
  if (row.gradeSections && row.marks && Object.keys(row.marks).length)
    return "grades";
  // A course can disappear from the catalog years ago. Its newest recorded
  // semester alone does not identify the term in session or the one ahead.
  const phase = catalogTermPhase(row.term, asOf);
  if (row.catalogSections && (phase === "current" || phase === "next"))
    return phase;
  if (row.evidence === "catalog" && !row.evalSections) return "catalog";
  return "observed";
}
function SymbolMark({ kind, hollow }: { kind: Kind; hollow?: boolean }) {
  if (kind === "inactive") return <Iconify iconify="lucide:minus" size={14} />;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-2.5 rounded-full border-2 border-current",
        (kind === "current" || kind === "next") &&
          "ring-2 ring-current/40 ring-offset-1 ring-offset-[var(--dw-bg)]",
        !hollow && kind !== "catalog" && "bg-current",
      )}
    />
  );
}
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
  asOf = new Date(),
  active,
  year,
  season,
  locale,
  onSeason,
  onTerm,
  count,
}: {
  rows: HistoryDetail[];
  asOf?: Date;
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
  const visible = rows.filter((r) => pageOf(r) === page);
  const cells = new Map(
    visible.map((entry) => [
      termKey(entry.term),
      { entry, kind: termKind(entry, asOf) },
    ]),
  );
  const kinds = new Set([...cells.values()].map(({ kind }) => kind));
  const legends = {
    grades: t("Grade distribution", "成绩分布"),
    current: t("Current term", "本学期"),
    next: t("Next term", "下学期"),
    catalog: t("Catalog only", "仅目录"),
    observed: t("Other records", "其他记录"),
    inactive: t("Zero or cancelled", "零注册或取消"),
  };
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
              const cell = cells.get(key);
              if (!cell)
                return (
                  <span
                    key={key}
                    role="img"
                    data-history-gap=""
                    aria-label={key + " · " + t("No record", "无记录")}
                    className="grid place-items-center rounded-md text-muted-foreground"
                  >
                    <span className="size-1.5 rounded-full bg-[var(--dw-line)]" />
                  </span>
                );
              const { entry, kind } = cell;
              const checked = entry === active;
              const filtered = season !== "all" && s !== season;
              const label =
                localizedTermCode(entry.term, locale) +
                " · " +
                key +
                " · " +
                legends[kind] +
                (entry.evidence
                  ? " · " + observationLabel(entry.evidence, locale)
                  : "") +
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
                  data-calendar-kind={kind}
                  data-calendar-year={y}
                  data-calendar-season={s}
                  className={
                    "relative grid min-h-9 min-w-0 place-items-center rounded-md border transition-colors duration-150 hover:ring-1 hover:ring-[var(--dw-brand)] motion-safe:active:scale-95 " +
                    tones[kind] +
                    (checked
                      ? " ring-2 ring-[var(--dw-brand)] ring-offset-1 ring-offset-[var(--dw-bg)]"
                      : "") +
                    (filtered ? " opacity-60 hover:opacity-100" : "")
                  }
                  onClick={() => onTerm(entry)}
                >
                  {checked ? (
                    <span className="grid size-5 place-items-center rounded-full bg-[var(--dw-brand)] text-[var(--primary-foreground)]">
                      <Iconify
                        iconify="lucide:check"
                        strokeWidth={2.5}
                        size={14}
                      />
                    </span>
                  ) : (
                    <SymbolMark kind={kind} hollow={filtered} />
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
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-meta text-muted-foreground">
        {(Object.keys(legends) as Kind[])
          .filter((kind) => kinds.has(kind))
          .map((kind) => (
            <span key={kind} className="inline-flex items-center gap-1">
              <span
                className={
                  "grid size-5 place-items-center rounded-sm border " +
                  tones[kind]
                }
              >
                <SymbolMark kind={kind} />
              </span>
              {legends[kind]}
            </span>
          ))}
        {visible.length < pageSize * seasons.length && (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-[var(--dw-line)]"
            />
            {t("No record", "无记录")}
          </span>
        )}
        {visible.some((r) => r.inferred) && (
          <span>{t("* Inferred term", "* 推断学期")}</span>
        )}
      </div>
    </div>
  );
}
