"use client";
import { SSLECourseRibbon } from "@/components/ssle/course-notice";
import { getSSLECourseNotice } from "@/lib/calendar/ssle-lifecycle";
import { useSSLECourse } from "@/components/ssle/provider";
import { CampusLabel } from "@/components/ui/campus-label";
import { confirmDiscard } from "@/components/forms/draft-guard";
import { recordCourseOpen } from "@/lib/telemetry/client";
import { CourseSaveButton } from "@/components/saved/course-save-button";
import { PageShare } from "@/components/sharing/page-share";
import { SearchMatch } from "./search-match";
import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { CourseDetailWorkspace } from "./course-detail-workspace";
import { recordHistory } from "@/lib/history/store";
import { useSearchParams } from "next/navigation";
import { Iconify } from "@/components/ui/icons";
import { useCourseDetails } from "@/hooks/use-course-details";
import {
  useCourseVisible,
  useSectionAvailability,
} from "@/hooks/use-section-availability";
import { SectionOverview } from "./section-overview";
import type { CatalogCourse } from "@/lib/catalog/types";
import { courseAcademicCareerLabel } from "@/lib/catalog/presentation";
import { localizedTerm, text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Drawer, DrawerContent } from "@/components/ui/drawer";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { RatingSummary } from "@/components/evaluations/rating-summary";
import { CourseSummary, MeetingPreview } from "./course-summary";
import { TranslateText } from "@/components/translation/translate-text";
import { RmpCoursePreview } from "@/components/rmp/rmp-course-preview";
import { CourseFees, CourseIdentityFacts } from "./course-facts";
import type { EnrollmentWatchInterval } from "@/hooks/use-preferences";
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
export function CourseCard({
  course,
  showSearchMatch = false,
  compactSaved = false,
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
  compactSaved?: boolean;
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
  const survey = useSSLECourse(course.id);
  const notice =
    !compactSaved && survey
      ? getSSLECourseNotice(survey.course, survey.lifecycle, survey.now)
      : null;
  const flag =
    notice?.visible &&
    ["awaiting-release", "release-soon", "release-day"].includes(notice.phase);
  const corner = notice?.visible && !flag;
  const searchParams = useSearchParams();
  const { ref: cardRef, visible } = useCourseVisible();
  const isMobile = useMobileViewport();
  const detailId = useId();
  const detailOpener = useRef<HTMLElement | null>(null);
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
      : !compactSaved &&
          !restrictPreviewSections &&
          visible &&
          (refreshPreview || !course.courseId)
        ? "preview"
        : "idle",
  );
  // Closing a full detail view must restore the subset that matched the search.
  const scopedPreview =
    restrictPreviewSections ||
    (showSearchMatch &&
      course.sectionsPartial &&
      !refreshPreview &&
      Boolean(course.courseId));
  const loaded = !isSelected && scopedPreview ? course : (detail ?? course);
  const seatChecks = useSectionAvailability(loaded, {
    visible: visible && !compactSaved,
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
  function updateDetailLocation(
    params: URLSearchParams,
    rememberInstructor = false,
  ) {
    const state = window.history.state;
    const depth =
      state?.courseDetail === course.id &&
      Number.isSafeInteger(state.courseDetailDepth)
        ? state.courseDetailDepth
        : 0;
    const nextState = {
      courseDetail: course.id,
      courseDetailDepth: depth + Number(!isSelected || depth > 0),
    };
    const url = `${window.location.pathname}?${params}${window.location.hash}`;
    // Direct course links have no underlying catalog entry. Preserve their existing
    // tab navigation, while allowing Back/Forward between an instructor and the list.
    if (!isSelected || depth > 0 || rememberInstructor)
      window.history.pushState(nextState, "", url);
    else window.history.replaceState(nextState, "", url);
  }
  function openTab(
    next: "sections" | "ratings" | "syllabus",
    keepOpen = false,
    source?: "official" | "rmp",
    selectedClass?: string,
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
    if (params.get("course") !== course.id) {
      params.delete("ratingSource");
      params.delete("focusSection");
    }
    if (needsHistoryEntry) params.delete("ratingInstructor");
    params.set("course", course.id);
    params.set("detailTab", nextTab);
    if (selectedClass && /^[A-Za-z0-9_-]{1,24}$/.test(selectedClass))
      params.set("focusSection", selectedClass);
    if (nextTab !== "ratings") params.delete("ratingSource");
    else if (source) params.set("ratingSource", source);
    if (needsHistoryEntry) updateDetailLocation(params);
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
    params.delete("ratingInstructor");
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
    params.delete("ratingInstructor");
    updateDetailLocation(params);
  }
  function setRatingInstructor(value: string | null) {
    const params = new URLSearchParams(window.location.search);
    if (
      params.get("course") !== course.id ||
      params.get("detailTab") !== "ratings"
    )
      return;
    if (params.get("ratingInstructor") === value) return;
    if (value) params.set("ratingInstructor", value);
    else params.delete("ratingInstructor");
    updateDetailLocation(params, true);
  }
  const detailContent = tab ? (
    <CourseDetailWorkspace
      mobile={isMobile}
      detailId={detailId}
      tab={tab}
      locale={locale}
      seatChecks={seatChecks}
      detailSource={detailSource}
      loading={loading}
      error={error}
      focusSection={focusSection}
      onClose={closeDetails}
      onRetry={() => void loadDetail()}
      onTabChange={(value) => openTab(value, true)}
      ratingSource={ratingSource}
      setRatingSource={setRatingSource}
      ratingInstructor={searchParams.get("ratingInstructor")}
      setRatingInstructor={setRatingInstructor}
      enrollmentWatch={enrollmentWatch}
      enrollmentWatchInterval={enrollmentWatchInterval}
      onEnrollmentWatchChange={onEnrollmentWatchChange}
      onEnrollmentWatchIntervalChange={onEnrollmentWatchIntervalChange}
      description={
        <TranslateText
          text={current.description}
          locale={locale}
          className={cn(
            "full-description max-w-[75ch] text-foreground",
            isMobile
              ? "text-control leading-[1.6] [&_[data-translation-provider]]:[font-size:inherit]"
              : "text-body leading-relaxed [&_[data-translation-action]>span]:text-meta",
          )}
        />
      }
      headerActions={
        <>
          <PageShare locale={locale} course={current} compact />
          <CourseSaveButton
            compact={isMobile}
            course={current}
            saved={saved}
            locale={locale}
            onSave={onSave}
          />
        </>
      }
    />
  ) : null;
  return (
    <article
      ref={cardRef}
      data-ssle-open={
        notice?.phase === "open" || notice?.phase === "closing" || undefined
      }
      data-ssle-corner={corner || undefined}
      data-ssle-report={flag || undefined}
      className="course-card group/course @container/course relative min-w-0 cursor-pointer rounded-xl border border-[#d9d1c5] bg-card shadow-[0_2px_0_#ede6d9] transition-colors hover:border-[#aa9180] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[ssle-corner]:[&_[data-search-match]]:pr-24 data-[ssle-report]:[&_[data-search-match]]:pt-5"
      data-analytics-label="course_card"
      data-analytics-value={`${course.subject} ${course.catalogNumber}`}
      tabIndex={0}
      onClick={(event) => {
        // React portals bubble through this card; their controls must not reopen the sections tab.
        if (
          event.defaultPrevented ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        const target = event.target as HTMLElement;
        if (
          target.closest(
            "button, a, details, summary, label, input, select, textarea, [role=tab], [role=button], [contenteditable=true], [data-card-interactive], [data-slot=sheet-content], [data-slot=drawer-content]",
          )
        )
          return;
        const selection = window.getSelection();
        if (
          selection &&
          !selection.isCollapsed &&
          event.currentTarget.contains(selection.anchorNode)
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
      {(corner || flag) && notice && <SSLECourseRibbon notice={notice} />}
      {showSearchMatch && !compactSaved ? (
        <SearchMatch evidence={course.searchMatch} locale={locale} />
      ) : null}
      <CourseSummary
        compact={compactSaved}
        identity={
          <div className={cn("course-content min-w-0", corner && "pr-[76px]")}>
            <div
              className={cn(
                "course-eyeline flex min-w-0 flex-wrap items-center justify-between gap-x-1 gap-y-1",
                flag && "pt-1.5",
              )}
            >
              <div className="flex max-w-full flex-wrap items-center gap-x-2 gap-y-1">
                <span className="course-code inline-flex max-w-full items-center gap-1.5 rounded-l-sm bg-primary py-0.5 pr-4 pl-2 text-control leading-5 font-bold tracking-normal whitespace-nowrap text-primary-foreground [clip-path:polygon(0_0,100%_0,calc(100%-7px)_50%,100%_100%,0_100%)] before:size-1 before:rounded-full before:bg-[#ffe8bc]">
                  {course.subject} {course.catalogNumber}
                </span>
                {current.term && (
                  <span className="text-meta font-medium text-muted-foreground">
                    {localizedTerm(current.term, locale)}
                  </span>
                )}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-1">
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
            <h2 className="my-1 text-left text-course-title font-bold text-foreground">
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
                <span className="max-w-full min-w-0 wrap-anywhere">
                  {current.title || `${course.subject} ${course.catalogNumber}`}
                </span>
                <span
                  aria-hidden="true"
                  className="inline-flex items-center gap-0.5 text-meta font-medium whitespace-nowrap text-primary group-hover/course:underline"
                >
                  {text(locale, "View details", "查看详情")}
                  <Iconify iconify="lucide:chevron-right" size={14} />
                </span>
              </button>
            </h2>
            {notice?.visible && !!notice.openSections && (
              <p className="col-span-full mb-1 text-meta text-muted-foreground">
                {text(locale, "SSLE survey open", "SSLE 问卷开放")} ·{" "}
                <span className="inline-block tabular-nums">
                  {notice.openSections} / {notice.totalSections}{" "}
                  {text(
                    locale,
                    notice.totalSections === 1 ? "section" : "sections",
                    "个班次",
                  )}
                </span>
              </p>
            )}
            {!compactSaved && (
              <>
                <TranslateText
                  text={current.description}
                  locale={locale}
                  className="course-description col-span-full mt-1 mb-1 max-w-[85ch] text-control leading-relaxed text-muted-foreground"
                  preview
                />
                <div className="course-meta col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground">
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
                      className="max-w-full rounded-sm bg-[#fff1cd] whitespace-normal text-[#6e4a17]"
                      variant="secondary"
                      key={attribute}
                    >
                      {attribute}
                    </Badge>
                  ))}
                  <Button
                    variant="ghost"
                    size="xs"
                    className="min-h-8 gap-1.5 px-1 text-meta font-semibold text-primary"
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
                <div className="col-span-full mt-2 [&:empty]:hidden">
                  <CourseFees course={current} locale={locale} compact />
                </div>
              </>
            )}
          </div>
        }
        official={
          <button
            type="button"
            className="rating-trigger group grid w-full min-w-0 gap-1 rounded-r-md border-l-[3px] border-[#35867d] bg-[#eef8f4] px-3 py-2 text-left text-[#175851] transition-colors hover:bg-[#dff2eb] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring @min-[62rem]/course:grid-cols-[auto_minmax(0,1fr)] @min-[62rem]/course:items-center @min-[62rem]/course:gap-x-3"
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
              <Iconify
                iconify="lucide:chevron-right"
                size={14}
                aria-hidden="true"
                className="rating-detail-link ml-auto text-[#236c60]"
              />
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
            onOpen={(classNumber) =>
              openTab("sections", true, undefined, classNumber)
            }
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
            className="course-detail-drawer h-[94dvh] max-h-[94dvh] w-full max-w-full overflow-clip overscroll-none rounded-[16px_16px_0_0] border-border bg-white p-0 data-[vaul-drawer-direction=bottom]:max-h-[94dvh] [&::after]:hidden [&>[data-slot=drawer-handle]]:z-10 [&>[data-slot=drawer-handle]]:-mb-3 [@media_(hover:_none),_(pointer:_coarse)]:rounded-[17px_17px_0_0]"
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
            {detailContent}
          </DrawerContent>
        </Drawer>
      ) : (
        <Sheet
          open={Boolean(tab)}
          onOpenChange={(open) => !open && closeDetails()}
        >
          <SheetContent
            side="right"
            className={`course-detail-panel ${tab === "syllabus" ? "w-[min(1120px,_96vw)]" : "w-[min(760px,_91vw)]"} max-w-none gap-0 overflow-clip [border-left-color:var(--line)] bg-white p-0`}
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
            {detailContent}
          </SheetContent>
        </Sheet>
      )}
    </article>
  );
}
