"use client";
import { CampusLabel } from "@/components/ui/campus-label";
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
import { SectionOverview } from "./section-overview";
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
export function CourseCard({
  course,
  showSearchMatch = false,
  refreshPreview = false,
  restrictPreviewSections = false,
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
  restrictPreviewSections?: boolean;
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
    isSelected
      ? "detail"
      : !restrictPreviewSections && visible && (refreshPreview || !course.courseId)
        ? "preview"
        : "idle",
  );
  // Closing a full detail view must restore the subset that matched the search.
  const scopedPreview =
    restrictPreviewSections ||
    (showSearchMatch && course.sectionsPartial && !refreshPreview && Boolean(course.courseId));
  const loaded = !isSelected && scopedPreview ? course : (detail ?? course);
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
    source?: "official" | "rmp",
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
      params.get("course") !== course.id ||
      params.get("detailTab") !== nextTab ||
      (source !== undefined &&
        (params.get("ratingSource") ?? "official") !== source);
    params.set("course", course.id);
    params.set("detailTab", nextTab);
    if (nextTab !== "ratings") params.delete("ratingSource");
    else if (source) params.set("ratingSource", source);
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
    params.delete("sharedItem");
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
      className="course-details min-h-0 min-w-0 flex-1 touch-pan-y overflow-y-auto pb-[max(16px,env(safe-area-inset-bottom))]"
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
        <div className="detail-tabs-row sticky top-0 z-[1] mb-4 flex justify-center border-b border-border bg-card py-2">
          <TabsList
            className="detail-tabs"
            variant="navigation"
            aria-label={text(locale, "Course details", "课程详情")}
          >
            <TabsTrigger value="sections" aria-label={text(locale, "Class sections", "开课班次")}>
              <span className="sm:hidden">{text(locale, "Sections", "班次")}</span>
              <span className="hidden sm:inline">{text(locale, "Class sections", "开课班次")}</span>
            </TabsTrigger>
            <TabsTrigger value="ratings" aria-label={text(locale, "Evaluations & trends", "教学评价与趋势")}>
              <span className="sm:hidden">{text(locale, "Evaluations", "评价")}</span>
              <span className="hidden sm:inline">{text(locale, "Evaluations & trends", "教学评价与趋势")}</span>
            </TabsTrigger>
            <TabsTrigger value="syllabus" aria-label={text(locale, "Syllabus", "教学大纲")}>
              <span className="sm:hidden">{text(locale, "Syllabus", "大纲")}</span>
              <span className="hidden sm:inline">{text(locale, "Syllabus", "教学大纲")}</span>
            </TabsTrigger>
          </TabsList>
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
              <div className="attribute-list my-3 flex flex-wrap gap-[7px]">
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
                className="flex-[1_1_100%] rounded-lg border border-border bg-muted/35 px-3 py-2 max-[600px]:gap-2"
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
                  `以下为 ${localizedCampus(course.campusCode || course.campus, locale)} 校区的历届课程汇总；教师个人评价在下方分别展示。`,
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
              className="rating-source-tabs mt-3 min-w-0 gap-4"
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
      className="course-card group/course @container/course min-w-0 cursor-pointer rounded-lg border border-border bg-card transition-colors hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      data-analytics-label="course_card"
      data-analytics-value={`${course.subject} ${course.catalogNumber}`}
      tabIndex={0}
      onClick={(event) => {
        // React portals bubble through this card; their controls must not reopen the sections tab.
        if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
        const target = event.target as HTMLElement;
        if (
          target.closest(
            "button, a, details, summary, label, input, select, textarea, [role=tab], [role=button], [contenteditable=true], [data-card-interactive], [data-slot=sheet-content], [data-slot=drawer-content]",
          )
        )
          return;
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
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
            <div className="course-eyeline flex min-w-0 items-start justify-between gap-x-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-1">
                <span className="course-code text-control font-bold tracking-normal whitespace-nowrap text-primary">
                  {course.subject} {course.catalogNumber}
                </span>
                {current.term && (
                  <span className="border-l border-border pl-2 text-meta font-medium text-muted-foreground">
                    {localizedTerm(current.term, locale)}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <PageShare locale={locale} course={current} compact />
                <CourseSaveButton
                  course={current}
                  saved={saved}
                  locale={locale}
                  onSave={onSave}
                  compact
                />
              </div>
            </div>
            <h2 className="mt-0 mb-1 text-left text-course-title font-semibold text-foreground">
              <button
                className="flex w-full flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-sm text-left wrap-anywhere [font:inherit] focus-visible:outline-2 focus-visible:outline-ring"
                data-analytics-action="course_open"
                data-analytics-label="course"
                data-analytics-value={`${course.subject} ${course.catalogNumber}`}
                onClick={() => void openTab("sections")}
                aria-haspopup="dialog"
                aria-expanded={Boolean(tab)}
                aria-controls={tab ? detailId : undefined}
              >
                <span>{current.title || `${course.subject} ${course.catalogNumber}`}</span>
                <span aria-hidden="true" className="inline-flex items-center gap-0.5 text-meta font-medium whitespace-nowrap text-primary group-hover/course:underline">
                  {text(locale, "View details", "查看详情")}<Iconify iconify="lucide:chevron-right" size={14} />
                </span>
              </button>
            </h2>
            <TranslateText
              text={current.description}
              locale={locale}
              className="course-description mt-0 mb-2 text-control leading-snug text-muted-foreground"
              preview
            />
            <div className="course-meta flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
              <CourseIdentityFacts
                course={current}
                locale={locale}
                compact
                className="flex-none"
              />
              <span className="inline-flex items-center gap-1.5">
                <Iconify
                  className="size-3.5"
                  iconify="lucide:book-open"
                  size={13}
                />
                {courseAcademicCareerLabel(current, locale)}
              </span>
              <CampusLabel
                value={course.campusCode || course.campus}
                locale={locale}
              />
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
        official={
          <button
            type="button"
            className="rating-trigger group grid w-full min-w-0 gap-1 rounded-lg bg-muted px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            onClick={() => openTab("ratings", true, "official")}
            aria-haspopup="dialog"
            aria-controls={tab ? detailId : undefined}
            aria-label={text(
              locale,
              "Show historical course evaluations",
              "查看课程历史评价",
            )}
          >
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="rating-caption inline-flex items-center gap-1.5 text-control font-semibold">
                <Iconify
                  iconify="lucide:landmark"
                  size={16}
                  aria-hidden="true"
                />
                {text(locale, "OSU evaluations", "OSU 教学评价")}
              </span>
              <Iconify iconify="lucide:chevron-right" size={14} aria-hidden="true" className="rating-detail-link ml-auto text-primary" />
            </span>
            <RatingSummary summary={current.evaluation} locale={locale} />
          </button>
        }
        feedback={
          <RmpCoursePreview
            course={current}
            locale={locale}
            onOpen={() => openTab("ratings", true, "rmp")}
          />
        }
        overview={
          <SectionOverview
            course={current}
            locale={locale}
            paused={seatChecks.paused}
            snapshotAt={
              detailSource?.mode === "mirror"
                ? detailSource.snapshotAt
                : current.archive?.snapshotAt
            }
            onOpen={() => openTab("sections", true)}
          />
        }
        meetings={<MeetingPreview course={current} locale={locale} />}
      />
      {isMobile ? (
        <Drawer
          open={Boolean(tab)}
          onOpenChange={(open) => !open && closeDetails()}
          shouldScaleBackground={false}
          autoFocus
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
            <DrawerHeader className="course-detail-header relative m-[0_-18px_13px] flex max-h-[40dvh] shrink-0 overflow-y-auto flex-row items-start justify-between gap-4.5 bg-muted/40 px-[18px] py-3 text-left [border-bottom:1px_solid_var(--line)] group-data-[vaul-drawer-direction=bottom]/drawer-content:text-left group-data-[vaul-drawer-direction=top]/drawer-content:text-left max-[640px]:mr-[-15px] max-[640px]:ml-[-15px] max-[640px]:pr-[15px] max-[640px]:pl-[15px]">
              <div className="min-w-0">
                <span className="course-detail-eyeline block max-w-full text-meta leading-[1.5] font-bold wrap-anywhere text-primary">
                  {courseDetailEyeline(current, locale)}
                </span>
                <DrawerTitle className="mt-[5px] text-section-title leading-[1.3] wrap-anywhere text-foreground max-[640px]:text-section-title">
                  {current.title || `${course.subject} ${course.catalogNumber}`}
                </DrawerTitle>
                <DrawerDescription className="sr-only">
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
            className={`course-detail-panel ${tab === "syllabus" ? "w-[min(1120px,_96vw)]" : "w-[min(760px,_91vw)]"} max-w-none gap-0 overflow-hidden [border-left-color:var(--line)] bg-white p-[0_26px_28px]`}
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
            <SheetHeader className="course-detail-header relative -mx-[26px] flex max-h-[36dvh] shrink-0 flex-row items-start justify-between gap-4 overflow-y-auto border-b border-border bg-muted/40 px-[26px] py-4 text-left">
              <div className="min-w-0">
                <span className="course-detail-eyeline block max-w-full text-meta leading-[1.5] font-bold wrap-anywhere text-primary">
                  {courseDetailEyeline(current, locale)}
                </span>
                <SheetTitle className="mt-[5px] text-section-title leading-[1.3] wrap-anywhere text-foreground max-[640px]:text-section-title">
                  {current.title || `${course.subject} ${course.catalogNumber}`}
                </SheetTitle>
                <SheetDescription
                  className="sr-only"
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
