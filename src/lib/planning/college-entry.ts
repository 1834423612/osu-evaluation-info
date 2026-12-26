import { programSteps } from "./transition-programs.ts";
import { nursingPath, transitionNotes } from "./transition-guidance.ts";
import {
  fisherEvidence,
  majorEvidence,
  schoolEvidence,
} from "./college-entry-evidence.ts";
import type { Locale } from "../i18n.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { isBachelorProgram } from "./degree-policy.ts";
import { homeFor } from "./study-campus.ts";
import {
  architectureEntry,
  engineeringEntry,
} from "./college-entry-engineering.ts";
import { artsEntry } from "./college-entry-arts.ts";
import { healthEntry } from "./college-entry-health.ts";
import {
  rule,
  campusChange,
  declaration,
  directory,
  transfers,
  transferReview,
  advising,
  type EntryRule,
} from "./college-entry-rules.ts";

import sources from "./college-entry-snapshot.json" with { type: "json" };
import { classifyEntry } from "./entry-applicability.ts";
const { external } = sources;

function businessEntry(code: string) {
  if (code === "GENLBUS-BS")
    return [
      rule(
        "business-management",
        "https://fisher.osu.edu/undergraduate/academics/specializations/business-management",
        "Regional Business Management",
        "分校商业管理方向",
        "Lima, Mansfield, Marion and Newark offer this specialization with regional prerequisites. Ask your campus advisor about entry and onboarding before using the Columbus route.",
        "该方向在 Lima、Mansfield、Marion 和 Newark 开设，另有分校先修要求。请先向所在分校顾问确认录取和入院手续。",
      ),
    ];
  const [onboard, eligibility, windows] = fisherEvidence();
  const notes = [
    onboard,
    rule(
      "fisher-campus",
      sources.urls.fisher,
      "Regional campus to Columbus",
      "从分校转入 Columbus",
      "Apply to Fisher and request a campus change separately. If already admitted to a Fisher business major, skip reapplying and meet your advisor. Newark uses the Carmen Campus Change Module. Lima, Mansfield and Marion require a regional advising meeting.",
      "转校区和申请 Fisher 专业需分别办理。已获 Fisher 商科专业录取者无需重申专业，请与顾问办理转校区。Newark 学生完成 Carmen 转校区模块，Lima、Mansfield 和 Marion 学生须与分校顾问面谈。",
    ),
    eligibility,
    windows,
    rule(
      "fisher-transfer",
      sources.urls.external,
      "External transfer to Columbus",
      "从外校转入 Columbus",
      `Direct review requires ${external.hours} post-high-school hours, combined GPA ${external.gpa} and posted equivalents for ENGLISH 1110 and MATH 1131 or 1151 with C or higher. International transfers must have fewer than ${external.internationalMaxExclusive} hours. Submit transfer materials online after admission.`,
      `直录审核要求高中毕业后修满 ${external.hours} 学分、合并 GPA 达 ${external.gpa}，ENGLISH 1110 和 MATH 1131 或 1151 等效学分须已入账且均达 C。国际转学生须少于 ${external.internationalMaxExclusive} 学分。获录取后须在线提交转学分材料。`,
    ),
  ];
  if (code === "AVIAMGT-BS")
    notes.splice(
      1,
      0,
      rule(
        "flight-exclusion",
        "https://aviation.osu.edu/getting-flight-slot",
        "Aviation Management and flight slots",
        "航空管理与飞行训练名额",
        "Business Aviation Management students are ineligible for OSU flight slots. Check the eligible degree routes before planning flight labs.",
        "商学院航空管理方向无资格申请 OSU 飞行训练名额。安排飞行实验课前请核对可申请的学位路径。",
      ),
    );
  return notes;
}

function educationEntry(code: string) {
  const notes = [];
  if (code === "SPRTIND-BS")
    notes.push(
      rule(
        "sport",
        directory + "152",
        "Sport Industry pre-major",
        "体育产业预专业",
        "Complete 12 hours with a 2.75 GPA for automatic progression into the major.",
        "修满 12 学分且 GPA 达 2.75 后自动进入正式专业。",
      ),
    );
  if (code === "EXERSCI-BS")
    notes.push(
      rule(
        "exercise",
        directory + "60",
        "Exercise Science pre-major",
        "运动科学预专业",
        "For automatic progression earn a 2.75 GPA and at least C− in ENGLISH 1110, MATH 1148 or higher, BIOLOGY 1113 and CHEM 1210 and 1220.",
        "自动转入正式专业须 GPA 达 2.75，且 ENGLISH 1110、MATH 1148 或更高课程、BIOLOGY 1113、CHEM 1210 和 1220 均达 C−。",
      ),
    );
  if (code === "HUNUTR-BS")
    notes.push(
      rule(
        "nutrition",
        transfers,
        "Human Nutrition transfer entry",
        "从外校转入人类营养学",
        "Transfers enter as pre-majors. Ask EHE to confirm the admission steps for your intended specialization before planning the professional sequence.",
        "转学生先进入预专业。安排专业课程前请向 EHE 确认所选方向的录取步骤。",
      ),
    );
  notes.push(
    rule(
      "education",
      "https://ehe.osu.edu/current-ehe-undergraduate-students/advising-basics/declaring-major-minor",
      "Declaring an EHE major",
      "申报教育与人类生态学院专业",
      "Meet with an EHE advisor first. Confirm whether your program requires a competitive application or advances you automatically after course and GPA requirements.",
      "须先与 EHE 顾问面谈，核对所属项目需竞争申请，还是在满足课程和 GPA 条件后自动转入。",
    ),
  );
  return notes;
}

function programEntry(
  college: string,
  code: string,
  regional: boolean,
): EntryRule[] {
  switch (college) {
    case "Business":
      return businessEntry(code);
    case "Engineering":
      return engineeringEntry(code, regional);
    case "Architecture":
      return architectureEntry(code, regional);
    case "Arts & Sciences":
    case "Arts and Sciences":
      return artsEntry(code, regional);
    case "Education and Human Ecology":
      return educationEntry(code);
    case "Agricultural Tech. Institute":
      return [
        rule(
          "ati",
          "https://ati.osu.edu/sites/ati/files/site-library/site-documents/Academic_Affairs/Campus%20Change%20Request%20Form%20-%20ATI%20Updated%20July%2020.pdf",
          "ATI to Columbus",
          "从 ATI 转往 Columbus",
          "If continuing in Columbus, ask the ATI transition counselor to review the campus change request and the destination college’s requirements before your registration window. Confirm the current form and timing.",
          "如计划转往 Columbus，请在选课窗口开启前联系 ATI 转校区顾问，核对转校申请和目标学院条件，并确认最新表格与办理时间。",
        ),
      ];
    case "Agriculture":
      return [
        ...(code === "PGM-BS"
          ? [
              rule(
                "golf",
                directory + "136",
                "Professional Golf Management pre-major",
                "职业高尔夫管理预专业",
                "Pass Introduction to PGM and document a USGA 18-hole handicap of 10 or better to enter the major. Finish in Columbus and plan five internship semesters.",
                "须通过 PGM 导论，并证明 USGA 18 洞差点不高于 10。学位须在 Columbus 完成，另需安排五个实习学期。",
              ),
            ]
          : []),
        rule(
          "cfaes",
          declaration,
          "Changing to CFAES in Columbus",
          "在 Columbus 转入农学院",
          "Schedule a declaration appointment with a CFAES academic counselor. You need an OSU GPA of at least 2.0.",
          "须预约 CFAES 学业顾问办理专业申报，OSU 累计 GPA 至少 2.0。",
        ),
      ];
    case "Environment & Natural Resource":
      return [
        rule(
          "senr",
          declaration,
          "Changing to SENR in Columbus",
          "在 Columbus 转入环境与自然资源学院",
          "Contact SENR advising to declare the major. A minimum 2.0 OSU GPA applies to current Columbus students.",
          "请联系 SENR 顾问办理专业申报。Columbus 在校生的 OSU 累计 GPA 至少须达 2.0。",
        ),
      ];
    case "Undergraduate John Glenn Col, Public Affairs":
    case "Public Affairs":
      return [
        rule(
          "glenn-campus",
          "https://glenn.osu.edu/campus-change",
          "Completing a Glenn degree",
          "完成 Glenn 学院学位",
          "Both Glenn majors require a move to Columbus for regional students. Plan the transition with advising before upper-level courses.",
          "两个 Glenn 本科专业均须在 Columbus 完成。分校生请在修读高年级课程前与顾问安排转校区。",
        ),
        rule(
          "glenn",
          declaration,
          "Declaring Public Affairs in Columbus",
          "在 Columbus 申报公共事务专业",
          "Meet a Glenn advisor to declare. OSU lists no separate GPA cutoff for this declaration.",
          "请约 Glenn 学院顾问申报。OSU 未为此项申报另设 GPA 门槛。",
        ),
      ];
    case "Chase Center Civ, Culture, Soc":
      return [
        rule(
          "chase",
          transfers,
          "External transfers to the Chase Center",
          "从外校转入 Chase 中心",
          "OSU lists direct entry for admitted transfers to Civics. Confirm declaration and your degree plan with the Chase Center.",
          "OSU 列明，已录取的转学生可直接进入公民学专业。请向 Chase 中心确认专业登记和学位规划。",
        ),
        rule(
          "chase-change",
          advising,
          "Changing majors at OSU",
          "在 OSU 转专业",
          "Contact the intended advising unit through OnCourse or the Major Change Support Form to arrange a declaration appointment.",
          "请通过 OnCourse 或转专业协助表联系目标专业顾问，预约办理申报。",
        ),
      ];
    default:
      return healthEntry(college, code, regional);
  }
}

export type CollegeEntryNote = {
  id: string;
  title: string;
  detail: string;
  source: string;
};
/** The campus plan can prioritize reminders. Neither it nor a forecast of
 * admission establishes how a student entered or what they have completed. */
export function collegeEntry(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
): CollegeEntryNote[] {
  const p = input.tree.program;
  const ati = p.college === "Agricultural Tech. Institute";
  if (
    p.hold ||
    p.career !== "UGRD" ||
    p.category !== "major" ||
    (!ati && !isBachelorProgram(p))
  )
    return [];
  const regional = preview.terms.some(
    ({ term }) => homeFor(input, term) !== "COL",
  );
  const notes = programEntry(p.college, p.code, regional);
  if (p.code === "NURSING-BS") {
    const cycle = nursingPath(input, preview);
    const position = notes.findIndex((n) => n.id === "bsn");
    if (
      position !== -1 &&
      !(cycle?.appliesToCycle && cycle.window === "open")
    ) {
      notes[position] = rule(
        "bsn",
        notes[position].source,
        "Traditional BSN application",
        "传统 BSN 申请条件",
        "Check application and transcript dates for your intake. Review the age requirement, 3.2 combined GPA, 30 credits and seven prerequisite groups at C+ or above. Transfer courses must be direct equivalents.",
        "按目标年份查看申请和成绩单截止日。请核对年龄要求、合并 GPA 3.2、30 学分及七类先修课每门至少 C+。转学分必须直接等效。",
      );
    }
  }
  const schools = schoolEvidence(p.college);
  if (!notes.length && !schools.length) return [];
  const specific = ati ? [] : majorEvidence(p);
  if (notes[0]?.id === "asc" || notes[0]?.id === "education")
    notes.unshift(...specific);
  else notes.push(...specific);
  if (!notes.length) notes.push(...schools);
  else if (!ati && p.college !== "Business")
    notes.push(
      ...schools.filter((s) => !notes.some((n) => n.source === s.source)),
    );
  if (!notes.length) return [];
  const regionalDegree = ["ENGTECH-BS", "GENLBUS-BS"].includes(p.code);
  if (regional && !regionalDegree) notes.push(campusChange);
  if (
    !ati &&
    !regionalDegree &&
    !notes.some((n) => n.source === transfers || n.id === "fisher-transfer") &&
    !["BIOMSCI-BS", "VISSCI-BS"].includes(p.code)
  )
    notes.push(transferReview);
  return notes.map((n) => ({ id: n.id, source: n.source, ...n[locale] }));
}

export function entryGuidance(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
) {
  const groups = classifyEntry(
    collegeEntry(input, preview, locale),
    input,
    preview,
    locale,
  );
  groups.relevantNow.unshift(
    ...transitionNotes(input, preview, locale),
    ...programSteps(input, preview, locale),
  );
  return groups;
}
/** V2 and the displayed review omit unrelated routes. V1 keeps its original order. */
export function relevantEntry(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
) {
  const { relevantNow, upcoming } = entryGuidance(input, preview, locale);
  return [...relevantNow, ...upcoming];
}
