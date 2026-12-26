import { text, type Locale } from "@/lib/i18n";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import { studyDegreeTarget } from "@/lib/planning/degree-targets";
import { PlanningEvidence } from "./planning-evidence";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import type { CreditLedger } from "@/lib/planning/study-credit-ledger";
import { periodLabel } from "@/lib/planning/reference-solver";
import { semesterLabel } from "@/lib/planning/workspace";
import { CollegeHourReview } from "./college-hour-review";
import { areas } from "./degree-checklist";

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
  const sum = Number((b.projected - b.earned - b.carry - b.placed).toFixed(3));
  const reserve = preview.terms.reduce(
    (sum, row) => sum + (row.reservedHours ?? 0),
    0,
  );
  const open = ledger.projected === null ? 0 : b.beyondCapacity;
  const verifiedProjection =
    ledger.projected !== null && ledger.projected === b.projected;
  const extra = Math.ceil(open / input.options.limit);
  const entries = [
    [t("Earned", "已获得"), ledger.earned],
    ...(ledger.unverifiedPrior
      ? [
          [
            t("Prior credits to check", "待核对起始学分"),
            ledger.unverifiedPrior,
          ] as const,
        ]
      : []),
    [t("In progress before start", "开始前在修"), b.carry],
    [t("Already on your plan", "已有安排"), b.placed],
    [t("New suggestions", "本次建议"), sum],
  ] as const;
  return (
    <section
      data-study-overview=""
      className="grid min-w-0 grid-cols-1 items-start gap-3 rounded-xl border border-border bg-card p-2 @min-[850px]/ref:grid-cols-[1fr_1.13fr] @min-[850px]/ref:gap-x-5"
    >
      <div className="grid min-w-0 content-start gap-3 rounded-xl bg-[#e8f4f0] px-3 pt-4 pb-1 text-[#164947] @min-[600px]/ref:px-5 @min-[850px]/ref:self-stretch">
        <div className="grid min-w-0 gap-1">
          <h4 className="m-0 flex items-center gap-2 text-card-title font-semibold">
            <Iconify
              iconify="lucide:graduation-cap"
              className="shrink-0"
              size={21}
            />
            {t(
              "Projected credits through your last term",
              "截至最后一学期的预估学分",
            )}
          </h4>
          <span className="text-control tabular-nums">
            <strong className="text-page-title font-semibold">
              {ledger.projected ?? t("Unknown", "待核对")}
            </strong>{" "}
            / {b.goal}
            <span className="ml-2 text-meta text-[#395d57]">
              {input.options.degree.target
                ? t("Your target", "自定目标")
                : target.verified
                  ? t("Program target", "专业参考目标")
                  : t("Estimated target", "估算目标")}
            </span>
          </span>
        </div>
        {verifiedProjection && (
          <>
            <div
              className="flex h-3 gap-0.5 overflow-hidden rounded-sm"
              aria-hidden="true"
            >
              {entries.map(
                ([label, n], i) =>
                  n > 0 && (
                    <span
                      key={label}
                      className={
                        [
                          "bg-[#236650]",
                          ...(ledger.unverifiedPrior ? ["bg-warning"] : []),
                          "bg-[#569d88]",
                          "bg-[#527da2]",
                          "bg-[#dab577]",
                        ][i]
                      }
                      style={{ flex: n }}
                    />
                  ),
              )}
              {b.remaining > 0 && (
                <span className="bg-white" style={{ flex: b.remaining }} />
              )}
            </div>
            <dl className="m-0 grid min-w-0 grid-cols-1 gap-x-5 @min-[530px]/ref:grid-cols-2 @min-[850px]/ref:grid-cols-1 @min-[1050px]/ref:grid-cols-2">
              {entries.map(([label, n], i) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-x-2 border-b border-[#164947]/15 py-1.5"
                >
                  <dt className="flex items-center gap-1.5 text-meta text-[#395d57]">
                    <span
                      aria-hidden="true"
                      className={
                        "size-2 shrink-0 rounded-sm " +
                        [
                          "bg-[#236650]",
                          ...(ledger.unverifiedPrior ? ["bg-warning"] : []),
                          "bg-[#569d88]",
                          "bg-[#527da2]",
                          "bg-[#dab577]",
                        ][i]
                      }
                    />
                    {label}
                  </dt>
                  <dd className="m-0 text-card-title font-semibold tabular-nums">
                    {n}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
        <CreditBreakdown ledger={ledger} locale={locale} goal={b.goal} />
      </div>
      <div className="grid min-w-0 content-start gap-2.5 px-1 py-2 @min-[600px]/ref:pr-3">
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
              {t("Extra electives are on hold.", "已暂停用普通选修补足学分。")}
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
            "总量假设在修、计划和预测课程都能通过。哪些学分能用于毕业还需在 BDP 中确认。",
          )}
          {b.breadth > 0 &&
            t(
              " Includes " + b.breadth + " optional elective credits.",
              "其中含 " + b.breadth + " 学分的选修建议。",
            )}
        </p>
      </div>
      <div className="col-span-full min-w-0 empty:hidden">
        <CollegeHourReview input={input} preview={preview} locale={locale} />
      </div>
    </section>
  );
}
function CreditBreakdown({
  ledger,
  locale,
  goal,
}: {
  ledger: CreditLedger;
  locale: Locale;
  goal: number;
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
          className="h-auto min-h-11 max-w-full justify-self-start px-0 text-left whitespace-normal text-[#165c59] hover:bg-transparent hover:underline"
        >
          <Iconify iconify="lucide:list-checks" size={16} />
          {label}
          <Iconify iconify="lucide:chevron-right" size={16} />
        </Button>
      }
    >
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
    </PlanningEvidence>
  );
}
