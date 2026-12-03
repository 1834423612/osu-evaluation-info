import { text as plannerText, type Locale } from "../i18n.ts";
import { createLocalTextIndex } from "../search/local-text.ts";
import type { Plan } from "./model.ts";
import { requirementCoverage } from "./groups.ts";
import { requirementCodes } from "./programs.ts";
import { isGraduationConstraint } from "./requirement-search.ts";
import { requirementProgress } from "./snapshots.ts";
import { boardCourses, semesterLabel, type BoardCourse } from "./workspace.ts";
export type AuditMode = "official" | "planned" | "unknown";
export type Status =
  "completed" | "in-progress" | "planned" | "remaining" | "unknown";
export type CourseRef = { subject: string; number: string };
export type CourseOption = CourseRef & {
  title?: string;
  boardState?: BoardCourse["course"]["status"];
  term?: string;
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

export type RuleFilter = "all" | "unfinished" | Status;
export type TreeBranch = { rule: RuleView; children: TreeBranch[] };

export function indexRequirementTree(rules: RuleView[]) {
  const byId = new Map(
    rules.map((rule) => [rule.id, { rule, children: [] as TreeBranch[] }]),
  );
  const forest: TreeBranch[] = [];
  for (const node of byId.values()) {
    const parent = node.rule.parentId && byId.get(node.rule.parentId);
    (parent ? parent.children : forest).push(node);
  }
  const search = createLocalTextIndex(rules, (rule) => [
    rule.title,
    ...rule.courses.map((course) =>
      [courseKey(course), course.title].filter(Boolean).join(" "),
    ),
  ]);
  const leaves = rules.filter((rule) => !byId.get(rule.id)?.children.length);
  const counts = {
    completed: 0,
    "in-progress": 0,
    planned: 0,
    remaining: 0,
    unknown: 0,
  };
  for (const leaf of leaves) counts[leaf.status]++;
  return { forest, counts, leafCount: leaves.length, search };
}

/** Keep the full path to a match. Searching for a group keeps its children browsable. */
export function filterRequirementTree(
  index: ReturnType<typeof indexRequirementTree>,
  query: string,
  filter: RuleFilter,
) {
  const matches = query
    ? new Set(index.search.search(query).map((rule) => rule.id))
    : null;
  const direct = new Set<string>();
  const autoOpen = new Set<string>();
  const groups = new Set<string>();
  function visit(branch: TreeBranch, withinMatch: boolean): TreeBranch[] {
    const { rule } = branch;
    const match = matches?.has(rule.id) ?? true;
    const children = branch.children.flatMap((child) =>
      visit(child, withinMatch || match),
    );
    const accepts =
      filter === "all" ||
      (filter === "unfinished"
        ? rule.status !== "completed"
        : !branch.children.length && rule.status === filter);
    if (
      accepts &&
      (match || (withinMatch && filter !== "all" && filter !== "unfinished"))
    )
      direct.add(rule.id);
    if (!children.length && !(accepts && (match || withinMatch))) return [];
    if (children.length) groups.add(rule.id);
    if (
      children.some(
        (child) => autoOpen.has(child.rule.id) || direct.has(child.rule.id),
      ) ||
      (match && matches)
    )
      autoOpen.add(rule.id);
    return [{ rule, children }];
  }
  const nodes = index.forest.flatMap((branch) => visit(branch, false));
  return { nodes, direct, autoOpen, groups };
}

export function initialBranches(forest: TreeBranch[]) {
  const expanded = new Set<string>();
  // Unfold one useful path on first visit. Other groups stay visible as independent peers.
  let branch: TreeBranch | undefined =
    forest.find((node) => node.children.length) ?? forest[0];
  while (branch) {
    expanded.add(branch.rule.id);
    if (!branch.children.length) break;
    branch =
      branch.children.find((node) => node.rule.courses.length > 1) ??
      branch.children.find((node) => node.children.length > 0) ??
      branch.children[0];
  }
  return expanded;
}

type ImportedRule = Plan["requirements"][number];
function courseKey(course: CourseRef) {
  return course.subject + " " + course.number;
}

function ruleCondition(rule: ImportedRule, locale: Locale) {
  const label = (en: string, zh: string) => plannerText(locale, en, zh);
  const conditions: string[] = [];
  if (rule.kind === "all")
    conditions.push(label("All of the following", "须全部满足"));
  if (
    rule.kind === "any" &&
    rule.minimumCourses === null &&
    rule.minimumCredits === null
  )
    conditions.push(label("Any of the following", "任选其一"));
  if (rule.minimumCourses !== null) {
    const n = rule.minimumCourses;
    conditions.push(
      label(
        `At least ${n} ${n === 1 ? "course" : "courses"}`,
        `至少 ${n} 门课`,
      ),
    );
  }
  if (rule.minimumCredits !== null) {
    const n = rule.minimumCredits;
    conditions.push(
      label(
        `At least ${n} ${n === 1 ? "credit" : "credits"}`,
        `至少 ${n} 学分`,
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
  for (const row of boardCourses(plan)) {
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
  if (program.declaration === "undeclared")
    metadata.push(
      t("Intended program · not declared", "目标专业 · 未正式注册"),
    );
  if (program.declaration === "declared")
    metadata.push(t("Declared program", "已申报专业"));
  if (program.appliedVersion)
    metadata.push(t("Applied version ", "适用版本 ") + program.appliedVersion);
  if (program.catalogTerm)
    metadata.push(
      t("Catalog term ", "目录学期 ") +
        semesterLabel(program.catalogTerm, locale),
    );
  const rules: RuleView[] = plan.requirements
    .filter((rule) => rule.programId === program.id)
    .map((rule) => {
      const coverage = requirementCoverage(plan, rule.id);
      const courses: CourseOption[] = [
        ...new Map(
          requirementCodes(rule).map((option) => {
            const key = courseKey(option);
            const row = roster.get(key);
            const course: CourseOption = {
              subject: option.subject,
              number: option.number,
            };
            if (row?.course.title) course.title = row.course.title;
            if (row) {
              course.boardState = row.course.status;
              course.term = semesterLabel(row.term, locale);
            }
            return [key, course] as const;
          }),
        ).values(),
      ];
      let status: Status;
      if (rule.reportedStatus) {
        status = rule.reportedStatus;
      } else {
        const state = requirementProgress(plan, rule.id).state;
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
        const row = roster.get(key);
        if (!row) continue;
        const creditOrigin = row.semester.creditOrigin;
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
        constraint: isGraduationConstraint(title),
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
