"use client";
import { catalogSourceNote } from "@/lib/catalog/term-context";
import { Suspense, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { PageShare } from "@/components/sharing/page-share";
import { CourseSaveButton } from "@/components/saved/course-save-button";
import { TranslateText } from "@/components/translation/translate-text";
import { SSLEDirectoryProvider } from "@/components/ssle/provider";
import type { CatalogCourse } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";
import { Iconify } from "@/components/ui/icons";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Tabs as RadixTabs } from "radix-ui";
import { WorkspaceAppearance } from "./workspace-appearance";
import { Community } from "@/components/community/community";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { trackUmamiEvent } from "@/components/analytics/umami-analytics";
import { EvaluationSourcePicker } from "@/components/evaluations/evaluation-source-picker";
import { useNestedPanelScroll } from "@/hooks/use-syllabus-scroll";
import type { useSectionAvailability } from "@/hooks/use-section-availability";
import type { CourseDetailState } from "@/lib/catalog/detail-refresh";
import type { EnrollmentWatchInterval } from "@/hooks/use-preferences";
import { courseAcademicCareerLabel } from "@/lib/catalog/presentation";
import { localizedCampus, localizedTerm, text, type Locale } from "@/lib/i18n";
import { CourseFees, CourseIdentityFacts } from "./course-facts";
import { CatalogGradeSummary } from "./course-grade-summary";
import { EnrollmentWatchControl } from "./enrollment-watch-control";
import { SeatWatchPanel } from "./seat-watch-panel";
import SectionsPanel from "./sections-panel";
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

const CourseHistory = dynamic(() => import("./course-history"));
export type DetailTab = "sections" | "ratings" | "syllabus" | "history";
type CourseDetailWorkspaceProps = {
  seatChecks: ReturnType<typeof useSectionAvailability>;
  detailSource: CourseDetailState["source"];
  loading: boolean;
  error: boolean;
  mobile: boolean;
  tab: DetailTab;
  detailId: string;
  focusSection: string | null;
  locale: Locale;
  saved: boolean;
  onSave: (course: CatalogCourse) => void;
  planning?: { actions: ReactNode; context: ReactNode };
  onClose: () => void;
  onRetry: () => void;
  onTabChange: (tab: DetailTab) => void;
  ratingSource: "official" | "rmp";
  setRatingSource: (source: string) => void;
  ratingInstructor: string | null;
  setRatingInstructor: (key: string | null) => void;
  enrollmentWatch: boolean;
  enrollmentWatchInterval: EnrollmentWatchInterval;
  onEnrollmentWatchChange: (enabled: boolean) => void;
  onEnrollmentWatchIntervalChange: (seconds: EnrollmentWatchInterval) => void;
};

export function CourseDetailWorkspace(props: CourseDetailWorkspaceProps) {
  return <DetailWorkspaceView key={props.seatChecks.course.id} {...props} />;
}

function DetailWorkspaceView({
  seatChecks,
  detailSource,
  loading,
  error,
  mobile,
  tab,
  detailId,
  focusSection,
  locale,
  saved,
  onSave,
  planning,
  onClose,
  onRetry,
  onTabChange,
  ratingSource,
  setRatingSource,
  ratingInstructor,
  setRatingInstructor,
  enrollmentWatch,
  enrollmentWatchInterval,
  onEnrollmentWatchChange,
  onEnrollmentWatchIntervalChange,
}: CourseDetailWorkspaceProps) {
  const current = seatChecks.course;
  const sourceNote = catalogSourceNote(
    current.termCode,
    detailSource?.mode,
    detailSource?.snapshotAt,
    current.archive,
    locale,
  );
  const code = `${current.subject} ${current.catalogNumber}`;
  const Title = mobile ? DrawerTitle : SheetTitle;
  const Description = mobile ? DrawerDescription : SheetDescription;
  const scrollPanelRef = useNestedPanelScroll();
  const navigation = [
    {
      key: "sections",
      icon: "lucide:calendar-days",
      labels: text(locale, "Class sections", "开课班次"),
      short: text(locale, "Sections", "开课班次"),
    },
    {
      key: "ratings",
      icon: "lucide:chart-column",
      labels: text(locale, "Evaluations & trends", "教学评价与趋势"),
      short: text(locale, "Evaluations", "教学评价"),
    },
    {
      key: "syllabus",
      icon: "lucide:file-text",
      labels: text(locale, "Syllabus", "教学大纲"),
      short: text(locale, "Syllabus", "教学大纲"),
    },
    {
      key: "history",
      icon: "lucide:history",
      labels: text(locale, "History and grades", "历年记录与成绩"),
      short: text(locale, "History", "历年记录"),
    },
  ];
  const evaluation = (
    <EvaluationPanel
      courseId={current.id}
      key={current.id}
      selectedInstructor={ratingInstructor}
      onInstructorChange={setRatingInstructor}
      courseCode={code}
      term={current.termCode || current.term}
      campus={current.campusCode || current.campus}
      onRetry={onRetry}
      summary={current.evaluation}
      locale={locale}
      subject={current.subject}
    />
  );
  const detailContent = (
    <div
      id={detailId}
      ref={scrollPanelRef}
      data-scroll-panel
      className="course-details min-h-0 w-full max-w-full min-w-0 flex-1 touch-pan-y scroll-pt-14 overflow-y-auto pb-[max(16px,env(safe-area-inset-bottom))]"
    >
      <Tabs
        value={tab}
        className="w-full min-w-0 gap-0"
        swipeable
        onValueChange={(value) => onTabChange(value as DetailTab)}
        onSwipeChange={(next) =>
          trackUmamiEvent("ui_interaction", {
            action: "course_detail_swipe",
            direction: next,
            area: "course_details",
            path: window.location.pathname,
          })
        }
      >
        <div className="dw-nav-shell detail-tabs-row sticky top-0 z-10 flex min-h-12 items-center justify-center border-y border-[var(--dw-line)] bg-[var(--dw-surface)] px-2">
          <RadixTabs.List
            className="dw-main-tabs detail-tabs flex w-full min-w-0 items-center justify-center gap-0.5 @min-[36rem]/details:w-auto @min-[36rem]/details:gap-4"
            aria-label={text(locale, "Course details", "课程详情")}
          >
            {navigation.map(({ key, icon, labels, short }) => (
              <RadixTabs.Trigger
                key={key}
                value={key}
                aria-label={labels}
                data-slot="tabs-trigger"
                data-tab-value={key}
                className="dw-main-tab relative inline-flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1 px-1 text-meta! font-medium! whitespace-nowrap text-muted-foreground transition-colors after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 hover:text-foreground focus-visible:outline-offset-[-2px]! focus-visible:outline-ring! data-[state=active]:font-bold! data-[state=active]:text-primary data-[state=active]:after:bg-primary @min-[36rem]/details:flex-none @min-[36rem]/details:gap-2 @min-[36rem]/details:px-4 @min-[36rem]/details:text-control! @max-[27rem]/details:[&_svg]:hidden"
              >
                <Iconify iconify={icon} size={16} aria-hidden="true" />
                <span>{short}</span>
              </RadixTabs.Trigger>
            ))}
          </RadixTabs.List>
        </div>
        <TabsContent
          className="dw-tab-content max-w-full min-w-0 wrap-anywhere"
          value="sections"
        >
          <div
            role="region"
            aria-label={text(locale, "Course detail", "课程详情")}
          >
            {sourceNote && (
              <p
                data-catalog-source=""
                className="mb-2 flex min-w-0 items-start gap-1.5 text-meta leading-relaxed text-muted-foreground"
                role="status"
              >
                <Iconify
                  iconify="lucide:book-open"
                  size={15}
                  className="mt-0.5 shrink-0"
                />
                <span className="wrap-anywhere">{sourceNote}</span>
              </p>
            )}
            <div className="dw-course-description mb-1">
              <TranslateText
                text={current.description}
                locale={locale}
                className={cn(
                  "full-description max-w-[75ch] text-foreground",
                  mobile
                    ? "text-control leading-[1.6] [&_[data-translation-provider]]:[font-size:inherit]"
                    : "text-body leading-relaxed [&_[data-translation-action]>span]:text-meta",
                )}
              />
            </div>
            {planning?.context}
            <Community
              target={{
                kind: "course",
                id: [current.subject, current.catalogNumber, current.campusCode]
                  .join(":")
                  .toUpperCase(),
                label: code + " · " + current.campusCode,
              }}
            />
            <div className="dw-course-context attribute-list empty:hidden!">
              <CourseFees course={current} locale={locale} compact />
              {current.attributes.length > 0 && (
                <ul
                  className="dw-attributes"
                  aria-label={text(locale, "Course attributes", "课程属性")}
                >
                  {current.attributes.map((attribute, index) => (
                    <li key={index}>{attribute}</li>
                  ))}
                </ul>
              )}
            </div>
            <div className="dw-watch border-y border-border py-2">
              <div className="dw-watch-top">
                <EnrollmentWatchControl
                  className="dw-native-watch"
                  enabled={enrollmentWatch}
                  intervalSeconds={enrollmentWatchInterval}
                  locale={locale}
                  onEnabledChange={onEnrollmentWatchChange}
                  onIntervalChange={onEnrollmentWatchIntervalChange}
                />
              </div>
              <div className="dw-seat-watch">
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
              </div>
            </div>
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
                  onClick={onRetry}
                >
                  {text(locale, "Retry", "重试")}
                </button>
              </div>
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
        <TabsContent
          className="dw-tab-content dw-evaluations min-w-0"
          value="ratings"
        >
          <div
            role="region"
            aria-label={text(locale, "Course detail", "课程详情")}
          >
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
                <button className="underline" onClick={onRetry}>
                  {text(locale, "Retry", "重试")}
                </button>
              </p>
            ) : null}
            <Tabs
              value={ratingSource}
              onValueChange={setRatingSource}
              className="waho-eval we-panel rating-source-tabs min-w-0 px-0! pt-0!"
            >
              <EvaluationSourcePicker course={current} locale={locale} />
              <TabsContent className="min-w-0" value="official">
                {planning ? (
                  <SSLEDirectoryProvider
                    term={current.termCode}
                    catalog={[current]}
                  >
                    {evaluation}
                  </SSLEDirectoryProvider>
                ) : (
                  evaluation
                )}
              </TabsContent>
              <TabsContent className="min-w-0" value="rmp">
                <RmpPanel
                  course={current}
                  locale={locale}
                  selectedInstructor={ratingInstructor}
                  onInstructorChange={setRatingInstructor}
                />
              </TabsContent>
            </Tabs>
          </div>
        </TabsContent>
        <TabsContent
          className="dw-tab-content dw-syllabus min-w-0"
          value="syllabus"
        >
          <SyllabusPanel
            course={current}
            locale={locale}
            focusClassNumber={focusSection}
          />
        </TabsContent>
        <TabsContent
          className="dw-tab-content min-w-0 wrap-anywhere"
          value="history"
        >
          {/* Keep the search results and drawer mounted during a cold chunk load. */}
          <Suspense
            fallback={
              <div
                data-history-module-loading=""
                role="status"
                className="grid gap-3"
              >
                <span className="sr-only">
                  {text(locale, "Loading past terms…", "正在加载历年记录…")}
                </span>
                <Skeleton className="h-10 w-40 bg-[var(--dw-surface)] motion-reduce:animate-none" />
                <Skeleton className="h-56 bg-[var(--dw-surface)] motion-reduce:animate-none" />
              </div>
            }
          >
            <CourseHistory
              key={[current.id, current.termCode, current.campusCode].join(":")}
              course={current}
              locale={locale}
              onCatalog={() => onTabChange("sections")}
              onEvaluations={() => {
                setRatingSource("official");
                onTabChange("ratings");
              }}
            />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  );

  return (
    <article
      aria-label={text(locale, `${code} course details`, `${code} 课程详情`)}
      className="waho-detail dw-workspace @container/details flex min-h-0 min-w-0 flex-1 flex-col overflow-clip bg-[var(--dw-bg)]"
    >
      <WorkspaceAppearance />
      <header
        data-slot={mobile ? "drawer-header" : "sheet-header"}
        className="dw-header course-detail-header relative max-h-[36dvh] shrink-0 overflow-y-auto bg-card px-3 pt-3 pb-2 text-left @min-[24rem]/details:px-4 @min-[40rem]/details:px-5"
      >
        <div className="dw-eyebrow flex flex-wrap items-center gap-x-2 gap-y-1 pr-10 text-meta text-muted-foreground">
          <strong className="inline-flex items-center gap-1.5 rounded-l-sm bg-[#ba0c2f] py-1 pr-4 pl-2 text-white [clip-path:polygon(0_0,100%_0,calc(100%-7px)_50%,100%_100%,0_100%)] before:size-1 before:rounded-full before:bg-[#ffe8bc]">
            {code}
          </strong>
          <span>
            {localizedCampus(current.campusCode, locale) || current.campus}
          </span>
          {courseAcademicCareerLabel(current, locale) && (
            <span className="border-l border-border pl-2">
              {courseAcademicCareerLabel(current, locale)}
            </span>
          )}
          <span>{localizedTerm(current.term, locale)}</span>
        </div>
        <Title className="dw-title mt-1! mr-7! mb-1! text-course-title font-bold tracking-tight wrap-anywhere @min-[25rem]/details:text-section-title">
          {current.title || code}
        </Title>
        <Description
          className="sr-only"
          id={mobile ? undefined : `${detailId}-description`}
        >
          {text(
            locale,
            "Section times, instructors, enrollment, and historical evaluations.",
            "查看班次时间、教师、选课人数与历史评价。",
          )}
        </Description>
        <div className="dw-header-meta course-facts-share flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <CourseIdentityFacts
            course={current}
            locale={locale}
            className="dw-identity-facts"
          />
          <CatalogGradeSummary course={current} locale={locale} />
          <div className="dw-header-actions flex items-center gap-1 max-sm:[&_button]:size-8! max-sm:[&_button]:min-h-8! max-sm:[&_button]:min-w-8! max-sm:[&_button]:p-0! max-sm:[&_svg]:size-3.5!">
            <PageShare locale={locale} course={current} compact />
            <CourseSaveButton
              compact={mobile}
              course={current}
              saved={saved}
              locale={locale}
              onSave={onSave}
            />
          </div>
        </div>
        {planning?.actions}
        {
          <Button
            type="button"
            variant="ghost"
            className="dw-icon-button dw-close absolute top-2 right-2 rounded-full bg-card!"
            onClick={onClose}
            aria-label={
              planning
                ? text(locale, "Close", "关闭")
                : text(locale, "Close course details", "关闭课程详情")
            }
          >
            <Iconify iconify="lucide:x" size={19} />
          </Button>
        }
      </header>
      {detailContent}
    </article>
  );
}
