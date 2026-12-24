import { auditPrograms, isAuditSupplement } from "./audit-groups.ts";
import { text as plannerText, type Locale } from "../i18n.ts";
import type { Plan } from "./model.ts";
import { requirementCoverage } from "./groups.ts";
import { isUniversitySurvey, universitySurvey } from "./degree-policy.ts";
import {
  activeReference,
  referenceCoverages,
  referenceProgress,
} from "./reference-coverage.ts";
import {
  auditRequirement,
  requirementCodes,
  programRequirements,
} from "./programs.ts";
import { isGraduationConstraint } from "./requirement-search.ts";
import { requirementProgress } from "./snapshots.ts";
import { semesterLabel, type BoardCourse } from "./workspace.ts";
import { academicRows } from "./academic-evidence.ts";
import {
  referenceEvidence,
  type ReferenceRecord,
} from "./reference-evidence.ts";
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
  registered?: boolean;
  review?: boolean;
};
export type RuleView = {
  section?: true;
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
  surveyMatch?: boolean;
  track?: "selected" | "alternative" | "outside";
  linkedStudy?: "completed" | "in-progress";
  evidence: string[];
  record?: ReferenceRecord;
  blocked?: boolean;
};

type ImportedRule = Plan["requirements"][number];
/** Filter only the local scenario. An imported BDP report keeps every
 * reported branch and status. Ignore stale, missing and non-sibling paths. */
function trackRoles(program: Plan["programs"][number], rules: ImportedRule[]) {
  const roles = new Map<string, NonNullable<RuleView["track"]>>();
  if (!activeReference(program) || !program.studyGoal) return roles;
  const paths = new Map<string, ImportedRule>();
  const duplicate = new Set<string>();
  for (const rule of rules)
    if (rule.referenceRule) {
      const path = rule.referenceRule.path;
      if (paths.has(path)) duplicate.add(path);
      paths.set(path, rule);
    }
  const choices = new Map<string, string>();
  for (const [parent, value] of Object.entries(program.studyGoal.tracks)) {
    const root = paths.get(parent),
      child = paths.get(value);
    if (
      !root ||
      !child ||
      duplicate.has(parent) ||
      duplicate.has(value) ||
      root.kind !== "any" ||
      root.referenceRule?.children !== 1 ||
      root.referenceRule.check ||
      root.referenceRule.optional ||
      child.parentId !== root.id ||
      child.referenceRule?.check
    )
      continue;
    choices.set(parent, value);
  }
  for (const [path, rule] of paths) {
    const steps = path.split(".");
    let parent = steps[0];
    for (const step of steps.slice(1)) {
      const next = parent + "." + step;
      const selected = choices.get(parent);
      if (selected && paths.get(next)?.referenceRule?.check === false) {
        if (next !== selected) {
          roles.set(rule.id, path === next ? "alternative" : "outside");
          break;
        }
        if (next === path) roles.set(rule.id, "selected");
      }
      parent = next;
    }
  }
  return roles;
}

export function inStudyTrack(rule: Pick<RuleView, "track">) {
  return rule.track !== "alternative" && rule.track !== "outside";
}

function reviewReason(
  issue: NonNullable<ReferenceRecord["issue"]>,
  locale: Locale,
) {
  const t = (en: string, zh: string) => plannerText(locale, en, zh);
  switch (issue) {
    case "belowGrade":
      return t(
        "The recorded grade is below the minimum. The course can still earn credit.",
        "记录的成绩低于本项最低要求，课程学分仍可计入总学分。",
      );
    case "unverifiedGrade":
      return t(
        "A non-letter pass alone cannot confirm this minimum grade.",
        "仅凭通过标记无法确认达到最低成绩，请核对学校审核结果。",
      );
    case "attempt":
      return t(
        "Course records disagree. Check the term, status, credits and source.",
        "课程记录不一致，请核对学期、状态、学分和来源。",
      );
    case "assignment":
      return t(
        "Another requirement uses this course. Check where it should count.",
        "这门课已用于其他要求，请核对归属。",
      );
    case "limit":
      return t(
        "The records exceed a requirement limit. Check which courses apply.",
        "现有记录超过了要求的上限，请核对应计入的课程。",
      );
    case "placement":
      return t(
        "Check the catalog credits for the planned term, campus and academic level.",
        "请核对计划学期、校区和学业层级对应的目录学分。",
      );
    case "report":
      return t(
        "The report entries do not give a unique match. Compare their titles and status.",
        "报告中的条目无法唯一对应，请核对要求名称与状态。",
      );
  }
}

function courseKey(course: CourseRef) {
  return course.subject + " " + course.number;
}

function ruleCondition(rule: ImportedRule, locale: Locale) {
  const label = (en: string, zh: string) => plannerText(locale, en, zh);
  const conditions: string[] = [];
  const audit = rule.auditConditions;
  if (audit?.grade)
    conditions.push(label("Minimum grade ", "最低成绩 ") + audit.grade);
  if (audit?.gpa !== undefined)
    conditions.push(label("Minimum GPA ", "最低 GPA ") + audit.gpa.toFixed(2));
  if (audit?.differentSubjects)
    conditions.push(label("Different subjects", "须跨学科"));
  if (audit?.passLimit !== undefined)
    conditions.push(
      audit.passLimit
        ? label("PA credits ≤ ", "PA 学分上限 ") + audit.passLimit
        : label("PA excluded", "不计 PA"),
    );
  if (audit?.transferLimit !== undefined)
    conditions.push(
      label("Transfer credits ≤ ", "转学分上限 ") + audit.transferLimit,
    );
  const ref = rule.referenceRule;
  if (ref?.check) conditions.push(label("Additional check", "附加核查"));
  if (ref?.optional) conditions.push(label("If needed", "视情况适用"));
  if (ref?.review) conditions.push(label("Review restrictions", "须复核限制"));
  if (ref?.grade)
    conditions.push(label("Minimum grade ", "最低成绩 ") + ref.grade);
  if (ref?.children && rule.kind !== "all")
    conditions.push(
      (ref.exactChildren
        ? label("Exact number of subrequirements ", "恰好满足子项 ")
        : label("Minimum subrequirements ", "至少满足子项 ")) + ref.children,
    );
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
        `${ref?.exactCourses ? "Exactly" : "At least"} ${n} ${n === 1 ? "course" : "courses"}`,
        `${ref?.exactCourses ? "恰好" : "至少"} ${n} 门课`,
      ),
    );
  }
  if (rule.minimumCredits !== null) {
    const n = rule.minimumCredits;
    conditions.push(
      label(
        `${ref?.exactCredits ? "Exactly" : "At least"} ${n} ${n === 1 ? "credit" : "credits"}`,
        `${ref?.exactCredits ? "恰好" : "至少"} ${n} 学分`,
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
  const originsById = new Map<
    string,
    Plan["semesters"][number]["creditOrigin"]
  >();
  for (const semester of plan.semesters) {
    for (const course of semester.courses) {
      if (course.id) originsById.set(course.id, semester.creditOrigin);
      if (
        course.evidenceRole === "option" &&
        course.title &&
        !/^(?:or\s+\d{4}|\/\s*\d{4})\b/i.test(course.title) &&
        course.subject &&
        course.number
      ) {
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
  if (program.reference)
    metadata.push(
      "BDP · " + program.reference.label + " · " + program.reference.edition,
    );
  if (program.appliedVersion && !program.reference)
    metadata.push(t("Applied version ", "适用版本 ") + program.appliedVersion);
  if (program.catalogTerm)
    metadata.push(
      t("Catalog term ", "目录学期 ") +
        semesterLabel(program.catalogTerm, locale),
    );
  const precomputed = program.reference
    ? referenceCoverages(plan, program.id)
    : null;
  const personal =
    precomputed && referenceEvidence(plan, program, precomputed, roster);
  const parents = new Set(plan.requirements.map((r) => r.parentId));
  const survey =
    program.reference && activeReference(program)
      ? universitySurvey(plan)
      : null;
  const parts = auditPrograms(plan, program);
  const requirements = programRequirements(plan, program.id, "report");
  const tracks = trackRoles(program, requirements);
  const view = (stored: ImportedRule): RuleView => {
    const rule = auditRequirement(plan, stored);
    const placement = precomputed?.get(rule.id);
    let record = personal?.records.get(rule.id);
    const blocked = !!personal && !personal.eligible.has(rule.id);
    const coverage = placement ?? requirementCoverage(plan, rule.id);
    const assignedIds = new Set(coverage.courses.map((course) => course.id));
    const courses: CourseOption[] = [
      ...new Map(
        requirementCodes(rule, plan).map((option) => {
          const key = courseKey(option);
          const row = roster.get(key);
          const course: CourseOption = {
            subject: option.subject,
            number: option.number,
          };
          course.title = row?.course.title || optionTitles.get(key);
          if (row) {
            course.boardState = row.course.status;
            if (
              row.course.userStatus === "registered" &&
              row.course.status === "planned"
            )
              course.registered = true;
            if (
              personal &&
              row.course.status === "unknown" &&
              row.course.evidenceRole === "observation"
            )
              course.review = true;
            course.assignExisting =
              row.course.status === "planned" &&
              !row.protectedRecord &&
              !!row.course.id &&
              !assignedIds.has(row.course.id) &&
              !blocked &&
              !personal?.occupied.has(key) &&
              record?.kind !== "conflict";
            course.term = semesterLabel(row.term, locale);
            const origin = row.semester.creditOrigin;
            if (
              row.course.status === "completed" &&
              (origin === "transfer" || origin === "exam")
            )
              course.creditOrigin = origin;
          }
          return [key, course] as const;
        }),
      ).values(),
    ];
    // A previously taken first-year survey may be outside the new college's
    // menu. Present it first without changing the public menu or allocating it.
    const surveyMatch =
      survey?.confirmed &&
      !record &&
      !parents.has(rule.id) &&
      rule.minimumCourses === 1 &&
      isUniversitySurvey(rule.title ?? "") &&
      !coverage.count &&
      !survey.row.course.repeated &&
      !survey.row.course.studySuggestion
        ? survey
        : null;
    if (surveyMatch) {
      const { course } = surveyMatch.row;
      courses.unshift({
        subject: course.subject!,
        number: course.number!,
        title: course.title,
        boardState: course.status,
        registered: course.userStatus === "registered",
        term: semesterLabel(surveyMatch.row.term, locale),
      });
      record = { kind: "unlinked", single: true, codes: [surveyMatch.code] };
    }
    let status: Status;
    if (record?.report) {
      status = record.report.status;
    } else if (record?.issue === "belowGrade") {
      status = "remaining";
    } else if (record?.kind === "unlinked" || record?.kind === "conflict") {
      status = "unknown";
    } else if (rule.reportedStatus && !rule.referenceRule) {
      status = rule.reportedStatus;
    } else {
      const state = (
        placement
          ? referenceProgress(placement)
          : requirementProgress(plan, rule.id)
      ).state;
      if (state === "satisfied") status = "completed";
      else if (
        state === "planned" ||
        (requirementGroups.has(rule.id) && coverage.fulfilled)
      )
        status = "planned";
      else status = state === "insufficient" ? "remaining" : "unknown";
    }
    if (
      !rule.reportedStatus &&
      !record?.report &&
      isUniversitySurvey(rule.title ?? "") &&
      (surveyMatch?.row.course.status === "in-progress" ||
        (!program.reference &&
          coverage.courses.length === 1 &&
          coverage.courses[0].status === "in-progress"))
    )
      status = "in-progress";
    // A local choice has no authority to confirm a grade or a program
    // decision. Describe the linked attempt separately from that decision.
    const study =
      record?.single &&
      record.kind === "linked" &&
      status === "planned" &&
      placement?.fulfilled &&
      coverage.courses.length === 1
        ? coverage.courses[0].status
        : undefined;
    const linkedStudy =
      study === "completed" || study === "in-progress" ? study : undefined;
    const evidence: string[] = [];
    if (rule.auditConditions?.departments?.length)
      evidence.push(
        t("Eligible subjects ", "可选学科 ") +
          rule.auditConditions.departments.join(" · "),
      );
    if (rule.auditConditions?.excluded?.length)
      evidence.push(
        t("Excluded courses ", "不计入的课程 ") +
          rule.auditConditions.excluded.join(" · "),
      );
    if (rule.reportedTerm)
      evidence.push(
        t("Planned slot", "预留学期") +
          " · " +
          semesterLabel(rule.reportedTerm, locale),
      );
    if (linkedStudy === "completed")
      evidence.push(
        t(
          "You've taken this course and linked it here. The school confirms whether it satisfies the requirement.",
          "这门课已修并关联到此项，能否满足要求仍由学校确认。",
        ),
      );
    if (linkedStudy === "in-progress")
      evidence.push(
        t(
          "You've linked a course in progress. Check the result with your school after completion.",
          "已关联正在修读的课程，完成后请核对学校的审核结果。",
        ),
      );
    if (record?.report) {
      const { mode, version, page } = record.report;
      const label =
        mode === "official"
          ? t("Official BDP report", "BDP 正式报告")
          : mode === "planned"
            ? t("Planned BDP report", "BDP 规划报告")
            : t("Imported BDP report", "导入的 BDP 报告");
      evidence.push(
        [
          label,
          program.code,
          version,
          page && t(`Report page ${page}`, `报告第 ${page} 页`),
        ]
          .filter(Boolean)
          .join(" · "),
      );
      evidence.push(
        t(
          "The report shows this result. No credits were added to the reference.",
          "状态来自个人报告，项目参考未额外计入学分。",
        ),
      );
    }
    if (surveyMatch)
      evidence.push(
        t(
          "Your first-year survey is already on the plan. Confirm that the new college accepts it before taking another.",
          "方案已有入学课。换专业后请先向新学院确认是否认可，再决定是否补修。",
        ),
      );
    else if (record?.kind === "unlinked")
      evidence.push(
        t(
          "A course number matches. Check how it counts for this requirement.",
          "课号与候选课一致，请核对该课程能否计入此项。",
        ),
      );
    if (record?.issue) evidence.push(reviewReason(record.issue, locale));
    if (record?.grade)
      evidence.push(
        t(
          "Check the minimum grade in your report",
          "请在报告中核对最低成绩要求",
        ) +
          " · " +
          record.grade,
      );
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
      source: rule.reportedStatus || record?.report ? "report" : "estimate",
      ...(record && { record }),
      ...(surveyMatch && { surveyMatch: true }),
      ...(tracks.has(rule.id) && { track: tracks.get(rule.id) }),
      ...(linkedStudy && { linkedStudy }),
      ...(blocked && { blocked }),
      condition: ruleCondition(rule, locale),
      courses,
      assigned: coverage.count,
      constraint: !!rule.referenceRule?.check || isGraduationConstraint(title),
      placeholder:
        !!rule.reportedTerm ||
        placeholderRules.has(rule.id) ||
        /^Placeholder:\s*/i.test(title),
      evidence,
    };
  };
  // Presentation headings never enter the stored hierarchy, allocations,
  // status counts or recommendations. A colon cannot occur in persisted ids.
  const rules: RuleView[] = [];
  for (const part of parts) {
    const items = requirements.filter((r) => r.programId === part.id);
    if (!items.length) continue;
    const section = isAuditSupplement(part) ? "section:" + part.id : null;
    if (section)
      rules.push({
        id: section,
        section: true,
        parentId: null,
        title:
          part.title ||
          (part.code === "GE"
            ? t("General Education", "通识教育")
            : t("Other requirements", "其他要求")),
        status: "unknown",
        source: "report",
        condition: part.appliedVersion ?? "",
        courses: [],
        assigned: 0,
        constraint: false,
        evidence: [],
      });
    for (const item of items) {
      const row = view(item);
      rules.push(
        section && !row.parentId ? { ...row, parentId: section } : row,
      );
    }
  }
  return {
    title: isAuditSupplement(program)
      ? t("Degree requirements", "毕业要求")
      : program.title || program.code || t("Program", "专业"),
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
