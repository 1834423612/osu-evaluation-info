import { text, type Locale } from "@/lib/i18n";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import { studyDegreeTarget } from "@/lib/planning/degree-targets";
import { CollegeHourReview } from "./college-hour-review";
import { areas } from "./degree-checklist";

export function StudyOverview({
  input,
  preview,
  locale,
}: {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const b = preview.budget;
  if (!b || !input.options.degree) return null;
  if (preview.blockedByExisting) {
    return (
      <section
        data-study-overview="blocked"
        className="grid gap-2 rounded-lg border border-border bg-card p-4 text-control"
      >
        <h4 className="m-0 text-card-title font-semibold">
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
            {t("Earned", "已获得")} <strong>{b.earned}</strong>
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
  const open = b.beyondCapacity;
  const extra = Math.ceil(open / input.options.limit);
  const entries = [
    [t("Earned", "已获得"), b.earned],
    [t("In progress before start", "开始前在修"), b.carry],
    [t("Already on your plan", "已有安排"), b.placed],
    [t("New suggestions", "本次建议"), sum],
  ] as const;
  return (
    <section
      data-study-overview=""
      className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-3 @min-[600px]/ref:p-4"
    >
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4 className="m-0 text-card-title font-semibold">
          {t(
            "Projected credits through your last term",
            "截至最后一学期的预估学分",
          )}
        </h4>
        <span className="text-control tabular-nums">
          <strong className="text-section-title text-primary">
            {b.projected}
          </strong>{" "}
          / {b.goal}
          <span className="ml-2 text-meta text-muted-foreground">
            {input.options.degree.target
              ? t("Your target", "自定目标")
              : target.verified
                ? t("Program target", "专业参考目标")
                : t("Estimated target", "估算目标")}
          </span>
        </span>
      </div>
      <div
        className="flex h-2 gap-px overflow-hidden rounded-sm"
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
          <span className="bg-muted" style={{ flex: b.remaining }} />
        )}
      </div>
      <dl className="m-0 grid grid-cols-2 gap-3 @min-[610px]/ref:grid-cols-4">
        {entries.map(([label, n], i) => (
          <div key={label} className="flex flex-wrap items-baseline gap-x-2">
            <dt className="flex items-center gap-1.5 text-meta text-muted-foreground">
              <span
                aria-hidden="true"
                className={
                  "size-2 shrink-0 rounded-sm " +
                  [
                    "bg-[#236650]",
                    "bg-[#569d88]",
                    "bg-[#527da2]",
                    "bg-[#dab577]",
                  ][i]
                }
              />
              {label}
            </dt>
            <dd className="m-0 text-control font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      {b.paused && (
        <p className="m-0 rounded-md border-s-2 border-amber-600 bg-amber-50 px-3 py-2 text-control leading-relaxed font-medium text-amber-950">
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
      )}
      {unresolved.length > 0 && (
        <p className="m-0 text-control leading-relaxed text-amber-900">
          <strong className="font-semibold">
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
      {open > 0 ? (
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
      )}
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
      <p className="m-0 text-meta leading-relaxed text-muted-foreground">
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
      <CollegeHourReview input={input} preview={preview} locale={locale} />
    </section>
  );
}
