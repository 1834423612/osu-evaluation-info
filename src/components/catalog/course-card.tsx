"use client";
import { cn } from "@/lib/utils";
import { confirmDiscard } from "@/components/forms/draft-guard";
import { recordCourseOpen } from "@/lib/telemetry/client";
import { CourseSaveButton } from "@/components/saved/course-save-button";
import { PageShare } from "@/components/sharing/page-share";
import { SearchMatch } from "./search-match";
import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { recordHistory } from "@/lib/history/store";
import { useSearchParams } from "next/navigation";
import { Iconify } from "@/components/ui/icons";
import { useNestedPanelScroll } from "@/hooks/use-syllabus-scroll";
import { useCourseDetails } from "@/hooks/use-course-details";
import {
  useCourseVisible,
  useSectionAvailability,
} from "@/hooks/use-section-availability";
import { hasOfficialAvailability } from "@/lib/catalog/availability";
import type { CatalogCourse } from "@/lib/catalog/types";
import { courseAcademicCareerLabel } from "@/lib/catalog/presentation";
import { localizedCampus, localizedTerm, text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { RatingSummary } from "@/components/evaluations/rating-summary";
import { EvaluationSourcePicker } from "@/components/evaluations/evaluation-source-picker";
import { CourseSummary, MeetingPreview } from "./course-summary";
import SectionsPanel from "./sections-panel";
import { TranslateText } from "@/components/translation/translate-text";
import { RmpCoursePreview } from "@/components/rmp/rmp-course-preview";
import { trackUmamiEvent } from "@/components/analytics/umami-analytics";
import { EnrollmentWatchControl } from "./enrollment-watch-control";
import { CourseFees, CourseIdentityFacts } from "./course-facts";
import { SeatWatchPanel } from "./seat-watch-panel";
import type { EnrollmentWatchInterval } from "@/hooks/use-preferences";
const EvaluationPanel = dynamic(
  () => import("@/components/evaluations/evaluation-panel"),
  {
    loading: () => (
      <div className="inline-loading flex items-center justify-center gap-2.5 p-5 text-meta text-primary">
        <Iconify
          iconify="lucide:loader-circle"
          size={16}
          className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
        />
      </div>
    ),
  },
);
const RmpPanel = dynamic(() => import("@/components/rmp/rmp-panel"), {
  loading: () => (
    <div className="inline-loading flex items-center justify-center gap-2.5 p-5 text-meta text-primary">
      <Iconify
        iconify="lucide:loader-circle"
        size={16}
        className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
      />
    </div>
  ),
});
const SyllabusPanel = dynamic(
  () => import("@/components/syllabus/syllabus-panel"),
  {
    loading: () => (
      <div className="inline-loading flex items-center justify-center gap-2.5 p-5 text-meta text-primary">
        <Iconify
          iconify="lucide:loader-circle"
          size={16}
          className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
        />
      </div>
    ),
  },
);
const MOBILE_VIEWPORT = "(max-width: 800px)";
function subscribeToViewport(onChange: () => void) {
  const media = window.matchMedia(MOBILE_VIEWPORT);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
function isMobileViewport() {
  return window.matchMedia(MOBILE_VIEWPORT).matches;
}
function useMobileViewport() {
  return useSyncExternalStore(
    subscribeToViewport,
    isMobileViewport,
    () => false,
  );
}
function courseDetailEyeline(course: CatalogCourse, locale: Locale) {
  return [
    `${course.subject} ${course.catalogNumber}`,
    localizedCampus(course.campusCode, locale) || course.campus,
    courseAcademicCareerLabel(course, locale),
    localizedTerm(course.term, locale),
  ].join(" · ");
}
function SeatAvailabilityPreview({
  course,
  locale,
  paused,
}: {
  course: CatalogCourse;
  locale: Locale;
  paused: boolean;
}) {
  const available = hasOfficialAvailability(course);
  let open = 0;
  let closed = 0;
  let waiting = 0;
  const checked = course.sections.filter(
    (section) => section.availability,
  ).length;
  const checking = course.sections.some(
    (section) =>
      section.availabilityState === "loading" ||
      section.availabilityState === "queued",
  );
  const failed = course.sections.some(
    (section) => section.availabilityState === "error",
  );
  for (const section of course.sections) {
    if (
      section.availability &&
      /wait/i.test(section.availability.enrollmentStatus)
    )
      waiting++;
    else if (section.availability?.isOpen === true) open++;
    else if (section.availability?.isOpen === false) closed++;
  }
  return (
    <div className="course-preview mt-1">
      <div
        className="preview-availability flex flex-col gap-1 text-meta font-semibold [grid-area:availability]"
        aria-label={text(locale, "Enrollment availability", "选课情况")}
      >
        {!available ? (
          <span>
            {paused
              ? text(locale, "Checks paused", "空位查询已暂停")
              : checking
                ? text(locale, "Checking seats…", "正在查询空位…")
                : text(locale, "Seats not checked", "空位待查询")}
          </span>
        ) : null}
        {open ? (
          <span className="rounded-[5px] p-[3px_7px] [color:#087b5a] [background:#e6f8f0]">
            {open} {text(locale, "open", "可选")}
          </span>
        ) : null}
        {closed ? (
          <span className="rounded-[5px] p-[3px_7px] [color:#b63848] [background:#fff0f2]">
            {closed} {text(locale, "full", "已满")}
          </span>
        ) : null}
        {waiting ? (
          <span className="rounded-[5px] p-[3px_7px] [color:#805c1b] [background:#fff0cd]">
            {waiting} {text(locale, "waitlisted", "候补")}
          </span>
        ) : null}
        {checked ? (
          <small className="text-meta text-muted-foreground">
            {text(
              locale,
              `${checked}/${course.sections.length} checked`,
              `${checked}/${course.sections.length} 已核验`,
            )}
            {paused ? text(locale, " · paused", " · 已暂停") : ""}
            {failed
              ? text(locale, " · some checks failed", " · 部分更新失败")
              : ""}
          </small>
        ) : null}
      </div>
    </div>
  );
}
export function CourseCard({
  course,
  showSearchMatch = false,
  refreshPreview = false,
  locale,
  saved,
  onSave,
  enrollmentWatch,
  enrollmentWatchInterval,
  onEnrollmentWatchChange,
  onEnrollmentWatchIntervalChange,
}: {
  course: CatalogCourse;
  showSearchMatch?: boolean;
  refreshPreview?: boolean;
  locale: Locale;
  saved: boolean;
  onSave: (course: CatalogCourse) => void;
  enrollmentWatch: boolean;
  enrollmentWatchInterval: EnrollmentWatchInterval;
  onEnrollmentWatchChange: (enabled: boolean) => void;
  onEnrollmentWatchIntervalChange: (seconds: EnrollmentWatchInterval) => void;
}) {
  const searchParams = useSearchParams();
  const { ref: cardRef, visible } = useCourseVisible();
  const isMobile = useMobileViewport();
  const detailId = useId();
  const detailOpener = useRef<HTMLElement | null>(null);
  const scrollPanelRef = useNestedPanelScroll();
  const isSelected = searchParams.get("course") === course.id;
  const requestedTab =
    searchParams.get("detailTab") === "syllabus"
      ? "syllabus"
      : searchParams.get("detailTab") === "ratings"
        ? "ratings"
        : "sections";
  const focusSectionValue = searchParams.get("focusSection");
  const focusSection =
    isSelected &&
    focusSectionValue &&
    /^[A-Za-z0-9_-]{1,24}$/.test(focusSectionValue)
      ? focusSectionValue
      : null;
  const ratingSource =
    searchParams.get("ratingSource") === "rmp" ? "rmp" : "official";
  const tab = isSelected ? requestedTab : null;
  const {
    course: detail,
    source: detailSource,
    loading,
    error,
    refresh: loadDetail,
  } = useCourseDetails(
    course,
    isSelected || (visible && (refreshPreview || !course.courseId)),
  );
  const loaded = detail ?? course;
  const seatChecks = useSectionAvailability(loaded, {
    visible,
    open: isSelected && requestedTab === "sections",
    focused: isSelected,
    watch: enrollmentWatch,
    intervalSeconds: enrollmentWatchInterval,
  });
  const current = seatChecks.course;
  const historyOpen = useRef(false);
  useEffect(() => {
    if (!isSelected) {
      historyOpen.current = false;
      return;
    }
    if (historyOpen.current) return;
    historyOpen.current = true;
    const params = new URLSearchParams({
      q: course.subject + " " + course.catalogNumber,
      course: course.id,
      detailTab: "sections",
      term: course.termCode ?? "",
      campus: (course.campusCode ?? "").toLowerCase(),
    });
    recordCourseOpen(course.id);
    recordHistory({
      id: "course:" + course.id,
      kind: "course",
      title: course.subject + " " + course.catalogNumber + " · " + course.title,
      context: course.term + " · " + course.campus,
      href: "/?" + params,
    });
  }, [
    isSelected,
    course.id,
    course.subject,
    course.catalogNumber,
    course.title,
    course.term,
    course.termCode,
    course.campus,
    course.campusCode,
  ]);
  useEffect(() => {
    if (!isSelected) return;
    if (window.history.state?.courseDetail !== course.id) {
      window.history.replaceState(
        { courseDetail: course.id, courseDetailDepth: 0 },
        "",
        `${window.location.pathname}${window.location.search}${window.location.hash}`,
      );
    }
  }, [course.id, isSelected]);
  function openTab(
    next: "sections" | "ratings" | "syllabus",
    keepOpen = false,
  ) {
    if (!tab && document.activeElement instanceof HTMLElement)
      detailOpener.current = document.activeElement;
    const nextTab = keepOpen || tab !== next ? next : null;
    if (!nextTab) {
      closeDetails();
      return;
    }
    if (tab && nextTab !== tab && !confirmDiscard()) return;
    const params = new URLSearchParams(window.location.search);
    const needsHistoryEntry =
      params.get("course") !== course.id || params.get("detailTab") !== nextTab;
    params.set("course", course.id);
    params.set("detailTab", nextTab);
    if (nextTab !== "ratings") params.delete("ratingSource");
    if (needsHistoryEntry) {
      const query = params.toString();
      const currentDepth =
        window.history.state?.courseDetail === course.id &&
        Number.isSafeInteger(window.history.state?.courseDetailDepth)
          ? window.history.state.courseDetailDepth
          : 0;
      const state = {
        courseDetail: course.id,
        courseDetailDepth:
          currentDepth + Number(!isSelected || currentDepth > 0),
      };
      const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
      if (!isSelected || currentDepth > 0)
        window.history.pushState(state, "", url);
      else window.history.replaceState(state, "", url);
    }
    if (error) void loadDetail();
  }
  function closeDetails() {
    if (!isSelected) return;
    if (window.history.state?.courseDetail === course.id) {
      const depth = window.history.state.courseDetailDepth;
      if (Number.isSafeInteger(depth) && depth > 0) {
        window.history.go(-depth);
        return;
      }
    }
    if (!confirmDiscard()) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("course");
    params.delete("detailTab");
    params.delete("ratingSource");
    params.delete("focusSection");
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
    );
  }
  function setRatingSource(value: string) {
    if (value !== "official" && value !== "rmp") return;
    const params = new URLSearchParams(window.location.search);
    if (
      params.get("course") === course.id &&
      params.get("detailTab") === "ratings" &&
      params.get("ratingSource") === value
    )
      return;
    params.set("course", course.id);
    params.set("detailTab", "ratings");
    params.set("ratingSource", value);
    const query = params.toString();
    const currentDepth =
      window.history.state?.courseDetail === course.id &&
      Number.isSafeInteger(window.history.state?.courseDetailDepth)
        ? window.history.state.courseDetailDepth
        : 0;
    const state = {
      courseDetail: course.id,
      courseDetailDepth: currentDepth + Number(currentDepth > 0),
    };
    const url = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
    if (currentDepth > 0) window.history.pushState(state, "", url);
    else window.history.replaceState(state, "", url);
  }
  const detailContent = (
    <div
      id={detailId}
      ref={scrollPanelRef}
      data-scroll-panel
      className={cn(
        "course-details min-w-0 border-0 p-0",
        isMobile &&
          "min-h-0 flex-1 [touch-action:pan-y] overflow-y-auto [overscroll-behavior-y:contain] pb-[max(24px,_env(safe-area-inset-bottom))] [-webkit-overflow-scrolling:touch]",
      )}
    >
      <Tabs
        value={tab ?? "sections"}
        className="w-full gap-0"
        swipeable
        onValueChange={(value) =>
          void openTab(value as typeof requestedTab, true)
        }
        onSwipeChange={(next) =>
          trackUmamiEvent("ui_interaction", {
            action: "course_detail_swipe",
            direction: next,
            area: "course_details",
            path: window.location.pathname,
          })
        }
      >
        <div className="detail-tabs-row sticky top-0 z-[1] mb-[17px] flex items-center gap-3 [border-bottom-color:var(--line)] bg-white [border-bottom:1px_solid_var(--line)] max-[640px]:gap-[5px]">
          <TabsList
            className="detail-tabs h-auto min-h-11 w-full justify-start gap-4.5 rounded-none bg-transparent p-0 group-data-[orientation=horizontal]/tabs:h-auto max-sm:gap-2"
            variant="line"
            aria-label={text(locale, "Course details", "课程详情")}
          >
            <TabsTrigger
              value="sections"
              className="h-auto min-h-11.5 flex-none rounded-none border-b-2 border-transparent px-0.5 pt-3 pb-[11px] text-control text-muted-foreground group-data-[variant=line]/tabs-list:after:bottom-0 group-data-[variant=line]/tabs-list:after:bg-primary data-[state=active]:text-primary max-sm:min-h-11 max-sm:px-0 max-sm:text-meta"
            >
              {text(locale, "Class sections", "开课班次")}
            </TabsTrigger>
            <TabsTrigger
              value="ratings"
              className="h-auto min-h-11.5 flex-none rounded-none border-b-2 border-transparent px-0.5 pt-3 pb-[11px] text-control text-muted-foreground group-data-[variant=line]/tabs-list:after:bottom-0 group-data-[variant=line]/tabs-list:after:bg-primary data-[state=active]:text-primary max-sm:min-h-11 max-sm:px-0 max-sm:text-meta"
            >
              {text(locale, "Evaluations & trends", "教学评价与趋势")}
            </TabsTrigger>
            <TabsTrigger
              value="syllabus"
              className="h-auto min-h-11.5 flex-none rounded-none border-b-2 border-transparent px-0.5 pt-3 pb-[11px] text-control text-muted-foreground group-data-[variant=line]/tabs-list:after:bottom-0 group-data-[variant=line]/tabs-list:after:bg-primary data-[state=active]:text-primary max-sm:min-h-11 max-sm:px-0 max-sm:text-meta"
            >
              {text(locale, "Syllabus", "教学大纲")}
            </TabsTrigger>
          </TabsList>
          <span className="detail-term filter-match-count ml-auto [flex:0_0_auto] text-meta text-muted-foreground max-[640px]:hidden max-[540px]:hidden">
            {localizedTerm(course.term, locale)}
          </span>
        </div>
        <TabsContent className="min-w-0" value="sections">
          <div
            role="region"
            aria-label={text(locale, "Course detail", "课程详情")}
          >
            {detailSource?.mode === "mirror" ? (
              <p className="detail-note filter-match-count snapshot-note m-[11px_0] rounded-[7px] bg-accent p-[11px_13px] text-meta leading-[1.6] text-accent-foreground text-muted-foreground [border:1px_solid_var(--accent-border)]">
                {text(
                  locale,
                  `Saved snapshot · ${new Date(detailSource.snapshotAt ?? "").toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}`,
                  `备份资料 · ${new Date(detailSource.snapshotAt ?? "").toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" })}`,
                )}
              </p>
            ) : null}
            <TranslateText
              text={current.description}
              locale={locale}
              className="full-description max-w-[75ch] text-body leading-relaxed text-foreground"
            />
            <CourseFees course={current} locale={locale} />
            {current.attributes.length ? (
              <div className="attribute-list mb-4.5 flex flex-wrap gap-[7px]">
                {current.attributes.map((attribute) => (
                  <Badge
                    className="text-meta font-normal whitespace-normal"
                    variant="outline"
                    key={attribute}
                  >
                    {attribute}
                  </Badge>
                ))}
              </div>
            ) : null}
            <div className="availability-refresh my-[0.75rem] flex flex-wrap items-center justify-between gap-[0.75rem] text-meta [color:var(--muted-foreground)]">
              <EnrollmentWatchControl
                className="flex-[1_1_100%] border-t border-border pt-2.5 max-[600px]:gap-2"
                toggleClassName="basis-60 max-[600px]:basis-full"
                frequencyClassName="max-[600px]:ml-[49px]"
                enabled={enrollmentWatch}
                intervalSeconds={enrollmentWatchInterval}
                locale={locale}
                onEnabledChange={onEnrollmentWatchChange}
                onIntervalChange={onEnrollmentWatchIntervalChange}
              />
            </div>
            <SeatWatchPanel
              course={current}
              locale={locale}
              selected={seatChecks.selected}
              onSelect={seatChecks.select}
              running={seatChecks.running}
              onStart={seatChecks.start}
              onStop={seatChecks.stop}
              countdown={seatChecks.countdown}
              intervalSeconds={seatChecks.intervalSeconds}
              enabled={enrollmentWatch}
            />
            {loading ? (
              <div className="inline-loading flex items-center justify-center gap-2.5 p-5 text-meta text-primary">
                <Iconify
                  iconify="lucide:loader-circle"
                  className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                  size={17}
                />
                {text(locale, "Fetching all sections…", "正在获取完整班次…")}
              </div>
            ) : null}
            {error ? (
              <div className="inline-error p-[12px_0] text-meta leading-[1.7] text-accent-foreground">
                {text(
                  locale,
                  "Course details could not be refreshed. Seat checks are shown separately.",
                  "课程资料暂无法刷新；空位查询结果单独展示。",
                )}{" "}
                <button
                  className="underline"
                  data-analytics-action="enrollment_retry"
                  onClick={() => void openTab("sections", true)}
                >
                  {text(locale, "Retry", "重试")}
                </button>
              </div>
            ) : null}
            {current.archive ? (
              <p
                className="detail-note filter-match-count m-[11px_0] text-meta leading-[1.6] text-muted-foreground"
                role="status"
              >
                {current.archive.reason === "term-not-listed"
                  ? text(
                      locale,
                      "Archived term · Latest saved complete snapshot",
                      "学期已归档 · 显示最近完整副本",
                    )
                  : text(
                      locale,
                      "Not in the latest catalog · Showing the saved course",
                      "最近目录未收录 · 显示已保存课程",
                    )}
              </p>
            ) : null}
            <SectionsPanel
              course={current}
              locale={locale}
              focusClassNumber={focusSection}
              watch={enrollmentWatch}
              selected={seatChecks.selected}
              onSelect={seatChecks.select}
              onRefresh={() => void seatChecks.refresh()}
              refreshing={seatChecks.loading}
              onRefreshSection={(classNumber) =>
                void seatChecks.refreshSection(classNumber)
              }
            />
          </div>
        </TabsContent>
        <TabsContent className="min-w-0" value="ratings">
          <div
            role="region"
            aria-label={text(locale, "Course detail", "课程详情")}
          >
            {ratingSource === "official" && (
              <p className="detail-note filter-match-count m-[11px_0] text-meta leading-[1.6] text-muted-foreground">
                {text(
                  locale,
                  `Historical course averages from ${course.campus} campus. Instructor results are shown separately below.`,
                  `以下为 ${course.campus} 校区的历届课程汇总；教师个人评价在下方分别展示。`,
                )}
              </p>
            )}
            {loading ? (
              <p
                className="inline-loading flex items-center justify-center gap-2.5 p-5 text-meta text-primary"
                role="status"
              >
                <Iconify
                  iconify="lucide:loader-circle"
                  size={16}
                  className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                />
                {text(
                  locale,
                  "Loading current instructors…",
                  "正在获取当前授课教师…",
                )}
              </p>
            ) : error ? (
              <p
                className="inline-error p-[12px_0] text-meta leading-[1.7] text-accent-foreground"
                role="status"
              >
                {text(
                  locale,
                  "Current sections could not be refreshed. Verified course history remains available.",
                  "当前班次暂无法刷新，仍可查看已核实的课程历史评价。",
                )}{" "}
                <button
                  className="underline"
                  onClick={() => void openTab("ratings", true)}
                >
                  {text(locale, "Retry", "重试")}
                </button>
              </p>
            ) : null}
            <Tabs
              value={ratingSource}
              onValueChange={setRatingSource}
              className="rating-source-tabs mt-[15px] min-w-0 gap-4.5"
            >
              <EvaluationSourcePicker course={current} locale={locale} />
              <TabsContent className="min-w-0" value="official">
                <EvaluationPanel
                  summary={current.evaluation}
                  locale={locale}
                  subject={current.subject}
                />
              </TabsContent>
              <TabsContent className="min-w-0" value="rmp">
                <RmpPanel course={current} locale={locale} />
              </TabsContent>
            </Tabs>
          </div>
        </TabsContent>
        <TabsContent className="min-w-0" value="syllabus">
          <SyllabusPanel
            course={current}
            locale={locale}
            focusClassNumber={focusSection}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
  return (
    <article
      ref={cardRef}
      className="course-card surface-panel overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/30"
      data-analytics-label="course_card"
      data-analytics-value={`${course.subject} ${course.catalogNumber}`}
      tabIndex={0}
      onClick={(event) => {
        // React portals bubble through this card; their controls must not reopen the sections tab.
        if (!event.currentTarget.contains(event.target as Node)) return;
        const target = event.target as HTMLElement;
        if (
          target.closest(
            "button, a, details, input, select, textarea, [role=tab], [data-slot=sheet-content], [data-slot=drawer-content]",
          )
        )
          return;
        void openTab("sections", true);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          void openTab("sections", true);
        }
      }}
      aria-label={`${course.subject} ${course.catalogNumber}: ${current.title}`}
    >
      {showSearchMatch ? (
        <SearchMatch evidence={course.searchMatch} locale={locale} />
      ) : null}
      <CourseSummary
        identity={
          <div className="course-content min-w-0">
            <div className="course-eyeline mb-1 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="course-code shrink-0 text-control font-semibold tracking-normal whitespace-nowrap text-primary">
                {course.subject} {course.catalogNumber}
              </span>
              <CourseIdentityFacts course={current} locale={locale} compact />
              <PageShare locale={locale} course={current} compact />
              <CourseSaveButton
                course={current}
                saved={saved}
                locale={locale}
                onSave={onSave}
                compact
              />
            </div>
            <h2 className="mt-1 mb-2 text-left text-course-title font-semibold text-foreground">
              <button
                className="block w-full text-left wrap-anywhere [font:inherit] focus-visible:outline-2 focus-visible:outline-ring"
                data-analytics-action="course_open"
                data-analytics-label="course"
                data-analytics-value={`${course.subject} ${course.catalogNumber}`}
                onClick={() => void openTab("sections")}
                aria-haspopup="dialog"
                aria-expanded={Boolean(tab)}
                aria-controls={tab ? detailId : undefined}
              >
                {current.title || `${course.subject} ${course.catalogNumber}`}
              </button>
            </h2>
            <TranslateText
              text={current.description}
              locale={locale}
              className="course-description mt-0 mb-1 text-control leading-snug text-muted-foreground"
              preview
            />
            <div className="course-meta flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Iconify
                  className="size-3.5"
                  iconify="lucide:graduation-cap"
                  size={13}
                />
                {courseAcademicCareerLabel(current, locale)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Iconify
                  className="size-3.5"
                  iconify="lucide:map-pin"
                  size={13}
                />
                {course.campus}
              </span>
              {course.attributes.slice(0, 1).map((attribute) => (
                <Badge
                  className="max-w-full whitespace-normal"
                  variant="secondary"
                  key={attribute}
                >
                  {attribute}
                </Badge>
              ))}
              <Button
                variant="ghost"
                size="xs"
                className="min-h-8 px-1 text-meta"
                onClick={() => openTab("syllabus", true)}
                aria-haspopup="dialog"
                aria-controls={tab ? detailId : undefined}
              >
                <Iconify
                  className="size-3.5"
                  iconify="lucide:file-text"
                  size={13}
                />
                {text(locale, "Syllabus", "教学大纲")}
              </Button>
            </div>
            <div className="mt-2.5 [&:empty]:hidden">
              <CourseFees course={current} locale={locale} compact />
            </div>
          </div>
        }
        feedback={
          <>
            <button
              className="group/course-rating rating-trigger flex w-full flex-wrap items-baseline gap-x-2 gap-y-0.5 text-left"
              onClick={() => void openTab("ratings")}
              aria-expanded={Boolean(tab)}
              aria-haspopup="dialog"
              aria-controls={tab ? detailId : undefined}
              aria-label={text(
                locale,
                "Show historical course evaluations",
                "查看课程历史评价",
              )}
            >
              <span className="rating-caption inline-flex items-center gap-1 text-meta font-semibold">
                {text(locale, "OSU evaluations", "OSU 教学评价")}
                <Iconify iconify="lucide:arrow-up-right" size={13} />
              </span>
              <RatingSummary
                summary={current.evaluation}
                locale={locale}
                compact
              />
            </button>
            <RmpCoursePreview course={current} locale={locale} />
          </>
        }
        meetings={
          <>
            <MeetingPreview course={current} locale={locale} />
            <SeatAvailabilityPreview
              course={current}
              locale={locale}
              paused={seatChecks.paused}
            />
          </>
        }
      />
      {isMobile ? (
        <Drawer
          open={Boolean(tab)}
          onOpenChange={(open) => !open && closeDetails()}
          shouldScaleBackground={false}
          handleOnly
        >
          <DrawerContent
            className="course-detail-drawer h-[94dvh] max-h-[94dvh] w-full max-w-full overflow-hidden overflow-y-auto rounded-[16px_16px_0_0] border-border bg-white p-[0_18px_28px] pb-0 data-[vaul-drawer-direction=bottom]:max-h-[94dvh] max-[640px]:pr-[15px] max-[640px]:pl-[15px] [&::after]:hidden [@media_(hover:_none),_(pointer:_coarse)]:rounded-[17px_17px_0_0]"
            onHandleDismiss={closeDetails}
            handleLabel={text(
              locale,
              "Drag down to close course details",
              "向下拖动关闭课程详情",
            )}
            onCloseAutoFocus={(event) => {
              if (detailOpener.current?.isConnected) {
                event.preventDefault();
                detailOpener.current.focus({ preventScroll: true });
              }
            }}
            onInteractOutside={(event) => {
              const target = event.detail.originalEvent.target;
              if (
                target instanceof Element &&
                target.closest(
                  ".action-toast, [data-language-notice], [data-translation-popover], [data-page-share]",
                )
              )
                event.preventDefault();
            }}
            onEscapeKeyDown={(event) => {
              if (
                event.target instanceof Element &&
                event.target.closest("[data-trend-point]") &&
                event.target
                  .closest("[data-trend-chart]")
                  ?.querySelector("[data-trend-tooltip]")
              )
                event.preventDefault();
            }}
          >
            <DrawerHeader className="course-detail-header relative m-[0_-18px_13px] flex shrink-0 flex-row items-start justify-between gap-4.5 bg-white p-[25px_18px_15px] pt-3 text-left [border-bottom:1px_solid_var(--line)] group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left group-data-[vaul-drawer-direction=top]/drawer-content:text-left max-[640px]:mr-[-15px] max-[640px]:ml-[-15px] max-[640px]:pr-[15px] max-[640px]:pl-[15px]">
              <div className="min-w-0">
                <span className="course-detail-eyeline block max-w-full text-meta leading-[1.5] font-bold wrap-anywhere text-primary">
                  {courseDetailEyeline(current, locale)}
                </span>
                <DrawerTitle className="mt-[5px] text-section-title leading-[1.3] wrap-anywhere text-foreground max-[640px]:text-section-title">
                  {current.title || `${course.subject} ${course.catalogNumber}`}
                </DrawerTitle>
                <DrawerDescription className="mt-[7px] text-control leading-[1.5] text-muted-foreground max-[640px]:text-meta">
                  {text(
                    locale,
                    "Section times, instructors, enrollment, and historical evaluations.",
                    "查看班次时间、教师、选课人数与历史评价。",
                  )}
                </DrawerDescription>
                <div className="course-facts-share flex min-w-0 flex-wrap items-center gap-2">
                  <CourseIdentityFacts
                    course={current}
                    locale={locale}
                    className="mt-0"
                  />
                  <PageShare locale={locale} course={current} compact />
                  <CourseSaveButton
                    course={current}
                    saved={saved}
                    locale={locale}
                    onSave={onSave}
                  />
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={text(
                  locale,
                  "Close course details",
                  "关闭课程详情",
                )}
                onClick={closeDetails}
              >
                <Iconify iconify="lucide:x" />
              </Button>
            </DrawerHeader>
            {tab ? detailContent : null}
          </DrawerContent>
        </Drawer>
      ) : (
        <Sheet
          open={Boolean(tab)}
          onOpenChange={(open) => !open && closeDetails()}
        >
          <SheetContent
            side="right"
            className={`course-detail-panel ${tab === "syllabus" ? "w-[min(1120px,_96vw)]" : "w-[min(760px,_91vw)]"} max-w-none gap-0 overflow-y-auto [border-left-color:var(--line)] bg-white p-[0_26px_28px]`}
            showCloseButton={false}
            aria-describedby={`${detailId}-description`}
            onCloseAutoFocus={(event) => {
              if (detailOpener.current?.isConnected) {
                event.preventDefault();
                detailOpener.current.focus({ preventScroll: true });
              }
            }}
            onInteractOutside={(event) => {
              const target = event.detail.originalEvent.target;
              if (
                target instanceof Element &&
                target.closest(
                  ".action-toast, [data-language-notice], [data-translation-popover], [data-page-share]",
                )
              )
                event.preventDefault();
            }}
            onEscapeKeyDown={(event) => {
              if (
                event.target instanceof Element &&
                event.target.closest("[data-trend-point]") &&
                event.target
                  .closest("[data-trend-chart]")
                  ?.querySelector("[data-trend-tooltip]")
              )
                event.preventDefault();
            }}
          >
            <SheetHeader className="course-detail-header relative m-[0_-26px_14px] flex flex-row items-start justify-between gap-4.5 bg-white p-[25px_26px_18px] text-left [border-bottom:1px_solid_var(--line)]">
              <div className="min-w-0">
                <span className="course-detail-eyeline block max-w-full text-meta leading-[1.5] font-bold wrap-anywhere text-primary">
                  {courseDetailEyeline(current, locale)}
                </span>
                <SheetTitle className="mt-[5px] text-section-title leading-[1.3] wrap-anywhere text-foreground max-[640px]:text-section-title">
                  {current.title || `${course.subject} ${course.catalogNumber}`}
                </SheetTitle>
                <SheetDescription
                  className="mt-[7px] text-control leading-[1.5] text-muted-foreground max-[640px]:text-meta"
                  id={`${detailId}-description`}
                >
                  {text(
                    locale,
                    "Section times, instructors, enrollment, and historical evaluations.",
                    "查看班次时间、教师、选课人数与历史评价。",
                  )}
                </SheetDescription>
                <div className="course-facts-share flex min-w-0 flex-wrap items-center gap-2">
                  <CourseIdentityFacts
                    course={current}
                    locale={locale}
                    className="mt-0"
                  />
                  <PageShare locale={locale} course={current} compact />
                  <CourseSaveButton
                    course={current}
                    saved={saved}
                    locale={locale}
                    onSave={onSave}
                  />
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={text(
                  locale,
                  "Close course details",
                  "关闭课程详情",
                )}
                onClick={closeDetails}
              >
                <Iconify iconify="lucide:x" />
              </Button>
            </SheetHeader>
            {tab ? detailContent : null}
          </SheetContent>
        </Sheet>
      )}
    </article>
  );
}
