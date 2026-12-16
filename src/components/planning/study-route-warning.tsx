"use client";
import { useMemo } from "react";
import type { Plan } from "@/lib/planning/model";
import {
  studyRouteConflicts,
  matchBoardRoute,
  type StudyForm,
  type StudyRoute,
} from "@/lib/planning/study-settings";
import {
  localizedTermCode,
  localizedCampus,
  type Locale,
  text,
} from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";

type Props = { plan: Plan; locale: Locale } & (
  | { route: StudyRoute; edit?: undefined }
  | { route: StudyForm; edit: (next: StudyForm) => void }
);
export function StudyRouteWarning(props: Props) {
  const { plan, locale, route } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const conflicts = useMemo(
    () => studyRouteConflicts(plan, route),
    [plan, route],
  );
  if (!conflicts.length) return null;
  const next = props.edit ? matchBoardRoute(plan, props.route) : undefined;
  const when = (code: string) => localizedTermCode(code, locale);
  const site = (campus: StudyRoute["campus"]) =>
    localizedCampus(campus, locale);
  const proposal =
    next &&
    [
      next.move !== next.start && site(next.campus),
      next.move && when(next.move) + " · " + site("COL"),
    ]
      .filter(Boolean)
      .join(" → ");
  return (
    <div
      role="status"
      className="my-1 grid min-w-0 gap-1.5 rounded-md border-s-[3px] border-amber-500 bg-amber-50/80 px-3 py-2 text-meta text-amber-950"
      data-study-route-warning=""
    >
      <strong className="flex items-center gap-2 text-control font-semibold">
        <Iconify iconify="lucide:map-pin" size={16} />
        {conflicts.some((c) => c.course)
          ? t("Check your course locations", "请核对跨校课程")
          : t("Campus differs from the semester board", "校区与学期板不一致")}
      </strong>
      <ul className="m-0 grid gap-1 p-0">
        {conflicts.map(({ term, board, expected, course }, i) => (
          <li className="flex flex-wrap gap-x-3 gap-y-0.5" key={term + "-" + i}>
            <b className="font-medium">{when(term)}</b>
            <span>
              {course ? course + " · " : t("Board · ", "学期板 · ")}
              {site(board)}
            </span>
            <span>
              {t("Route · ", "排课路线 · ")}
              {site(expected)}
            </span>
          </li>
        ))}
      </ul>
      {conflicts.some((c) => c.course) && (
        <p className="m-0">
          {t(
            "Allow the listed campus from that term or change the course location first. Saved courses stay on your board.",
            "请勾选列出的分校并把起始时间调到对应学期或更早，也可以先更改课程地点。已排课程会保留。",
          )}
        </p>
      )}
      {conflicts.some((c) => !c.course) && (
        <p className="m-0">
          {props.edit
            ? t(
                "We skip these terms. Adjust the route here or change the campus on the board. Your courses will stay put.",
                "排课会跳过这些学期。请调整这里的路线，或到学期板更改校区。已有课程会保留。",
              )
            : t(
                "This checklist uses your saved route. Check these terms under Plan remaining courses before relying on it.",
                "下方核对沿用已保存的排课路线。请到“排剩下的课”核对这些学期，再使用结果。",
              )}
        </p>
      )}
      {next && props.edit && (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 w-fit max-w-full gap-2 bg-card text-start whitespace-normal text-foreground"
          onClick={() => props.edit?.(next)}
        >
          {t("Try this route · ", "试用路线 · ")}
          {proposal}
        </Button>
      )}
    </div>
  );
}
