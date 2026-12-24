import { REPORT_ROWS, emptyPlan, type Plan, type PlanCourse } from "./model.ts";
import { parseImportPlan } from "./import-limits.ts";
import { academicTitle } from "./academic-text.ts";
import { campusToken, reportCampus } from "./report-campus.ts";
import { reportRows } from "./pdf-rows.ts";
import { gradeOutcome } from "./final-grades.ts";
import {
  creditHeading,
  creditLabel,
  creditMark,
  type CreditOrigin,
} from "./credit-origin.ts";
import {
  gradeRequirement,
  reportCourses,
  reportGrade,
} from "./report-grades.ts";
import { addProvenance } from "./provenance.ts";
import { compactRows } from "./compact-report.ts";
import { expandedRows } from "./expanded-report.ts";
import {
  reportDate,
  cleanReportRows,
  studentRows,
  isTransferTranscript,
  transferRows,
  standardRows,
} from "./report-layout.ts";
export type PdfLine = {
  reportedTerm?: string;
  conditions?: Plan["requirements"][number]["auditConditions"];
  courseTitle?: string;
  taken?: boolean;
  expanded?:
    | "program"
    | "heading"
    | "constraint"
    | "choice"
    | "attempt"
    | "metadata"
    | "leaf";
  text: string;
  page: number;
  cells?: Array<{
    x: number;
    text: string;
    width?: number;
    font?: string;
    height?: number;
  }>;
};
export type ParseResult = {
  plan: Plan;
  warnings: Array<"review" | "limited" | "empty" | "status" | "projects">;
};
/** Layout is identified from report text and geometry. Names never determine content. */
export function detectPlanLayout(
  lines: PdfLine[],
  _filename?: string,
): Plan["source"] | null {
  void _filename; // Retained for existing callers; detection uses report content only.
  const header = lines
    .slice(0, 400)
    .map((line) => line.text)
    .join("\n");
  if (
    /Course or Activity|Student Plan/i.test(header) ||
    isTransferTranscript(lines)
  )
    return "student-plan";
  if (
    /Applied Version|Courses Progress/i.test(header) &&
    /Fulfill (?:all|any)|at least \d+ (?:course|hour)/i.test(header)
  )
    return "expanded-audit";
  if (/Milestones/i.test(header) && /Course\s+Term\s+Gr\b/i.test(header))
    return "compact-audit";
  if (/AUDIT REPORT/i.test(header)) {
    return /[–—-]{2}|\b(?:CURRENTLY TAKING|TAKEN IN|PLANNED FOR|TRANSFERRED)\b/i.test(
      header,
    )
      ? "standard-audit"
      : "compact-audit";
  }
  return null;
}
/** Keep the report's status separate from its section heading. A transfer
 * bucket also lists pending requests. Only one identifiable attempt can
 * supply a grade, and a non-final or negative outcome overrides credit text. */
function importedStatus(
  line: string,
  ambiguous: boolean,
  gradeContext: boolean,
  studentPlan: boolean,
): PlanCourse["status"] {
  if (ambiguous || gradeRequirement(line)) return "unknown";
  if (/\bwithdrawn\b|\bgrade\s*:?\s*W\b|\sW\s*$/i.test(line))
    return "withdrawn";
  if (/\bdropped\b/i.test(line)) return "dropped";
  if (
    /\bfailed\b|\bgrade\s*:?\s*(?:F|E|EN)\b/i.test(line) ||
    (/\b(?:completed|taken in|transferred|credits?|hours?|\d+h)\b/i.test(
      line,
    ) &&
      /\s(?:F|E|EN)\s*$/.test(line))
  )
    return "failed";
  if (
    /\b(?:pending|incomplete|unverified|denied|rejected|not (?:yet )?(?:completed?|taken|transferred|earned|awarded|approved|registered|passed)|no credit)\b/i.test(
      line,
    )
  )
    return "unknown";
  if (
    /\bplanned\b/i.test(line) ||
    (studentPlan && /\bplaceholder\b/i.test(line))
  )
    return "planned";
  if (/\bin.progress\b|currently taking|\bregistered\b/i.test(line))
    return "in-progress";
  if (
    (gradeContext && /\s(?:KA|KB|KC|KD|EM)\b/.test(line)) ||
    /\bcompleted\b|\btaken in\b|\btransferred\b/i.test(line)
  )
    return "completed";
  return "unknown";
}
/** Conservative candidate extraction, not a degree audit or graduation calculation. */
export function parsePlanLines(
  lines: PdfLine[],
  source: Plan["source"],
  origin: Plan["pdfOrigin"] = "export",
): ParseResult {
  const stamp = reportDate(lines);
  const transfer = source === "student-plan" && isTransferTranscript(lines);
  const profileCampus =
    transfer || source === "manual" ? undefined : reportCampus(lines);
  const standard =
    source === "standard-audit" &&
    lines.some((l) => /AUDIT REPORT/i.test(l.text));
  lines = cleanReportRows(lines);
  if (transfer) lines = transferRows(lines);
  else if (source === "student-plan") lines = studentRows(lines);
  else if (source === "expanded-audit") lines = expandedRows(lines);
  else if (source === "compact-audit") lines = compactRows(lines) ?? lines;
  else if (standard) lines = standardRows(lines);
  lines = reportRows(
    lines,
    source === "standard-audit" || source === "compact-audit",
  );
  const plan = emptyPlan();
  plan.source = source;
  plan.pdfOrigin = origin;
  let semester: Plan["semesters"][number] = {
    term: null,
    reportedCredits: null,
    courses: [],
  };
  plan.semesters.push(semester);
  const versions = new Set<string>(),
    catalogs = new Set<string>();
  const modes = new Set<string>();
  if (standard) {
    if (lines.some((l) => /^Taken In Progress Planned Remaining/i.test(l.text)))
      modes.add("planned");
    if (lines.some((l) => /^Taken In Progress Remaining/i.test(l.text)))
      modes.add("official");
  }
  const gradePrinted =
    standard &&
    lines.some(({ text }) =>
      /\b(?:Autumn|Spring|Summer)\s*['’]?\d{2,4}\s+(?:K[ABCD]|EM|[ABCDE][+-]?)$/.test(
        text,
      ),
    );
  let creditColumn: number | null = null;
  let gradeColumn: { x: number; page: number } | undefined;
  const conflictingGrades = new WeakSet<PlanCourse>();
  const conflictingCredits = new WeakSet<PlanCourse>();
  const conflictingStatuses = new WeakSet<PlanCourse>();
  // Attach provenance to the exact parsed row. A code can also appear as
  // a choice in another requirement or in a different semester.
  const observations = new Map<PdfLine, PlanCourse>();
  const awardOrigins = new Map<PlanCourse, CreditOrigin>();
  for (const row of lines) {
    const { text: raw, page, cells } = row;
    const line = raw.normalize("NFKC").trim().replace(/\s+/g, " ");
    // Ignore known identity/footer lines before any matching. Raw strings are never returned.
    if (
      /@|https?:|student\s*(?:id|name)|advisor|prepared\s+(?:by|for)|printed\s+by|name\s*:/i.test(
        line,
      )
    )
      continue;
    const version = line.match(
      /\bApplied\s+Version\s*:?\s*((?:AU|SP|SU)\s*20\d{2})\b/i,
    );
    if (version) versions.add(version[1].replace(/\s/g, "").toUpperCase());
    const catalog = line.match(
      /\bCatalog\s+Term\s*:?\s*((?:Autumn|Spring|Summer)\s*20\d{2})\b/i,
    );
    if (catalog) catalogs.add(catalog[1].replace(/\s/g, ""));
    if (version || catalog) continue;
    if (row.expanded && row.expanded !== "attempt") {
      if (/Only available in Planned View/i.test(line)) modes.add("official");
      continue;
    }
    if (source === "compact-audit" && /^--/.test(line)) continue;
    if (source === "expanded-audit" && /\bPLANNED FOR\b/.test(line))
      modes.add("planned");
    const column = cells?.find((c) =>
      /^(?:credits?|hours?)$/i.test(c.text.trim()),
    );
    const gradeHeader =
      cells?.find((c) =>
        /^(?:final\s+)?(?:grade|gr\.?)$/i.test(c.text.trim()),
      ) ??
      (column && cells?.find((c) => /^status$/i.test(c.text.trim())));
    const heading = source === "student-plan" && creditHeading(line);
    if (heading && !reportCourses(line).length) {
      semester = {
        term: null,
        creditOrigin: heading,
        reportedCredits: null,
        courses: [],
      };
      plan.semesters.push(semester);
      creditColumn = null;
      gradeColumn = undefined;
      continue;
    }
    if ((column || gradeHeader) && !reportCourses(line).length) {
      creditColumn = column?.x ?? null;
      gradeColumn = gradeHeader && { x: gradeHeader.x, page };
      continue;
    }
    if (
      /^Official(?: Audit)?$/i.test(line) ||
      /Only available in Planned View/i.test(line)
    )
      modes.add("official");
    if (/^Planned Audit$/i.test(line)) modes.add("planned");
    const inlineCampus =
      source === "student-plan"
        ? line.match(
            /\s*(?:[·|,–-]\s*|\(\s*|\s+)(?:Campus\s*[:·-]?\s*)?([A-Z]+)(?:\s+Campus)?\)?$/i,
          )
        : null;
    const location = inlineCampus && campusToken(inlineCampus[1]);
    const term = (
      location ? line.slice(0, inlineCampus.index).trim() : line
    ).match(
      /^(Autumn|Spring|Summer)\s*(20\d{2})(?:\s*[-–:]?\s*(\d+(?:\.\d+)?)\s*(?:h(?:ours?)?|credits?)(?:\s+attempted(?:,\s*\d+(?:\.\d+)? hours? earned)?)?)?$/i,
    );
    if (term && source === "student-plan" && origin === "export") {
      semester = {
        term:
          term[1][0].toUpperCase() + term[1].slice(1).toLowerCase() + term[2],
        creditOrigin: "institutional",
        ...(location && { campus: location }),
        reportedCredits: term[3] ? Number(term[3]) : null,
        courses: [],
      };
      plan.semesters.push(semester);
      creditColumn = null;
      gradeColumn = undefined;
      continue;
    }
    const campus =
      semester.term && source === "student-plan" && campusToken(line);
    if (campus) {
      if (semester.campus && semester.campus !== campus) {
        delete semester.campus;
        semester.campusConflict = true;
      } else if (!semester.campusConflict) semester.campus = campus;
      continue;
    }
    // Audits repeat courses in requirement nodes. Keep candidates unassigned; never sum them.
    const throughIndex = line.search(/\bthrough\s+(?=[A-Z][A-Z&]+\s+\d{4})/);
    const courseText = throughIndex >= 0 ? line.slice(throughIndex) : line;
    const matches = reportCourses(courseText);
    if (!matches.length && !/\bplaceholder\b/i.test(line)) continue;
    const ambiguous =
      matches.length > 1 ||
      /\d{4}(?:\.\d{1,2})?[A-Z]?\s*(?:\bor\b|\/)\s*\d{4}\b/i.test(courseText);
    // Multiple course alternatives/columns cannot establish status or credits reliably.
    const credit =
      !ambiguous &&
      !/\b(?:minimum|at least|up to|maximum|per course|total|require[ds]?)\b/i.test(
        courseText,
      )
        ? courseText.match(
            /(?:^|[\s(])(\d{1,2}(?:\.\d+)?)\s*(?:h(?:ours?)?|credits?)\b/i,
          )
        : null;
    const creditCell =
      creditColumn === null
        ? undefined
        : cells?.find(
            (c) =>
              Math.abs(c.x - creditColumn!) < 18 &&
              /^(?:\d{1,2}(?:\.\d+)?|[-–])$/.test(c.text.trim()),
          );
    const tableCredits =
      creditCell && /^\d/.test(creditCell.text.trim())
        ? Number(creditCell.text.trim())
        : null;

    const rowTerm = line.match(
      /\b(Autumn|Spring|Summer)(?:\s+Session\s*[12])?\s*['’]?(\d{2}|20\d{2})\b/i,
    );
    const observedTerm = rowTerm
      ? rowTerm[1][0].toUpperCase() +
        rowTerm[1].slice(1).toLowerCase() +
        (rowTerm[2].length === 2 ? "20" : "") +
        rowTerm[2]
      : undefined;
    // A dated slot is a planning hint, never a registration.
    if (
      observedTerm &&
      (source === "standard-audit" || source === "expanded-audit") &&
      /\bplaceholder\b/i.test(line)
    )
      row.reportedTerm = observedTerm;
    const creditBucket = ["transfer", "exam"].includes(
      semester.creditOrigin ?? "",
    );
    const rowOrigin =
      !ambiguous && !creditBucket && matches.length
        ? (creditLabel(courseText) ??
          creditLabel(
            courseText
              .slice((matches[0].index ?? 0) + matches[0][0].length)
              .trim(),
          ))
        : undefined;
    if (
      standard &&
      !observedTerm &&
      !/\b(?:CURRENTLY TAKING|TAKEN IN|PLANNED FOR|TRANSFERRED)\b/.test(line)
    )
      continue;
    let reported = importedStatus(
      courseText,
      ambiguous,
      creditBucket || !!rowOrigin || !!observedTerm,
      source === "student-plan",
    );
    if (reported === "unknown" && !ambiguous) {
      if (
        row.taken &&
        !/\b(?:pending|denied|incomplete|unverified|not taken|rejected)\b/i.test(
          line,
        )
      )
        reported = "completed";
      else if (standard && observedTerm && /\bplaceholder\b/i.test(line))
        reported = "planned";
      else if (
        gradePrinted &&
        modes.has("official") &&
        observedTerm &&
        /\b(?:Autumn|Spring|Summer)\s*['’]?\d{2,4}$/i.test(line)
      )
        reported = "in-progress";
    }
    const gradeCells =
      gradeColumn?.page === page
        ? cells?.filter((c) => Math.abs(c.x - gradeColumn!.x) < 18)
        : undefined;
    const printed =
      !ambiguous && matches.length
        ? reportGrade(
            courseText,
            reported,
            gradeCells?.length === 1 ? gradeCells[0].text : undefined,
            !!(observedTerm || semester.term),
            creditBucket || !!rowOrigin,
          )
        : undefined;
    const bdpGrade = printed === "F" ? undefined : printed;
    const inlineCredit =
      !creditBucket && !ambiguous
        ? (creditMark(bdpGrade) ?? rowOrigin)
        : undefined;
    const outcome =
      printed === "F" ? "failed" : bdpGrade && gradeOutcome(bdpGrade);
    const status = !outcome
      ? reported
      : outcome === "earned"
        ? "completed"
        : outcome === "audit" || outcome === "pending"
          ? "unknown"
          : outcome;
    const candidates = matches.length
      ? matches.map((m) => ({ subject: m[1], number: m[2] }))
      : [{ subject: null, number: null }];
    for (const candidate of candidates) {
      const codeText = candidate.subject
        ? `${candidate.subject} ${candidate.number}`
        : "";
      const titleStart = codeText
        ? courseText.indexOf(codeText) + codeText.length
        : 0;
      const titleText = (row.courseTitle ?? courseText)
        .slice(
          row.courseTitle && codeText
            ? row.courseTitle.indexOf(codeText) + codeText.length
            : titleStart,
        )
        .replace(
          /\s+(?:Autumn|Spring|Summer)(?:\s+Session\s*[12])?\s*['’]?(?:\d{2}|20\d{2})\b.*$/i,
          "",
        )
        .replace(/^[–—-]+\s*/, "")
        .replace(/^\s*Placeholder:\s*/i, "")
        .split(
          /\s+\(?\d+(?:\.\d+)?\s*(?:h(?:ours?)?|credits?)\b|\s+(?:CURRENTLY TAKING|TAKEN IN|TRANSFERRED|PLANNED FOR)\b|\(through|\(Courses:/i,
        )[0]
        .replace(/\s+\([A-Z0-9]{4}\).*$/, "")
        .replace(
          /\s+[-–]?\s*(?:\d+(?:\.\d+)?|[-–])\s+(?:Planned|Placeholder|KA|EM)\s*$/i,
          "",
        )
        .replace(/\s*[-–]?\s*(?:Planned|Placeholder)\s*$/i, "")
        .trim();
      const course: PlanCourse = {
        ...candidate,
        title: academicTitle(
          printed
            ? titleText
                .replace(
                  /\s+(?:Autumn|Spring|Summer)\s*['\u2019]?(?:\d{2}|20\d{2})\b.*$/i,
                  "",
                )
                .replace(
                  /\s+(?:(?:\d{1,2}(?:\.\d+)?\s+)?(?:grade\s*:?\s*|completed\s+)|\d{1,2}(?:\.\d+)?\s+)[A-Z]{1,3}(?:\s*[-+\u2212\u2013\u2010\u2011])?\s*$/i,
                  "",
                )
            : titleText,
        ),
        term: observedTerm,
        section:
          source === "student-plan"
            ? line.match(/\(([A-Z0-9]{4})\)/)?.[1]
            : undefined,
        session: line.match(/Session\s*([12])\b/i)?.[1] as
          "1" | "2" | undefined,
        kind: /\bplaceholder\b/i.test(line) ? "placeholder" : "course",
        evidenceRole: ambiguous
          ? source === "student-plan"
            ? "unknown"
            : "option"
          : source === "student-plan" ||
              observedTerm ||
              bdpGrade ||
              status !== "unknown" ||
              /\bthrough\b/i.test(line)
            ? "observation"
            : "option",
        credits:
          !ambiguous && tableCredits !== null
            ? tableCredits
            : credit
              ? Number(credit[1])
              : null,
        status,
        ...(bdpGrade && { bdpGrade }),
        repeated: /\b(?:retake|repeat(?:ed)?)\b/i.test(line) || undefined,
        page,
      };
      const existing = semester.courses.find(
        (c) =>
          awardOrigins.get(c) === inlineCredit &&
          c.subject === course.subject &&
          c.number === course.number &&
          c.kind === course.kind &&
          (source !== "student-plan" ||
            (c.section === course.section && c.session === course.session)) &&
          (c.evidenceRole !== "observation" ||
            course.evidenceRole !== "observation" ||
            (c.term ?? null) === (course.term ?? null)) &&
          (![c.status, course.status].some((status) =>
            ["withdrawn", "dropped", "failed"].includes(status),
          ) ||
            c.status === course.status) &&
          course.subject !== null,
      );
      if (course.evidenceRole === "observation" && course.kind === "course")
        observations.set(row, existing ?? course);
      if (inlineCredit && course.kind === "course")
        awardOrigins.set(existing ?? course, inlineCredit);
      if (!existing) {
        if (semester.courses.length >= REPORT_ROWS)
          throw Error("courses:" + (semester.courses.length + 1));
        semester.courses.push(course);
      } else if (
        course.evidenceRole === "observation" &&
        existing.evidenceRole !== "observation"
      ) {
        Object.assign(existing, course);
      } else if (course.evidenceRole === existing.evidenceRole) {
        if (
          existing.credits !== null &&
          course.credits !== null &&
          existing.credits !== course.credits
        ) {
          conflictingCredits.add(existing);
          existing.credits = null;
        } else if (!conflictingCredits.has(existing))
          existing.credits ??= course.credits;
        if (conflictingStatuses.has(existing)) continue;
        // An explicit pending mark is evidence too. A later repeated line
        // cannot resolve conflicting outcomes in the same report.
        if (
          (existing.status !== "unknown" || existing.bdpGrade) &&
          (course.status !== "unknown" || course.bdpGrade) &&
          existing.status !== course.status
        ) {
          conflictingStatuses.add(existing);
          delete existing.bdpGrade;
          existing.status = "unknown";
          continue;
        }
        if (existing.status === "unknown") existing.status = course.status;
        if (
          existing.bdpGrade &&
          course.bdpGrade &&
          existing.bdpGrade !== course.bdpGrade
        )
          conflictingGrades.add(existing);
        if (conflictingGrades.has(existing)) delete existing.bdpGrade;
        else if (course.bdpGrade) existing.bdpGrade = course.bdpGrade;
      }
    }
  }
  if (standard && modes.has("planned") && gradePrinted) {
    // Only fill unmarked planned rows once the report's own complete
    // taken/in-progress totals have been accounted for.
    const summary = lines
      .map((r) =>
        /^(\d+) courses? \([^)]+\) (\d+) courses? \([^)]+\) (\d+) courses? /i.exec(
          r.text,
        ),
      )
      .find(Boolean);
    if (summary) {
      const all = plan.semesters.flatMap((s) => s.courses);
      const counts = (status: PlanCourse["status"]) =>
        all.filter((c) => c.status === status).length;
      if (
        counts("completed") === Number(summary[1]) &&
        counts("in-progress") === Number(summary[2]) &&
        counts("planned") + counts("unknown") === Number(summary[3])
      ) {
        for (const c of all)
          if (c.status === "unknown" && c.term && !c.bdpGrade)
            c.status = "planned";
      }
    }
  }
  if (versions.size === 1) plan.appliedVersion = [...versions][0];
  if (catalogs.size === 1) plan.catalogTerm = [...catalogs][0];
  if (modes.size === 1) plan.auditMode = [...modes][0] as Plan["auditMode"];
  // Posting a transfer never consumes seats or capacity that semester.
  for (const creditOrigin of ["transfer", "exam"] as const) {
    const courses = [...awardOrigins]
      .filter(([, origin]) => origin === creditOrigin)
      .map(([course]) => course);
    if (!courses.length) continue;
    const awards = new Set(courses);
    for (const section of plan.semesters)
      section.courses = section.courses.filter((c) => !awards.has(c));
    plan.semesters.push({
      term: null,
      creditOrigin,
      courses,
      reportedCredits: null,
    });
  }
  plan.semesters = plan.semesters.filter((s) => s.term || s.courses.length);
  addProvenance(plan, lines, observations);
  if (profileCampus) plan.documents[0].profileCampus = profileCampus;
  if (stamp) plan.documents[0].asOf = stamp;
  if (transfer) plan.documents[0].transferTranscript = true;
  // BDP Official exports only show a notice for undeclared targets. Full target
  // requirements in an otherwise unlabelled audit identify the Planned view.
  if (
    source !== "student-plan" &&
    plan.auditMode === "unknown" &&
    plan.programs.some(
      (program) =>
        program.declaration === "undeclared" &&
        plan.requirements.some(
          (rule) =>
            rule.programId === program.id &&
            rule.kind !== "unknown" &&
            !/^unmatched courses$/i.test(rule.title ?? ""),
        ),
    )
  ) {
    plan.auditMode = "planned";
    plan.documents.forEach((document) => {
      document.auditMode = "planned";
    });
  }
  return {
    plan: parseImportPlan(plan),
    warnings: [
      ...(source !== "student-plan" ? (["limited"] as const) : []),

      ...(plan.semesters.length ? [] : (["empty"] as const)),
    ],
  };
}
