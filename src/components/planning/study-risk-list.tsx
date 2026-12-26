import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { StudyAssessment, Finding } from "@/lib/planning/study-assessment";
import { periodLabel, type StudyPlan } from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";
import { useRiskActivity, type RiskTools } from "./use-study-risk";
import { RiskOutcome } from "./study-risk-actions";
import { SubjectMark } from "./semester-visuals";
import type { ReviewJump } from "./study-review-panel";

export function StudyRiskList({
  model,
  tools,
  preview,
  locale,
  jump,
  show,
  review,
}: {
  tools?: RiskTools;
  model: StudyAssessment;
  preview: StudyPlan;
  locale: Locale;
  jump: ReviewJump;
  show: (finding: Finding) => string;
  review: () => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const label = (term: string) => semesterLabel(periodLabel(term), locale);
  const { pending, failed } = useRiskActivity(tools, "summary");
  const order = { block: 0, risk: 1, review: 2, info: 3 };
  const priorities = [...model.findings].sort(
    (a, b) =>
      order[a.severity] - order[b.severity] ||
      Number(!!b.courses.length) - Number(!!a.courses.length),
  );
  const top = priorities.filter(
    (f, i) =>
      priorities.findIndex((other) => other.code === f.code) === i &&
      f.severity !== "info",
  );
  const timing =
    preview.search && !preview.blockedByExisting
      ? preview.timing
          ?.filter(
            (row) =>
              row.unlocks.length &&
              preview.picks.some((p) => p.code === row.code),
          )
          .sort(
            (a, b) =>
              a.offerings - b.offerings || b.unlocks.length - a.unlocks.length,
          )[0]
      : null;
  const at = timing && preview.picks.find((p) => p.code === timing.code)?.term;
  const risks = (tools?.automatic ?? [])
    .map(
      (r) =>
        tools?.rows.find(
          (row) =>
            row.course === r.course &&
            row.term === r.term &&
            row.event === "missed",
        ) ?? r,
    )
    .slice(0, 3);
  const blocked = model.coverage === "invalid" || top[0]?.severity === "block";
  const actions = top.slice(
    0,
    blocked ? 3 : risks.length ? 3 - risks.length : timing ? 2 : 3,
  );
  if (!actions.length && !timing && !tools?.enabled) return null;
  const style =
    "flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-1 py-2.5 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring @min-[540px]/risks:gap-3 @min-[540px]/risks:px-2";
  return (
    <div
      data-risk-state={
        risks.length
          ? "ready"
          : failed === "auto"
            ? "error"
            : pending === "auto"
              ? "loading"
              : "idle"
      }
      className="@container/risks grid min-w-0 content-center px-2 py-1.5 @min-[640px]/review:px-3"
    >
      {!blocked && tools?.enabled && !risks.length && (
        <div
          className="flex flex-wrap items-center justify-between gap-1 text-meta text-muted-foreground"
          role="status"
        >
          {pending === "auto"
            ? t("Checking key courses…", "正在试算关键课程…")
            : failed === "auto"
              ? t(
                  "The check failed. Your plan is unchanged.",
                  "试算失败，原方案保持不变。",
                )
              : t("Impact not yet verified.", "尚未验证关键课影响。")}
          {pending !== "auto" && (
            <button
              type="button"
              disabled={!!pending}
              className="min-h-11 cursor-pointer px-2 font-medium text-[#155e55] focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => void tools.run(undefined, true)}
            >
              {t("Run check", "重新试算")}
            </button>
          )}
        </div>
      )}
      <ul className="m-0 grid min-w-0 list-none divide-y divide-border/70 p-0 empty:hidden">
        {!blocked &&
          risks.map((risk, index) => (
            <li
              key={risk.course + "/" + risk.term}
              data-study-risk={risk.course}
            >
              <button
                data-review-timing={index === 0 ? "" : undefined}
                className={style}
                type="button"
                onClick={(event) =>
                  jump("timing", event.currentTarget, risk.course)
                }
              >
                <span className="hidden @min-[400px]/risks:contents">
                  <SubjectMark subject={risk.course} size={34} />
                </span>
                <span className="grid min-w-0 flex-1 items-center gap-x-3 gap-y-1 @min-[540px]/risks:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <span className="grid min-w-0 gap-0.5">
                    <span className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
                      <strong className="text-control font-semibold">
                        {risk.course}
                      </strong>
                      <span className="text-meta text-muted-foreground">
                        {label(risk.term)}
                      </span>
                    </span>
                    {!risk.affected.length && (
                      <span className="text-meta text-muted-foreground">
                        {risk.candidateTerms.length
                          ? t(
                              risk.candidateTerms.length === 1
                                ? "1 candidate term"
                                : risk.candidateTerms.length +
                                    " candidate terms",
                              "候选 " + risk.candidateTerms.length + " 期",
                            )
                          : t("Check availability", "需核实开课")}
                      </span>
                    )}
                    {!!risk.affected.length && (
                      <span className="inline-flex items-start gap-1 text-meta text-muted-foreground">
                        <Iconify
                          iconify="lucide:git-branch"
                          size={14}
                          className="mt-0.5 shrink-0"
                        />
                        {t(
                          (risk.conditionalChain ? "On this route · " : "") +
                            risk.affected.length +
                            " downstream",
                          (risk.conditionalChain ? "按当前选课路径 · " : "") +
                            "影响 " +
                            risk.affected.length +
                            " 门后续课",
                        )}
                      </span>
                    )}
                  </span>
                  <span className="flex min-w-0 flex-wrap items-start gap-x-1.5 gap-y-0.5 text-meta @min-[540px]/risks:grid">
                    <span className="text-muted-foreground">
                      {t("If missed", "若错过")}
                    </span>
                    <RiskOutcome row={risk} locale={locale} />
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 text-meta font-medium whitespace-nowrap text-[#155e55]">
                  {t("Compare", "试算")}
                  <Iconify iconify="lucide:chevron-right" size={16} />
                </span>
              </button>
            </li>
          ))}
        {!risks.length && timing && at && !blocked && (
          <li>
            <button
              data-review-timing=""
              type="button"
              className={style}
              onClick={(event) =>
                jump("timing", event.currentTarget, timing.code)
              }
            >
              <span className="min-w-0 flex-1">
                <strong className="font-semibold">{timing.code}</strong> ·{" "}
                {label(at)} ·{" "}
                <span className="text-muted-foreground">
                  {t(
                    timing.unlocks.length + " later courses depend on it",
                    timing.unlocks.length + " 门后续课依赖它",
                  )}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-meta font-medium whitespace-nowrap text-[#155e55]">
                {t("Compare", "试算")}
                <Iconify iconify="lucide:chevron-right" size={16} />
              </span>
            </button>
          </li>
        )}
        {actions.map((f) => {
          const row = model.ledger.occurrences.find(
            (r) =>
              f.courses.includes(r.code) &&
              (!f.terms.length || f.terms.includes(r.term)),
          );
          const code = row?.code ?? f.courses[0];
          const at = row?.term ?? f.terms[0];
          return (
            <li key={f.id}>
              <button
                type="button"
                className={style}
                onClick={(event) =>
                  row ? jump(row.term, event.currentTarget, row.code) : review()
                }
              >
                <Iconify
                  iconify={
                    f.severity === "block"
                      ? "lucide:triangle-alert"
                      : "lucide:circle-help"
                  }
                  size={18}
                  className={
                    f.severity === "block"
                      ? "shrink-0 text-destructive"
                      : "shrink-0 text-warning"
                  }
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="flex flex-wrap items-baseline gap-x-2 tabular-nums empty:hidden">
                    {code && <strong className="font-semibold">{code}</strong>}
                    {at && (
                      <span className="text-meta text-muted-foreground">
                        {label(at)}
                      </span>
                    )}
                  </span>
                  <span>{show(f)}</span>
                </span>
                <Iconify
                  iconify="lucide:chevron-right"
                  size={16}
                  className="shrink-0 text-muted-foreground"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
