import { text, type Locale } from "@/lib/i18n";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import { studyDegreeTarget } from "@/lib/planning/degree-targets";
import { PlanningEvidence } from "./planning-evidence";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import type { CreditLedger } from "@/lib/planning/study-credit-ledger";
import { periodLabel } from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";
import type { ReactNode } from "react";
import { areas } from "./degree-checklist";
import { hasOfficialProgram } from "@/lib/planning/program-stage";

export function StudyOverview({
  input,
  preview,
  locale,
  ledger,
}: {
  input: StudyInput;
  preview: StudyPlan;
  ledger: CreditLedger;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const b = preview.budget;
  if (!b || !input.options.degree) return null;
  if (preview.blockedByExisting) {
    return (
      <section
        data-study-overview="blocked"
        className="grid gap-3 rounded-xl border border-[#e9cfa4] bg-[#fff6e7] p-4 text-control text-[#693e0d]"
      >
        <h4 className="m-0 flex items-center gap-2 text-card-title font-semibold">
          <Iconify iconify="lucide:calendar-clock" size={21} />
          {t("Schedule incomplete", "排课尚未完成")}
        </h4>
        <p className="m-0 leading-relaxed">
          {t(
            "The planner stopped before adding suggestions. Check the conflicts below to finish your projection.",
            "课程冲突使后续课程暂时无法排入。请先处理下方冲突，再查看毕业学分预测。",
          )}
        </p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
          <span>
            {t("Earned", "已获得")} <strong>{ledger.earned}</strong>
          </span>
          {b.carry > 0 && (
            <span>
              {t("In progress before start", "开始前在修")}{" "}
              <strong>{b.carry}</strong>
            </span>
          )}
          <span>
            {t("Already on your plan", "已有安排")} <strong>{b.placed}</strong>
          </span>
          <span>
            {t("Credit target", "学分目标")} <strong>{b.goal}</strong>
          </span>
        </div>
        <CreditBreakdown ledger={ledger} locale={locale} goal={b.goal} />
      </section>
    );
  }
  if (
    ["NUR-PRE", "NURSING-BS"].includes(input.tree.program.code) &&
    !hasOfficialProgram(input.plan, "NURSING-BS") &&
    !preview.picks.some((p) => p.conditional && /^NURSING /.test(p.code))
  ) {
    return (
      <section
        data-study-overview="preparation"
        className="grid min-w-0 content-center gap-2 bg-[#eaf4f0] px-4 py-3 text-[#174943]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 flex items-center gap-1.5 text-control font-semibold">
            <Iconify iconify="lucide:book-open" size={18} />
            {t("Preparation · projected subtotal", "申请准备 · 预估学分小计")}
          </h4>
          <CreditBreakdown ledger={ledger} locale={locale} goal={b.goal} />
        </div>
        <div className="flex flex-wrap items-baseline gap-2 tabular-nums">
          <strong className="text-3xl">
            {ledger.projected ?? ledger.subtotal}
          </strong>
          <span className="text-control">
            {t("credits", "学分")} · {t("Earned", "已修")} {ledger.earned}
          </span>
        </div>
        <p className="m-0 text-meta">
          {t(
            "30 credits required for entry. The three-year BSN sequence follows admission.",
            "入读需满 30 学分。录取后另有三年护理专业课。",
          )}
        </p>
      </section>
    );
  }
  const target = studyDegreeTarget(
    input.tree,
    input.options.degree,
    input.options.honors,
  );
  const degree = (preview.degree ?? []).filter((r) =>
    ["missing", "partial", "review"].includes(r.state),
  );
  const unresolved = preview.gaps.filter(
    (g) => g.path.startsWith("0") && g.kind !== "optional",
  );
  const reserve = preview.terms.reduce(
    (sum, row) => sum + (row.reservedHours ?? 0),
    0,
  );
  const open = ledger.projected === null ? 0 : b.beyondCapacity;
  const verifiedProjection =
    ledger.projected !== null && ledger.projected === b.projected;
  const extra = Math.ceil(open / input.options.limit);
  const partial = ledger.projected === null;
  const excluded = [
    ...new Set(
      ledger.occurrences.filter((c) => c.hours === null).map((c) => c.code),
    ),
  ];
  const prior = input.options.priorCredits ?? ledger.earned;
  const entries = [
    [
      prior === ledger.earned
        ? t("Earned", "已获得")
        : t("Starting", "起始学分"),
      prior,
      "bg-[#216354]",
    ],
    ...(ledger.carry
      ? [[t("In progress", "在修"), ledger.carry, "bg-[#63a796]"] as const]
      : []),
    [
      t("In plan", "计划内"),
      Number((ledger.subtotal - prior - ledger.carry).toFixed(3)),
      "bg-[#5481ab]",
    ],
  ] as const;
  return (
    <section
      data-study-overview=""
      data-credit-state={partial ? "subtotal" : "projected"}
      className="flex min-w-0 flex-col justify-center gap-2 bg-[#eaf4f0] px-4 py-3 text-[#174943] @max-[580px]/ref:gap-1 @max-[580px]/ref:py-2 dark:bg-muted dark:text-foreground"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
        <h4 className="m-0 inline-flex items-center gap-1.5 text-control font-semibold">
          <Iconify iconify="lucide:graduation-cap" size={19} />
          {partial
            ? t("Projected credits · subtotal", "预估学分小计")
            : t("Projected credits", "预估总学分")}
        </h4>
        <CreditBreakdown ledger={ledger} locale={locale} goal={b.goal}>
          <div className="mt-3 grid min-w-0 gap-2.5 text-control">
            {b.paused && (
              <div className="flex gap-2 rounded-lg bg-warning-soft p-3 text-control leading-relaxed font-medium text-warning">
                <Iconify
                  iconify="lucide:map-pin"
                  className="mt-0.5 shrink-0"
                  size={18}
                />
                <p className="m-0">
                  {b.paused === "columbus-required"
                    ? t(
                        "This degree requires coursework in Columbus. Choose a move term to plan those courses.",
                        "该专业有课程须到哥伦布校区修读。选择转校学期后，可继续安排这些课程。",
                      )
                    : b.paused === "not-listed"
                      ? t(
                          "The final campus does not list this degree. Confirm a completion route with the college.",
                          "最后就读的校区未列出该学位，请先向学院确认可行的毕业路径。",
                        )
                      : b.paused === "regional-gaps"
                        ? t(
                            "This plan has gaps in required courses. Check the campus list below before adding electives.",
                            "此校区的方案还有必修课未能排入。请先核对下方的校区课程清单。",
                          )
                        : t(
                            "No matching major courses could be placed.",
                            "目前无法安排匹配的专业课程。",
                          )}{" "}
                  {t(
                    "Extra electives are on hold.",
                    "已暂停用普通选修补足学分。",
                  )}
                </p>
              </div>
            )}
            {unresolved.length > 0 && (
              <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-control leading-relaxed">
                <strong className="inline-flex items-center gap-1.5 font-semibold">
                  <Iconify iconify="lucide:list-checks" size={17} />
                  {t("Unresolved program items", "专业要求尚待解决")} ·{" "}
                  {unresolved.length}
                </strong>{" "}
                {[...new Set(unresolved.map((g) => g.title))]
                  .slice(0, 3)
                  .join(locale === "zh" ? "、" : ", ")}
                {unresolved.length > 3 ? "…" : ""}
              </p>
            )}
            {reserve > 0 && (
              <p className="m-0 text-control leading-relaxed text-amber-900">
                {t(
                  "There is space for " +
                    reserve +
                    " field hours. The credit total excludes them until registration is confirmed.",
                  "已为实习预留 " +
                    reserve +
                    " 学分的负荷。实际注册学分待确认，暂未计入总数。",
                )}
              </p>
            )}
            {verifiedProjection &&
              (open > 0 ? (
                <p className="m-0 text-control leading-relaxed font-medium text-amber-900">
                  {t(
                    "Even at the limit, the plan is " +
                      open +
                      " credits short. Allow at least " +
                      extra +
                      " more term" +
                      (extra === 1 ? "" : "s") +
                      (input.options.summer ? "." : " or add summers."),
                    "即使排满可用学期仍差 " +
                      open +
                      " 学分。按当前上限至少再留 " +
                      extra +
                      " 个学期" +
                      (input.options.summer ? "。" : "，也可以尝试加入暑期。"),
                  )}
                </p>
              ) : (
                b.remaining > reserve && (
                  <p className="m-0 text-control font-medium text-amber-900">
                    {t(
                      b.remaining +
                        " credits still needed. Check unmet requirements before adding electives.",
                      "预计还差 " +
                        b.remaining +
                        " 学分。先查看未满足的要求，再补选修课。",
                    )}
                  </p>
                )
              ))}
            {degree.length > 0 && (
              <p className="m-0 text-control leading-relaxed">
                <strong className="font-semibold">
                  {t("Still to check", "仍需核对")}
                </strong>
                {" · "}
                {degree
                  .map((r) => (areas[r.key] ? t(...areas[r.key]) : r.key))
                  .join(locale === "zh" ? "、" : ", ")}
              </p>
            )}
            <p className="m-0 border-t border-border pt-2 text-meta leading-relaxed text-muted-foreground">
              {t(
                "Assumes planned courses are passed, including tentative ones. Check how credits apply to your degree in BDP.",
                "按在修和计划课程全部通过估算。学位认定以 BDP 为准。",
              )}
              {b.breadth > 0 &&
                t(
                  " Includes " + b.breadth + " optional elective credits.",
                  "其中含 " + b.breadth + " 学分的选修建议。",
                )}
            </p>
          </div>
        </CreditBreakdown>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 text-control tabular-nums">
        <strong
          className="text-page-title leading-none font-semibold tracking-tight"
          data-credit-value=""
        >
          {ledger.subtotal}
        </strong>
        <span>/ {b.goal}</span>
        <span className="text-meta">
          {input.options.degree.target
            ? t("Your target", "自定目标")
            : target.verified
              ? t("Program target", "专业参考目标")
              : t("Estimated target", "估算目标")}
        </span>
      </div>
      <div
        className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-background/85"
        aria-hidden="true"
      >
        {entries.map(
          ([label, n, color]) =>
            n > 0 && <span key={label} className={color} style={{ flex: n }} />,
        )}
        {b.goal > ledger.subtotal && (
          <span style={{ flex: b.goal - ledger.subtotal }} />
        )}
      </div>
      <dl className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-meta tabular-nums">
        {entries.map(([label, n, color]) => (
          <div className="flex items-center gap-1.5" key={label}>
            <dt className="inline-flex items-center gap-1.5">
              <span className={"size-2 rounded-sm " + color} />
              {label}
            </dt>
            <dd className="m-0 font-semibold">{n}</dd>
          </div>
        ))}
      </dl>
      {partial && (
        <p
          className="m-0 text-meta leading-snug wrap-anywhere"
          data-credit-exclusions=""
        >
          {excluded.length
            ? t("Excludes ", "未计入 ") +
              excluded.slice(0, 2).join(", ") +
              (excluded.length > 2 ? t(" and others", " 等") : "") +
              " · "
            : ""}
          {t(
            ledger.unknown +
              " credit " +
              (ledger.unknown === 1 ? "entry" : "entries") +
              " pending",
            ledger.unknown + " 项学分未确定",
          )}
        </p>
      )}
      {verifiedProjection && b.remaining > reserve && (
        <p className="m-0 text-meta font-medium">
          {t(
            b.remaining + " credits to target",
            "距目标还差 " + b.remaining + " 学分",
          )}
        </p>
      )}
    </section>
  );
}
function CreditBreakdown({
  ledger,
  locale,
  goal,
  children,
}: {
  ledger: CreditLedger;
  locale: Locale;
  goal: number;
  children?: ReactNode;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const label =
    ledger.projected !== null && ledger.projected > goal
      ? t("Why is the total above my target?", "为什么比目标学分多？")
      : t("How credits are counted", "查看学分明细");
  const categories = [
    [t("Already earned", "此前已获得"), ledger.earned],
    [t("Earlier courses still in progress", "开始前仍在修"), ledger.carry],
    [t("Prior credits to check", "起始学分待核对"), ledger.unverifiedPrior],
    [t("Matched requirements", "与要求匹配"), ledger.required],
    [t("Optional electives", "可替换的选修建议"), ledger.optional],
    [t("Not yet matched", "暂未匹配"), ledger.unmatched],
    [
      t("Entries with unknown credit", "学分未知的记录"),
      t(ledger.unknown + " entries", ledger.unknown + " 条"),
    ],
  ] as const;
  return (
    <PlanningEvidence
      title={label}
      description={t(
        "Passing a course and applying it to a degree are separate checks.",
        "修完课程后，仍需核对它能否计入学位。",
      )}
      trigger={
        <Button
          type="button"
          data-credit-ledger=""
          variant="ghost"
          aria-label={label}
          className="h-auto min-h-10 max-w-full px-1 text-left text-meta whitespace-normal text-inherit hover:bg-background/70"
        >
          <Iconify iconify="lucide:list-checks" size={16} />
          {t("Details", "明细")}
          <Iconify iconify="lucide:chevron-right" size={16} />
        </Button>
      }
    >
      <div className="mb-2 flex items-baseline gap-2 rounded-lg bg-muted px-3 py-2 tabular-nums">
        <strong className="text-section-title">{ledger.subtotal}</strong>
        {ledger.unknown
          ? t("Projected subtotal", "预估小计")
          : t("Projected credits", "预估总学分")}
        <span className="ml-auto text-meta">
          {t("Target", "目标")} {goal}
        </span>
      </div>
      {ledger.unknown > 0 && (
        <ul className="m-0 mb-2 grid list-none gap-1 p-0 text-meta">
          {ledger.occurrences
            .filter((c) => c.hours === null)
            .map((c) => (
              <li
                key={c.term + "-" + c.position}
                className="flex flex-wrap gap-x-2"
              >
                <strong>{c.code}</strong>{" "}
                {semesterLabel(periodLabel(c.term), locale)} · {c.campus} ·{" "}
                {t("Excluded from subtotal", "暂未计入")}
              </li>
            ))}
        </ul>
      )}
      <dl className="m-0 divide-y divide-border">
        {categories.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-2 py-2"
          >
            <dt>{label}</dt>
            <dd className="m-0 shrink-0 font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="my-3 text-meta text-muted-foreground">
        {t(
          "The projection counts a course once, even when it meets more than one requirement. Check repeated attempts and substitutions in BDP.",
          "同一课程即使对应多项要求，也只计一次。重修和替代认定请在 BDP 中复核。",
        )}
      </p>
      <h5 className="mt-5 mb-1 text-card-title font-semibold">
        {t("Term workload", "每学期课业负荷")}
      </h5>
      <p className="mt-0 text-meta text-muted-foreground">
        {t(
          "Reserved hours take up space but add no earned credit.",
          "预留课时占用学期容量，暂不计入已获学分。",
        )}
      </p>
      <ul className="m-0 divide-y divide-border">
        {ledger.terms.map((row) => (
          <li
            key={row.term}
            className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 tabular-nums"
          >
            <strong className="font-medium">
              {semesterLabel(periodLabel(row.term), locale)}
            </strong>
            <span className="flex flex-wrap gap-x-3 text-meta text-muted-foreground">
              <span>
                {t("Known", "已知")} {row.known}
              </span>
              <span>
                {t("Estimated", "预估")} {row.estimated}
              </span>
              {!!row.reserved && (
                <span>
                  {t("Reserved", "预留")} {row.reserved}
                </span>
              )}
              {!!row.unknown && (
                <span className="text-warning">
                  {t("Unknown", "未知")} {row.unknown}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {children}
    </PlanningEvidence>
  );
}
