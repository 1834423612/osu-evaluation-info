import { z } from "zod";
import { emptyPlan, type Plan } from "./model.ts";
import { boardCourses, semesterCampus } from "./workspace.ts";
import { courseCampus, placedCatalogEvidence, termOrder } from "./schedule.ts";
import { academicStatus } from "./academic-evidence.ts";
import { academicTitle } from "./academic-text.ts";
import { createScenario } from "./scenarios.ts";

const term = z.string().regex(/^(?:Autumn|Spring|Summer)20\d{2}$/);
export const planShareSchema = z
  .object({
    version: z.literal(1),
    title: z.string().trim().min(1).max(60),
    semesters: z
      .array(
        z
          .object({
            term,
            campus: z.enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"]),
            placeholders: z
              .array(
                z
                  .object({
                    title: z.string().trim().min(1).max(400),
                    credits: z.number().min(0).max(99).nullable(),
                  })
                  .strip(),
              )
              .max(100)
              .optional(),
            courses: z
              .array(
                z
                  .object({
                    subject: z.string().regex(/^[A-Z][A-Z& ]{1,11}$/),
                    number: z.string().regex(/^\d{4}(?:\.\d{1,2})?[A-Z]?$/),
                    campus: z
                      .enum(["COL", "MNS", "LMA", "MRN", "NWK", "WST"])
                      .optional(),
                    title: z.string().max(400).optional(),
                    credits: z.number().min(0).max(99).nullable(),
                    section: z
                      .string()
                      .regex(/^[A-Z0-9]{1,8}$/)
                      .optional(),
                    sections: z
                      .array(z.string().regex(/^[a-zA-Z0-9-]{1,80}$/))
                      .max(12)
                      .optional(),
                  })
                  .strip(),
              )
              .max(100),
          })
          .strip(),
      )
      .min(1)
      .max(24),
  })
  .strip()
  .superRefine((value, ctx) => {
    if (
      value.semesters.some((s) =>
        s.courses.some(
          (c) => c.campus && (s.campus === "COL") === (c.campus === "COL"),
        ),
      )
    )
      ctx.addIssue({ code: "custom", message: "Invalid secondary campus" });
    const courses = value.semesters.flatMap((s) =>
      s.courses.map((c) => `${s.term}|${c.subject} ${c.number}`),
    );
    if (
      new Set(courses).size !== courses.length ||
      value.semesters.some(
        (s) => s.courses.length + (s.placeholders?.length ?? 0) > 100,
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Duplicate course or semester capacity exceeded",
      });
    if (
      new Set(value.semesters.map((s) => s.term)).size !==
      value.semesters.length
    )
      ctx.addIssue({ code: "custom", message: "Duplicate semester" });
  });
export type PlanShare = z.infer<typeof planShareSchema>;
type SharedSemester = PlanShare["semesters"][number];

function publicLabel(value?: string) {
  if (
    !value ||
    /\b(?:grade|GPA|withdrawn|dropped|failed|registered)\b|成绩|绩点|退课/i.test(
      value,
    )
  )
    return;
  return academicTitle(value);
}

/** The picker and the final snapshot must count the same rows. A board row
 * can combine statuses from several documents, so check its source attempt.
 * Never forward report labels, earned hours, or private enrollment sections.
 */
export function shareableSemesters(plan: Plan) {
  const evidence = placedCatalogEvidence(plan);
  const omitted = new Set(
    (plan.schedule.groups ?? []).flatMap((group) =>
      group.kind === "alternatives"
        ? group.courseIds.filter((id) => id !== group.selectedCourseId)
        : [],
    ),
  );
  const visible = new Map<string, SharedSemester>();
  for (const row of boardCourses(plan)) {
    if (!term.safeParse(row.term).success) continue;
    const c = row.course.id
      ? row.semester.courses.find((x) => x.id === row.course.id)
      : row.course;
    if (
      !c ||
      (c.id && omitted.has(c.id)) ||
      c.userStatus === "withdrawn-w" ||
      c.userStatus === "dropped-no-w"
    )
      continue;
    const status = academicStatus(c, row.semester);
    const manual = row.source?.source === "manual";
    const semester: SharedSemester = visible.get(row.term) ?? {
      term: row.term,
      campus: semesterCampus(plan, row.term),
      courses: [],
      placeholders: [],
    };
    if (c.kind === "placeholder") {
      if (c.status !== "planned") continue;
      semester.placeholders!.push({
        title: (manual && publicLabel(c.title)) || "Elective",
        credits: null,
      });
    } else {
      if (
        !c.subject ||
        !c.number ||
        !["planned", "completed", "in-progress"].includes(status)
      )
        continue;
      const proof = c.id ? evidence.get(c.id) : undefined;
      const campus =
        status === "planned"
          ? courseCampus(plan, c, row.term)
          : semester.campus;
      const staleSecondary =
        (c.catalogPlacement?.homeCampus || c.draftCampus) &&
        campus === semester.campus;
      const code = c.subject + " " + c.number;
      const originalTerm = (row.semester.term ?? c.term)?.replaceAll(" ", "");
      semester.courses.push({
        subject: c.subject,
        number: c.number,
        ...(semester.campus !== campus && { campus }),
        ...(manual && status === "planned" && { title: publicLabel(c.title) }),
        credits:
          status === "planned" &&
          proof?.term === row.term &&
          proof.campus === campus
            ? proof.hours
            : null,
        ...(manual &&
          status === "planned" &&
          !staleSecondary &&
          originalTerm === row.term &&
          c.section && { section: c.section }),
        ...(!staleSecondary &&
          plan.schedule.sectionChoices?.[row.term]?.[code]?.length && {
            sections: plan.schedule.sectionChoices[row.term][code],
          }),
      });
    }
    visible.set(row.term, semester);
  }
  return visible;
}

export function planShareSnapshot(
  plan: Plan,
  title: string,
  terms: string[],
): PlanShare {
  const visible = shareableSemesters(plan);
  return planShareSchema.parse({
    version: 1,
    title,
    semesters: [...new Set(terms)].sort(termOrder).map(
      (term) =>
        visible.get(term) ?? {
          term,
          campus: semesterCampus(plan, term),
          courses: [],
          placeholders: [],
        },
    ),
  });
}
export function copyPlanShare(
  workspace: Plan,
  input: unknown,
  scenarioId: string,
  id: () => string,
): Plan {
  const snapshot = planShareSchema.parse(input),
    next = emptyPlan(),
    documentId = id();
  next.documents = [
    {
      id: documentId,
      source: "manual",
      pdfOrigin: "export",
      auditMode: "unknown",
      catalogTerm: null,
    },
  ];
  const counts = new Map<string, number>();
  for (const semester of snapshot.semesters)
    for (const c of semester.courses) {
      const key = c.subject + " " + c.number;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  for (const semester of snapshot.semesters) {
    next.schedule.terms.push(semester.term);
    next.schedule.campuses = {
      ...next.schedule.campuses,
      [semester.term]: semester.campus,
    };
    const courses: Plan["semesters"][number]["courses"] = semester.courses.map(
      (course) => {
        if (course.sections?.length)
          next.schedule.sectionChoices = {
            ...next.schedule.sectionChoices,
            [semester.term]: {
              ...next.schedule.sectionChoices?.[semester.term],
              [course.subject + " " + course.number]: course.sections,
            },
          };
        return {
          id: id(),
          documentId,
          kind: "course",
          subject: course.subject,
          number: course.number,
          title: course.title,
          // A copied schedule is a draft, never evidence for the recipient.
          credits: null,
          ...(course.campus && {
            draftCampus: {
              term: semester.term,
              homeCampus: semester.campus,
              campus: course.campus,
            },
          }),
          section: course.section,
          status: "planned",
          evidenceRole: "observation",
          repeated:
            (counts.get(course.subject + " " + course.number) ?? 0) > 1 ||
            undefined,
          page: null,
        };
      },
    );
    for (const slot of semester.placeholders ?? [])
      courses.push({
        ...slot,
        credits: null,
        id: id(),
        documentId,
        subject: null,
        number: null,
        kind: "placeholder",
        evidenceRole: "unknown",
        status: "planned",
        page: null,
      });
    next.semesters.push({
      documentId,
      term: semester.term,
      reportedCredits: null,
      courses,
    });
  }
  return createScenario(workspace, snapshot.title, scenarioId, next);
}
