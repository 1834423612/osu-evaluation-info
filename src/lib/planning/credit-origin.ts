import type { Plan, PlanCourse } from "./model.ts";
import type { ReportedGrade } from "./final-grades.ts";

export type CreditOrigin = "transfer" | "exam";
type Semester = Plan["semesters"][number];

export function creditMark(grade?: ReportedGrade): CreditOrigin | undefined {
  if (grade === "EM") return "exam";
  if (grade?.startsWith("K")) return "transfer";
}

// Only consider a heading after ruling out an individual course row. A posting
// date under one of these headings is not a semester of OSU instruction.
export function creditHeading(line: string): CreditOrigin | undefined {
  if (/^(?:transfer(?:red)?|external credits?)(?:\s|:|$)/i.test(line))
    return "transfer";
  if (
    /^(?:test|exam(?:ination)?|advanced placement|international baccalaureate|college[ -]level examination program|credits? (?:by|from) (?:test|exam(?:ination)?)|AP|IB|CLEP|DSST)(?:\s|[/:]|$)/i.test(
      line,
    )
  )
    return "exam";
}

// Match origin labels, not ordinary course names such as Heat Transfer,
// Transfer of Learning, Calculus IB or Test Development.
export function creditLabel(value: string): CreditOrigin | undefined {
  if (!value) return;
  // Old text-only exports can retain the posted hours and award code
  // together as the title. Never classify an unqualified "IB" suffix.
  const posted =
    /(?:^|\s)\d{1,2}(?:\.\d+)?\s*(?:h(?:ours?)?|credits?)?\s+(EM|AP|IB|K[ABCDM]?)\)?$/i.exec(
      value,
    );
  if (posted)
    return posted[1].toUpperCase().startsWith("K") ? "transfer" : "exam";
  if (
    /\b(?:advanced placement|international baccalaureate|college[ -]level examination program|CLEP|DSST|AP\s*\/\s*IB|(?:test|exam(?:ination)?)[ -]credits?|credits? (?:by|from) (?:exam(?:ination)?|test|AP|IB)|(?:AP|IB)[ -](?:exams?|tests?|credits?))\b/i.test(
      value,
    ) ||
    /(?:^|[([])\s*(?:AP|IB)(?:\s|[)\]:-]|$)/.test(value) ||
    /(?:\bgrade\s*:?\s*|\()EM\)?$/i.test(value)
  )
    return "exam";
  if (
    /\b(?:transferred|transfer[ -]credits?|transfer from|credits? (?:by|from) transfer)\b/i.test(
      value,
    ) ||
    /^(?:transfer|external credit)(?:\s*[:–-]|$)|\(transfer\)/i.test(value) ||
    /(?:\bgrade\s*:?\s*|\()K[ABCDM]?\)?$/i.test(value)
  )
    return "transfer";
}

export function creditOrigin(
  semester: Semester,
  course: PlanCourse,
): CreditOrigin | undefined {
  const mark = creditMark(course.bdpGrade);
  if (mark) return mark;
  if (semester.creditOrigin === "transfer" || semester.creditOrigin === "exam")
    return semester.creditOrigin;
  if (course.kind !== "course" || course.evidenceRole === "option") return;
  return creditLabel(course.title ?? "");
}

/** The degree audit can put the award's posting term on the requirement
 * observation. It does not imply attendance. Match only a single documented
 * student-plan award with no independent registration, attempt or grade. */
export function creditAuditCopies(view: Plan) {
  const sources = new Map(view.documents.map((d) => [d.id, d.source]));
  const awards = new Map<
    string,
    {
      origin: Semester["creditOrigin"];
      credits: number;
      mark?: ReportedGrade;
    } | null
  >();
  const candidates: PlanCourse[] = [];
  const key = (c: PlanCourse) => c.subject + " " + c.number;
  for (const semester of view.semesters) {
    if (semester.term) continue;
    const award =
      semester.creditOrigin === "exam" || semester.creditOrigin === "transfer";
    for (const course of semester.courses) {
      if (
        course.kind !== "course" ||
        !course.subject ||
        !course.number ||
        course.status !== "completed" ||
        course.evidenceRole === "option"
      )
        continue;
      const source = sources.get(
        course.documentId ?? semester.documentId ?? "",
      );
      if (award && source === "student-plan") {
        const code = key(course);
        const prior = awards.get(code);
        const origin = semester.creditOrigin;
        const credits = course.credits;
        const mark = course.bdpGrade;
        // Identical report copies describe one award. A conflicting source,
        // grade, or amount makes a course-only posting date inconclusive.
        if (
          prior === null ||
          course.repeated ||
          credits === null ||
          (prior &&
            (prior.origin !== origin ||
              prior.credits !== credits ||
              (prior.mark && mark && prior.mark !== mark)))
        )
          awards.set(code, null);
        else awards.set(code, { origin, credits, mark: prior?.mark ?? mark });
      } else if (
        !award &&
        source?.endsWith("-audit") &&
        course.evidenceRole === "observation" &&
        !course.bdpGrade &&
        !course.personalResult &&
        !course.userStatus &&
        !course.repeated &&
        !course.section &&
        !course.session &&
        !course.studySuggestion &&
        !course.catalogPlacement
      ) {
        candidates.push(course);
      }
    }
  }
  return new Set(
    candidates.filter((c) => {
      const award = awards.get(key(c));
      return (
        !!award &&
        (c.credits === award.credits || (!c.term && c.credits === null))
      );
    }),
  );
}

// A legacy report can contain a transfer or examination row among OSU
// registrations. Separate it before same-term marks are reconciled. This
// projection never changes stored reports, identifiers or personal notes.
export function separateCredits(plan: Plan): Plan {
  let changed = false;
  const semesters = plan.semesters.flatMap((s) => {
    if (s.creditOrigin === "transfer" || s.creditOrigin === "exam") return [s];
    const awards: Record<CreditOrigin, PlanCourse[]> = {
      transfer: [],
      exam: [],
    };
    const kept: PlanCourse[] = [];
    for (const course of s.courses) {
      const source = creditOrigin(s, course);
      if (source) awards[source].push(course);
      else kept.push(course);
    }
    if (kept.length === s.courses.length) return [s];
    changed = true;
    const sections: Semester[] = kept.length
      ? [{ ...s, courses: kept, reportedCredits: null }]
      : [];
    for (const origin of ["transfer", "exam"] as const)
      if (awards[origin].length)
        sections.push({
          documentId: s.documentId,
          term: null,
          creditOrigin: origin,
          reportedCredits: null,
          courses: awards[origin],
        });
    return sections;
  });
  return changed ? { ...plan, semesters } : plan;
}
