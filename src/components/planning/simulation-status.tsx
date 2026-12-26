import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import type { CatalogSection } from "@/lib/catalog/types";
import { text, type Locale } from "@/lib/i18n";
import type {
  SimulationChoice,
  SimulationConflict,
} from "@/lib/planning/simulation";
import {
  simulationAvailability,
  simulationAvailabilityLabel,
  simulationAvailabilityName,
} from "@/lib/planning/simulation-availability";
import { cn } from "@/lib/utils";

export function ScheduleNavigation({
  navigation,
  index,
  count,
  saved = false,
  locale,
  select,
}: {
  navigation: RefObject<HTMLElement | null>;
  index: number;
  count: number;
  saved?: boolean;
  locale: Locale;
  select: (index: number) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  function change(next: number) {
    navigation.current?.focus({ preventScroll: true });
    select(next);
  }
  return (
    <nav
      ref={navigation}
      tabIndex={0}
      aria-label={
        saved
          ? t("Saved schedule alternatives", "已保存课表切换")
          : t("Timetable alternatives", "可选时间表")
      }
      className="mb-2 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-md focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
    >
      <strong
        aria-live="polite"
        className="mr-auto text-card-title font-semibold tabular-nums"
      >
        {saved ? t("Saved schedule", "已保存课表") : t("Schedule", "方案")}{" "}
        {index + 1} / {Math.max(1, count)}
      </strong>
      {count > 1 && (
        <>
          <span className="text-meta text-muted-foreground max-[600px]:hidden">
            {saved
              ? t("Same time scale for every group", "所有课表采用相同时间标尺")
              : t("Use ← → to compare", "按 ← → 切换方案")}
          </span>
        </>
      )}
      <Button
        variant="outline"
        size="sm"
        type="button"
        className="size-9 p-0"
        aria-label={
          saved
            ? t("Previous saved schedule", "上一组已保存课表")
            : t("Previous timetable", "上一种时间表")
        }
        disabled={index === 0}
        onClick={() => change(index - 1)}
      >
        <Iconify iconify="lucide:chevron-left" size={17} />
      </Button>
      <Button
        variant="outline"
        size="sm"
        type="button"
        className="size-9 p-0"
        aria-label={
          saved
            ? t("Next saved schedule", "下一组已保存课表")
            : t("Next timetable", "下一种时间表")
        }
        disabled={index + 1 >= count}
        onClick={() => change(index + 1)}
      >
        <Iconify iconify="lucide:chevron-right" size={17} />
      </Button>
    </nav>
  );
}

export function simulationTime(minute: number) {
  return [Math.floor(minute / 60), minute % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export function conflictLabel(conflict: SimulationConflict, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const day = t(
    "Mon Tue Wed Thu Fri Sat Sun",
    "周一 周二 周三 周四 周五 周六 周日",
  ).split(" ")[conflict.day];
  const range =
    simulationTime(conflict.start) + "–" + simulationTime(conflict.end);
  const duration = conflict.end - conflict.start;
  const reason =
    conflict.reason === "blocked"
      ? t("Blocked time", "避开时段")
      : conflict.reason === "buffer"
        ? t(
            duration + " min gap · " + conflict.requiredMinutes + " min needed",
            "间隔 " +
              duration +
              " 分钟，需 " +
              conflict.requiredMinutes +
              " 分钟",
          )
        : t("Overlap", "时间重叠");
  return (
    (conflict.date ? conflict.date + " " : "") +
    day +
    " " +
    (duration ? range : simulationTime(conflict.start)) +
    " · " +
    reason
  );
}

export type ReviewSection = (course: string, classNumber: string) => void;

export function ConflictLine({
  conflict,
  locale,
  review,
}: {
  conflict: SimulationConflict;
  locale: Locale;
  review?: ReviewSection;
}) {
  return (
    <div
      data-conflict-kind={conflict.reason}
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-meta leading-snug text-destructive"
    >
      <strong className="inline-flex items-center gap-1.5 font-semibold tabular-nums">
        <Iconify
          iconify="lucide:alert-triangle"
          size={15}
          className="shrink-0"
        />
        {conflictLabel(conflict, locale)}
      </strong>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {conflict.meetings.map((meeting, i) => {
          const name = meeting.key + " · " + meeting.section;
          return (
            <span key={i} className="flex min-w-0 items-center gap-2">
              {i > 0 && <Iconify iconify="lucide:arrow-left-right" size={14} />}
              {review ? (
                <button
                  type="button"
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md px-1 text-left font-medium underline decoration-current/50 underline-offset-4 hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-primary"
                  onClick={() => review(meeting.key, meeting.classNumber)}
                  aria-label={text(locale, "Review ", "调整班次 ") + name}
                >
                  {name}
                  {conflict.reason === "blocked" && (
                    <Iconify iconify="lucide:chevron-right" size={13} />
                  )}
                </button>
              ) : (
                name
              )}
            </span>
          );
        })}
      </span>
    </div>
  );
}

const seatStyles = {
  open: { icon: "lucide:circle-check", tone: "bg-success-soft text-success" },
  full: { icon: "lucide:lock-keyhole", tone: "bg-[#ffedce] text-[#81440a]" },
  waitlist: { icon: "lucide:users", tone: "bg-[#eeeafa] text-[#59388d]" },
  unknown: { icon: "lucide:circle-help", tone: "bg-[#e9eff5] text-[#425670]" },
};
type Seat = keyof typeof seatStyles;
function SeatIcon({ state }: { state: Seat }) {
  return (
    <Iconify iconify={seatStyles[state].icon} size={14} className="shrink-0" />
  );
}

export function SeatBadge({
  section,
  locale,
  variant = "short",
}: {
  section: CatalogSection;
  locale: Locale;
  variant?: "icon" | "short" | "count" | "detail";
}) {
  const state = simulationAvailability(section);
  const label = simulationAvailabilityLabel(section, locale);
  const remaining =
    state === "open" ? section.availability?.availableSeats : null;
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md text-meta leading-snug font-medium tabular-nums",
        seatStyles[state].tone,
        variant === "icon"
          ? "shrink-0 rounded-sm p-px"
          : variant === "detail"
            ? "w-fit px-2 py-1.5"
            : "px-1.5 py-0.5",
      )}
      data-availability={state}
      title={label}
      aria-hidden={variant === "icon" || undefined}
    >
      <SeatIcon state={state} />
      {variant === "icon"
        ? null
        : variant === "detail"
          ? label
          : variant === "count" && remaining != null
            ? text(locale, remaining + " open", "余 " + remaining + " 位")
            : simulationAvailabilityName(section, locale)}
    </span>
  );
}

export function ScheduleSummary({
  choices,
  conflicts,
  locked,
  blockedSeats,
  timeOnly,
  linked,
  diagnostic,
  incomplete,
  locale,
  review,
}: {
  choices: SimulationChoice[];
  conflicts: SimulationConflict[];
  locked: Record<string, string[]>;
  blockedSeats: string[];
  timeOnly: boolean;
  linked: string[];
  diagnostic: boolean;
  incomplete: boolean;
  locale: Locale;
  review: ReviewSection;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const seats = choices.flatMap(({ key, sections }) =>
    sections.map((section) =>
      locked[key]?.includes(section.classNumber)
        ? "registered"
        : simulationAvailability(section),
    ),
  );
  const issues = [
    ["full", t("full", "已满")],
    ["waitlist", t("waitlist", "候补")],
    ["unknown", t("unverified", "余位未知")],
  ] as const;
  const blocked = conflicts.length > 0;
  return (
    <section
      aria-label={t("Schedule checks", "排课检查")}
      className="mb-1 shrink-0 space-y-1.5"
    >
      <div
        className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-meta"
        role="status"
      >
        <strong
          className={cn(
            "mr-auto inline-flex min-h-6 items-center gap-1.5 font-semibold max-[600px]:basis-full",
            blocked
              ? "text-destructive"
              : incomplete
                ? "text-warning"
                : "text-success",
          )}
        >
          <Iconify
            iconify={
              blocked
                ? "lucide:alert-triangle"
                : incomplete
                  ? "lucide:circle-help"
                  : "lucide:circle-check"
            }
            size={16}
          />
          {blocked
            ? t(
                conflicts.length === 1
                  ? "1 time conflict"
                  : conflicts.length + " time conflicts",
                conflicts.length + " 处时间冲突",
              )
            : diagnostic
              ? t("Preview only", "仅供排查")
              : incomplete
                ? t("Times need checking", "上课时间待核对")
                : t("No time conflicts", "上课时间无冲突")}
        </strong>
        {timeOnly && (
          <span className="font-medium text-muted-foreground">
            {t("Times only", "只看时间")}
          </span>
        )}
        {seats.includes("registered") && (
          <span className="inline-flex items-center gap-1 font-medium text-sky-800">
            <Iconify iconify="lucide:lock-keyhole" size={14} />
            {t("Registered", "已注册")}{" "}
            {seats.filter((state) => state === "registered").length}
          </span>
        )}
        {!!linked.length && (
          <span
            className="inline-flex items-center gap-1 text-muted-foreground"
            title={linked.join(" · ")}
          >
            <Iconify iconify="lucide:link" size={14} />
            {t("Check linked sections", "待核对联报")} {linked.length}
          </span>
        )}
        {!diagnostic &&
          !!seats.length &&
          seats.every((state) => state === "open") && (
            <span className="inline-flex items-center gap-1 text-success">
              <SeatIcon state="open" />
              {t("All sections open", "全部班次可选")}
            </span>
          )}
        {issues.map(([state, label]) => {
          const count = seats.filter((value) => value === state).length;
          if (!count) return null;
          return (
            <span
              key={state}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-medium tabular-nums",
                seatStyles[state].tone,
              )}
            >
              <SeatIcon state={state} />
              {locale === "zh" ? label + " " + count : count + " " + label}
            </span>
          );
        })}
      </div>
      {blockedSeats.length > 0 && (
        <div className="flex max-h-20 flex-wrap items-center gap-x-2 overflow-auto rounded-md bg-muted px-2 py-1 text-meta">
          <span>{t("Check seats", "核对余位")}</span>
          {choices
            .filter((c) => blockedSeats.includes(c.key))
            .map(({ key, sections }) => {
              const section =
                sections.find(
                  (s) =>
                    !locked[key]?.includes(s.classNumber) &&
                    simulationAvailability(s) !== "open",
                ) ?? sections[0];
              return (
                <button
                  key={key}
                  type="button"
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 font-medium underline underline-offset-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                  onClick={() => review(key, section.classNumber)}
                >
                  {key} <Iconify iconify="lucide:chevron-right" size={13} />
                </button>
              );
            })}
        </div>
      )}
      {blocked && (
        <div className="max-h-24 [scrollbar-width:thin] divide-y divide-destructive/15 overflow-auto overscroll-contain rounded-lg border border-destructive/25 bg-[#fff2ef] px-2.5 py-1 max-[600px]:max-h-44">
          {conflicts.map((conflict, i) => (
            <ConflictLine
              key={i}
              conflict={conflict}
              locale={locale}
              review={review}
            />
          ))}
        </div>
      )}
    </section>
  );
}
