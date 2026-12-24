"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { text, type Locale } from "@/lib/i18n";
import {
  periodLabel,
  type StudyInput,
  type StudyPlan,
  type CompletionImpact,
} from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";
import { PlanningEvidence } from "./planning-evidence";
import { runTimingWorker } from "./study-worker-client";

type Props = {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
  active: boolean;
};

export function StudyTiming(props: Props) {
  const { locale, preview } = props;
  if (!preview.search || preview.blockedByExisting) return null;
  const { evaluated, oversized, unfinished } = preview.search;
  return (
    <PlanningEvidence
      title={text(locale, "Course timing", "课程时机")}
      description={text(
        locale,
        "Check what changes if you skip a course in its suggested term.",
        "查看某门课在建议学期不选时，其余安排会怎样变化。",
      )}
      summary={text(
        locale,
        `${evaluated} routes checked`,
        `已查 ${evaluated} 条路线`,
      )}
    >
      {!!(oversized + unfinished) && (
        <p className="mb-3">
          {text(
            locale,
            `Skipped ${oversized} oversized routes and left ${unfinished} incomplete.`,
            `${oversized} 条路线规模超限，另有 ${unfinished} 条尚未算完。`,
          )}
        </p>
      )}
      <TimingRows {...props} />
    </PlanningEvidence>
  );
}

// This child unmounts with the sheet. Its worker and results cannot change
// the preview, the selected links or a confirmed row in the underlying plan.
function TimingRows({ input, preview, locale, active }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const term = (value: string) => semesterLabel(periodLabel(value), locale);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<CompletionImpact | null>(null);
  const picked = new Map(preview.picks.map((p) => [p.code, p.term]));
  const rows = [...(preview.timing ?? [])].sort(
    (x, y) =>
      Number(picked.has(y.code)) - Number(picked.has(x.code)) ||
      x.offerings - y.offerings ||
      y.unlocks.length - x.unlocks.length ||
      x.code.localeCompare(y.code, "en"),
  );
  async function compare(code: string, at: number) {
    controller.current?.abort();
    setError("");
    setResult(null);
    if (pending === code) {
      setPending("");
      return;
    }
    const c = new AbortController();
    controller.current = c;
    setPending(code);
    try {
      const next = await runTimingWorker(input, { code, at }, c.signal);
      if (!c.signal.aborted) setResult(next);
    } catch {
      if (!c.signal.aborted) setError(code);
    } finally {
      if (!c.signal.aborted) setPending("");
    }
  }
  return (
    <>
      <p className="text-muted-foreground">
        {t(
          "Term counts are upper bounds for this route. Workload, other courses and unpublished offerings can narrow them. Comparisons allow different routes and leave your plan unchanged.",
          "可选学期数是当前路线的上限。课业负担、其他课程和未发布的开课安排都可能缩小范围。对比会重算其他路线，并保留原计划。",
        )}
      </p>
      {!rows.length && (
        <p className="mt-3">
          {t(
            "No courses to compare in this preview.",
            "当前预览没有可对比的课程。",
          )}
        </p>
      )}
      <ul className="mt-2 divide-y divide-border">
        {rows.map((row) => {
          const { code } = row;
          const when = picked.get(code);
          const at = preview.terms.findIndex((r) => r.term === when);
          const check = result?.code === code ? result : null;
          return (
            <li key={code} className="grid min-w-0 gap-1 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <strong className="font-semibold">{code}</strong>
                {when && <span>{term(when)}</span>}
              </div>
              <p className="text-meta text-muted-foreground tabular-nums">
                {row.strictCycle
                  ? t(
                      "A strict prerequisite cycle blocks this route.",
                      "当前路线存在互相要求提前修读的先修课。",
                    )
                  : row.latest
                    ? t(
                        `Up to ${row.offerings} terms through ${term(row.latest)}. ${row.slack} terms between first and last.`,
                        `最晚到${term(row.latest)}，最多可选 ${row.offerings} 个学期，首尾相隔 ${row.slack} 个学期。`,
                      )
                    : t(
                        "No term supports this entire route in the current window.",
                        "当前范围内未找到能支持整条路线的学期。",
                      )}
              </p>
              {!!row.sameTerm.length && (
                <p>
                  {t("Take together with ", "须同学期修读 ")}
                  {row.sameTerm.filter((c) => c !== code).join(", ")}
                </p>
              )}
              {!!row.unlocks.length && (
                <p>
                  {t("Required for ", "后续课程依赖此课 ")}
                  {row.unlocks.join(", ")}
                </p>
              )}
              {at >= 0 && (
                <Button
                  variant="outline"
                  type="button"
                  data-study-defer=""
                  disabled={active}
                  className="mt-1 h-auto min-h-11 justify-self-start whitespace-normal"
                  onClick={() => void compare(code, at)}
                >
                  {pending === code
                    ? t("Cancel comparison", "取消对比")
                    : t(`Skip ${code} this term`, `本学期不选 ${code}`)}
                </Button>
              )}
              <div role="status" className="text-meta">
                {error === code &&
                  t("Couldn’t compare. Try again.", "未能完成对比，请重试。")}
                {pending === code &&
                  t(
                    "Checking alternatives on this device…",
                    "正在本机检查替代路线…",
                  )}
                {check && (
                  <div
                    data-study-timing-result=""
                    className="mt-2 space-y-1 border-l-2 border-primary pl-2"
                  >
                    {check.current.term && check.later.term ? (
                      <>
                        <p>
                          {t("Current route completion", "原条件下排完课程")} ·{" "}
                          {term(check.current.term)}
                        </p>
                        <p>
                          {t("Without this choice", "去掉本次选择后")} ·{" "}
                          {term(check.later.term)}
                        </p>
                        <p>
                          {check.delay === null
                            ? t(
                                "These are estimates. The earliest finish is uncertain.",
                                "仅为估计，尚不能确认最早完成时间。",
                              )
                            : check.delay === 0
                              ? t(
                                  "The earliest completion term stays the same.",
                                  "最早排完课程的学期不变。",
                                )
                              : t(
                                  `This set of courses takes at least ${check.delay} more terms.`,
                                  `这组课程至少晚 ${check.delay} 个学期排完。`,
                                )}
                        </p>
                        {!!check.changed.length && (
                          <p>
                            {t("Changed courses", "变动课程")} ·{" "}
                            {check.changed.join(", ")}
                          </p>
                        )}
                      </>
                    ) : (
                      t(
                        "No complete comparison found in this window. Try a longer range.",
                        "在当前时间范围内未找到两份完整方案，请尝试扩大范围。",
                      )
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
