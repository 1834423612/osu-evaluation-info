"use client";

import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { text, type Locale } from "@/lib/i18n";
import type { CourseLookup } from "@/lib/planning/course-catalog";
import type { PlanCourse } from "@/lib/planning/model";
import { semesterLabel, type BoardCourse } from "@/lib/planning/workspace";
import { PlanAction } from "./plan-action";

export type RequirementLink = Pick<CourseLookup, "career" | "campuses"> & {
  id: string;
  title: string;
  program: string;
};
export type ReviewLink = (
  id: string,
  decision:
    | { action: "release"; requirementId: string }
    | { action: "check"; proof: NonNullable<PlanCourse["catalogPlacement"]> },
) => void;

/** Visible without loading the catalog. Only a matching, fixed offering lets
 * the student confirm new credit after moving a linked course. */
export function RequirementLinks({
  links,
  row,
  campus,
  hours,
  locale,
  review,
}: {
  links: RequirementLink[];
  row: BoardCourse;
  campus: NonNullable<PlanCourse["catalogPlacement"]>["campus"];
  hours: number | null;
  locale: Locale;
  review: ReviewLink;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { course, term } = row;
  const id = course.id;
  if (
    !links.length ||
    !id ||
    !["completed", "in-progress", "planned"].includes(course.status)
  )
    return null;
  const first = links[0];
  const estimate = course.catalogPlacement;
  const pending =
    course.status === "planned" &&
    (!estimate ||
      term !== estimate.term ||
      estimate.campus !== campus ||
      links.some(
        (l) =>
          l.career !== estimate.career ||
          (!!l.campuses?.length && !l.campuses.includes(campus)),
      ) ||
      (hours !== null && estimate.hours !== hours));
  const canCheck =
    hours !== null &&
    !!first.career &&
    links.every((l) => l.career === first.career) &&
    term !== "unassigned" &&
    !row.protectedRecord;
  const code = course.subject + " " + course.number;
  return (
    <details
      className="group/links mt-1 min-w-0 text-meta"
      data-requirement-links
      data-needs-review={pending}
    >
      <summary
        className={`flex min-h-7 cursor-pointer list-none items-center gap-1.5 rounded-sm text-start font-medium focus-visible:outline-2 focus-visible:outline-primary ${pending ? "text-amber-800 dark:text-amber-300" : "text-teal-800 dark:text-teal-300"}`}
      >
        <Iconify
          iconify={pending ? "lucide:circle-alert" : "lucide:link2"}
          size={14}
          aria-hidden
        />
        {pending
          ? t("Review assigned credits", "核对关联学分")
          : t("Linked requirements", "已关联要求") + " · " + links.length}
        <Iconify
          className="ms-auto group-open/links:rotate-180"
          iconify="lucide:chevron-down"
          size={13}
          aria-hidden
        />
      </summary>
      <div className="mt-1 grid min-w-0 gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1.5 text-start">
        {pending &&
          (canCheck ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-auto max-w-full flex-wrap justify-start gap-1 text-left whitespace-normal"
              onClick={() =>
                review(id, {
                  action: "check",
                  proof: { term, campus, career: first.career, hours },
                })
              }
            >
              <Iconify iconify="lucide:check" size={14} aria-hidden />
              {t("Use", "采用")} {hours} {t("credits", "学分")} ·{" "}
              {semesterLabel(term, locale)} {campus}
            </Button>
          ) : (
            <p className="leading-relaxed text-muted-foreground">
              {t(
                "No fixed credits verified for this semester, campus and level. Check the course or move it to another term.",
                "当前学期、校区和学段尚无可核实的固定学分。请核对课程详情或调整学期。",
              )}
            </p>
          ))}
        {links.map((l) => (
          <div key={l.id} className="flex min-w-0 items-center gap-1">
            <div className="min-w-0 flex-1 leading-snug wrap-anywhere">
              <span className="text-muted-foreground">{l.program}</span>
              <p>{l.title}</p>
            </div>
            <PlanAction
              locale={locale}
              title={t("Unlink this requirement?", "解除这项关联？")}
              description={t(
                "The course stays in your plan. This requirement will no longer use it.",
                "课程会保留在规划中，这项要求将不再使用它。",
              )}
              label={t("Unlink", "解除关联")}
              item={code + " · " + l.program + " · " + l.title}
              trigger={(open) => (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="shrink-0 px-1.5"
                  onClick={open}
                  aria-label={t("Unlink", "解除关联") + " " + l.title}
                >
                  {t("Unlink", "解除")}
                </Button>
              )}
              confirm={() =>
                review(id, { action: "release", requirementId: l.id })
              }
            />
          </div>
        ))}
      </div>
    </details>
  );
}
