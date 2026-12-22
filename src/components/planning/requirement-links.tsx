"use client";

import { useRef, useState } from "react";
import { PlanningDialog } from "./planning-surface";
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
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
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
  const label = pending
    ? t("Review assigned credits", "核对关联学分")
    : t("Linked requirements", "已关联要求") + " · " + links.length;
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        size="sm"
        aria-haspopup="dialog"
        data-requirement-links
        data-needs-review={pending}
        onClick={() => setOpen(true)}
        className="mt-1 h-auto min-h-9 max-w-full gap-1.5 px-1 text-meta whitespace-normal text-teal-800 has-[>svg]:px-1 data-[needs-review=true]:text-amber-800"
      >
        <Iconify
          iconify={pending ? "lucide:circle-alert" : "lucide:link2"}
          size={14}
          aria-hidden
        />
        {label}
        <Iconify iconify="lucide:chevron-right" size={14} aria-hidden />
      </Button>
      {open && (
        <PlanningDialog
          open
          guard={false}
          onOpenChange={setOpen}
          title={code + " · " + label}
          description={semesterLabel(term, locale) + " · " + campus}
          closeLabel={t("Close", "关闭")}
        >
          <div className="grid min-w-0 gap-3 text-control">
            {pending &&
              (canCheck ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-auto max-w-full flex-wrap justify-start gap-1 text-left whitespace-normal"
                  onClick={() => {
                    review(id, {
                      action: "check",
                      proof: { term, campus, career: first.career, hours },
                    });
                    setOpen(false);
                  }}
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
              <div
                key={l.id}
                className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white p-3"
              >
                <div className="min-w-0 flex-1 leading-snug wrap-anywhere">
                  <span className="text-meta text-slate-600">{l.program}</span>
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
                  confirm={() => {
                    const card =
                      trigger.current?.closest<HTMLElement>(
                        "[data-planned-id]",
                      );
                    review(id, { action: "release", requirementId: l.id });
                    setOpen(false);
                    // Unlinking the last rule removes the opener from the card.
                    requestAnimationFrame(() => {
                      if (!trigger.current?.isConnected && card?.isConnected)
                        card.focus({ preventScroll: true });
                    });
                  }}
                />
              </div>
            ))}
          </div>
        </PlanningDialog>
      )}
    </>
  );
}
