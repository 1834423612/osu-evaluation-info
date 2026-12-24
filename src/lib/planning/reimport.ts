import { browserUuid } from "../uuid.ts";
import { isAuditSupplement } from "./audit-groups.ts";
import { type Plan, type PlanCourse } from "./model.ts";
import { parseImportPlan } from "./import-limits.ts";
import {
  matchingReports,
  profileVariant,
  prepareReportRefresh,
  projectedUpdates,
  reportEvidence,
} from "./report-refresh.ts";
import {
  mergeSnapshots,
  removeSnapshot,
  pruneAllocations,
} from "./snapshots.ts";
type Program = Plan["programs"][number];
type Rule = Plan["requirements"][number];
const programIdentity = (p: Program) => [
  p.code ?? p.title,
  p.appliedVersion,
  p.catalogTerm,
];
function reportKey(plan: Plan, document: Plan["documents"][number]) {
  // Transfer transcripts have no retained school or student identity.
  // Only an exact duplicate can match. Never replace the student plan.
  if (document.transferTranscript) return "transfer:" + document.id;
  const sections = plan.programs.filter((p) => p.documentId === document.id);
  const primary = sections.filter((p) => !isAuditSupplement(p));
  // Newly printed GE or language sections do not create a second copy of
  // an existing degree. Each section keeps its own program and rule keys.
  const programs = (primary.length ? primary : sections)
    .map((p) => JSON.stringify(programIdentity(p)))
    .sort();
  return JSON.stringify([
    document.source,
    document.auditMode,
    document.catalogTerm,
    programs,
  ]);
}

// Positional parser ids are only meaningful within one document. Both the
// source and the incoming report must identify a single enrollment or rule.
type Keyed = { id: string; key: string };
function unique(rows: Keyed[]) {
  const byKey = new Map<string, string | null>();
  for (const { key, id } of rows) byKey.set(key, byKey.has(key) ? null : id);
  return byKey;
}
function remap(oldRows: Keyed[], freshRows: Keyed[], retained: Set<string>) {
  const result = new Map([...retained].map((id) => [id, id]));
  const incoming = unique(freshRows.filter((r) => !retained.has(r.id)));
  for (const [key, oldId] of unique(
    oldRows.filter((r) => !retained.has(r.id)),
  )) {
    const id = incoming.get(key);
    if (id && oldId) result.set(oldId, id);
  }
  return result;
}
function identityKeys(plan: Plan) {
  const documents = new Map(
    plan.documents.map((d) => [d.id, reportKey(plan, d)]),
  );
  const programs = new Map(
    plan.programs.map((p) => [p.id, programIdentity(p)]),
  );
  const rules = new Map(plan.requirements.map((r) => [r.id, r]));
  const requirements = plan.requirements.map((r) => {
    const path = [];
    for (
      let n: Rule | undefined = r;
      n;
      n = n.parentId ? rules.get(n.parentId) : undefined
    ) {
      const choices = n.alternatives
        .filter((a) => a.evidenceRole !== "observation")
        .map((a) => a.subject + " " + a.number)
        .sort();
      path.push([n.kind, n.title?.trim().toLowerCase(), choices]);
    }
    return {
      id: r.id,
      key: JSON.stringify([
        documents.get(r.documentId),
        programs.get(r.programId),
        path,
      ]),
    };
  });
  const courses = plan.semesters.flatMap((s) =>
    s.courses.flatMap((c) =>
      c.id
        ? [
            {
              id: c.id,
              course: c,
              campus: s.campus,
              term: (s.term ?? c.term)?.replaceAll(" ", ""),
              // Unlike stable IDs, a private note can outlive a change from
              // registered to completed. Only consider the same dated attempt.
              attempt:
                c.kind === "course" &&
                c.evidenceRole === "observation" &&
                c.subject &&
                c.number &&
                (s.term || c.term) &&
                s.creditOrigin !== "transfer" &&
                s.creditOrigin !== "exam"
                  ? JSON.stringify([
                      documents.get(c.documentId ?? s.documentId ?? ""),
                      c.subject,
                      c.number,
                      (s.term ?? c.term)?.replaceAll(" ", ""),
                    ])
                  : undefined,
              key: JSON.stringify([
                documents.get(c.documentId ?? s.documentId ?? ""),
                c.kind,
                c.subject,
                c.number,
                c.kind === "placeholder" ? c.title : null,
                c.evidenceRole,
                c.status,
                c.term ?? s.term,
                s.campus,
                s.creditOrigin,
                c.section,
                c.session,
              ]),
            },
          ]
        : [],
    ),
  );
  return {
    courses,
    requirements,
    documents: [...documents].map(([id, key]) => ({ id, key })),
    programs: plan.programs.map((p) => ({
      id: p.id,
      key: JSON.stringify([documents.get(p.documentId), programIdentity(p)]),
    })),
  };
}
type CourseIdentity = ReturnType<typeof identityKeys>["courses"][number];
function retainResults(
  old: CourseIdentity[],
  fresh: CourseIdentity[],
  kept: Set<string>,
  stable: Map<string, string>,
) {
  const notes = old.filter((r) => r.course.personalResult && !kept.has(r.id));
  if (!notes.length) return [];
  const attempts = (rows: CourseIdentity[]) =>
    rows.flatMap((row) =>
      row.attempt ? [{ id: row.id, key: row.attempt }] : [],
    );
  const changed = remap(attempts(old), attempts(fresh), kept);
  const byId = new Map(fresh.map((r) => [r.id, r]));
  const conflicts = (a?: string, b?: string) => !!(a && b && a !== b);
  const detached: PlanCourse[] = [];
  for (const row of notes) {
    const previous = row.course,
      note = previous.personalResult!;
    const exact = stable.get(row.id);
    const match = byId.get(exact ?? changed.get(row.id) ?? "");
    // The original placement is retained only for an unchanged planned row.
    // Do not transport a note onto a different campus, section or retake.
    if (
      match &&
      !match.course.personalResult &&
      (exact ||
        (row.attempt &&
          row.attempt === match.attempt &&
          match.term === note.term &&
          !conflicts(row.campus, match.campus) &&
          !conflicts(note.campus, match.campus) &&
          !conflicts(previous.section, match.course.section) &&
          !conflicts(previous.session, match.course.session)))
    )
      match.course.personalResult = note;
    else detached.push(previous);
  }
  return detached;
}

// Preserve a missing or ambiguous note as local data. Discard the superseded
// report's grade, credits, allocations, title and page reference.
export function keepLocalResults(plan: Plan, detached: PlanCourse[]) {
  if (!detached.length) return;
  let doc = plan.documents.find(
    (d) =>
      d.source === "manual" &&
      !plan.programs.some((p) => p.documentId === d.id && p.reference),
  );
  if (!doc) {
    doc = {
      id: browserUuid(),
      source: "manual",
      auditMode: "unknown",
      pdfOrigin: "export",
      catalogTerm: null,
    };
    plan.documents.push(doc);
  }
  for (const {
    personalResult,
    subject,
    number,
    section,
    session,
  } of detached) {
    if (!personalResult || !subject || !number) continue;
    const { term, campus } = personalResult;
    let bucket = plan.semesters.find(
      (s) =>
        s.documentId === doc.id &&
        s.term === term &&
        s.campus === campus &&
        s.courses.length < 100,
    );
    if (!bucket) {
      bucket = {
        documentId: doc.id,
        term,
        campus,
        reportedCredits: null,
        courses: [],
      };
      plan.semesters.push(bucket);
    }
    bucket.courses.push({
      id: browserUuid(),
      documentId: doc.id,
      // Retain the attempt identifiers to avoid collapsing a different
      // section in a later report into this local row.
      ...(section && { section }),
      ...(session && { session }),
      subject,
      number,
      kind: "course",
      evidenceRole: "observation",
      status: "planned",
      credits: null,
      page: null,
      personalResult,
      repeated:
        plan.semesters.some((s) =>
          s.courses.some((c) => c.subject === subject && c.number === number),
        ) || undefined,
    });
  }
}
// Keep unique, still-current identities stable across reimports. A concurrent
// client may have edited the previous row while this report was being read.
// A newly introduced enrollment must not reuse a removed row's positional id.
function stableIds(
  plan: Plan,
  courseMap: Map<string, string>,
  ruleMap: Map<string, string>,
  documentMap: Map<string, string>,
  programMap: Map<string, string>,
) {
  const invert = (mapping: Map<string, string>) =>
    new Map([...mapping].map(([old, fresh]) => [fresh, old]));
  const documents = invert(documentMap),
    programs = invert(programMap),
    courses = invert(courseMap),
    rules = invert(ruleMap);
  for (const row of plan.documents) {
    if (!documents.has(row.id)) documents.set(row.id, browserUuid());
    row.id = documents.get(row.id)!;
  }
  for (const row of plan.programs) {
    if (!programs.has(row.id)) programs.set(row.id, browserUuid());
    row.id = programs.get(row.id)!;
    row.documentId = documents.get(row.documentId)!;
  }
  for (const r of plan.requirements)
    if (!rules.has(r.id)) rules.set(r.id, browserUuid());
  for (const r of plan.requirements) {
    r.id = rules.get(r.id)!;
    r.documentId = documents.get(r.documentId)!;
    r.programId = programs.get(r.programId)!;
    if (r.parentId) r.parentId = rules.get(r.parentId)!;
  }
  for (const semester of plan.semesters) {
    if (semester.documentId)
      semester.documentId = documents.get(semester.documentId)!;
    for (const c of semester.courses) {
      if (c.documentId) c.documentId = documents.get(c.documentId)!;
      if (!c.id) continue;
      if (!courses.has(c.id)) courses.set(c.id, browserUuid());
      c.id = courses.get(c.id)!;
    }
  }
  for (const link of plan.allocations) {
    link.courseId = courses.get(link.courseId)!;
    link.requirementId = rules.get(link.requirementId)!;
  }
  for (const placement of plan.schedule.placements)
    placement.courseId = courses.get(placement.courseId)!;
  for (const g of plan.schedule.groups ?? []) {
    if (g.requirementId) g.requirementId = rules.get(g.requirementId)!;
    g.courseIds = g.courseIds.map((id) => courses.get(id)!);
    if (g.selectedCourseId)
      g.selectedCourseId = courses.get(g.selectedCourseId)!;
    if (g.credits)
      g.credits = Object.fromEntries(
        Object.entries(g.credits).flatMap(([id, value]) =>
          courses.has(id) ? [[courses.get(id), value]] : [],
        ),
      );
  }
}
export function replaceImportedReports(current: Plan, incoming: Plan) {
  return refreshImportedReports(current, incoming).plan;
}
/** Fresh reports replace the same report type/version. Local placements and choices follow matching academic identities. */
export function refreshImportedReports(current: Plan, incoming: Plan) {
  const pdf =
    incoming.documents.length === 1 ? incoming.documents[0] : undefined;
  const keys = new Set(
    incoming.documents
      .filter((d) => d.source !== "manual" && !d.transferTranscript)
      .map((d) => reportKey(incoming, d)),
  );
  let replaced = current.documents.filter((d) =>
    keys.has(reportKey(current, d)),
  );
  if (
    pdf?.source === "student-plan" &&
    !pdf.transferTranscript &&
    !replaced.length
  ) {
    const match = profileVariant(current, incoming);
    if (match) replaced = [match];
  }
  if (pdf && (pdf.transferTranscript || replaced.length > 1)) {
    const candidates = pdf.transferTranscript
      ? current.documents.filter((d) => d.transferTranscript)
      : replaced;
    const evidence = reportEvidence(incoming, pdf);
    if (candidates.some((doc) => reportEvidence(current, doc) === evidence))
      return { kind: "unchanged" as const, plan: current, updated: 0 };
    if (!pdf.transferTranscript) {
      const matched = matchingReports(current, candidates, incoming);
      replaced = matched.length === 1 ? matched : [];
    }
  }
  if (!replaced.length) {
    const plan = mergeSnapshots(current, incoming);
    return {
      kind: "added" as const,
      plan,
      updated:
        pdf && !pdf.transferTranscript ? projectedUpdates(current, plan) : 0,
    };
  }
  let changes = 0;
  if (replaced.length === 1 && incoming.documents.length === 1) {
    const refresh = prepareReportRefresh(current, replaced[0], incoming);
    if (refresh.kind !== "refreshed")
      return { kind: refresh.kind, plan: current, updated: 0 };
    changes = refresh.updated;
    incoming = refresh.incoming;
  }
  let retained = current;
  for (const document of replaced)
    retained = removeSnapshot(retained, document.id);
  const next = mergeSnapshots(retained, incoming);
  const old = identityKeys(current),
    fresh = identityKeys(next),
    kept = identityKeys(retained);
  const keptCourses = new Set(kept.courses.map((c) => c.id));
  const keptRules = new Set(kept.requirements.map((r) => r.id));
  const courseMap = remap(old.courses, fresh.courses, keptCourses);
  const detached = retainResults(
    old.courses,
    fresh.courses,
    keptCourses,
    courseMap,
  );
  const ruleMap = remap(old.requirements, fresh.requirements, keptRules);
  const original = new Map(
    current.semesters.flatMap((s) => s.courses.map((c) => [c.id, c] as const)),
  );
  const updated = new Map(
    next.semesters.flatMap((s) => s.courses.map((c) => [c.id, c] as const)),
  );
  // New evidence of a completed attempt must not inherit a withdrawal label
  // or a planned placement from the previous export.
  const movable = (oldId: string) => {
    const id = courseMap.get(oldId);
    return id &&
      (keptCourses.has(oldId) || updated.get(id)?.status === "planned")
      ? id
      : undefined;
  };
  for (const [before, after] of courseMap) {
    const row = updated.get(after),
      previous = original.get(before);
    if (
      !keptCourses.has(before) &&
      row &&
      previous?.userStatus &&
      previous.status === row.status
    )
      row.userStatus = previous.userStatus;
  }
  const placements = current.schedule.placements.flatMap((p) => {
    const id = movable(p.courseId);
    return id ? [{ ...p, courseId: id }] : [];
  });
  next.schedule.placements = [
    ...new Map(
      [...next.schedule.placements, ...placements].map((p) => [p.courseId, p]),
    ).values(),
  ];
  const groups = (current.schedule.groups ?? []).flatMap((g) => {
    const requirementId = g.requirementId
      ? ruleMap.get(g.requirementId)
      : undefined;
    if (g.requirementId && !requirementId) return [];
    return [
      {
        ...g,
        requirementId,
        courseIds: g.courseIds.flatMap((id) =>
          movable(id) ? [movable(id)!] : [],
        ),
        selectedCourseId: g.selectedCourseId
          ? (movable(g.selectedCourseId) ?? null)
          : null,
        credits: g.credits
          ? Object.fromEntries(
              Object.entries(g.credits).flatMap(([id, value]) =>
                keptCourses.has(id) ? [[id, value]] : [],
              ),
            )
          : undefined,
      },
    ];
  });
  next.schedule.groups = [
    ...new Map(
      [...(next.schedule.groups ?? []), ...groups].map((g) => [g.id, g]),
    ).values(),
  ];
  const allocations = current.allocations.flatMap((a) => {
    // A refreshed report supplies its own reported allocations. Preserve
    // explicit links to other (e.g. manual or reference) workspaces.
    if (!keptRules.has(a.requirementId) && !keptCourses.has(a.courseId))
      return [];
    const courseId = courseMap.get(a.courseId),
      requirementId = ruleMap.get(a.requirementId);
    return courseId && requirementId ? [{ ...a, courseId, requirementId }] : [];
  });
  next.allocations = [
    ...new Map(
      [...next.allocations, ...allocations].map((a) => [
        a.courseId + "|" + a.requirementId,
        a,
      ]),
    ).values(),
  ];
  stableIds(
    next,
    courseMap,
    ruleMap,
    remap(
      old.documents,
      fresh.documents,
      new Set(retained.documents.map((d) => d.id)),
    ),
    remap(
      old.programs,
      fresh.programs,
      new Set(retained.programs.map((p) => p.id)),
    ),
  );
  // Course ids are stable again. Restore only still-matching preferences.
  if (current.schedule.hiddenUnassignedIds) {
    next.schedule.hiddenUnassignedIds = [
      ...new Set([
        ...(next.schedule.hiddenUnassignedIds ?? []),
        ...current.schedule.hiddenUnassignedIds.filter((id) =>
          courseMap.has(id),
        ),
      ]),
    ];
  }
  keepLocalResults(next, detached);
  return {
    kind: "refreshed" as const,
    plan: parseImportPlan(pruneAllocations(next)),
    updated: changes,
  };
}
