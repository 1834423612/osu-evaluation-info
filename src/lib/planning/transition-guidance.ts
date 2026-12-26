import { localizedTermCode, type Locale } from "../i18n.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import type { CollegeEntryNote } from "./college-entry.ts";
import {
  explorationTerms,
  hasOfficialProgram,
  transitionOrigin,
} from "./program-stage.ts";
import snapshot from "./exploration-snapshot.json" with { type: "json" };
import { nursingEntry, nursingPrerequisites } from "./nursing-entry.ts";
import { academicRows } from "./academic-evidence.ts";
import { semesterCatalogCode } from "./simulation.ts";
import {
  limitedEngineering,
  transitionClock,
  engineeringDeadline,
} from "./transition-policy.ts";
import { homeFor } from "./study-campus.ts";
import { planningHorizon } from "./degree-policy.ts";

export function nursingPath(input: StudyInput, preview: StudyPlan) {
  if (!["NURSING-BS", "NUR-PRE"].includes(input.tree.program.code)) return null;
  const picks = preview.picks.map((p) => ({
    code: p.code,
    term: p.term,
    hours: p.credits ?? p.estimatedHours ?? 0,
  }));
  const existing = new Map(
    (preview.matches ?? [])
      .filter((m) => m.status === "planned")
      .map((m) => [m.courseId, m]),
  );
  if (existing.size && !preview.blockedByExisting)
    for (const { course, term } of academicRows(input.plan)) {
      const match = course.id && existing.get(course.id);
      if (
        !match ||
        course.userStatus ||
        course.status !== "planned" ||
        course.repeated ||
        course.evidenceRole !== "observation" ||
        match.code !== course.subject + " " + course.number ||
        !/^(?:Autumn|Spring|Summer)20\d\d$/.test(term) ||
        semesterCatalogCode(term) !== match.term ||
        !preview.terms.some((row) => row.term === match.term)
      )
        continue;
      picks.push({
        code: match.code,
        term: match.term,
        hours: course.credits ?? 0,
      });
    }
  const assessment = nursingEntry(input, picks);
  if (!assessment || assessment.admitted) return null;
  const goal = input.options.specialization;
  const ready =
    assessment.combinedGpa === "unmet"
      ? null
      : assessment.earliestAutumn &&
          goal?.endsWith("8") &&
          goal > assessment.earliestAutumn
        ? goal
        : assessment.earliestAutumn;
  const move = preview.terms.find(
    (t) => homeFor(input, t.term) === "COL",
  )?.term;
  // The first possible autumn on campus is independent of the degree audit.
  const dates = preview.terms.map((t) => t.term).sort();
  const first =
    ready && move
      ? (dates.find(
          (t) =>
            t >= ready &&
            t.endsWith("8") &&
            homeFor(input, t) === "COL" &&
            dates
              .filter((u) => u >= t)
              .every((u) => homeFor(input, u) === "COL"),
        ) ??
        (ready > dates.at(-1)! && homeFor(input, dates.at(-1)!) === "COL"
          ? ready
          : null))
      : null;
  const finish =
    first && first <= "1968" ? planningHorizon(first, 6, false).at(-1) : null;
  return {
    ...assessment,
    // The published date belongs only to this entering class. A later
    // transfer or an incomplete route cannot inherit a past application.
    appliesToCycle: first === assessment.publishedIntake,
    first,
    finish,
    move,
    alternatives: nursingPrerequisites(input.tree),
  };
}
export function transitionNotes(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
  n = nursingPath(input, preview),
) {
  const { options, tree, plan } = input;
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const term = (code: string) => localizedTermCode(code, locale);
  const notes: CollegeEntryNote[] = [];
  const origin = transitionOrigin(plan);
  const exp = options.exploration;
  const target = tree.program.code;
  const official = hasOfficialProgram(plan, target);
  if (official && target !== "NUR-PRE") return notes;
  const conditional = preview.picks.filter(
    (p) => p.conditional && p.review?.includes(target),
  );
  if (
    conditional.length &&
    !preview.gaps?.some((g) => g.kind === "campus" && g.path === "0")
  ) {
    const first = term(conditional.map((p) => p.term).sort()[0]);
    notes.push({
      id: "transition-conditional",
      title: t("Conditional on entry", "转入后可修"),
      detail: t(
        "The plan assumes entry by " +
          first +
          " for " +
          conditional.length +
          " courses. Delaying admission can move these courses and their prerequisites.",
        "有 " +
          conditional.length +
          " 门课按 " +
          first +
          " 前已获录取试排。录取推迟时，相关课程与后续课需要顺延。",
      ),
      source: "https://ugeducation.osu.edu/advising/students/change-your-major",
    });
  }
  if (
    (exp && snapshot.tracks.some((r) => r.code === exp.code)) ||
    origin?.stage === "exploration"
  ) {
    const last = exp ? explorationTerms(exp.start, exp.role).at(-1) : undefined;
    const periods = snapshot.timeline;
    notes.push({
      id: "transition-exp",
      title: t("University Exploration → degree", "从探索方向转入授位专业"),
      detail: last
        ? t(
            "Last EXP term for this entry route: ",
            "按所选身份推算，EXP 最后一学期为 ",
          ) +
          term(last) +
          t(
            ". Summer does not count. Plan a declaration or an alternate major before then.",
            "。暑期不计，提前安排申报或备选专业。",
          )
        : t(
            "Count from entry to EXP, excluding summers. First-year students have " +
              periods.firstYear +
              " terms, first-year honors students and athletes " +
              periods.honorsOrAthlete +
              ", and students entering EXP by campus change, transfer or major change " +
              periods.change +
              ".",
            "从进入 EXP 的学期起算，暑期不计。普通新生 " +
              periods.firstYear +
              " 学期，荣誉新生或校队新生 " +
              periods.honorsOrAthlete +
              " 学期，转校区、外校或换专业进入 EXP 则为 " +
              periods.change +
              " 学期。",
          ),
      source: snapshot.urls.timeline,
    });
  }
  if (n) {
    const count = n.completed + "/7";
    const stages = t(
      "Completed " +
        count +
        " · In progress " +
        n.inProgress +
        " · Planned " +
        n.planned +
        ". ",
      "已完成 " +
        count +
        " · 在修 " +
        n.inProgress +
        " · 计划修读 " +
        n.planned +
        "。",
    );
    const when =
      n.appliesToCycle && n.window === "open"
        ? t(
            term(n.publishedIntake) +
              " application deadline · " +
              n.deadline +
              ". ",
            term(n.publishedIntake) + "申请截止 " + n.deadline + "。",
          )
        : t(
            "Check the application dates for your intake. ",
            "按目标入读年份查询申请日期。",
          );
    const route = !n.move
      ? t(
          "Plan a move to Columbus before starting the BSN.",
          "须先安排转至哥伦布，才能开始 BSN 专业阶段。",
        )
      : n.first && n.finish
        ? t(
            "If admitted for " +
              term(n.first) +
              ", the three-year sequence runs through " +
              term(n.finish) +
              ".",
            "若获 " +
              term(n.first) +
              " 录取，三年专业序列预计至 " +
              term(n.finish) +
              "。",
          )
        : t(
            "The three-year Columbus sequence starts in autumn after admission.",
            "录取后从秋季开始在哥伦布修读三年专业序列。",
          );
    notes.push({
      id: "transition-nursing",
      title: t("Traditional BSN · preparation", "传统护理 BSN · 申请准备"),
      detail:
        stages +
        when +
        route +
        t(
          " Admission is competitive. Pre-Nursing gives priority only if declared by the spring cutoff.",
          " 录取需竞争。春季截止日前申报预护理可获优先审核，其他学生也可申请。",
        ),
      source: "https://nursing.osu.edu/degrees-programs/second-year-enrollment",
    });
  }
  const deadline = engineeringDeadline(options.degree?.entry);
  if (
    limitedEngineering.has(target) &&
    deadline &&
    options.entryPath !== "external_transfer" &&
    (origin || exp || options.entryPath === "current_osu")
  ) {
    const past = transitionClock(input);
    const regional = input.catalog.campus !== "COL";
    const move = preview.terms.find(
      (row) => homeFor(input, row.term) === "COL",
    )?.term;
    const late = regional && (!move || move.slice(1, 3) > deadline.slice(2, 4));
    notes.push({
      id: "transition-engineering",
      title: t(
        "Request to Enroll · limited capacity",
        "限额工程专业 · Request to Enroll",
      ),
      detail:
        t(
          "For current students outside Engineering, the second spring deadline is ",
          "工程学院外在校生，按入学学期推算最晚申请日为 ",
        ) +
        deadline +
        (past
          ? t(
              ". This window has passed. Ask Engineering about other routes.",
              "。已过常规窗口，联系工程学院核对其他入口。",
            )
          : late
            ? t(
                ". The planned move misses that window. Check an earlier summer or autumn move and submit both requests.",
                "。计划转校时间无法衔接。请考虑更早的夏季或秋季转校，并分别提交两份申请。",
              )
            : regional
              ? t(
                  ". Apply for the major and the corresponding summer or autumn move separately.",
                  "。专业申请和相应夏季或秋季转校须分开办理。",
                )
              : t(
                  ". Check your cohort and submit the program request.",
                  "。按适用年级提交学院申请。",
                )),
      source: "https://advising.engineering.osu.edu/enroll-engineering-program",
    });
  }
  return notes;
}
