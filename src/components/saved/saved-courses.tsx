"use client";
import { useState } from "react";
import { CampusLabel } from "@/components/ui/campus-label";
import { PageHeader } from "@/components/ui/page-header";
import { AppShell } from "@/components/layout/app-shell";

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
import { LibraryArt } from "./library-art";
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
import { countLabel, text, type Locale } from "@/lib/i18n";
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
    visible && (!metadata.courseId || snapshot.creditsMin === undefined)
      ? "preview"
      : "idle",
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
  const [expanded, setExpanded] = useState(new Set<string>());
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
  const { collections, active, kind, setKind, compact, selecting, matches } =
    useSavedWorkspace();
  const group = collections.find((x) => x.id === active);
  const visible = (key: string) =>
    (!group || group.members.includes(key)) && (!matches || matches.has(key));
  const saved = allSaved.filter((x) => visible("course:" + x.id));
  const savedSections = allSections.filter((x) => visible("section:" + x.id));
  const savedInstructors = allInstructors.filter((x) =>
    visible("instructor:" + x.id),
  );
  const visibleSyllabi = savedSyllabi.filter((x) =>
    visible("syllabus:" + x.id),
  );
  const syllabusUpdates = visibleSyllabi.filter(syllabusHasUpdate).length;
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
      <AppShell className="saved-shell explorer-shell" data-telemetry-private>
        <PageHeader
          title={
            <span className="flex items-center gap-3">
              <LibraryArt />
              {text(locale, "Saved items", "我的收藏")}
            </span>
          }
          className="mb-3 sm:mb-4"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <FeatureSyncStatus feature="favorites" locale={locale} />
              <Button asChild size="sm">
                <Link href="/lists?create=1">
                  <Iconify iconify="lucide:list-plus" size={16} />
                  {text(locale, "Create course list", "新建课单")}
                </Link>
              </Button>
            </div>
          }
        />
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
          className="min-w-0 gap-3"
          data-compact={(compact && selecting) || undefined}
        >
          <SavedManager
            locale={locale}
            count={savedCount}
            navigation={
              <>
                {hasSaved ? (
                  <TabsList
                    variant="line"
                    className="h-auto w-full [scrollbar-width:thin] flex-nowrap justify-start overflow-x-auto rounded-none border-b border-border p-0 [&>button]:flex-none [&>button]:shrink-0 [&>button]:py-2 [&>button]:whitespace-nowrap [&>button]:after:bottom-0! [&>button]:after:bg-primary! max-sm:[&>button]:px-1.5 max-sm:[&>button>svg]:hidden [&>button[data-state=active]]:font-semibold [&>button[data-state=active]]:text-primary"
                    aria-label={text(locale, "Saved categories", "收藏分类")}
                  >
                    <TabsTrigger value="courses">
                      <Iconify iconify="lucide:book-open" size={14} />
                      {text(locale, "Courses", "课程")}
                      <span className="text-meta font-normal text-muted-foreground tabular-nums">
                        {saved.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="sections">
                      <Iconify iconify="lucide:graduation-cap" size={14} />
                      {text(locale, "Sections", "班次")}
                      <span className="text-meta font-normal text-muted-foreground tabular-nums">
                        {savedSections.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="instructors">
                      <Iconify iconify="lucide:star" size={14} />
                      {text(locale, "Instructors", "教师")}
                      <span className="text-meta font-normal text-muted-foreground tabular-nums">
                        {savedInstructors.length}
                      </span>
                    </TabsTrigger>
                    <TabsTrigger value="syllabi">
                      <Iconify iconify="lucide:file-text" size={14} />
                      {text(locale, "Syllabi", "大纲")}
                      <span className="text-meta font-normal text-muted-foreground tabular-nums">
                        {visibleSyllabi.length}
                      </span>
                      {syllabusUpdates ? (
                        <b className="text-meta font-semibold text-primary max-sm:sr-only">
                          {text(
                            locale,
                            `${syllabusUpdates} source ${syllabusUpdates === 1 ? "update" : "updates"}`,
                            `${syllabusUpdates} 份来源更新`,
                          )}
                        </b>
                      ) : null}
                    </TabsTrigger>
                  </TabsList>
                ) : null}
                {syllabusUpdates > 0 && (
                  <p className="text-meta text-primary sm:hidden">
                    {text(
                      locale,
                      `${syllabusUpdates} syllabus source ${syllabusUpdates === 1 ? "update" : "updates"}`,
                      `${syllabusUpdates} 份大纲来源有更新`,
                    )}
                  </p>
                )}
              </>
            }
          >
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
                    <div className="grid min-w-0 gap-3">
                      {saved.map((course) => (
                        <SavedCardFrame
                          key={course.id}
                          id={"course:" + course.id}
                          title={course.subject + " " + course.catalogNumber}
                          action={
                            <Button
                              size="sm"
                              variant="ghost"
                              className="ms-auto gap-1 px-1 text-meta text-primary max-[360px]:has-[>svg]:px-0"
                              aria-expanded={expanded.has(course.id)}
                              onClick={() =>
                                setExpanded((current) => {
                                  const next = new Set(current);
                                  if (!next.delete(course.id))
                                    next.add(course.id);
                                  return next;
                                })
                              }
                            >
                              {expanded.has(course.id)
                                ? text(locale, "Collapse", "收起概要")
                                : text(locale, "Summary", "展开概要")}
                              <Iconify
                                iconify="lucide:chevron-down"
                                className={
                                  expanded.has(course.id) ? "rotate-180" : ""
                                }
                              />
                            </Button>
                          }
                          locale={locale}
                        >
                          <CourseCard
                            key={course.id}
                            course={course}
                            locale={locale}
                            saved
                            compactSaved={!expanded.has(course.id)}
                            refreshPreview={expanded.has(course.id)}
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
                    <div className="grid min-w-0 gap-3">
                      {savedSections.map((item) => (
                        <SavedCardFrame
                          key={item.id}
                          id={"section:" + item.id}
                          title={item.courseLabel}
                          locale={locale}
                        >
                          <article className="min-w-0 py-2.5">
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
                                    <CampusLabel
                                      value={item.campus}
                                      locale={locale}
                                    />
                                  </span>
                                </Link>
                                <SavedSectionFacts
                                  item={item}
                                  locale={locale}
                                />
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
                            <div className="mt-2 grid gap-1">
                              {item.section.meetings.length ? (
                                item.section.meetings.map((meeting, index) => (
                                  <MeetingStrip
                                    className="min-w-0"
                                    key={index}
                                    meeting={meeting}
                                    instructionMode={
                                      item.section.instructionMode
                                    }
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
                    <div className="grid min-w-0 gap-3">
                      {savedInstructors.map((instructor) => (
                        <SavedCardFrame
                          key={instructor.id}
                          id={"instructor:" + instructor.id}
                          title={instructor.name}
                          locale={locale}
                        >
                          <article className="min-w-0 py-2.5">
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
                                  {countLabel(
                                    locale,
                                    instructor.courses.length,
                                    "course",
                                    "courses",
                                    "门课程",
                                  )}
                                </span>
                              )}
                            </div>
                            <div className="mt-2 grid gap-1">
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
              <div className="empty-results flex flex-col items-center px-4 py-10 text-center text-muted-foreground [@media_(prefers-reduced-motion:_no-preference)]:[animation:surface-fade-in_var(--motion-ui)_ease_both]">
                <SceneMascot scene="no-results" size={136} />
                <h2 className="m-[20px_0_0] text-section-title text-foreground">
                  {text(
                    locale,
                    "Keep the courses you like",
                    "收藏感兴趣的课程",
                  )}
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
          </SavedManager>
        </Tabs>
      </AppShell>
      <AppFooter />
    </>
  );
}
