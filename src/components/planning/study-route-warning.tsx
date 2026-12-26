"use client";
import { useMemo } from "react";
import type { Plan } from "@/lib/planning/model";
import {
  studyDates,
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
import { CampusIcon } from "@/components/ui/campus-label";
import { SeasonMark } from "./semester-visuals";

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
  const when = (code: string) => localizedTermCode(code, locale);
  const site = (c: StudyRoute["campus"]) => localizedCampus(c, locale);
  const periods = conflicts.filter((c) => !c.course);
  const courses = conflicts.filter((c) => c.course);
  const form = props.edit ? props.route : null;
  const next = form ? matchBoardRoute(plan, form) : undefined;
  const selected = form?.campusChoices ?? {};
  const changing = periods.some((c) => selected[c.term] === c.expected);
  const pending = periods.filter(
    (c) => ![c.board, c.expected].includes(selected[c.term]),
  ).length;
  function choose(side: "board" | "expected", term?: string) {
    if (!props.edit) return;
    const campusChoices = { ...selected };
    for (const row of periods)
      if (!term || row.term === term) campusChoices[row.term] = row[side];
    const next = { ...props.route, campusChoices, campusApproved: false };
    if (next.regional.length) {
      const from = studyDates(next).col.find(
        (term) => term >= next.regionalFrom,
      );
      next.regionalFrom = from ?? "";
      if (!from) next.regional = [];
    }
    props.edit(next);
  }
  return (
    <section
      data-study-route-warning=""
      className="my-1 grid min-w-0 gap-2 rounded-lg bg-muted p-3 text-meta"
    >
      <h4 className="m-0 flex items-center gap-2 text-control font-semibold">
        <Iconify
          iconify={
            pending || courses.length
              ? "lucide:alert-triangle"
              : "lucide:check-circle2"
          }
          size={17}
          className={
            pending || courses.length
              ? "shrink-0 text-warning"
              : "shrink-0 text-success"
          }
        />
        {periods.length && !props.edit
          ? t("Different term campuses", "学期校区与路线不同")
          : periods.length
            ? t("Choose a campus for each term", "为各学期选择排课校区")
            : t("Check your course locations", "请核对跨校课程")}
      </h4>
      {!!periods.length && props.edit && (
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span
            role="status"
            className={pending ? "text-warning" : "text-success"}
          >
            {pending
              ? t(
                  pending + " left to choose",
                  "还有 " + pending + " 个学期待选",
                )
              : t("All campuses selected", "校区已选好")}
          </span>
          {periods.length > 1 && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="link"
                size="sm"
                className="min-h-11 px-1 text-[#165c59]"
                onClick={() => choose("board")}
              >
                {t("Use board for all", "全部按学期板")}
              </Button>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="min-h-11 px-1 text-[#165c59]"
                onClick={() => choose("expected")}
              >
                {t("Use route for all", "全部按排课路线")}
              </Button>
            </div>
          )}
        </div>
      )}
      {periods.map(({ term, board, expected }) => (
        <div
          key={term}
          data-study-term={term}
          role="group"
          aria-label={when(term)}
          className="grid min-w-0 items-center gap-2 border-t border-border pt-2 @min-[620px]/ref:grid-cols-[minmax(8rem,auto)_1fr]"
        >
          <span className="flex items-center gap-1.5 font-medium tabular-nums">
            <SeasonMark term={term} size={24} />
            {when(term)}
          </span>
          <div className="grid min-w-0 grid-cols-2 gap-1.5">
            {(["board", "route"] as const).map((side) => {
              const campus = side === "board" ? board : expected;
              const active = selected[term] === campus;
              const source =
                side === "board"
                  ? t("Board", "学期板")
                  : t("Route", "排课路线");
              return props.edit ? (
                <Button
                  key={side}
                  type="button"
                  variant="outline"
                  data-study-use={side}
                  aria-pressed={active}
                  onClick={() =>
                    choose(side === "board" ? "board" : "expected", term)
                  }
                  className="h-auto min-h-12 min-w-0 flex-col gap-0.5 bg-card px-1 py-2 font-medium whitespace-normal aria-pressed:border-success aria-pressed:bg-success-soft aria-pressed:text-success"
                >
                  <span className="flex items-center gap-1 text-meta font-normal">
                    {active && <Iconify iconify="lucide:check" size={14} />}
                    {source}
                  </span>
                  <span className="inline-flex max-w-full items-center gap-1 wrap-anywhere">
                    <CampusIcon value={campus} />
                    {site(campus)}
                  </span>
                </Button>
              ) : (
                <span key={side}>
                  {source} · {site(campus)}
                </span>
              );
            })}
          </div>
        </div>
      ))}
      {props.edit && changing && (
        <p className="m-0 text-pretty text-muted-foreground">
          {t(
            "Campus changes apply to a separate plan. Choose sections again for changed terms. Your original stays intact.",
            "改校区只会写入新方案，改动学期需重新选班次。原方案不变。",
          )}
        </p>
      )}
      {props.edit && pending > 0 && next && (
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-11 w-fit max-w-full justify-start px-0 text-start whitespace-normal text-[#165c59]"
          onClick={() => props.edit?.(next)}
        >
          {t("Align the whole route", "调整整条路线")} ·{" "}
          {[
            next.move !== next.start && site(next.campus),
            next.move && when(next.move) + " · " + site("COL"),
          ]
            .filter(Boolean)
            .join(" → ")}
        </Button>
      )}
      {!!courses.length && (
        <div className="grid min-w-0 gap-2">
          {courses.map(({ course, term, board, expected }, i) => (
            <div
              key={term + i}
              className="flex flex-wrap items-center justify-between gap-1 border-t border-border pt-2"
            >
              <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                <SeasonMark term={term} size={24} />
                {when(term)}
                <strong className="font-semibold">{course}</strong>
                <CampusIcon value={board} />
                {site(board)}
              </span>
              {props.edit && expected === "COL" && board !== "COL" && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-11 max-w-full whitespace-normal"
                  onClick={() => {
                    if (!props.edit) return;
                    props.edit({
                      ...props.route,
                      regional: [...new Set([...props.route.regional, board])],
                      regionalFrom: [props.route.regionalFrom, term]
                        .filter(Boolean)
                        .sort()[0],
                    });
                  }}
                >
                  {t("Allow ", "允许在") +
                    site(board) +
                    t(" from this term", "跨校修读（从本学期起）")}
                </Button>
              )}
            </div>
          ))}
          <p className="m-0 text-muted-foreground">
            {t(
              "Keep the course location by allowing its campus, or change the route before scheduling.",
              "允许对应校区跨校修读，或调整排课路线后再生成。",
            )}
          </p>
        </div>
      )}
      {!props.edit && (
        <p className="m-0 text-muted-foreground">
          {t(
            "Open Plan remaining courses to choose the campus before scheduling.",
            "请到「排剩下的课」选择校区后再排课。",
          )}
        </p>
      )}
    </section>
  );
}
