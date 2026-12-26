import { Iconify } from "@/components/ui/icons";
import { CategoryStrip } from "@/components/ui/category-strip";
import { RadioGroup } from "radix-ui";
import { simulationTime } from "./simulation-status";
import { text, type Locale } from "@/lib/i18n";
import type { simulateSchedule } from "@/lib/planning/simulation";
import { simulationAvailability } from "@/lib/planning/simulation-availability";
import type { RunSettings } from "@/lib/planning/simulation-protocol";

type Alternative = ReturnType<typeof simulateSchedule>["alternatives"][number];
type Locks = Record<string, string[]>;

function queues(option: Alternative, locked: Locks) {
  return option.choices.flatMap(({ key, sections }) =>
    sections.flatMap((s) => {
      if (
        locked[key]?.includes(s.classNumber) ||
        simulationAvailability(s) !== "waitlist"
      )
        return [];
      const total = s.availability?.waitlistTotal,
        capacity = s.availability?.waitlistCapacity;
      return total != null && capacity != null && total < capacity
        ? [{ key, section: s.section, number: s.classNumber, total, capacity }]
        : [];
    }),
  );
}

/** The arrows still reach every retained combination. The strip jumps directly
 * to distinct time tradeoffs, including results beyond the first few numbers. */
export function SimulationComparison({
  alternatives,
  index,
  select,
  locale,
  policy,
  locked,
  partial,
}: {
  alternatives: Alternative[];
  index: number;
  select: (value: number) => void;
  locale: Locale;
  policy: RunSettings["seatPolicy"];
  locked: Locks;
  partial: boolean;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const active = alternatives[index];
  if (!active) return null;
  const queuesFor = (a: Alternative) =>
    policy === "any" ? [] : queues(a, locked);
  const waiting = queuesFor(active);
  const goals = {
    campus: t("Fewer visits", "少到校"),
    gaps: t("Shorter gaps", "少空档"),
    late: t("Later starts", "晚点上课"),
    early: t("Earlier finish", "早点下课"),
  };
  const indices = new Set([0]);
  alternatives.forEach(({ highlight }, i) => {
    if (highlight) indices.add(i);
  });
  for (let i = 1; i < alternatives.length && indices.size < 3; i++)
    indices.add(i);
  indices.add(index);
  function subtitle(option: Alternative) {
    const pending = queuesFor(option);
    if (pending.length) {
      const longest = Math.max(...pending.map((r) => r.total));
      return pending.length === 1
        ? t(longest + " waiting", "候补 " + longest + " 人")
        : t("Longest queue " + longest, "最长队列 " + longest + " 人");
    }
    const { metrics } = option;
    if (option.highlight === "campus")
      return t(
        metrics.campusDays + " campus days",
        "到校 " + metrics.campusDays + " 天",
      );
    if (!metrics.daily.length) return t("No fixed times", "无固定时段");
    if (option.highlight === "early")
      return t("Ends by ", "最晚下课 ") + simulationTime(option.last);
    if (option.highlight === "late")
      return t("Starts from ", "最早上课 ") + simulationTime(option.first);
    if (option.highlight === "gaps")
      return t(metrics.gaps + " min in gaps", "空档共 " + metrics.gaps + " 分");
    const reference =
      option === alternatives[0] ? alternatives[1] : alternatives[0];
    for (const [i, choice] of option.choices.entries()) {
      const changed = choice.sections.find(
        (s) =>
          !reference.choices[i].sections.some(
            (r) => r.classNumber === s.classNumber,
          ),
      );
      if (changed) return choice.key + " · " + changed.section;
    }
    return t(
      metrics.peakDays + " days at peak",
      "最多每周 " + metrics.peakDays + " 天到校",
    );
  }
  return (
    <>
      {alternatives.length > 1 && (
        <CategoryStrip>
          <RadioGroup.Root
            orientation="horizontal"
            value={String(index)}
            onValueChange={(value) => {
              if (value) select(Number(value));
            }}
            aria-label={t("Compare schedules", "方案对比")}
            className="mb-1 shrink-0 rounded-lg bg-muted tabular-nums"
          >
            {[...indices]
              .sort((a, b) => a - b)
              .map((i) => {
                const option = alternatives[i];
                const name = option.highlight
                  ? goals[option.highlight]
                  : i === 0 && policy === "smart" && !partial
                    ? t("Best fit", "优先方案")
                    : t("Option " + (i + 1), "方案 " + (i + 1));
                return (
                  <RadioGroup.Item
                    key={i}
                    value={String(i)}
                    className="group/pick grid cursor-pointer justify-items-center gap-0! rounded-md py-1 text-meta leading-tight text-muted-foreground hover:bg-card/70 focus-visible:outline-2 focus-visible:outline-primary data-[state=checked]:bg-card data-[state=checked]:text-foreground data-[state=checked]:shadow-sm"
                  >
                    <span className="flex items-center gap-1 font-semibold">
                      <Iconify
                        iconify={
                          i === index
                            ? "lucide:circle-check"
                            : "lucide:calendar-days"
                        }
                        size={14}
                        className="group-data-[state=checked]/pick:text-success"
                      />
                      {name}
                    </span>
                    <span className="max-w-40 truncate font-normal">
                      {subtitle(option)}
                    </span>
                  </RadioGroup.Item>
                );
              })}
          </RadioGroup.Root>
        </CategoryStrip>
      )}
      {!!waiting.length && (
        <details
          key={index}
          className="group/queue mb-1 max-h-40 shrink-0 [scrollbar-width:thin] overflow-y-auto overscroll-contain rounded-lg bg-[#eeeafa] text-meta leading-snug text-[#50317e]"
        >
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
            <Iconify iconify="lucide:users" size={15} className="shrink-0" />
            <span className="min-w-0 flex-1 wrap-anywhere">
              <strong>
                {waiting.length === 1
                  ? waiting[0].key +
                    " · " +
                    t(
                      waiting[0].total + " waiting",
                      "候补 " + waiting[0].total + " 人",
                    )
                  : t(
                      waiting.length + " waitlists",
                      waiting.length + " 个班次需候补",
                    )}
              </strong>
              {" · "}
              {t("No seat guaranteed", "不保证入选")}
            </span>
            <Iconify
              iconify="lucide:chevron-down"
              size={14}
              className="shrink-0 group-open/queue:rotate-180"
            />
          </summary>
          <div className="grid gap-1.5 px-2 pb-2">
            {waiting.map((q) => (
              <div
                key={q.key + ":" + q.number}
                className="flex flex-wrap items-center justify-between gap-x-2 border-t border-current/15 pt-1.5 tabular-nums"
              >
                <strong>
                  {q.key} · {q.section}
                </strong>
                <span>
                  {t(
                    q.total +
                      " waiting · " +
                      (q.capacity - q.total) +
                      " waitlist spots left",
                    "已有 " +
                      q.total +
                      " 人候补 · 还可排 " +
                      (q.capacity - q.total) +
                      " 人",
                  )}
                </span>
              </div>
            ))}
            <p>
              {t(
                "A saved schedule does not join a waitlist. Enrollment can be blocked by another section of the same course, overlapping times or exceeding 18 credits.",
                "保存课表不会加入候补。已注册同课其他班次、上课时间冲突或加入后超过 18 学分，都会影响入选。",
              )}
            </p>
            <a
              href="https://registrar.osu.edu/student-hub/course-enrollment-information/waitlist/"
              rel="noopener noreferrer"
              target="_blank"
              className="inline-flex w-fit items-center gap-1 font-medium underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
            >
              {t("OSU waitlist rules", "OSU 候补规则")}
              <Iconify iconify="lucide:external-link" size={13} />
            </a>
          </div>
        </details>
      )}
    </>
  );
}
