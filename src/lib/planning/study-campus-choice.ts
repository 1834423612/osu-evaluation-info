import type { Plan } from "./model.ts";
import type { Campus } from "./reference-model.ts";
import { periodLabel } from "./degree-policy.ts";
import { setSemesterCampuses } from "./schedule.ts";
import {
  studyRouteConflicts,
  type StudyForm,
  type studyRequest,
} from "./study-settings.ts";

type Request = ReturnType<typeof studyRequest>;

// Resolve placement conflicts before asking the worker for a schedule. A
// route change is staged on a copy, never written to the original board.
export function resolveStudyCampuses(
  plan: Plan,
  form: StudyForm,
  request: Request,
) {
  const conflicts = studyRouteConflicts(plan, form);
  const campuses = { ...request?.options.campuses };
  const changes: Record<string, Campus> = {};
  const compare = new Set(request?.compare);
  let pending = 0,
    custom = false;
  for (const { term, board, expected, course } of conflicts) {
    if (course) {
      pending++;
      continue;
    }
    const choice = form.campusChoices?.[term];
    if (choice === board) {
      campuses[term] = board;
      if (board !== form.campus) compare.add(board);
      custom = true;
    } else if (choice === expected) changes[periodLabel(term)] = expected;
    else pending++;
  }
  const changedBoard = Object.keys(changes).length > 0;
  const prepared = changedBoard ? setSemesterCampuses(plan, changes) : plan;
  if (!request || !custom)
    return {
      conflicts,
      pending,
      changedBoard,
      custom,
      plan: prepared,
      request,
    };
  // Per-term overrides never imply permission for a different campus transfer.
  const options = { ...request.options, campuses };
  if (options.degree)
    options.degree = { ...options.degree, campusApproved: false };
  if (options.campusPlan)
    options.campusPlan = { ...options.campusPlan, campusApproved: false };
  return {
    conflicts,
    pending,
    changedBoard,
    custom,
    plan: prepared,
    request: { options, compare: [...compare] },
  };
}
