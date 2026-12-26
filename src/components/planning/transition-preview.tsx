import { Iconify } from "@/components/ui/icons";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import {
  nursingPath,
  transitionNotes,
} from "@/lib/planning/transition-guidance";
import { programSteps } from "@/lib/planning/transition-programs";
import { transitionOrigin } from "@/lib/planning/program-stage";
import { FieldLinks } from "./exploration-hub";

export function TransitionPreview({
  input,
  preview,
  locale,
}: {
  input: StudyInput;
  preview: StudyPlan;
  locale: Locale;
}) {
  const t = (a: string, b: string) => text(locale, a, b);
  const n = nursingPath(input, preview);
  const origin =
    transitionOrigin(input.plan)?.code ?? input.options.exploration?.code;
  const status = transitionNotes(input, preview, locale, n);
  const steps = programSteps(input, preview, locale);
  const next =
    steps[0] ??
    status.find((x) => x.id === "transition-engineering") ??
    status[0];
  if (!n && !next) return null;
  const labels = {
    biology: t("Biology", "生物"),
    chemistry: t("Chemistry", "化学"),
    anatomy: t("Anatomy", "解剖"),
    physiology: t("Physiology", "生理"),
    english: t("English", "英语"),
    psychology: t("Psychology", "心理学"),
    sociology: t("Sociology", "社会学"),
  };
  const words = {
    completed: t("Completed", "已完成"),
    "in-progress": t("In progress", "在修"),
    planned: t("Planned", "计划"),
    "low-grade": t("Grade below minimum", "成绩未达标"),
    missing: t("Needed", "待排"),
    review: t("Check credit", "核实学分"),
  };
  const term = (s: string) => localizedTermCode(s, locale);
  return (
    <details
      data-nursing-prep={n ? "" : undefined}
      data-transition-preview=""
      className="group/phase mb-3 min-w-0 rounded-xl border border-[#b9d8cf] bg-[#eff8f4] text-[#184f47]"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-control focus-visible:ring-2 focus-visible:ring-ring">
        <Iconify iconify="lucide:route" size={19} />
        <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
          <strong className="wrap-anywhere">
            {origin && origin !== input.tree.program.code ? origin + " → " : ""}
            {n ? t("BSN preparation", "护理申请准备") : input.tree.program.code}
          </strong>
          <span className="text-meta font-medium tabular-nums">
            {n
              ? t(
                  n.completed +
                    "/7 complete · " +
                    n.inProgress +
                    " in progress · " +
                    n.planned +
                    " planned",
                  n.completed +
                    "/7 已完成 · " +
                    n.inProgress +
                    " 在修 · " +
                    n.planned +
                    " 计划",
                )
              : next.title}
          </span>
        </span>
        <Iconify
          iconify="lucide:chevron-down"
          size={16}
          className="transition-transform group-open/phase:rotate-180"
        />
      </summary>
      <div className="grid min-w-0 gap-2.5 border-t border-[#c8dfd7] p-3 text-control">
        {origin && (
          <FieldLinks code={input.tree.program.code} locale={locale} />
        )}
        {n && (
          <>
            <div className="grid min-w-0 gap-1.5 @min-[600px]/ref:grid-cols-2 @min-[980px]/ref:grid-cols-4">
              {n.groups.map((g, i) => (
                <details
                  key={g.name}
                  data-prerequisite={g.name}
                  className="group/req min-w-0 rounded-lg bg-card text-meta open:ring-1 open:ring-[#8bbdae]"
                >
                  <summary className="grid min-h-14 cursor-pointer list-none gap-1 rounded-lg px-3 py-2 focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="flex min-w-0 flex-wrap items-center gap-1">
                      <strong className="flex-1">{labels[g.name]}</strong>
                      <span
                        className={
                          g.state === "completed"
                            ? "font-semibold text-success"
                            : g.state === "planned"
                              ? "text-[#345f91]"
                              : "text-[#815314]"
                        }
                      >
                        {words[g.state]}
                      </span>
                      <Iconify
                        iconify="lucide:chevron-down"
                        size={14}
                        className="transition-transform group-open/req:rotate-180"
                      />
                    </span>
                    <span className="wrap-anywhere text-muted-foreground">
                      {g.state === "missing"
                        ? t("See accepted options", "查看可选课程")
                        : g.codes.join(" + ")}
                      {g.term && " · " + term(g.term)}
                    </span>
                  </summary>
                  <div className="mx-3 border-t border-border py-2">
                    {t(
                      "Complete one option at C+ or above",
                      "任选一组，每门至少 C+",
                    )}
                    <ul className="m-0 mt-1 grid gap-1 ps-4">
                      {n.alternatives[i].map((a) => (
                        <li key={a.join("+")} className="wrap-anywhere">
                          {a.join(" + ")}
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              ))}
              <div className="grid content-center gap-0.5 rounded-lg bg-[#245e54] px-3 py-2 text-meta text-white">
                <strong>
                  {t("Earned", "已修")} {n.earnedHours} / 30
                </strong>
                <span>
                  {t("Combined GPA", "合并 GPA")} ≥ 3.2 ·{" "}
                  {n.combinedGpa === "met"
                    ? t("Met", "已达标")
                    : n.combinedGpa === "unmet"
                      ? t("Below minimum", "未达标")
                      : t("Unverified", "未核实")}
                </span>
              </div>
            </div>
            <p className="m-0">
              {!n.move
                ? t(
                    "Add a Columbus move for the three-year nursing sequence.",
                    "三年护理专业课须到哥伦布就读，请在排课设置中选择转校学期。",
                  )
                : n.first && n.finish
                  ? t(
                      "If admitted, the earliest projected sequence is ",
                      "按当前计划，若录取，专业阶段最早为 ",
                    ) +
                    term(n.first) +
                    " – " +
                    term(n.finish)
                  : t(
                      "Plan the seven prerequisites and 30 credits before the autumn intake.",
                      "先安排七类先修和 30 学分，再申请秋季入读。",
                    )}
            </p>
            <p className="m-0 text-meta">
              {n.preNursing
                ? t(
                    "Check whether Pre-Nursing was effective by the first Friday of spring.",
                    "请确认预护理是否在春季首个周五前生效。",
                  )
                : t(
                    "Pre-Nursing priority requires declaration by the first Friday of spring. Contact your regional advisor or use the Columbus form. You can also apply without priority.",
                    "春季首个周五前转入预护理可获优先审核。分校联系当地顾问，主校填转专业表。未获优先资格也可以申请。",
                  )}
            </p>
            {!n.preNursing && (
              <p className="m-0 text-meta">
                {t(
                  "Pre-Nursing change · 12 college credits and OSU GPA ≥ 3.2. Confirm transfer hours with advising.",
                  "转入预护理 · 12 个大学学分和 OSU GPA ≥ 3.2。有转学分时请核实适用范围。",
                )}
              </p>
            )}
          </>
        )}
        {status
          .filter((x) => !n || x.id !== "transition-nursing")
          .concat(steps.slice(0, 1))
          .map((x) => (
            <p key={x.id} className="m-0 text-meta">
              {x.detail}
            </p>
          ))}
        {next && (
          <a
            href={
              n
                ? "https://nursing.osu.edu/degrees-programs/second-year-enrollment"
                : next.source
            }
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-10 w-fit items-center gap-1 font-semibold underline underline-offset-4"
          >
            {n
              ? n.window === "open"
                ? t("Apply by ", "本轮申请截止 ") + n.deadline
                : n.window === "closed"
                  ? t(
                      "AU27 closed · check next cycle",
                      "2027 秋已截止 · 查后续轮次",
                    )
                  : t("BSN prerequisites", "护理申请条件")
              : t("Read OSU guidance", "查看学校说明")}
            <Iconify iconify="lucide:arrow-up-right" size={15} />
          </a>
        )}
      </div>
    </details>
  );
}
