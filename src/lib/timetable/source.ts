import type { Plan } from "../planning/model.ts";
import { editScenario } from "../planning/scenarios.ts";
import { currentSemester } from "../planning/workspace.ts";
import {
  registeredTerms,
  saveTimetableSections,
  semesterPattern,
} from "../calendar/timetable.ts";

export type ScopeQuery = Pick<URLSearchParams, "get" | "getAll">;

// An omitted plan is the main plan. A deleted, duplicate or malformed plan
// parameter never switches the reader (or the section editor) back to it.
export function timetableSource(workspace: Plan, query: ScopeQuery) {
  const id = query.get("plan");
  const scenario =
    id && query.getAll("plan").length === 1
      ? workspace.scenarios?.find((s) => s.id === id)
      : undefined;
  const plan = id === null ? workspace : scenario?.plan;
  const preview =
    query.get("mode") === "preview" ||
    (id !== null && query.get("mode") !== "registered");
  const terms = plan ? registeredTerms(plan, preview) : [];
  const requested = query.get("term");
  const semester = currentSemester();
  const term =
    requested && semesterPattern.test(requested)
      ? requested
      : terms.includes(semester)
        ? semester
        : terms[0];
  return {
    id,
    plan,
    title: scenario?.title,
    preview,
    terms,
    term,
    canPublish: id === null && !preview,
  };
}

export function timetablePath(
  id: string | null,
  term?: string,
  preview?: boolean,
) {
  const next = new URLSearchParams();
  if (id !== null) next.set("plan", id);
  if (term) next.set("term", term);
  if (preview !== undefined)
    next.set("mode", preview ? "preview" : "registered");
  return "/timetable" + (next.size ? "?" + next : "");
}

export function semesterPlanPath(id: string | null, term?: string) {
  return timetablePath(id, term).replace("/timetable", "/planning");
}

// Called against the latest workspace inside the local mutation lock. Never
// replace another scenario or write a stale page's entire workspace back.
export function saveScopedSections(
  workspace: Plan,
  scope: { id: string | null; term: string; preview: boolean },
  selection: string,
  code: string,
  campus: string,
  numbers: string[],
) {
  if (scope.id === "") throw Error("Invalid source");
  return editScenario(workspace, scope.id, (plan) =>
    saveTimetableSections(
      plan,
      scope.term,
      selection,
      code,
      campus,
      numbers,
      scope.preview,
    ),
  );
}
