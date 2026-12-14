import { text as plannerText, type Locale } from "../i18n.ts";
import type { Plan } from "./model.ts";
import { requirementCoverage } from "./groups.ts";
import {referenceCoverages,referenceProgress} from "./reference-coverage.ts";
import { requirementCodes } from "./programs.ts";
import { isGraduationConstraint } from "./requirement-search.ts";
import { requirementProgress } from "./snapshots.ts";
import { semesterLabel, type BoardCourse } from "./workspace.ts";
import { academicRows } from "./academic-evidence.ts";
export type AuditMode = "official" | "planned" | "unknown";
export type Status =
  "completed" | "in-progress" | "planned" | "remaining" | "unknown";
export type CourseRef = { subject: string; number: string };
export type CourseOption = CourseRef & {
  title?: string;
  boardState?: BoardCourse["course"]["status"];
  term?: string;
  creditOrigin?: "transfer" | "exam";
  assignExisting?: boolean;
};
export type RuleView = {
  id: string;
  parentId: string | null;
  title: string;
  status: Status;
  source: "report" | "estimate";
  condition: string;
  courses: CourseOption[];
  assigned: number;
  constraint: boolean;
  placeholder?: boolean;
  evidence: string[];
};

type ImportedRule = Plan["requirements"][number];
function courseKey(course: CourseRef) {
  return course.subject + " " + course.number;
}

function ruleCondition(rule: ImportedRule, locale: Locale) {
  const label = (en: string, zh: string) => plannerText(locale, en, zh);
  const conditions: string[] = [];
  const ref = rule.referenceRule;
  if(ref?.check)conditions.push(label("Additional check","附加核查"));
  if(ref?.optional)conditions.push(label("If needed","视情况适用"));
  if(ref?.review)conditions.push(label("Review restrictions","须复核限制"));
  if(ref?.grade)conditions.push(label("Minimum grade ","最低成绩 ")+ref.grade);
  if(ref?.children && rule.kind!=="all")conditions.push((ref.exactChildren
    ? label("Exact number of subrequirements ","恰好满足子项 ")
    : label("Minimum subrequirements ","至少满足子项 "))+ref.children);
  if (rule.kind === "all")
    conditions.push(label("All of the following", "须全部满足"));
  if (
    rule.kind === "any" &&
    !ref?.children &&
    rule.minimumCourses === null &&
    rule.minimumCredits === null
  )
    conditions.push(label("Any of the following", "任选其一"));
  if (rule.minimumCourses !== null) {
    const n = rule.minimumCourses;
    conditions.push(
      label(
        `${ref?.exactCourses?"Exactly":"At least"} ${n} ${n === 1 ? "course" : "courses"}`,
        `${ref?.exactCourses?"恰好":"至少"} ${n} 门课`,
      ),
    );
  }
  if (rule.minimumCredits !== null) {
    const n = rule.minimumCredits;
    conditions.push(
      label(
        `${ref?.exactCredits?"Exactly":"At least"} ${n} ${n === 1 ? "credit" : "credits"}`,
        `${ref?.exactCredits?"恰好":"至少"} ${n} 学分`,
      ),
    );
  }
  return conditions.join(" · ");
}

function makeBoardIndex(plan: Plan) {
  const priority: Record<BoardCourse["course"]["status"], number> = {
    completed: 5,
    "in-progress": 4,
    planned: 3,
    unknown: 2,
    failed: 1,
    withdrawn: 1,
    dropped: 1,
  };
  const index = new Map<string, BoardCourse>();
  for (const row of academicRows(plan)) {
    const { subject, number, kind, status } = row.course;
    if (kind !== "course" || !subject || !number) continue;
    const key = courseKey({ subject, number });
    const previous = index.get(key);
    if (!previous || priority[status] > priority[previous.course.status])
      index.set(key, row);
  }
  return index;
}

export function auditProgramView(
  plan: Plan,
  program: Plan["programs"][number],
  locale: Locale,
) {
  const t = (en: string, zh: string) => plannerText(locale, en, zh);
  const roster = makeBoardIndex(plan);
  const optionTitles = new Map<string, string>();
  const originsById = new Map<string, Plan["semesters"][number]["creditOrigin"]>();
  for (const semester of plan.semesters) {
    for (const course of semester.courses) {
      if (course.id) originsById.set(course.id, semester.creditOrigin);
      if (course.evidenceRole === "option" && course.title && course.subject && course.number) {
        optionTitles.set(course.subject + " " + course.number, course.title);
      }
    }
  }
  const unavailable = [...roster]
    .filter(
      ([, row]) =>
        row.protectedRecord ||
        row.course.status === "completed" ||
        row.course.status === "in-progress" ||
        row.course.status === "planned",
    )
    .map(([code]) => code);
  const requirementGroups = new Set(
    (plan.schedule.groups ?? []).flatMap((group) =>
      group.kind === "requirement" && group.requirementId
        ? [group.requirementId]
        : [],
    ),
  );
  const placeholderIds = new Set(
    plan.semesters.flatMap((semester) =>
      semester.courses
        .filter((course) => course.id && course.kind === "placeholder")
        .map((course) => course.id),
    ),
  );
  const placeholderRules = new Set(
    plan.allocations
      .filter(
        (allocation) =>
          allocation.confirmed && placeholderIds.has(allocation.courseId),
      )
      .map((allocation) => allocation.requirementId),
  );
  const metadata: string[] = [];
  if (program.reference) metadata.push("BDP · "+program.reference.label+" · "+program.reference.edition);
  if (program.declaration === "undeclared")
    metadata.push(
      t("Intended program · not declared", "目标专业 · 未正式注册"),
    );
  if (program.declaration === "declared")
    metadata.push(t("Declared program", "已申报专业"));
  if (program.appliedVersion && !program.reference)
    metadata.push(t("Applied version ", "适用版本 ") + program.appliedVersion);
  if (program.catalogTerm)
    metadata.push(
      t("Catalog term ", "目录学期 ") +
        semesterLabel(program.catalogTerm, locale),
    );
  const precomputed=program.reference?referenceCoverages(plan,program.id):null;
  const rules: RuleView[] = plan.requirements
    .filter((rule) => rule.programId === program.id)
    .map((rule) => {
      const placement=precomputed?.get(rule.id);
      const coverage = placement??requirementCoverage(plan, rule.id);
      const assignedIds = new Set(coverage.courses.map(course => course.id));
      const courses: CourseOption[] = [
        ...new Map(
          requirementCodes(rule).map((option) => {
            const key = courseKey(option);
            const row = roster.get(key);
            const course: CourseOption = {
              subject: option.subject,
              number: option.number,
            };
            course.title = row?.course.title || optionTitles.get(key);
            if (row) {
              course.boardState = row.course.status;
              course.assignExisting = row.course.status === "planned" && !row.protectedRecord &&
                !!row.course.id && !assignedIds.has(row.course.id);
              course.term = semesterLabel(row.term, locale);
              const origin = row.semester.creditOrigin;
              if (origin === "transfer" || origin === "exam") course.creditOrigin = origin;
            }
            return [key, course] as const;
          }),
        ).values(),
      ];
      let status: Status;
      if (rule.reportedStatus&&!rule.referenceRule) {
        status = rule.reportedStatus;
      } else {
        const state = (placement?referenceProgress(placement):requirementProgress(plan, rule.id)).state;
        if (state === "satisfied") status = "completed";
        else if (
          state === "planned" ||
          (requirementGroups.has(rule.id) && coverage.fulfilled)
        )
          status = "planned";
        else status = state === "insufficient" ? "remaining" : "unknown";
      }
      const evidence: string[] = [];
      if (rule.page !== null)
        evidence.push(t(`Report page ${rule.page}`, `报告第 ${rule.page} 页`));
      if (coverage.count > 0 && coverage.credits > 0) {
        evidence.push(
          t(
            `Known assigned credits: ${coverage.credits}`,
            `已关联课程的已知学分 ${coverage.credits}`,
          ),
        );
      }
      for (const course of coverage.courses) {
        if (!course.subject || !course.number) continue;
        const key = courseKey({
          subject: course.subject,
          number: course.number,
        });
        const creditOrigin = course.id && originsById.get(course.id);
        if (creditOrigin === "transfer")
          evidence.push(`${key} · ${t("Transfer credit", "转学学分")}`);
        if (creditOrigin === "exam")
          evidence.push(`${key} · ${t("Exam credit", "考试学分")}`);
      }
      const title =
        rule.title ||
        courses.map(courseKey).join(" / ") ||
        t("Degree requirement", "学业要求");
      return {
        id: rule.id,
        parentId: rule.parentId,
        title,
        status,
        source: rule.reportedStatus ? "report" : "estimate",
        condition: ruleCondition(rule, locale),
        courses,
        assigned: coverage.count,
        constraint: !!rule.referenceRule?.check || isGraduationConstraint(title),
        placeholder:
          placeholderRules.has(rule.id) || /^Placeholder:\s*/i.test(title),
        evidence,
      };
    });
  return {
    title: program.title || program.code || t("Program", "专业"),
    metadata,
    rules,
    unavailable,
    relatedSubjects: [
      ...new Set(
        rules.flatMap((rule) => rule.courses.map((course) => course.subject)),
      ),
    ].slice(0, 12),
  };
}
