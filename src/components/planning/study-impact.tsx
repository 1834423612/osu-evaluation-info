"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { text, type Locale, localizedCampus } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { semesterLabel } from "@/lib/planning/workspace";
import {
  comparisonRequest,
  courseChanges,
  workloadSummary,
} from "@/lib/planning/study-impact";
import {
  periodLabel,
  type Proposal,
  type StudyInput,
  type StudyPlan,
} from "@/lib/planning/reference-solver";
import { runStudyWorker } from "./study-worker-client";
import { challengeChange } from "@/lib/planning/study-preferences";

type Props = {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
  jump: (term: string) => void;
  active: boolean;
  onUncap: (next: StudyPlan, input: StudyInput) => void;
};
export function StudyImpact(props: Props) {
  const { input, preview, locale } = props;
  const cap = input.options.heavyLimit;
  const fixed = preview.terms.filter((term) => (term.fixedHeavy ?? 0) > cap);
  if (fixed.length)
    return (
      <section
        className="grid gap-1 rounded-lg bg-warning-soft p-3 text-control text-warning"
        role="status"
        data-study-fixed-overload=""
      >
        {fixed.map((row) => (
          <p key={row.term}>
            {semesterLabel(periodLabel(row.term), locale)} ·{" "}
            {text(
              locale,
              row.fixedHeavy +
                " existing challenging courses exceed your limit of " +
                cap +
                ". Review locked courses or change your limit.",
              "固定的吃力课有 " +
                row.fixedHeavy +
                " 门，已超过 " +
                cap +
                " 门上限。请核对固定课程或调整上限。",
            )}
          </p>
        ))}
      </section>
    );
  const key = JSON.stringify(
    preview.picks.map((p) => [p.code, p.term, p.campus]),
  );
  return (
    <div key={key} className="grid gap-2">
      {cap < 4 && <Comparison {...props} step />}
      <Comparison {...props} />
    </div>
  );
}
function Comparison({
  input,
  preview,
  locale,
  jump,
  active,
  onUncap,
  step = false,
}: Props & { step?: boolean }) {
  const id = useId();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const cap = input.options.heavyLimit;
  const request = useMemo(() => {
    const original = comparisonRequest(input);
    if (!original || !step) return original;
    return {
      ...original,
      input: { ...input, options: { ...input.options, heavyLimit: cap + 1 } },
    };
  }, [input, cap, step]);
  const [other, setOther] = useState<StudyPlan | null>(null);
  const [state, setState] = useState<"closed" | "pending" | "open" | "failed">(
    "closed",
  );
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const info = useMemo(
    () =>
      !other || other.blockedByExisting
        ? null
        : {
            a: workloadSummary(input, preview, preview),
            b: workloadSummary(input, preview, other),
            changes: courseChanges(preview, other),
          },
    [input, preview, other],
  );
  if (!request || preview.blockedByExisting || !preview.terms.length)
    return null;
  const hard = request.mode === "uncapped";
  const name = step
    ? t("Limit " + (cap + 1), "上限 " + (cap + 1) + " 门")
    : hard
      ? t("Without cap", "取消上限")
      : t("Typical pace", "常规安排");
  const title = step
    ? t(
        "Compare a limit of " + cap + " with " + (cap + 1),
        "试算吃力课上限从 " + cap + " 门改为 " + (cap + 1) + " 门",
      )
    : hard
      ? t("Compare without the cap", "不设门数上限会怎样？")
      : t("Compare a typical pace", "对比常规安排");
  const term = (code: string) => semesterLabel(periodLabel(code), locale);
  const when = (p?: Proposal, showCampus?: boolean) =>
    p
      ? term(p.term) +
        (p.campus && showCampus
          ? " · " + localizedCampus(p.campus.toLowerCase(), locale)
          : "")
      : "—";
  async function toggle() {
    if (active || !request) return;
    if (state === "pending" || state === "open") {
      controller.current?.abort();
      setState("closed");
      return;
    }
    if (other) {
      setState("open");
      return;
    }
    const c = new AbortController();
    controller.current = c;
    setState("pending");
    try {
      const result = await runStudyWorker(request.input, c.signal);
      if (c.signal.aborted) return;
      setOther(result);
      setState("open");
    } catch {
      if (!c.signal.aborted) setState("failed");
    }
  }
  const rows: [string, number, number][] = [];
  if (info && other) {
    rows.push(
      [
        t("Terms with 2+ challenges", "≥ 2 门吃力课的学期数"),
        info.a.stacked,
        info.b.stacked,
      ],
      [t("Most in a term", "单学期最多（门）"), info.a.peak, info.b.peak],
      [
        t("New suggestions", "新建议课程"),
        preview.picks.length,
        other.picks.length,
      ],
      [t("Outstanding gaps", "排课缺口"), info.a.unplaced, info.b.unplaced],
    );
    if (preview.budget && other.budget)
      rows.push([
        t("Projected credits", "预计学分"),
        preview.budget.projected,
        other.budget.projected,
      ]);
  }
  const open = state === "open";
  return (
    <section
      className="min-w-0 rounded-xl border border-border bg-card px-3 text-control wrap-anywhere @min-[600px]/ref:px-4"
      data-study-comparison={step ? undefined : ""}
      data-study-cap-step={step ? "" : undefined}
    >
      <button
        type="button"
        aria-controls={id}
        aria-expanded={open}
        onClick={toggle}
        disabled={active}
        className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-md py-2 text-left font-semibold text-[#155e55] hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
      >
        <Iconify
          iconify="lucide:git-compare-arrows"
          size={18}
          className="shrink-0"
        />
        <span className="grow">
          {state === "pending"
            ? t("Cancel comparison", "取消对比")
            : state === "failed"
              ? t("Retry comparison", "重新对比")
              : title}
        </span>
        <Iconify
          iconify={open ? "lucide:chevron-up" : "lucide:chevron-down"}
          size={16}
        />
      </button>
      <div role="status" className="text-meta">
        {state === "pending" ? (
          <span className="block pb-3">
            {t("Replanning on this device…", "正在本机重新安排…")}
          </span>
        ) : state === "failed" ? (
          <span className="block pb-3">
            {t(
              "Comparison failed. Your preview is unchanged.",
              "未能生成对比，已保留原预览。",
            )}
          </span>
        ) : open ? (
          <span className="sr-only">{t("Comparison ready", "已生成对比")}</span>
        ) : null}
      </div>
      <div hidden={!open} id={id}>
        {open &&
          other &&
          (other.blockedByExisting || !info ? (
            <p className="m-0 pb-3">
              {t(
                "Existing courses conflict with the alternative. Your preview is unchanged.",
                "另一方案与已排课程冲突，已保留原预览。",
              )}
            </p>
          ) : (
            <div className="grid min-w-0 gap-3 pb-3">
              <p className="m-0 max-w-prose text-meta leading-relaxed text-muted-foreground">
                {hard
                  ? t(
                      "Only the limit on challenging courses changes. We still try to spread them out.",
                      "仅放宽每学期吃力课的门数上限，仍会尽量错开。",
                    )
                  : t(
                      "Try the same degree and interests without adjusting for strengths or difficulties.",
                      "保留专业和选课兴趣，看看不按偏科情况调整时会怎样。",
                    )}{" "}
                {t(
                  "Both columns use your definition of challenging and include existing courses.",
                  "两栏都按你标出的吃力课统计，含已安排的课程。",
                )}
              </p>
              <table className="w-full table-fixed text-left text-meta tabular-nums @min-[600px]/ref:text-control">
                <caption className="sr-only">{title}</caption>
                <thead>
                  <tr className="border-b border-border">
                    <th
                      scope="col"
                      className="w-[42%] py-2 font-medium text-muted-foreground"
                    >
                      {t("Workload", "负担与进度")}
                    </th>
                    <th
                      scope="col"
                      className="rounded-t-md bg-[#e8f2f0] px-2 text-right font-semibold text-[#155e55]"
                    >
                      {t("Current", "当前")}
                    </th>
                    <th
                      scope="col"
                      className="rounded-t-md bg-[#f0ecfa] px-2 text-right font-semibold text-[#604883]"
                    >
                      {name}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([label, a, b]) => (
                    <tr key={label} className="border-b border-border/70">
                      <th scope="row" className="py-2 pr-2 font-normal">
                        {label}
                      </th>
                      {[a, b].map((value, index) => (
                        <td key={index} className="px-2 py-2 text-right">
                          {index && a !== b ? <strong>{value}</strong> : value}
                          <span
                            aria-hidden="true"
                            className="mt-1 block h-1.5 overflow-hidden rounded-sm bg-muted"
                          >
                            <span
                              className={
                                index
                                  ? "block h-full rounded-sm bg-[#8d7bab]"
                                  : "block h-full rounded-sm bg-[#398276]"
                              }
                              style={{
                                width:
                                  (Math.max(a, b)
                                    ? (value / Math.max(a, b)) * 100
                                    : 0) + "%",
                              }}
                            />
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="m-0 max-w-prose text-meta leading-relaxed text-muted-foreground">
                {t(
                  "Gaps exclude manual checks and field placements. This comparison does not change your plan.",
                  "缺口不含人工核对项和实习安排。对比不会修改课表。",
                )}{" "}
                {t(
                  "Term estimates count each course once. Subjects and titles are low-confidence clues. Actual weeks require section dates.",
                  "每门课每学期仅计一次。科目和标题只提供低置信提示，实际重叠周数需核对班次日期。",
                )}
              </p>
              {challengeChange(preview, other).map((row) => (
                <p
                  key={row.term}
                  className="m-0 text-meta leading-relaxed tabular-nums"
                  data-study-challenge-change=""
                >
                  <strong>{term(row.term)}</strong>
                  {" · "}
                  {t("Challenging courses", "吃力课")}{" "}
                  {info.a.terms.find((t) => t.term === row.term)?.count ??
                    row.before}{" "}
                  →{" "}
                  {info.b.terms.find((t) => t.term === row.term)?.count ??
                    row.after}
                  {!!row.removed.length && (
                    <>
                      {" "}
                      · {t("Moved out", "移出")} {row.removed.join(", ")}
                    </>
                  )}
                  {!!row.added.length && (
                    <>
                      {" "}
                      · {t("Moved in", "移入")} {row.added.join(", ")}
                    </>
                  )}
                  {row.lost.map((item) => (
                    <span key={item.code} className="block">
                      {item.code} ·{" "}
                      {t(
                        "Fewer candidate terms for later courses",
                        "后续课程的候选学期减少",
                      )}{" "}
                      {item.before} → {item.after} ·{" "}
                      {t("Check prerequisites", "需核对先修关系")}
                    </span>
                  ))}
                </p>
              ))}
              {!!(info.a.stacked || info.b.stacked) && (
                <div className="grid gap-2 @min-[580px]/ref:grid-cols-2">
                  {[info.a, info.b].map((summary, i) => (
                    <div
                      key={i}
                      className="min-w-0 rounded-lg bg-muted/60 p-3 text-meta"
                    >
                      <span className="font-medium">
                        {i ? name : t("Current", "当前")} ·{" "}
                        {t("2+ challenges", "同一学期的吃力课")}
                      </span>
                      {summary.stacked === 0 ? (
                        <p className="m-0">{t("None", "无")}</p>
                      ) : (
                        <ul className="m-0 list-none p-0">
                          {summary.terms
                            .filter((s) => s.count > 1)
                            .map((s) => (
                              <li
                                key={s.term}
                                className="py-1 [overflow-wrap:anywhere]"
                              >
                                {i ? (
                                  <span>{term(s.term)}</span>
                                ) : (
                                  <button
                                    type="button"
                                    className="min-h-11 cursor-pointer rounded-sm text-left font-medium text-[#155e55] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                                    onClick={() => jump(s.term)}
                                  >
                                    {term(s.term)}
                                  </button>
                                )}
                                {" · "}
                                {[
                                  ...s.names,
                                  ...(s.locked
                                    ? [
                                        t(
                                          s.locked + " existing",
                                          "已排 " + s.locked + " 门",
                                        ),
                                      ]
                                    : []),
                                ].join(", ")}
                              </li>
                            ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {info.changes.length ? (
                <details className="min-w-0 border-t border-border">
                  <summary className="min-h-11 cursor-pointer py-2 font-medium text-[#155e55] focus-visible:outline-2 focus-visible:outline-ring">
                    {t("Changed courses", "有变化的课程")} ·{" "}
                    {info.changes.length}
                  </summary>
                  <ol
                    tabIndex={0}
                    aria-label={t(
                      "Current to comparison",
                      "从当前预览到对比方案",
                    )}
                    className="m-0 max-h-72 list-none divide-y divide-border/70 overflow-y-auto p-0 text-meta tabular-nums focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {info.changes.map(({ code, before, after }) => {
                      const different = before?.campus !== after?.campus;
                      return (
                        <li
                          key={code}
                          className="flex flex-wrap justify-between gap-x-3 gap-y-0.5 py-2 pr-2"
                        >
                          <span className="font-medium">{code}</span>
                          <span>
                            {before
                              ? when(before, different)
                              : t("New", "新增")}{" "}
                            →{" "}
                            {after
                              ? when(after, different)
                              : t("Not suggested", "不再建议")}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </details>
              ) : (
                <p className="m-0 text-meta">
                  {t(
                    "Same courses and terms in both previews.",
                    "两种安排的课程和学期相同。",
                  )}
                </p>
              )}
              {hard && info.changes.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    disabled={active}
                    variant="outline"
                    className="h-auto min-h-11 bg-card whitespace-normal"
                    onClick={() => onUncap(other, request.input)}
                  >
                    {step
                      ? t(
                          "Use a limit of " + (cap + 1),
                          "采用 " + (cap + 1) + " 门上限并切换预览",
                        )
                      : t(
                          "Use preview without the cap",
                          "取消门数上限，切换预览",
                        )}
                  </Button>
                  <span className="text-meta">
                    {t("Review before saving.", "切换后请重新确认再保存。")}
                  </span>
                </div>
              )}
            </div>
          ))}
      </div>
    </section>
  );
}
