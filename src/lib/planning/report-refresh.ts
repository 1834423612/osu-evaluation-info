import { browserUuid } from "../uuid.ts";
import { displayResultPlan } from "./course-results.ts";
import { creditOrigin } from "./credit-origin.ts";
import { gradeOutcome } from "./final-grades.ts";
import type { Plan, PlanCourse } from "./model.ts";

type Document = Plan["documents"][number];
type Semester = Plan["semesters"][number];
type Row = { semester: Semester; course: PlanCourse };

// Compare only what was printed. Parser IDs are positional and imports prefix
// them. Local placements, review state and private grades are independent.
export function reportEvidence(plan: Plan, doc: Document) {
  const programs = plan.programs.filter((p) => p.documentId === doc.id);
  const rules = plan.requirements.filter((r) => r.documentId === doc.id);
  const positions = new Map([...programs, ...rules].map((v, i) => [v.id, i]));
  return JSON.stringify([
    doc.pdfOrigin,
    doc.asOf,
    doc.profileCampus,
    programs.map((p) => [
      p.code,
      p.title,
      p.declaration,
      p.catalogTerm,
      p.appliedVersion,
      p.remainingCredits,
    ]),
    rules.map((r) => [
      positions.get(r.programId),
      r.parentId && positions.get(r.parentId),
      r.title,
      r.kind,
      r.category,
      r.reportedStatus,
      r.reportedTerm,
      r.auditConditions,
      r.minimumCourses,
      r.minimumCredits,
      r.alternatives,
      r.page,
    ]),
    plan.semesters
      .filter((s) => s.documentId === doc.id)
      .map((s) => [
        s.term,
        s.campus,
        s.campusConflict,
        s.creditOrigin,
        s.reportedCredits,
        s.courses.map((c) => [
          c.subject,
          c.number,
          c.title,
          c.term,
          c.section,
          c.session,
          c.kind,
          c.evidenceRole,
          c.credits,
          c.status,
          c.bdpGrade,
          c.repeated,
          c.page,
        ]),
      ]),
  ]);
}

function observations(plan: Plan, doc: Document) {
  const rows = new Map<string, Row[]>();
  for (const semester of plan.semesters) {
    if (semester.documentId !== doc.id) continue;
    for (const course of semester.courses) {
      if (
        course.kind !== "course" ||
        course.evidenceRole !== "observation" ||
        !course.subject ||
        !course.number ||
        course.studySuggestion ||
        (course.documentId && course.documentId !== doc.id)
      )
        continue;
      const award = creditOrigin(semester, course);
      const term = (semester.term ?? course.term)?.replaceAll(" ", "");
      if (!award && !term && course.repeated) continue;
      const key = JSON.stringify([
        course.subject,
        course.number,
        award ?? term,
      ]);
      const bucket = rows.get(key) ?? [];
      bucket.push({ semester, course });
      rows.set(key, bucket);
    }
  }
  return rows;
}

function matchingRow(previous: Row[], rows: Row[], row: Row) {
  const conflicts = (a?: string, b?: string) => !!a && !!b && a !== b;
  const compatible = (x: Row, y: Row) =>
    !conflicts(x.semester.campus, y.semester.campus) &&
    !conflicts(x.course.section, y.course.section) &&
    !conflicts(x.course.session, y.course.session);
  const matches = previous.filter((old) => compatible(old, row));
  if (
    matches.length !== 1 ||
    rows.some((r) => r !== row && compatible(matches[0], r))
  )
    return;
  return matches[0].course;
}

// A user can restore multiple exports of the same type/version from JSON.
// A shared heading alone cannot decide which of those should be replaced.
export function matchingReports(
  current: Plan,
  candidates: Document[],
  incoming: Plan,
) {
  const fresh = observations(incoming, incoming.documents[0]);
  return candidates.filter((doc) => {
    const previous = observations(current, doc);
    for (const [key, rows] of fresh) {
      const prior = previous.get(key);
      if (prior && rows.some((r) => matchingRow(prior, rows, r))) return true;
    }
    return false;
  });
}

/** A second report may resolve an enrollment without rewriting the original.
 * Count only existing BDP observations changed in the resulting view. */
export function projectedUpdates(current: Plan, next: Plan) {
  const sources = new Set(
    current.documents
      .filter((d) => d.source !== "manual" && !d.transferTranscript)
      .map((d) => d.id),
  );
  if (!sources.size) return 0;
  const old = new Map<string, PlanCourse>();
  for (const s of displayResultPlan(current).semesters) {
    for (const c of s.courses)
      if (
        c.id &&
        sources.has(c.documentId ?? s.documentId ?? "") &&
        c.evidenceRole === "observation" &&
        !creditOrigin(s, c)
      )
        old.set(c.id, c);
  }
  const changed = new Set<string>();
  for (const s of displayResultPlan(next).semesters) {
    for (const c of s.courses) {
      const prev = c.id && old.get(c.id);
      if (prev && (prev.status !== c.status || prev.bdpGrade !== c.bdpGrade))
        changed.add(
          JSON.stringify([
            c.subject,
            c.number,
            (s.term ?? c.term)?.replaceAll(" ", ""),
            s.campus,
            c.section,
            c.session,
          ]),
        );
    }
  }
  return changed.size;
}

// The Student Profile switch removes program headers. Reconcile across
// this one difference only when the same dated enrollments identify a
// single student plan. An independent scenario is never searched.
export function profileVariant(current: Plan, incoming: Plan) {
  const doc = incoming.documents[0];
  const withProfile = incoming.programs.length > 0;
  const fresh = observations(incoming, doc);
  if (!fresh.size) return;
  const hits = current.documents.filter((d) => {
    if (
      d.source !== "student-plan" ||
      d.transferTranscript ||
      current.programs.some((p) => p.documentId === d.id) === withProfile ||
      (doc.catalogTerm && d.catalogTerm && doc.catalogTerm !== d.catalogTerm)
    )
      return false;
    const previous = observations(current, d);
    if (previous.size !== fresh.size) return false;
    let enrollment = false;
    for (const [key, rows] of fresh) {
      const prior = previous.get(key);
      if (
        !prior ||
        prior.length !== rows.length ||
        rows.some((row) => !matchingRow(prior, rows, row))
      )
        return false;
      if (
        rows.some((r) => r.semester.term && !creditOrigin(r.semester, r.course))
      )
        enrollment = true;
    }
    return enrollment;
  });
  return hits.length === 1 ? hits[0] : undefined;
}

function attendance(plan: Plan, id: string) {
  return plan.semesters
    .filter((s) => s.documentId === id)
    .flatMap((s) =>
      s.courses
        .filter((c) => c.evidenceRole !== "option")
        .map((c) =>
          JSON.stringify([
            s.creditOrigin,
            s.term ?? c.term,
            s.campus,
            c.subject,
            c.number,
            c.kind,
            c.kind === "placeholder" ? c.title : null,
            c.credits,
            c.status,
            c.bdpGrade,
            c.section,
            c.session,
          ]),
        ),
    )
    .sort();
}

// Exporting without all constraints may omit entire branches. If the rows
// agree, keep the richer tree. A new mark or changed enrollment takes priority.
function isCondensed(
  current: Plan,
  old: Document,
  incoming: Plan,
  doc: Document,
) {
  const prior = current.requirements.filter((r) => r.documentId === old.id);
  if (
    !incoming.requirements.length ||
    prior.length <= incoming.requirements.length
  )
    return false;
  const before = attendance(current, old.id),
    after = attendance(incoming, doc.id);
  if (
    !before.length ||
    before.length !== after.length ||
    before.some((r, i) => r !== after[i])
  )
    return false;
  const titles = new Set(prior.map((r) => r.title));
  return incoming.requirements.every((r) => titles.has(r.title));
}

function strength(c: PlanCourse) {
  if (c.bdpGrade && gradeOutcome(c.bdpGrade) !== "pending") return 4;
  switch (c.status) {
    case "unknown":
      return c.bdpGrade ? 2 : 0;
    case "planned":
      return 1;
    case "in-progress":
      return 2;
    default:
      return 3;
  }
}

/** Compare one parsed PDF against its own source in this plan only. A
 * transfer posting is never a registration, even with the same course code.
 * For an undated report, an explicit correction can replace a final mark,
 * but an earlier planning status cannot erase a posted result. */
export function prepareReportRefresh(
  current: Plan,
  old: Document,
  incoming: Plan,
) {
  const pdf = structuredClone(incoming),
    doc = pdf.documents[0];
  if (old.asOf && doc.asOf && doc.asOf < old.asOf)
    return { kind: "stale" as const };
  // A version printed without the profile should not erase the last reported location.
  if (!doc.profileCampus && old.profileCampus)
    doc.profileCampus = old.profileCampus;
  const newer = !!(doc.asOf && old.asOf && doc.asOf > old.asOf);
  if (
    !newer &&
    doc.source === "expanded-audit" &&
    isCondensed(current, old, pdf, doc)
  )
    return { kind: "unchanged" as const };
  if (doc.source === "student-plan" && !pdf.programs.length) {
    pdf.programs = current.programs
      .filter((p) => p.documentId === old.id)
      .map((p, i) => ({ ...p, id: "program-" + (i + 1), documentId: doc.id }));
  }
  const prior = observations(current, old),
    fresh = observations(pdf, doc);
  let updated = 0,
    regressed = 0,
    added = 0,
    matched = 0;
  for (const [key, rows] of fresh) {
    const previous = prior.get(key);
    if (!previous) {
      added += rows.length;
      continue;
    }
    for (const row of rows) {
      const before = matchingRow(previous, rows, row);
      if (!before) continue;
      matched++;
      const after = row.course;
      if (
        strength(before) > strength(after) &&
        (!newer || strength(before) >= 3)
      ) {
        regressed++;
        after.status = before.status;
        after.bdpGrade = before.bdpGrade;
        after.credits = before.credits;
        after.page = null;
      } else if (
        before.status !== after.status ||
        before.bdpGrade !== after.bdpGrade
      ) {
        updated++;
      }
    }
  }
  // A partial report can omit an earlier term or detached transfer table.
  // An omission isn't evidence of a withdrawal or of a grade correction.
  if (doc.source === "student-plan") {
    const retained = new Map<Semester, PlanCourse[]>();
    for (const [key, rows] of prior) {
      if (fresh.has(key)) continue;
      for (const { semester, course } of rows) {
        const award = creditOrigin(semester, course);
        if (!award && !newer && matched && strength(course) >= 2) regressed++;
        // Private notes on missing attempts follow the existing detachment
        // path. Don't reattach them to an inferred or a different attempt.
        if (
          course.personalResult ||
          (award
            ? course.status !== "completed"
            : !semester.term || !course.bdpGrade || strength(course) < 4)
        )
          continue;
        const bucket = retained.get(semester) ?? [];
        bucket.push({
          ...course,
          id: browserUuid(),
          documentId: doc.id,
          page: null,
        });
        retained.set(semester, bucket);
      }
    }
    for (const [s, courses] of retained)
      pdf.semesters.push({
        ...s,
        reportedCredits: null,
        documentId: doc.id,
        courses,
      });
  }
  if (
    reportEvidence(current, doc.asOf ? old : { ...old, asOf: undefined }) ===
    reportEvidence(pdf, doc)
  )
    return { kind: "unchanged" as const };
  if (regressed && !updated && !added) return { kind: "stale" as const };
  return { kind: "refreshed" as const, incoming: pdf, updated };
}
