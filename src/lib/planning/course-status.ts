import { planSchema, type Plan, type PlanCourse } from "./model.ts";
/** Personal annotations never replace the status reported by an academic source. */
export function setCourseUserStatus(
  plan: Plan,
  id: string,
  userStatus: PlanCourse["userStatus"],
) {
  if (!plan.semesters.some((s) => s.courses.some((c) => c.id === id)))
    throw Error("course_removed");
  return planSchema.parse({
    ...plan,
    semesters: plan.semesters.map((s) => ({
      ...s,
      courses: s.courses.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, userStatus };
        // A drop only masks the draft. Clearing it must restore the same
        // forecast and requirement intent, even after the catalog publishes.
        if (userStatus === "registered") delete next.studySuggestion;
        return next;
      }),
    })),
  });
}
