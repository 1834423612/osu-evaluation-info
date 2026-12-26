import { localizedTermCode, type Locale } from "../i18n.ts";
import { academicRows, disputedAttempts } from "./academic-evidence.ts";
import type { CollegeEntryNote } from "./college-entry.ts";
import { isBachelorProgram } from "./degree-policy.ts";
import { effectiveGrade, meetsMinimum } from "./final-grades.ts";
import { hasOfficialProgram, transitionOrigin } from "./program-stage.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { semesterCatalogCode } from "./simulation.ts";
import { homeFor } from "./study-campus.ts";

const sources = {
  data: "https://data-analytics.osu.edu/major/apply",
  dataPre:
    "https://data-analytics.osu.edu/future-students/current-osu-students",
  neuro: "https://neurosciencemajor.osu.edu/neuroscience-major-requirements",
  exercise: "https://undergrad.osu.edu/majors-and-academics/majors/detail/60",
  public: "https://cph.osu.edu/future-students/undergraduate-admissions",
  campus:
    "https://cph.osu.edu/students/undergraduate/student-handbook/admissions",
  design: "https://design.osu.edu/undergrad/majors",
  sport: "https://ehe.osu.edu/undergraduate/sport-industry",
  communication: "https://comm.osu.edu/undergraduate/pre-major/declaring",
  architecture: "https://knowlton.osu.edu/changing-your-major",
};
export const programSources: string[] = Object.values(sources);
type Translate = (en: string, zh: string) => string;
const termCode = /^1\d{2}[248]$/;
type StepState =
  "recorded" | "late" | "planned" | "progress" | "review" | "low";
type Course = {
  code: string;
  term?: string;
  campus?: string;
  state: StepState;
  earned?: number;
  grade?: ReturnType<typeof effectiveGrade>;
};
type Basket = [label: string, ...alternatives: string[]];

// Only a direct, uncontested institutional attempt can count toward the
// displayed grade threshold. A placement, transfer or undated equivalent
// may help plan next steps, but it cannot turn into a posted OSU grade.
function courses(input: StudyInput, preview: StudyPlan) {
  const conflicts = disputedAttempts(input.plan);
  const result: Course[] = [];
  for (const { course, semester, term } of academicRows(
    input.plan,
    conflicts,
    "workload",
  )) {
    if (
      !course.subject ||
      !course.number ||
      course.kind !== "course" ||
      course.evidenceRole !== "observation" ||
      course.status === "withdrawn" ||
      course.status === "dropped"
    )
      continue;
    const code = course.subject + " " + course.number;
    const when = /^(Autumn|Spring|Summer)20\d\d$/.test(term)
      ? semesterCatalogCode(term)
      : undefined;
    let state: StepState = "review";
    let earned: number | undefined;
    let grade: Course["grade"];
    if (when && !semester.campusConflict && !conflicts.has(code + "|" + term)) {
      if (course.status === "planned") state = "planned";
      else if (course.status === "in-progress") state = "progress";
      else if (semester.creditOrigin === "institutional") {
        if (course.status === "completed" && course.credits !== 0) {
          grade = effectiveGrade(course);
          if (course.credits && course.credits > 0 && course.credits <= 99)
            earned = course.credits;
          state = "recorded";
        } else if (course.status === "failed") state = "low";
      }
    }
    result.push({
      code,
      term: when,
      campus: semester.campus ?? undefined,
      state,
      earned,
      grade,
    });
  }
  for (const p of preview.picks) {
    if (termCode.test(p.term))
      result.push({
        code: p.code,
        term: p.term,
        campus: p.campus ?? homeFor(input, p.term),
        state: "planned",
      });
  }
  return result;
}

// A partial transcript supplies a lower bound, never proof of a shortfall.
// Do not add an aggregate to the same courses or treat a pass as a letter grade.
function knownHours(
  rows: Course[],
  minimum: number,
  reported?: number,
  gradedOnly = false,
) {
  const byCode = new Map<string, number>();
  for (const row of rows) {
    if (!row.earned || (gradedOnly && !meetsMinimum(row.grade, "D"))) continue;
    byCode.set(row.code, Math.max(byCode.get(row.code) ?? 0, row.earned));
  }
  const observed = Array.from(byCode.values()).reduce((n, h) => n + h, 0);
  if (reported !== undefined) return reported < observed ? undefined : reported;
  return observed >= minimum ? observed : undefined;
}

function status(row: Course, minimum?: string, cutoff?: string): StepState {
  if (row.state === "review" || row.state === "low") return row.state;
  if (row.state === "recorded" && minimum) {
    const met = meetsMinimum(row.grade, minimum);
    if (met !== true) return met === false ? "low" : "review";
  }
  return cutoff && row.term && row.term > cutoff ? "late" : row.state;
}

// The Data Analytics application requires the previous spring for autumn,
// previous autumn for summer and previous summer for spring. Never substitute
// the first semester at university for an intended admission semester.
function dataCutoff(admission?: string) {
  if (!admission || !termCode.test(admission)) return;
  const year = Number(admission.slice(0, 3));
  if (admission.endsWith("8")) return year + "2";
  if (year === 100) return;
  return year - 1 + (admission.endsWith("4") ? "8" : "4");
}

function designStep(
  input: StudyInput,
  preview: StudyPlan,
  t: Translate,
  locale: Locale,
) {
  const allowed = (campus?: string) => campus === "NWK" || campus === "COL";
  const first = preview.terms
    .map((r) => r.term)
    .sort()
    .find(
      (term) =>
        termCode.test(term) &&
        term.endsWith("8") &&
        allowed(homeFor(input, term)),
    );
  const studios = courses(input, preview).filter(
    (row) => row.code === "DESIGN 2110" || row.code === "DESIGN 2310",
  );
  const compatible = studios.filter(
    (row) =>
      row.term?.endsWith("8") &&
      allowed(row.campus) &&
      ["recorded", "planned", "progress"].includes(row.state),
  );
  const pair = compatible.find((a) =>
    compatible.some(
      (b) => a.code !== b.code && a.term === b.term && a.campus === b.campus,
    ),
  );
  const term = pair?.term ?? first;
  const where = term
    ? localizedTermCode(term, locale) +
      " · " +
      (pair?.campus ?? homeFor(input, term))
    : t(
        "No autumn at Columbus or Newark",
        "规划中缺少哥伦布或纽瓦克的秋季学期",
      );
  const action = pair
    ? t("Studios paired", "基础课已同排")
    : studios.length
      ? t("Check term and campus", "检查学期和校区")
      : t("Plan both studios", "同排两门基础课");
  return {
    id: "steps-design",
    source: sources.design,
    title: where,
    detail:
      action +
      " · DESIGN 2110 + 2310. " +
      t(
        "After selection, start in autumn at Columbus or Newark. Apply with a portfolio in spring.",
        "入选后在哥伦布或纽瓦克秋季开始，春季提交作品集申请。",
      ),
  };
}

export function programSteps(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
): CollegeEntryNote[] {
  const {
    tree: { program },
    options,
    plan,
  } = input;
  const code = program.code;
  if (
    program.hold ||
    !isBachelorProgram(program) ||
    options.entryPath === "external_transfer" ||
    options.specialization === "admitted" ||
    options.degree?.admission === "admitted" ||
    hasOfficialProgram(plan, code) ||
    (!options.exploration &&
      !transitionOrigin(plan) &&
      options.entryPath !== "current_osu")
  )
    return [];
  const t: Translate = (en, zh) => (locale === "zh" ? zh : en);
  const evidence = options.entryEvidence;
  let cached: Course[] | undefined;
  const records = () => (cached ??= courses(input, preview));
  function threshold(
    label: string,
    value: number | undefined,
    minimum: number,
    max = 999,
  ) {
    const status =
      value === undefined || !Number.isFinite(value) || value < 0 || value > max
        ? t("Verify", "待核对")
        : value >= minimum
          ? t("On record", "达到")
          : t("Below", "低于");
    return status + " " + label;
  }
  const gpa = (n: string) =>
    threshold("GPA " + n, evidence?.osuGpa, Number(n), 4);
  const graded = () =>
    threshold(
      t("12 graded OSU credits", "12 OSU 计分学分"),
      knownHours(records(), 12, evidence?.gradedOsuHours, true),
      12,
    );
  const osu = (minimum: number) =>
    threshold(
      minimum + t(" OSU credits", " OSU 学分"),
      knownHours(records(), minimum, evidence?.osuHours),
      minimum,
    );
  function note(
    id: keyof typeof sources,
    title: string,
    detail: string,
  ): CollegeEntryNote {
    return { id: "steps-" + id, source: sources[id], title, detail };
  }
  function checklist(
    id: keyof typeof sources,
    baskets: Basket[],
    minimum: string | undefined,
    action: string,
    cutoff?: string,
  ) {
    const observed = records();
    const labels = {
      low: t("Below grade", "低于成绩要求"),
      progress: t("In progress", "在修"),
      planned: t("Planned", "计划修读"),
      late: t("Too late", "超过先修截止"),
      review: t("Verify", "需核实"),
      missing: t("Not found", "未见记录"),
    };
    const pending = new Map<string, string[]>();
    let recorded = 0;
    for (const [name, ...codes] of baskets) {
      const outcomes = new Set(
        observed
          .filter((c) => (codes.length ? codes : [name]).includes(c.code))
          .map((c) => status(c, minimum, cutoff)),
      );
      if (outcomes.has("recorded")) {
        recorded++;
        continue;
      }
      // Course numbers alone cannot grant equivalence. Flag higher candidates
      // for review rather than telling a student that no coursework exists.
      const higher = /^([A-Z]+) (\d{4})\+$/.exec(name);
      if (
        higher &&
        observed.some(
          (c) =>
            c.code.startsWith(higher[1] + " ") &&
            Number.parseInt(c.code.split(" ")[1], 10) > Number(higher[2]),
        )
      )
        outcomes.add("review");
      const state =
        (["progress", "planned", "late", "review", "low"] as const).find((s) =>
          outcomes.has(s),
        ) ?? "missing";
      const label = labels[state];
      pending.set(label, [...(pending.get(label) ?? []), name]);
    }
    const count = recorded + "/" + baskets.length;
    const grade = minimum ? " ≥ " + minimum.replace("-", "−") : "";
    return note(
      id,
      t("Prerequisites on record", "先修进度") +
        " · " +
        count +
        (grade ? " ·" + grade : ""),
      [
        ...Array.from(
          pending,
          ([status, list]) => status + " " + list.join(", "),
        ),
        action,
      ].join(" · "),
    );
  }
  switch (code) {
    case "DATA-BS": {
      const cutoff = dataCutoff(
        options.specialization ?? options.degree?.admission,
      );
      const by = cutoff
        ? t("Complete by ", "最迟完成于 ") +
          localizedTermCode(cutoff, locale) +
          " · "
        : "";
      return [
        checklist(
          "data",
          [
            ["CSE 2221+", "CSE 2221"],
            [
              "MATH 1152/1172/2153/2568" + t(" or ", " 或 ") + "STAT 3201",
              "MATH 1152",
              "MATH 1172",
              "MATH 2153",
              "MATH 2568",
              "STAT 3201",
            ],
          ],
          "C-",
          by +
            t(
              "Verify higher CSE courses with OSU.",
              "更高阶 CSE 课程由学校核对。",
            ),
          cutoff,
        ),
        note(
          "dataPre",
          t("Data Analytics · information session", "数据分析 · 专业说明会"),
          t(
            "Attend the session. If you declare the pre-major, apply within two full semesters, excluding summer.",
            "先参加说明会。若申报预专业，应在两个完整学期内申请，不计暑期。",
          ),
        ),
      ];
    }
    case "NEURO-BS":
      return [
        checklist(
          "neuro",
          [
            [
              "NRO 1100(H)",
              "NRO 1100",
              "NRO 1100H",
              "NEUROSC 1100",
              "NEUROSC 1100H",
            ],
            ["PSYCH 3313"],
            ["NEUROSC 3000"],
          ],
          "B",
          [
            gpa("3.0"),
            graded(),
            threshold(
              t("24 total credits", "24 总学分"),
              knownHours(
                records(),
                24,
                (evidence?.courseHours ?? 0) >= 24
                  ? evidence?.courseHours
                  : undefined,
              ),
              24,
            ),
            t(
              "Take NRO 1100(H) in the first pre-major term and finish within three semesters.",
              "预专业首学期修 NRO 1100(H)，3 学期内完成预专业。",
            ),
          ].join(" · "),
        ),
      ];
    case "EXERSCI-BS":
      return [
        checklist(
          "exercise",
          [
            [
              "ENGLISH 1110",
              "ENGLISH 1110",
              "ENGLISH 1110.01",
              "ENGLISH 1110.02",
              "ENGLISH 1110.03",
            ],
            [
              "MATH 1148+",
              "MATH 1148",
              "MATH 1150",
              "MATH 1151",
              "MATH 1152",
              "MATH 1172",
            ],
            ["BIOLOGY 1113"],
            ["CHEM 1210"],
            ["CHEM 1220"],
          ],
          "C-",
          gpa("2.75") +
            " · " +
            t(
              "Check other math equivalents with EHE.",
              "其他数学课请向 EHE 核实。",
            ),
        ),
      ];
    case "PUBHLTH-BS": {
      const regional = homeFor(input, options.start) !== "COL";
      return [
        checklist(
          regional ? "campus" : "public",
          [["PUBHLTH 2010"]],
          "C",
          [
            gpa("2.5"),
            regional ? osu(30) : graded(),
            regional
              ? t(
                  "Confirm the campus-change route with CPH.",
                  "向公共卫生学院核对转校区路径。",
                )
              : t(
                  "Ask CPH about the pre-major if short.",
                  "未达标可咨询公共卫生预专业。",
                ),
          ].join(" · "),
        ),
      ];
    }
    case "XMDDSN-BSD":
    case "VSLDSN-BSD":
    case "INTDSN-BSD":
    case "INDDSN-BSD":
      return [designStep(input, preview, t, locale)];
    case "COMM-BA":
    case "JOURNAL-BA":
      return [
        checklist(
          "communication",
          [["COMM 1100"], ["COMM 1101"]],
          "C-",
          t(
            "2026–27 cycle. Complete the Carmen module and apply for the major and specialization.",
            "2026–27 学年。完成 Carmen 说明模块，再申请正式专业和方向。",
          ),
        ),
      ];
    case "ARCH-BS":
    case "LARCH-BS":
      return [
        checklist(
          "architecture",
          [["KNOW 2300"], ["KNOW 2310"]],
          undefined,
          gpa("3.0") +
            " · " +
            t(
              "One graded OSU term. Apply while enrolled in both courses. Allow three years after admission.",
              "须在 OSU 完成一个计分学期。两课在修时可申请，录取后预留三年。",
            ),
        ),
      ];
    case "SPRTIND-BS":
      return [
        note(
          "sport",
          t("Sport Industry · progression", "体育产业 · 升入专业"),
          gpa("2.75") + " · " + osu(12),
        ),
      ];
    default:
      return [];
  }
}
