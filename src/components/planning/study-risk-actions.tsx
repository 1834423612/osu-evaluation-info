"use client";
import { useEffect, useId, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { Campus } from "@/lib/planning/reference-model";
import type { StudyEvent } from "@/lib/planning/study-counterfactual";
import type { StudyRisk } from "@/lib/planning/study-risk";
import { useRiskActivity, type RiskTools } from "./use-study-risk";

export function riskOutcome(row: StudyRisk, locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const when = row.lastTerm ? localizedTermCode(row.lastTerm, locale) : null;
  switch (row.outcome) {
    case "witness_on_time":
      return t("Found a schedule within your target", "找到目标期内的排法");
    case "witness_later":
      return when
        ? t("Found a schedule through " + when, "找到排到 " + when + " 的方案")
        : t("Found a later schedule", "找到较晚的排法");
    case "proved_no_in_horizon":
      return t(
        "No complete schedule in the tested range",
        "试算范围内无法排完",
      );
    case "not_applicable":
      return t("Check the scenario conditions", "请核对试算条件");
    case "incomplete":
      return t("Still unverified", "尚未验证完整排法");
  }
}

export function RiskOutcome({
  row,
  locale,
}: {
  row: StudyRisk;
  locale: Locale;
}) {
  const confirmed = row.outcome === "witness_on_time";
  const blocked = row.outcome === "proved_no_in_horizon";
  return (
    <span
      className={
        "inline-flex min-w-0 items-start gap-1.5 text-meta font-medium " +
        (confirmed
          ? "text-success"
          : blocked
            ? "text-destructive"
            : "text-warning")
      }
    >
      <Iconify
        iconify={
          confirmed
            ? "lucide:circle-check"
            : blocked
              ? "lucide:circle-minus"
              : row.outcome === "witness_later"
                ? "lucide:calendar-clock"
                : "lucide:circle-help"
        }
        size={16}
        className="mt-px shrink-0"
      />
      {riskOutcome(row, locale)}
    </span>
  );
}

export function eventLabel(event: StudyEvent["kind"], locale: Locale) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  return {
    missed: t("If missed", "若错过"),
    excludeTerm: t("Skip this term", "移出本学期"),
    forceTerm: t("Specific term", "指定学期"),
    removePin: t("Unlocked copy", "解锁副本"),
    admissionDelayed: t("Later eligibility", "推迟生效"),
    lostOffering: t("Offering cancelled", "本期停开"),
  }[event];
}

function TestResult({
  row,
  locale,
  manual,
  extended,
  to,
}: {
  row: StudyRisk;
  locale: Locale;
  manual: boolean;
  extended: boolean;
  to?: string;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const label = (term: string) => localizedTermCode(term, locale);
  const event = eventLabel(row.event, locale);
  const extra = row.affected.filter((c) => !row.chain.includes(c));
  const windows = [
    ...new Set([
      ...row.candidateTerms,
      ...row.validatedTerms,
      ...row.ruledOutTerms,
      ...row.unexploredTerms,
    ]),
  ].sort();
  const explanation: Record<string, string> = {
    locked: t(
      "A fixed course is in the way. Compare an unlocked copy first.",
      "固定课程与此次试算冲突，可先在副本中放开这门课。",
    ),
    protected: t(
      "A registered or protected record cannot be unlocked here.",
      "不能在此放开已注册课程或受保护的记录。",
    ),
    not_selected: t(
      "This course is missing from the selected route.",
      "所选路线没有这门课。",
    ),
    horizon_limit: t(
      "This plan is already at its maximum length.",
      "当前计划已达到学期数上限。",
    ),
    prefix_conflict: t(
      "Earlier courses cannot all stay in place. Check the linked courses.",
      "此前安排无法全部保留，请核对同修与关联课程。",
    ),
    budget: t(
      "Search limit reached. Other schedules may exist.",
      "搜索受限，可能还有其他排法。",
    ),
    conditional: t(
      "This result depends on unverified conditions.",
      "这份排法依赖尚未核实的条件。",
    ),
    force_unavailable: t(
      "Could not place this course in the chosen term.",
      "未能排入指定学期。",
    ),
    uncovered: t(
      "Some requirements remain unplaced in this range.",
      "当前范围内仍有要求未排入。",
    ),
    timeout: t(
      "The search stopped before all options were checked.",
      "搜索时间已到，仍有选项待查。",
    ),
    missing_evidence: t(
      "Verify course availability, credits and requirements.",
      "请核实开课、学分和课程要求。",
    ),
  };
  return (
    <section
      data-risk-result={row.event}
      data-study-timing-result={manual ? "" : undefined}
      data-risk-manual={manual ? "" : undefined}
      data-risk-extended={extended}
      className="grid min-w-0 gap-2 rounded-lg bg-muted/70 p-3 text-meta leading-relaxed wrap-anywhere"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 font-semibold">
        <span>
          {event}
          {to && " · " + label(to)}
        </span>
        {extended && <span>{t("+2 regular terms", "另查 2 个常规学期")}</span>}
      </div>
      <RiskOutcome row={row} locale={locale} />
      {row.provenDelayTerms != null ? (
        <span>
          {row.provenDelayTerms === 0
            ? t(
                "No delay within the tested assumptions.",
                "按试算条件，排完学期不变。",
              )
            : t(
                "At least " +
                  row.provenDelayTerms +
                  " additional terms under these conditions.",
                "在这些条件下至少晚 " + row.provenDelayTerms + " 个学期。",
              )}
        </span>
      ) : (
        row.outcome === "witness_later" && (
          <span>
            {t(
              "An earlier finish may still be possible.",
              "尚未证明最早完成时间。",
            )}
          </span>
        )
      )}
      {!!row.reason && (
        <span className="text-warning">
          {explanation[row.reason] ??
            t("Some conditions remain unverified.", "仍有条件待确认。")}
        </span>
      )}
      {row.chain.length > 1 && (
        <div className="grid min-w-0 gap-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
            <Iconify iconify="lucide:git-branch" size={16} />
            {row.conditionalChain
              ? t("On this route", "按当前选课路径")
              : t("Impact chain", "影响链")}
          </span>
          <ol className="m-0 flex min-w-0 list-none flex-wrap items-center gap-1.5 p-0 font-medium tabular-nums">
            {row.chain.map((course, index) => (
              <li
                key={index}
                className="inline-flex min-w-0 items-center gap-1.5"
              >
                {index > 0 && (
                  <Iconify
                    iconify="lucide:arrow-right"
                    size={14}
                    className="shrink-0 text-muted-foreground"
                  />
                )}
                <span className="rounded-sm bg-card px-1.5 py-0.5">
                  {course}
                </span>
              </li>
            ))}
          </ol>
          {!!extra.length &&
            t(
              "Also affects " + extra.length + " others",
              "另影响 " + extra.length + " 门",
            )}
        </div>
      )}
      {row.latestWitness && (
        <p className="m-0">
          {t("Verified through ", "目前验证到 ")}
          {label(row.latestWitness)}
        </p>
      )}
      <div
        data-risk-windows=""
        className="grid min-w-0 gap-1.5 border-t border-border pt-2"
      >
        <span className="text-muted-foreground">
          {windows.length
            ? t("Candidate terms · ", "候选学期 · ") +
              new Set(row.candidateTerms).size
            : t("No alternative term verified yet.", "尚未验证可替代的学期。")}
        </span>
        <ul className="m-0 grid min-w-0 list-none grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-1.5 p-0 empty:hidden">
          {windows.map((term) => {
            const verified = row.validatedTerms.includes(term);
            const ruledOut = row.ruledOutTerms.includes(term);
            const pending = row.unexploredTerms.includes(term);
            return (
              <li
                key={term}
                className={
                  "grid min-w-0 content-start gap-1 rounded-sm px-2 py-1.5 tabular-nums " +
                  (verified
                    ? "bg-success-soft text-success"
                    : ruledOut
                      ? "bg-warning-soft text-warning"
                      : "bg-card text-foreground")
                }
              >
                <span className="font-semibold">{label(term)}</span>
                <span className="inline-flex items-center gap-1">
                  <Iconify
                    iconify={
                      verified
                        ? "lucide:circle-check"
                        : ruledOut
                          ? "lucide:circle-minus"
                          : pending
                            ? "lucide:circle-help"
                            : "lucide:circle"
                    }
                    size={14}
                    className="shrink-0"
                  />
                  {verified
                    ? t("Verified", "已验证")
                    : ruledOut
                      ? t("Ruled out", "已排除")
                      : pending
                        ? t("Not tested", "未搜索")
                        : t("Candidate", "候选")}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

const control =
  "inline-flex min-h-11 min-w-0 max-w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-card px-2 py-1.5 text-left text-meta font-medium leading-snug text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-60";

export function RiskActions({
  tools,
  code,
  term,
  locale,
  locked = false,
  details = false,
  offeringCampus,
}: {
  tools: RiskTools;
  code: string;
  term: string;
  locale: Locale;
  locked?: boolean;
  details?: boolean;
  offeringCampus?: Campus;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const id = useId();
  const [destination, setDestination] = useState("");
  const { pending, failed } = useRiskActivity(tools, { code, term });
  const { automatic, probes, cancel, enabled } = tools;
  const match = (e: StudyEvent) => e.code === code && e.term === term;
  const busy = !!pending && pending !== "auto";
  const failure = failed && failed !== "auto" ? failed : null;
  const probe = probes.find((p) => match(p.request.event));
  const row =
    probe?.result ??
    automatic.find((r) => r.course === code && r.term === term);
  const run = (kind: StudyEvent["kind"], to?: string) => {
    void tools.run({ event: { code, term, kind, ...(to && { to }) } });
  };
  useEffect(
    () => () => {
      if (busy) cancel(pending);
    },
    [busy, cancel, pending],
  );
  const alternate =
    row?.candidateTerms.filter((period) => period !== term) ?? [];
  const action = probe?.request.event ?? {
    code,
    term,
    kind: "missed" as const,
  };
  const expand = () => void tools.run({ event: action, extend: true });
  return (
    <div
      className="grid min-w-0 gap-2 border-t border-dashed border-border pt-3"
      data-course-risk={details ? "" : undefined}
    >
      <div className="flex min-w-0 flex-wrap gap-2">
        <button
          type="button"
          data-study-defer={code}
          aria-controls={id}
          className={control + " flex-1 basis-32"}
          disabled={!enabled || busy}
          onClick={() => run("excludeTerm")}
        >
          <Iconify
            iconify="lucide:circle-minus"
            size={16}
            className="shrink-0 text-[#155e55]"
          />
          <span>
            {t("Skip this term", "移出本学期")}
            <span className="sr-only"> {code}</span>
          </span>
        </button>
        <button
          type="button"
          data-risk-missed=""
          aria-controls={id}
          className={control + " flex-1 basis-32"}
          disabled={!enabled || busy}
          onClick={() => run("missed")}
        >
          <Iconify
            iconify="lucide:calendar-clock"
            size={16}
            className="shrink-0 text-[#155e55]"
          />
          <span>
            {t("Already missed it", "已错过本学期")}
            <span className="sr-only"> {code}</span>
          </span>
        </button>
        {offeringCampus && (
          <button
            type="button"
            className={control + " flex-1 basis-36"}
            aria-controls={id}
            disabled={!enabled || busy}
            data-risk-lost={offeringCampus}
            onClick={() =>
              void tools.run({
                event: {
                  code,
                  term,
                  kind: "lostOffering",
                  campus: offeringCampus,
                },
              })
            }
          >
            <Iconify
              iconify="lucide:x-circle"
              size={16}
              className="shrink-0 text-[#155e55]"
            />
            {t(
              "If " + offeringCampus + " doesn’t offer it",
              "若 " + offeringCampus + " 本期不开课",
            )}
          </button>
        )}
        {locked && (
          <button
            type="button"
            className={control}
            disabled={!enabled || busy}
            onClick={() => run("removePin")}
          >
            {t("Test an unlocked copy", "在副本中解锁试算")}
          </button>
        )}
      </div>
      <div id={id} className="grid min-w-0 gap-2 text-meta empty:hidden">
        <div
          className="flex flex-wrap items-center justify-between gap-x-2 empty:hidden"
          role="status"
        >
          {busy && (
            <>
              <span>
                {t("Replanning on this device…", "正在本机重新排课…")}
              </span>
              <button
                type="button"
                data-risk-cancel=""
                className={control}
                onClick={() => cancel()}
              >
                {t("Cancel", "取消")}
              </button>
            </>
          )}
          {failure && (
            <>
              <span className="text-warning">
                {t(
                  "Couldn’t finish the check. Your plan is unchanged.",
                  "试算未完成，原方案保持不变。",
                )}
              </span>
              <button
                type="button"
                data-risk-retry=""
                className={control}
                onClick={() => void tools.run(failure)}
              >
                {t("Retry", "重试")}
              </button>
            </>
          )}
        </div>
        {row && (
          <div className="grid min-w-0 gap-2" aria-busy={busy}>
            <TestResult
              {...{ row, locale }}
              manual={!!probe}
              to={probe?.request.event.to}
              extended={!!probe?.request.extend}
            />
            {action.kind !== "forceTerm" && !probe?.request.extend && (
              <button
                type="button"
                data-risk-extend=""
                className={control}
                disabled={!enabled || busy}
                onClick={expand}
              >
                <Iconify
                  iconify="lucide:plus"
                  size={16}
                  className="shrink-0 text-[#155e55]"
                />
                {t("Test two more regular terms", "再试算两个常规学期")}
              </button>
            )}
            {alternate.length > 0 && (
              <div className="flex min-w-0 flex-wrap gap-1.5">
                <select
                  value={alternate.includes(destination) ? destination : ""}
                  disabled={!enabled || busy}
                  onChange={(e) => setDestination(e.target.value)}
                  aria-label={
                    t("Test another term for ", "改到其他学期试算 ") + code
                  }
                  className="min-h-11 max-w-full min-w-0 flex-1 basis-36 rounded-md border border-border bg-card px-2 text-control focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <option value="">{t("Choose a term", "选择其他学期")}</option>
                  {alternate.map((period) => (
                    <option key={period} value={period}>
                      {localizedTermCode(period, locale)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={
                    control +
                    " enabled:border-[#155e55] enabled:bg-[#155e55] enabled:text-white enabled:hover:bg-[#104d46]"
                  }
                  disabled={
                    !enabled || busy || !alternate.includes(destination)
                  }
                  onClick={() => run("forceTerm", destination)}
                >
                  {t("Test move", "试算换期")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
