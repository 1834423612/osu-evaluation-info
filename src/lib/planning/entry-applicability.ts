import snapshot from "./college-entry-snapshot.json" with { type: "json" };
import { meetsMinimum, normalizeReportedGrade } from "./final-grades.ts";
import { academicRows, disputedAttempts } from "./academic-evidence.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import { localizedTermCode, type Locale } from "../i18n.ts";
import type { CollegeEntryNote } from "./college-entry.ts";
import { homeFor } from "./study-campus.ts";

export type EntryEvidence = {
  osuHours?: number;
  combinedGpa?: number;
  /** Total recognized non-exam coursework, including eligible transfer credit. */
  courseHours?: number;
  examHours?: number;
  /** Only post-high-school OSU letter-graded coursework. */
  gradedOsuHours?: number;
  /** All eligible post-high-school coursework excluding exam credit. */
  postHighSchoolHours?: number;
  osuGpa?: number;
  /** Already recognized as satisfying WIL or the math equivalent. */
  writingGrade?: string;
  mathGrade?: string;
  workshopNotice?: boolean;
  onboarding?: "course" | "workshop";
};
type Check = "met" | "unmet" | "unknown";
function valid(n: number | undefined, max = 999): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
}
function atLeast(n: number | undefined, min: number, max?: number): Check {
  return !valid(n, max) ? "unknown" : n >= min ? "met" : "unmet";
}
function grade(value: string | undefined, minimum: string): Check {
  const result = meetsMinimum(
    value ? normalizeReportedGrade(value) : undefined,
    minimum,
  );
  return result === undefined ? "unknown" : result ? "met" : "unmet";
}
/** Evaluate the two ledgers independently. No GPA or high-school dates
 * can be reconstructed from an aggregate prior-credit estimate. */
export function evaluateEntry(e: EntryEvidence = {}, policy = snapshot) {
  const { fisher, campus } = policy;
  const minimumKnown =
    (valid(e.courseHours) ? e.courseHours : 0) +
    (valid(e.examHours) ? e.examHours : 0);
  const hours =
    minimumKnown >= fisher.hours || (valid(e.courseHours) && valid(e.examHours))
      ? minimumKnown
      : undefined;
  return {
    hours: atLeast(hours, fisher.hours),
    graded: atLeast(e.gradedOsuHours, fisher.graded),
    gpa: atLeast(e.osuGpa, Number(fisher.gpa), 4),
    writing: grade(e.writingGrade, fisher.writing.minimum),
    math: grade(e.mathGrade, fisher.math.minimum),
    campusHours: atLeast(e.postHighSchoolHours, campus.hours),
    campusGpa: atLeast(e.osuGpa, Number(campus.gpa), 4),
  };
}

export function localDay(asOf?: string) {
  if (
    !asOf ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(
      asOf,
    )
  )
    return;
  const instant = Date.parse(asOf);
  if (
    !Number.isFinite(instant) ||
    new Date(asOf.slice(0, 10) + "T00:00Z").toISOString().slice(0, 10) !==
      asOf.slice(0, 10)
  )
    return;
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}
/** Recurring month/day guidance. Never imply a particular year's form is live. */
export function applicationWindow(
  target?: string,
  asOf?: string,
  windows = snapshot.fisher.windows,
) {
  if (!target || !/^1\d{2}[248]$/.test(target))
    return { status: "unknown" as const };
  const year = 2000 + Number(target.slice(1, 3)) - Number(target.endsWith("2"));
  const [m, d, m2, d2] = target.endsWith("2")
    ? windows.spring
    : target.endsWith("4")
      ? windows.summer
      : windows.autumn;
  const stamp = (m: number, d: number) =>
    [String(year), String(m).padStart(2, "0"), String(d).padStart(2, "0")].join(
      "-",
    );
  const start = stamp(m, d),
    end = stamp(m2, d2),
    today = localDay(asOf);
  return {
    start,
    end,
    status: !today
      ? "unknown"
      : today < start
        ? "upcoming"
        : today > end
          ? "expired"
          : "open",
  } as const;
}

type Route = "current_osu" | "external_transfer" | "unknown";
type Group = "relevantNow" | "upcoming" | "referenceOnly";
type Scope = {
  route?: Exclude<Route, "unknown">;
  campus?: "regional" | "columbus";
  phase?: "applying" | "admitted" | "onboarding";
  priority?: number;
};
const current = { route: "current_osu", phase: "applying" } as const;
const external = { route: "external_transfer", phase: "applying" } as const;
const regional = { route: "current_osu", campus: "regional" } as const;
const columbus = { ...current, campus: "columbus" } as const;
// Rule IDs, not URLs: a single source often describes several audiences.
export const applicability: Readonly<Record<string, Scope>> = {
  "fisher-current": { ...current, priority: 0 },
  "fisher-windows": { ...current, priority: 1 },
  "fisher-transfer": { ...external, priority: 0 },
  "fisher-onboarding": {
    route: "current_osu",
    phase: "onboarding",
    priority: -1,
  },
  "fisher-campus": { ...regional, priority: 1 },
  "campus-change": { ...regional, priority: 0 },
  "directory-current": columbus,
  "directory-transfer": external,
  "transfer-review": external,
  "major-criteria": current,
  "arts-transfer": external,
  "engineering-transfer": external,
  "knowlton-transfer": external,
  "planning-major": current,
  architecture: current,
  "cs-preadmission": external,
  "knowlton-campus": regional,
  "glenn-campus": regional,
  "open-engineering": regional,
  "limited-requests": current,
  "bme-2027": current,
  "engineering-major": current,
  "cs-major": current,
  "pre-nursing": current,
  nutrition: external,
  chase: external,
  "chase-change": current,
  "hrs-session": columbus,
  "dental-pre": columbus,
  senr: columbus,
  cfaes: columbus,
  glenn: columbus,
  "engineering-request": current,
  computing: current,
  "engineering-registration": { phase: "admitted" },
  "math-declare": current,
  "data-analytics": current,
  music: current,
  asc: columbus,
  ati: regional,
  communication: current,
  psychology: current,
  "public-health": current,
  "public-health-campus": regional,
};

function evidenceFor(input: StudyInput) {
  const evidence: EntryEvidence = { ...input.options.entryEvidence };
  // Accept only direct posted letter grades here. A different WIL or an
  // equivalent math course needs a separate recognition decision.
  const disputed = disputedAttempts(input.plan);
  const rows = academicRows(input.plan, disputed);
  const observed = (codes: string[]) => {
    const grades = rows.flatMap(({ course, semester, term }) => {
      const code = course.subject + " " + course.number;
      return codes.includes(code) &&
        !disputed.has(code + "|" + term) &&
        term !== "unassigned" &&
        term !== "credit" &&
        course.status === "completed" &&
        semester.creditOrigin === "institutional" &&
        course.bdpGrade
        ? [course.bdpGrade]
        : [];
    });
    return grades.length === 1 ? grades[0] : undefined;
  };
  evidence.writingGrade ??= observed(["ENGLISH 1110"]);
  evidence.mathGrade ??= observed(["MATH 1131", "MATH 1151"]);
  return evidence;
}

export function classifyEntry(
  notes: CollegeEntryNote[],
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
) {
  const zh = locale === "zh";
  const t = (en: string, cn: string) => (zh ? cn : en);
  const { entryPath, degree, entryAsOf } = input.options;
  const route: Route =
    entryPath === "current_osu" || entryPath === "external_transfer"
      ? entryPath
      : "unknown";
  const admitted = degree?.admission === "admitted";
  const terms = preview.terms.map((row) => row.term).sort();
  const regionalTerm = terms.find((term) => homeFor(input, term) !== "COL");
  const campusTerm =
    regionalTerm &&
    terms.find((term) => term > regionalTerm && homeFor(input, term) === "COL");
  const window = applicationWindow(degree?.admission, entryAsOf);
  const label = (value: Check) =>
    ({
      met: t("met", "已满足"),
      unmet: t("below minimum", "未达标"),
      unknown: t("unverified", "待核实"),
    })[value];
  const groups: Record<Group, CollegeEntryNote[]> = {
    relevantNow: [],
    upcoming: [],
    referenceOnly: [],
  };
  if (!notes.length) return groups;
  if (route === "unknown") {
    for (const path of ["current_osu", "external_transfer"] as const) {
      const current = path === "current_osu";
      const link = notes.find(
        (n) =>
          applicability[n.id]?.route === path &&
          applicability[n.id]?.phase === "applying",
      );
      groups.relevantNow.push({
        id: "entry-" + path,
        title: current
          ? t("Already studying at OSU", "已在 OSU 就读")
          : t("Applying from another institution", "从外校申请转入"),
        detail: current
          ? t(
              "Choose current student in plan settings to check major and campus changes. Transfer credits alone do not determine your path.",
              "请在规划设置中选择在校生，核对转专业与转校区手续。已有转学分不能确定申请身份。",
            )
          : t(
              "Choose external transfer in plan settings to review direct admission requirements.",
              "请在规划设置中选择外校转入，核对直录申请要求。",
            ),
        source:
          link?.source ??
          (current ? snapshot.urls.current : snapshot.urls.transfer),
      });
    }
    groups.referenceOnly = notes;
    return groups;
  }
  const evidence =
    route === "current_osu" && notes.some((n) => n.id === "fisher-current")
      ? evidenceFor(input)
      : (input.options.entryEvidence ?? {});
  const checks = evaluateEntry(evidence);
  const openEngineering = notes.some((n) => n.id === "open-engineering");
  const status = (key: keyof typeof checks, name: string) =>
    name + " " + label(checks[key]);
  const ordered = notes.map((note, index) => {
    const scope = applicability[note.id] ?? {};
    const term = scope.campus === "regional" ? campusTerm : degree?.admission;
    const target = term && /^1\d{2}[248]$/.test(term) ? term : undefined;
    let group: Group = "relevantNow";
    if (
      (scope.route && scope.route !== route) ||
      (openEngineering && note.id === "engineering-request") ||
      (scope.campus === "regional" && !regionalTerm) ||
      (scope.campus === "columbus" && regionalTerm && !campusTerm) ||
      (scope.phase === "applying" && admitted)
    )
      group = "referenceOnly";
    else if (
      (scope.phase === "onboarding" || scope.phase === "admitted") &&
      !admitted
    )
      group = "upcoming";
    const n = { ...note };
    if (
      group !== "referenceOnly" &&
      target &&
      (n.id === "fisher-current" || n.id === "campus-change")
    )
      n.title += " · " + localizedTermCode(target, locale);
    if (n.id === "fisher-current" && group !== "referenceOnly") {
      n.detail +=
        " " +
        [
          status("hours", t("Credits", "总学分")),
          status("graded", t("Graded hours", "计分学分")),
          status("gpa", "GPA"),
          status("writing", t("Writing", "写作")),
          status("math", t("Math", "数学")),
        ].join(" · ");
    }
    if (n.id === "campus-change" && group !== "referenceOnly") {
      n.detail +=
        " " +
        [
          status("campusHours", t("Eligible credits", "合格学分")),
          status("campusGpa", "GPA"),
        ].join(" · ");
    }
    if (
      n.id === "fisher-windows" &&
      window.start &&
      group !== "referenceOnly"
    ) {
      if (window.status === "expired") group = "referenceOnly";
      if (window.status === "upcoming") group = "upcoming";
      const state = {
        expired: t("Past window", "该窗口已过"),
        open: t("Within the usual window", "处于常规申请期"),
        upcoming: t("Upcoming window", "后续申请期"),
        unknown: t("Dates to confirm", "日期待核实"),
      }[window.status];
      n.detail =
        state +
        " · " +
        window.start +
        " – " +
        window.end +
        t(
          " (New York time). Confirm dates and form availability with Fisher. Admission is competitive.",
          "（纽约时间）。请向 Fisher 核对目标学期及申请表是否开放。满足条件仍需审核。",
        );
    }
    if (n.id === "fisher-onboarding" && group !== "referenceOnly") {
      n.detail +=
        " " + t("The workshop carries no course credit.", "研讨会不计学分。");
      if (
        evidence.onboarding === "course" ||
        evidence.onboarding === "workshop"
      )
        group = "referenceOnly";
      else if (!evidence.workshopNotice)
        n.detail +=
          " " +
          t(
            "Wait for Fisher’s email for dates.",
            "具体场次请等待 Fisher 通知。",
          );
    }
    if (n.id === "fisher-campus" && admitted && group !== "referenceOnly")
      n.detail = t(
        "You do not need to reapply to Fisher. Meet your regional advisor to complete the campus change. Newark students also complete the Campus Change Module in Carmen.",
        "已获 Fisher 录取，无需重申专业。请与分校顾问办理转校区。Newark 学生还须完成 Carmen 转校区模块。",
      );
    const application = n.id === "fisher-windows" || n.id === "fisher-current";
    return {
      n,
      group,
      // Registration becomes immediate only after the admission decision.
      priority:
        scope.phase === "onboarding" && !admitted ? 20 : (scope.priority ?? 10),
      index,
      target: target ?? "",
      deadline:
        application && window.end && window.status !== "expired"
          ? window.end
          : "9999",
    };
  });
  ordered.sort(
    (a, b) =>
      a.priority - b.priority ||
      a.target.localeCompare(b.target) ||
      a.deadline.localeCompare(b.deadline) ||
      a.index - b.index,
  );
  for (const row of ordered) groups[row.group].push(row.n);
  return groups;
}
