"use client";
import { cn } from "@/lib/utils";
import { FeatureSyncStatus } from "@/components/sync/feature-sync-status";
import { RmpSavedRemove } from "./rmp-saved-remove";
import {
  SavedWorkspace,
  SavedCardFrame,
  useSavedWorkspace,
} from "./saved-workspace";
import Link from "next/link";
import { Iconify } from "@/components/ui/icons";
import { useSavedSyllabi } from "@/hooks/use-saved-syllabi";
import { syllabusHasUpdate } from "@/lib/syllabus/saved";
import { SavedSyllabi } from "./saved-syllabi";
import { SavedManager } from "./saved-manager";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { SceneMascot } from "@/components/brand/scene-mascot";
import { EmptyResult } from "@/components/brand/empty-result";
import { CourseCard } from "@/components/catalog/course-card";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import { MeetingStrip } from "@/components/catalog/meeting-strip";
import {
  usePreferences,
  type SavedSection,
  type SavedInstructor,
} from "@/hooks/use-preferences";
import { useCourseDetails } from "@/hooks/use-course-details";
import { useCourseVisible } from "@/hooks/use-section-availability";
import { CourseIdentityFacts } from "@/components/catalog/course-facts";
import { text, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CatalogCourse } from "@/lib/catalog/types";
type SavedCourseSummary = SavedInstructor["courses"][number];
function relatedCourse(snapshot: SavedCourseSummary): CatalogCourse {
  const [subject = "", catalogNumber = ""] = snapshot.label.split(/\s+/, 2);
  return {
    id: snapshot.id,
    courseId: snapshot.officialCourseId,
    courseIds: snapshot.courseIds,
    subject,
    subjectName: subject,
    catalogNumber,
    title: snapshot.title,
    description: "",
    creditsMin: snapshot.creditsMin ?? 0,
    creditsMax: snapshot.creditsMax ?? snapshot.creditsMin ?? 0,
    campus: "",
    campusCode: snapshot.campusCode ?? snapshot.id.split("-").at(-1) ?? "",
    term: snapshot.term,
    termCode: snapshot.termCode ?? snapshot.id.split("-")[0],
    academicCareer: "",
    attributes: [],
    sections: [],
    sectionsPartial: false,
  };
}
function courseHref(
  snapshot: {
    id: string;
    label: string;
    termCode?: string;
    campusCode?: string;
  },
  focusSection?: string,
) {
  return {
    pathname: "/",
    query: {
      q: snapshot.label,
      term: snapshot.termCode ?? snapshot.id.split("-")[0],
      campus: (
        snapshot.campusCode ??
        snapshot.id.split("-").at(-1) ??
        "col"
      ).toLowerCase(),
      course: snapshot.id,
      detailTab: "sections",
      ...(focusSection ? { focusSection } : {}),
    },
  };
}
function SavedSectionFacts({
  item,
  locale,
}: {
  item: SavedSection;
  locale: Locale;
}) {
  return (
    <SavedCourseFacts
      snapshot={{
        id: item.courseId,
        label: item.courseLabel,
        title: item.courseTitle,
        term: item.term,
        termCode: item.termCode,
        campusCode: item.campusCode,
        officialCourseId: item.officialCourseId || item.section.courseId,
        creditsMin: item.creditsMin,
        creditsMax: item.creditsMax,
      }}
      locale={locale}
    />
  );
}
function SavedCourseFacts({
  snapshot,
  locale,
}: {
  snapshot: SavedCourseSummary;
  locale: Locale;
}) {
  const { ref, visible } = useCourseVisible();
  const metadata = relatedCourse(snapshot);
  const { course, source, error } = useCourseDetails(
    metadata,
    visible && (!metadata.courseId || snapshot.creditsMin === undefined),
  );
  const resolved = source && course ? course : null;
  return (
    <section ref={ref}>
      {resolved || (metadata.courseId && snapshot.creditsMin !== undefined) ? (
        <CourseIdentityFacts course={resolved ?? metadata} locale={locale} />
      ) : (
        <small className="filter-match-count text-meta wrap-anywhere text-muted-foreground">
          {text(
            locale,
            error
              ? "Course code and credits unavailable"
              : "Loading course code and credits…",
            error ? "课程代码与学分暂不可用" : "正在读取课程代码与学分…",
          )}
        </small>
      )}
    </section>
  );
}
export function SavedCourses() {
  return (
    <SavedWorkspace>
      <SavedCoursesBody />
    </SavedWorkspace>
  );
}
function SavedCoursesBody() {
  const {
    locale,
    saved: allSaved,
    savedSections: allSections,
    savedInstructors: allInstructors,
    toggleSaved,
    toggleSection,
    toggleInstructor,
    enrollmentWatch,
    enrollmentWatchInterval,
    setEnrollmentWatch,
    setEnrollmentWatchInterval,
  } = usePreferences();
  const { savedSyllabi } = useSavedSyllabi();
  const { collections, active, kind, setKind, compact, selecting } =
    useSavedWorkspace();
  const group = collections.find((x) => x.id === active);
  const visible = (key: string) => !group || group.members.includes(key);
  const saved = allSaved.filter((x) => visible("course:" + x.id));
  const savedSections = allSections.filter((x) => visible("section:" + x.id));
  const savedInstructors = allInstructors.filter((x) =>
    visible("instructor:" + x.id),
  );
  const syllabusUpdates = savedSyllabi.filter(syllabusHasUpdate).length;
  const visibleSyllabi = savedSyllabi.filter((x) =>
    visible("syllabus:" + x.id),
  );
  const hasSaved =
    allSaved.length +
      allSections.length +
      allInstructors.length +
      savedSyllabi.length >
    0;
  const savedCount =
    saved.length +
    savedSections.length +
    savedInstructors.length +
    visibleSyllabi.length;
  return (
    <>
      <AppHeader active="saved" />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
        data-telemetry-private
      >
        <div className="page-heading mb-6 flex flex-wrap items-start justify-between gap-5">
          <div>
            <h1 className="text-page-title font-semibold">
              {text(locale, "Saved items", "我的收藏")}
            </h1>
            <p className="mt-2 mb-0 max-w-[72ch] text-control text-muted-foreground">
              {text(
                locale,
                `${savedCount} saved items`,
                `${savedCount} 个收藏`,
              )}
            </p>
          </div>
          <FeatureSyncStatus feature="favorites" locale={locale} />
        </div>
        <Tabs
          value={
            kind !== "all"
              ? ({
                  course: "courses",
                  section: "sections",
                  instructor: "instructors",
                  syllabus: "syllabi",
                }[kind] ?? "courses")
              : saved.length
                ? "courses"
                : savedSections.length
                  ? "sections"
                  : savedInstructors.length
                    ? "instructors"
                    : "syllabi"
          }
          onValueChange={(value) =>
            setKind(
              (
                {
                  courses: "course",
                  sections: "section",
                  instructors: "instructor",
                  syllabi: "syllabus",
                } as Record<string, string>
              )[value],
            )
          }
          className="min-w-0 gap-4.5"
          data-compact={(compact && selecting) || undefined}
        >
          {hasSaved ? (
            <TabsList
              className="w-full max-w-full [scrollbar-width:none] justify-start gap-[7px] overflow-x-auto overflow-y-hidden rounded-[0] [-ms-overflow-style:none] [border-bottom:1px_solid_var(--line)] max-[540px]:gap-0 [&::-webkit-scrollbar]:hidden"
              aria-label={text(locale, "Saved categories", "收藏分类")}
            >
              <TabsTrigger
                className="[flex:0_0_auto] gap-[7px] p-[0_13px] text-muted-foreground data-[state=active]:text-primary max-[540px]:p-[0_9px] max-[540px]:text-meta"
                value="courses"
              >
                <Iconify iconify="lucide:book-open" size={14} />
                {text(locale, "Courses", "课程")}
                <span className="min-w-5 rounded-[10px] bg-secondary p-[1px_5px] text-meta text-secondary-foreground tabular-nums">
                  {saved.length}
                </span>
              </TabsTrigger>
              <TabsTrigger
                className="[flex:0_0_auto] gap-[7px] p-[0_13px] text-muted-foreground data-[state=active]:text-primary max-[540px]:p-[0_9px] max-[540px]:text-meta"
                value="sections"
              >
                <Iconify iconify="lucide:graduation-cap" size={14} />
                {text(locale, "Sections", "班次")}
                <span className="min-w-5 rounded-[10px] bg-secondary p-[1px_5px] text-meta text-secondary-foreground tabular-nums">
                  {savedSections.length}
                </span>
              </TabsTrigger>
              <TabsTrigger
                className="[flex:0_0_auto] gap-[7px] p-[0_13px] text-muted-foreground data-[state=active]:text-primary max-[540px]:p-[0_9px] max-[540px]:text-meta"
                value="instructors"
              >
                <Iconify iconify="lucide:star" size={14} />
                {text(locale, "Instructors", "教师")}
                <span className="min-w-5 rounded-[10px] bg-secondary p-[1px_5px] text-meta text-secondary-foreground tabular-nums">
                  {savedInstructors.length}
                </span>
              </TabsTrigger>
              <TabsTrigger
                className="[flex:0_0_auto] gap-[7px] p-[0_13px] text-muted-foreground data-[state=active]:text-primary max-[540px]:p-[0_9px] max-[540px]:text-meta"
                value="syllabi"
              >
                <Iconify iconify="lucide:file-text" size={14} />
                {text(locale, "Syllabi", "大纲")}
                <span className="min-w-5 rounded-[10px] bg-secondary p-[1px_5px] text-meta text-secondary-foreground tabular-nums">
                  {visibleSyllabi.length}
                </span>
                {syllabusUpdates ? (
                  <b className="text-meta font-semibold text-primary">
                    {text(
                      locale,
                      `${syllabusUpdates} source updates`,
                      `${syllabusUpdates} 份来源更新`,
                    )}
                  </b>
                ) : null}
              </TabsTrigger>
            </TabsList>
          ) : null}
          <SavedManager locale={locale} />
          {hasSaved ? (
            <>
              <TabsContent
                value="syllabi"
                className={cn("min-w-0", compact && selecting && "hidden")}
              >
                <SavedSyllabi locale={locale} />
              </TabsContent>
              <TabsContent
                value="courses"
                className={cn("min-w-0", compact && selecting && "hidden")}
              >
                {saved.length ? (
                  <div className="grid gap-4">
                    {saved.map((course) => (
                      <SavedCardFrame
                        key={course.id}
                        id={"course:" + course.id}
                        title={course.subject + " " + course.catalogNumber}
                        locale={locale}
                      >
                        <CourseCard
                          key={course.id}
                          course={course}
                          locale={locale}
                          saved
                          refreshPreview
                          enrollmentWatch={enrollmentWatch}
                          enrollmentWatchInterval={enrollmentWatchInterval}
                          onEnrollmentWatchChange={setEnrollmentWatch}
                          onEnrollmentWatchIntervalChange={
                            setEnrollmentWatchInterval
                          }
                          onSave={toggleSaved}
                        />
                      </SavedCardFrame>
                    ))}
                  </div>
                ) : (
                  <EmptyResult>
                    {text(locale, "No saved courses.", "暂无收藏课程。")}
                  </EmptyResult>
                )}
              </TabsContent>
              <TabsContent
                value="sections"
                className={cn("min-w-0", compact && selecting && "hidden")}
              >
                {savedSections.length ? (
                  <div className="grid gap-[11px]">
                    {savedSections.map((item) => (
                      <SavedCardFrame
                        key={item.id}
                        id={"section:" + item.id}
                        title={item.courseLabel}
                        locale={locale}
                      >
                        <article className="min-w-0 rounded-[7px] bg-white p-[14px_16px] [border:1px_solid_var(--line)] max-[540px]:p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="grid min-w-0 gap-[3px]">
                              <Link
                                className="group/saved-section grid min-w-0 gap-[3px] no-underline"
                                href={courseHref(
                                  {
                                    id: item.courseId,
                                    label: item.courseLabel,
                                    termCode: item.termCode,
                                    campusCode: item.campusCode,
                                  },
                                  item.section.classNumber,
                                )}
                              >
                                <span className="ui-components-saved-saved-courses-courseCode text-meta font-bold text-primary group-hover/saved-section:underline">
                                  {item.courseLabel}
                                </span>
                                <strong className="text-control text-foreground">
                                  {item.section.component}{" "}
                                  {item.section.section}
                                </strong>
                                <span className="filter-match-count text-meta wrap-anywhere text-muted-foreground">
                                  #{item.section.classNumber} · {item.term} ·{" "}
                                  {item.campus}
                                </span>
                              </Link>
                              <SavedSectionFacts item={item} locale={locale} />
                            </div>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={text(
                                locale,
                                `Remove ${item.courseLabel} section ${item.section.section}`,
                                `取消收藏 ${item.courseLabel} ${item.section.section} 班次`,
                              )}
                              title={text(
                                locale,
                                "Remove saved section",
                                "取消收藏班次",
                              )}
                              onClick={() =>
                                toggleSection(
                                  relatedCourse({
                                    id: item.courseId,
                                    label: item.courseLabel,
                                    title: item.courseTitle,
                                    term: item.term,
                                  }),
                                  item.section,
                                )
                              }
                            >
                              <Iconify iconify="lucide:trash2" />
                            </Button>
                          </div>
                          <div className="filter-match-count mt-[3px] text-meta wrap-anywhere text-muted-foreground">
                            {item.courseTitle}
                          </div>
                          {item.section.instructors.length ? (
                            <div className="mt-2.5 flex flex-wrap gap-[8px_14px]">
                              {item.section.instructors.map((instructor) => (
                                <div
                                  className="inline-flex min-w-0 items-center gap-2 text-meta text-secondary-foreground"
                                  key={instructor.email ?? instructor.name}
                                >
                                  <InstructorDirectoryIdentity
                                    name={instructor.name}
                                    email={instructor.email}
                                    locale={locale}
                                    size={24}
                                    subject={
                                      item.courseLabel.split(/\s+/, 1)[0]
                                    }
                                  />
                                </div>
                              ))}
                            </div>
                          ) : null}
                          <div className="mt-[11px] grid gap-[7px]">
                            {item.section.meetings.length ? (
                              item.section.meetings.map((meeting, index) => (
                                <MeetingStrip
                                  className="min-w-0"
                                  key={index}
                                  meeting={meeting}
                                  instructionMode={item.section.instructionMode}
                                  locale={locale}
                                />
                              ))
                            ) : (
                              <MeetingStrip
                                className="min-w-0"
                                instructionMode={item.section.instructionMode}
                                locale={locale}
                              />
                            )}
                          </div>
                        </article>
                      </SavedCardFrame>
                    ))}
                  </div>
                ) : (
                  <EmptyResult>
                    {text(locale, "No saved sections.", "暂无收藏班次。")}
                  </EmptyResult>
                )}
              </TabsContent>
              <TabsContent
                value="instructors"
                className={cn("min-w-0", compact && selecting && "hidden")}
              >
                {savedInstructors.length ? (
                  <div className="grid gap-[11px]">
                    {savedInstructors.map((instructor) => (
                      <SavedCardFrame
                        key={instructor.id}
                        id={"instructor:" + instructor.id}
                        title={instructor.name}
                        locale={locale}
                      >
                        <article className="min-w-0 rounded-[7px] bg-white p-[14px_16px] [border:1px_solid_var(--line)] max-[540px]:p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="inline-flex min-w-0 items-center gap-2 text-meta text-secondary-foreground">
                              {instructor.rmp ? (
                                <div className="grid min-w-0 gap-1.5">
                                  <Link href={`/rmp/${instructor.rmp.id}`}>
                                    <strong className="text-control wrap-anywhere text-foreground">
                                      {instructor.name}
                                    </strong>
                                  </Link>
                                  <span className="text-meta wrap-anywhere text-muted-foreground">
                                    RMP #{instructor.rmp.id} ·{" "}
                                    {instructor.rmp.username
                                      ? text(
                                          locale,
                                          "Identity verified",
                                          "身份已确认",
                                        )
                                      : text(
                                          locale,
                                          "Identity unconfirmed",
                                          "身份待确认",
                                        )}
                                  </span>
                                  <small className="text-meta wrap-anywhere text-muted-foreground">
                                    {instructor.rmp.department} · RMP{" "}
                                    {instructor.rmp.quality ?? "–"}/5 ·{" "}
                                    {instructor.rmp.reviewCount}{" "}
                                    {text(locale, "reviews", "条评价")}
                                  </small>
                                </div>
                              ) : (
                                <InstructorDirectoryIdentity
                                  name={instructor.name}
                                  email={instructor.email}
                                  locale={locale}
                                  size={38}
                                  subject={
                                    instructor.courses[0]?.label.split(
                                      /\s+/,
                                      1,
                                    )[0]
                                  }
                                />
                              )}
                            </div>
                            {instructor.rmp ? (
                              <RmpSavedRemove instructor={instructor} />
                            ) : (
                              <span className="[flex:0_0_auto] rounded-[5px] p-[4px_7px] text-meta font-semibold [color:#176342] [background:#e9f5ef]">
                                {instructor.courses.length}{" "}
                                {text(locale, "courses", "门课程")}
                              </span>
                            )}
                          </div>
                          <div className="mt-3 grid gap-1.5">
                            {instructor.courses.map((course) => (
                              <div
                                className="flex min-w-0 items-center justify-between gap-2.5 pt-2 [border-top:1px_solid_var(--line)]"
                                key={course.id}
                              >
                                <div className="min-w-0 [flex:1]">
                                  <Link
                                    className="grid min-w-0 gap-0.5 no-underline"
                                    href={courseHref(course)}
                                  >
                                    <span className="ui-components-saved-saved-courses-courseCode text-meta font-bold text-primary [&:nth-child(2)]:text-meta [&:nth-child(2)]:wrap-anywhere [&:nth-child(2)]:text-foreground">
                                      {course.label}
                                    </span>
                                    <span className="[&:nth-child(2)]:text-meta [&:nth-child(2)]:wrap-anywhere [&:nth-child(2)]:text-foreground">
                                      {course.title}
                                    </span>
                                    <small className="text-meta text-muted-foreground">
                                      {course.term}
                                    </small>
                                  </Link>
                                  <SavedCourseFacts
                                    snapshot={course}
                                    locale={locale}
                                  />
                                </div>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={text(
                                    locale,
                                    `Unsave ${instructor.name} for ${course.label}`,
                                    `取消收藏 ${instructor.name} 在 ${course.label} 的关系`,
                                  )}
                                  title={text(
                                    locale,
                                    "Remove instructor course relation",
                                    "取消教师课程关联收藏",
                                  )}
                                  onClick={() =>
                                    toggleInstructor(
                                      relatedCourse(course),
                                      instructor,
                                    )
                                  }
                                >
                                  <Iconify iconify="lucide:trash2" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        </article>
                      </SavedCardFrame>
                    ))}
                  </div>
                ) : (
                  <EmptyResult>
                    {text(locale, "No saved instructors.", "暂无收藏教师。")}
                  </EmptyResult>
                )}
              </TabsContent>
            </>
          ) : (
            <div className="empty-results flex flex-col items-center rounded-[8px] border-border bg-white p-[75px_15px] text-center text-muted-foreground [border:1px_solid_var(--line)] [@media_(prefers-reduced-motion:_no-preference)]:[animation:surface-fade-in_var(--motion-ui)_ease_both]">
              <SceneMascot scene="no-results" size={136} />
              <h2 className="m-[20px_0_0] text-section-title text-foreground">
                {text(locale, "Keep the courses you like", "收藏感兴趣的课程")}
              </h2>
              <p className="m-[10px_0_20px] text-meta">
                {text(
                  locale,
                  "Use the bookmark on any course to add it here.",
                  "点击课程卡片上的书签，即可添加到这里。",
                )}
              </p>
              <Button asChild>
                <Link href="/">
                  {text(locale, "Explore courses", "探索课程")}
                </Link>
              </Button>
            </div>
          )}
        </Tabs>
      </main>
      <AppFooter />
    </>
  );
}
