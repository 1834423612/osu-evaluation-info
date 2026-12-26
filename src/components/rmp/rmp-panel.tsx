"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { RmpFeedbackTag } from "./feedback-tag";
import { InstructorListBack } from "./instructor-list-back";
import { InstructorEmail } from "./instructor-email";
import { debugFetch } from "@/lib/debug/services";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/components/ui/icons";

import type { CatalogCourse } from "@/lib/catalog/types";
import { courseRmpRoster, groupCourseRmp } from "@/lib/rmp/course-groups";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import type { CourseRmpSummary, RmpInstructor } from "@/lib/rmp/types";

import { CampusLabel } from "@/components/ui/campus-label";
import { CourseProfessorProfiles } from "./course-professor-profiles";
import { text, type Locale } from "@/lib/i18n";
import { InstructorDirectoryIdentity } from "@/components/people/people-directory-lookup";
import { MiniRatingScale } from "./mini-rating-scale";
import { CourseReviewReader } from "./course-review-reader";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RmpIdentityBadge } from "./library-shared";
type InstructorSelection = {
  selectedInstructor?: string | null;
  onInstructorChange?: (key: string | null) => void;
};

export default function RmpPanel({
  course,
  locale,
  selectedInstructor,
  onInstructorChange,
}: { course: CatalogCourse; locale: Locale } & InstructorSelection) {
  const roster = courseRmpRoster(course);
  const usernames = roster
    .flatMap(({ username }) => (username ? [username] : []))
    .sort()
    .slice(0, 120);
  const params = new URLSearchParams({
    subject: course.subject,
    catalog: course.catalogNumber,
    campus: course.campusCode,
    scope: "course-history",
  });
  for (const identity of usernames) params.append("instructor", identity);
  const query = params.toString();
  const [attempt, setAttempt] = useState(0);
  const [scope, setScope] = useState<{ key: string; value: string } | null>(
    null,
  );
  const scopeKey = `${course.id}:${query}`;
  const [localSelection, setLocalSelection] = useState<{
    key: string;
    id: string | null;
  } | null>(null);
  const instructorId =
    selectedInstructor === undefined
      ? localSelection?.key === scopeKey
        ? localSelection.id
        : null
      : selectedInstructor;
  const root = useRef<HTMLElement>(null);
  const previousSelection = useRef(instructorId);
  useEffect(() => {
    const previous = previousSelection.current;
    previousSelection.current = instructorId;
    if (previous === instructorId) return;
    const selector = instructorId
      ? "[data-rmp-instructor-back]"
      : previous
        ? `[data-rmp-open="${CSS.escape(previous)}"]`
        : null;
    if (selector) root.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [instructorId]);
  function selectInstructor(id: string | null) {
    setLocalSelection({ key: scopeKey, id });
    onInstructorChange?.(id);
  }
  const [result, setResult] = useState<{
    query: string;
    summary: CourseRmpSummary | null;
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await debugFetch("rmp", `/api/rmp/course?${query}`, {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15000),
          ]),
        });
        if (!response.ok) throw new Error("RMP unavailable");
        const summary: CourseRmpSummary = await response.json();
        if (!controller.signal.aborted) setResult({ query, summary });
      } catch {
        if (!controller.signal.aborted) setResult({ query, summary: null });
      }
    })();
    return () => controller.abort();
  }, [query, attempt]);
  const loaded = result?.query === query;
  const summary = loaded ? result.summary : null;
  const unavailable = loaded && (!summary || summary.status === "unavailable");
  const verified =
    summary?.instructors.reduce(
      (count, row) =>
        count + (row.association === "verified" ? row.reviewCount : 0),
      0,
    ) ?? 0;
  const pending =
    summary?.instructors.reduce(
      (count, row) =>
        count + (row.association === "unconfirmed" ? row.reviewCount : 0),
      0,
    ) ?? 0;
  function retry() {
    setResult(null);
    setAttempt((value) => value + 1);
  }
  return (
    <section
      ref={root}
      className="min-w-0 text-foreground"
      data-analytics-area="rmp_reviews"
      aria-label={text(locale, "Rate My Professors reviews", "RMP 学生评论")}
    >
      <div className="we-context-line">
        <span className="inline-flex flex-wrap items-center gap-2">
          <strong className="text-foreground">
            {course.subject} {course.catalogNumber}
          </strong>
          <CampusLabel value={course.campusCode} locale={locale} />
        </span>
        {loaded && !unavailable && verified + pending > 0 && (
          <span className="we-count-scope">
            {text(
              locale,
              `Course history: ${verified} course-matched reviews`,
              `课程累计：已匹配 ${verified} 条`,
            )}
            {pending > 0 && (
              <span>
                {" "}
                ·{" "}
                {text(locale, `${pending} unconfirmed`, `待核实 ${pending} 条`)}
              </span>
            )}
          </span>
        )}
      </div>
      {!loaded ? (
        <p className="mt-4 flex items-center gap-2 text-control" role="status">
          <Iconify
            iconify="lucide:loader-circle"
            size={15}
            className="animate-spin motion-reduce:animate-none"
          />
          {text(
            locale,
            "Loading reviews and profiles…",
            "正在读取课程评价与教师档案…",
          )}
        </p>
      ) : (
        <Tabs
          key={scopeKey}
          value={
            instructorId?.startsWith("roster:")
              ? "profiles"
              : instructorId &&
                  summary?.instructors.some(
                    (row) => row.professorId === instructorId,
                  )
                ? "course"
                : scope?.key === scopeKey
                  ? scope.value
                  : summary?.status === "no-data" && roster.length
                    ? "profiles"
                    : "course"
          }
          onValueChange={(value) => {
            setScope({ key: scopeKey, value });
            if (instructorId) selectInstructor(null);
          }}
          className="mt-4 min-w-0 gap-0"
        >
          <TabsList
            className="mx-0 mb-3 grid w-full max-w-sm grid-cols-2 flex-nowrap gap-1 rounded-lg border border-border bg-muted p-1 [&_button]:whitespace-nowrap [&_button[data-state=active]]:border-border [&_button[data-state=active]]:bg-card [&_button[data-state=active]]:font-semibold [&_button[data-state=active]]:text-foreground"
            aria-label={text(locale, "RMP review scope", "RMP 评价范围")}
          >
            <TabsTrigger value="course">
              {text(locale, "Course reviews", "本课程评价")}
            </TabsTrigger>
            <TabsTrigger value="profiles">
              {text(locale, "By instructor", "教师全部课程")}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="profiles" className="min-w-0 p-0">
            <CourseProfessorProfiles
              subject={course.subject}
              roster={roster}
              summary={summary}
              locale={locale}
              queried={new Set(usernames)}
              onRetry={retry}
              selectedInstructor={instructorId}
              onInstructorChange={(id) => {
                setScope({ key: scopeKey, value: "profiles" });
                selectInstructor(id);
              }}
            />
            {course.sectionsPartial && (
              <p className="we-count-scope">
                {text(
                  locale,
                  "Some sections are unavailable. Only instructors in loaded sections are listed.",
                  "部分班次尚未加载，此处仅列出已加载班次的教师。",
                )}
              </p>
            )}
          </TabsContent>
          <TabsContent value="course" className="min-w-0 p-0">
            {unavailable ? (
              <p className="mt-4 text-control" role="status">
                {text(
                  locale,
                  "Course reviews are temporarily unavailable.",
                  "课程评价暂时无法读取。",
                )}{" "}
                <Button
                  variant="link"
                  size="sm"
                  type="button"
                  data-analytics-action="rmp_retry"
                  onClick={retry}
                >
                  {text(locale, "Retry", "重试")}
                </Button>
              </p>
            ) : summary?.status === "no-data" ? (
              <p className="mt-4 text-control text-muted-foreground">
                {text(
                  locale,
                  "No RMP reviews match this course at this campus.",
                  "暂无匹配本课程及校区的 RMP 评价。",
                )}
              </p>
            ) : (
              summary && (
                <RmpInstructorOverview
                  course={course}
                  summary={summary}
                  locale={locale}
                  query={query}
                  selectedInstructor={instructorId}
                  onInstructorChange={(id) => {
                    setScope({ key: scopeKey, value: "course" });
                    selectInstructor(id);
                  }}
                />
              )
            )}
            <div className="we-data-footer mt-3">
              <span>
                {text(
                  locale,
                  "Student-submitted reviews on Rate My Professors",
                  "来源：Rate My Professors 学生自愿评论",
                )}
              </span>
              {summary?.refreshedAt && (
                <time dateTime={summary.refreshedAt}>
                  {text(locale, "Course reviews updated ", "课程评论更新于 ")}
                  {new Date(summary.refreshedAt).toLocaleDateString(
                    locale === "zh" ? "zh-CN" : "en-US",
                  )}
                </time>
              )}
            </div>
          </TabsContent>
        </Tabs>
      )}
    </section>
  );
}
function RmpTeacherIdentity({
  instructor,
  subject,
  locale,
}: {
  instructor: RmpInstructor;
  subject: string;
  locale: Locale;
}) {
  if (instructor.nameDotNumber)
    return (
      <InstructorDirectoryIdentity
        name={instructor.name}
        email={instructor.nameDotNumber + "@osu.edu"}
        size={32}
        subject={subject}
        locale={locale}
        showUnknownLabel
        showUsername
        contentClassName="font-medium"
      />
    );
  return (
    <Link
      href={`/rmp/${instructor.professorId}`}
      prefetch={false}
      target="_blank"
      rel="noopener"
      className="inline-flex min-h-9 max-w-full items-center gap-1 text-control font-semibold wrap-anywhere text-primary underline-offset-4 hover:underline"
    >
      {instructor.name}
      <Iconify
        iconify="lucide:arrow-up-right"
        size={14}
        className="shrink-0"
        aria-hidden="true"
      />
    </Link>
  );
}

function InstructorScores({
  instructor,
  recent,
  locale,
}: {
  instructor: RmpInstructor;
  recent: boolean;
  locale: Locale;
}) {
  return (
    <span className="we-overview-rmp-scores">
      <MiniRatingScale
        label={text(locale, "Quality", "教学")}
        value={recent ? instructor.recentQuality : instructor.historicalQuality}
        count={
          recent
            ? instructor.recentQualityCount
            : instructor.historicalQualityCount
        }
        kind="RMP"
        locale={locale}
      />
      <MiniRatingScale
        label={text(locale, "Difficulty", "难度")}
        value={
          recent ? instructor.recentDifficulty : instructor.historicalDifficulty
        }
        count={
          recent
            ? instructor.recentDifficultyCount
            : instructor.historicalDifficultyCount
        }
        kind="difficulty"
        locale={locale}
      />
    </span>
  );
}

function RmpInstructorOverview({
  course,
  summary,
  locale,
  query,
  selectedInstructor,
  onInstructorChange,
}: {
  course: CatalogCourse;
  summary: CourseRmpSummary;
  locale: Locale;
  query: string;
  selectedInstructor: string | null;
  onInstructorChange: (id: string | null) => void;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [period, setPeriod] = useState("recent");
  const [group, setGroup] = useState("all");
  const groups = groupCourseRmp(summary.instructors, course);
  const instructors =
    group === "current"
      ? groups.current
      : group === "history"
        ? groups.history
        : [...groups.current, ...groups.history];
  const currentIds = new Set(groups.current.map((item) => item.professorId));
  const selected = summary.instructors.find(
    (row) => row.professorId === selectedInstructor,
  );
  const recent = period === "recent";
  const reviewCount = recent
    ? selected?.recentReviewCount
    : selected?.reviewCount;
  const periodLabel = recent
    ? t("Past 2 years", "近两年")
    : t("All time", "全部时间");
  const scopeLabel = (row: RmpInstructor) =>
    row.association === "unconfirmed"
      ? t("Teaching link unconfirmed", "任课关联待确认")
      : currentIds.has(row.professorId)
        ? t("Teaching this term", "所选学期任课")
        : t("Other related profile", "其他相关档案");
  const groupLabel = t("Instructor group", "教师范围");
  return (
    <div className="we-rmp">
      <div className="we-overview-heading">
        {selected ? (
          <InstructorListBack
            locale={locale}
            onClick={() => onInstructorChange(null)}
          />
        ) : (
          <h3>{t("Instructor review overview", "教师评价概览")}</h3>
        )}
        <div className="flex max-w-full flex-wrap gap-2">
          {!selected && (
            <Select value={group} onValueChange={setGroup}>
              <SelectTrigger
                className="we-select"
                aria-label={groupLabel}
                size="sm"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="waho-eval we-select-popup">
                <SelectItem className="we-select-option" value="all">
                  {t("All instructors", "全部教师")} ·{" "}
                  {groups.current.length + groups.history.length}
                </SelectItem>
                <SelectItem className="we-select-option" value="current">
                  {t("This term", "本学期")} · {groups.current.length}
                </SelectItem>
                <SelectItem className="we-select-option" value="history">
                  {t("Other profiles", "其他档案")} · {groups.history.length}
                </SelectItem>
              </SelectContent>
            </Select>
          )}
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger
              className="we-select"
              aria-label={t("Review dates", "评论时间")}
              size="sm"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="waho-eval we-select-popup">
              <SelectItem className="we-select-option" value="recent">
                {t("Past 2 years", "近两年")}
              </SelectItem>
              <SelectItem className="we-select-option" value="all">
                {t("All time", "全部时间")}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {!selected &&
        (instructors.length > 0 ? (
          <div
            role="region"
            aria-label={t("Course review instructors", "本课程评论教师")}
            tabIndex={0}
            data-evaluation-instructors
            className="we-teacher-matrix we-rmp-matrix max-h-[min(44dvh,23rem)] [scrollbar-width:thin] overflow-y-auto!"
          >
            {instructors.map((instructor) => {
              const count = recent
                ? instructor.recentReviewCount
                : instructor.reviewCount;
              return (
                <div
                  key={instructor.professorId}
                  data-rmp-card
                  data-professor-id={instructor.professorId}
                  data-association={instructor.association}
                  className="we-teacher-row we-teacher-row-rmp relative"
                >
                  <div className="we-overview-person" data-rmp-heading>
                    <div className="pointer-events-none relative z-[1] min-w-0 [&_button]:pointer-events-auto">
                      {instructor.nameDotNumber ? (
                        <RmpTeacherIdentity
                          instructor={instructor}
                          subject={course.subject}
                          locale={locale}
                        />
                      ) : (
                        <strong>{instructor.name}</strong>
                      )}
                      <small
                        data-rmp-identity-status
                        className={
                          instructor.association === "unconfirmed"
                            ? "we-overview-unconfirmed"
                            : undefined
                        }
                      >
                        {scopeLabel(instructor)}
                      </small>
                    </div>
                  </div>
                  <InstructorScores
                    instructor={instructor}
                    recent={recent}
                    locale={locale}
                  />
                  <button
                    type="button"
                    data-rmp-summary-toggle
                    className="we-overview-action cursor-pointer after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-ring"
                    data-rmp-open={instructor.professorId}
                    aria-label={t(
                      `View ${instructor.name}'s reviews`,
                      `查看 ${instructor.name} 的评论`,
                    )}
                    onClick={() => onInstructorChange(instructor.professorId)}
                  >
                    <strong>
                      {t(
                        `${count} ${count === 1 ? "review" : "reviews"}`,
                        `${count} 条评论`,
                      )}
                    </strong>
                    <span>
                      {t("View reviews", "查看评论")}
                      <Iconify iconify="lucide:chevron-right" size={14} />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="my-3 text-control text-muted-foreground">
            {t(
              "No course reviews in this instructor group.",
              "此教师范围暂无课程评论。",
            )}
          </p>
        ))}
      {!selected && !!instructors.length && (
        <p className="we-overview-caption">
          {t(
            "This course only · 1–5 scale · Higher difficulty means harder",
            "仅本课程 · 1–5 分 · 难度数值越高越难",
          )}
        </p>
      )}
      {selected && (
        <section
          className="mt-2 min-w-0"
          data-rmp-selected={selected.professorId}
        >
          <div className="we-selected-summary mt-0! border-t-0! pt-2!">
            <div className="grid min-w-0 gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <div className="min-w-0">
                  <RmpTeacherIdentity
                    instructor={selected}
                    subject={course.subject}
                    locale={locale}
                  />
                </div>
                <RmpIdentityBadge
                  profile={{ username: selected.nameDotNumber }}
                  locale={locale}
                />
                {selected.association === "unconfirmed" && (
                  <span className="text-meta text-warning">
                    {scopeLabel(selected)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-meta">
                {selected.nameDotNumber && (
                  <InstructorEmail
                    locale={locale}
                    username={selected.nameDotNumber}
                  />
                )}
                <Link
                  className="we-inline-link min-h-8 shrink-0 text-meta! whitespace-nowrap"
                  prefetch={false}
                  target="_blank"
                  rel="noopener"
                  href={`/rmp/${selected.professorId}`}
                >
                  {t("Full profile", "完整档案")}
                  <Iconify iconify="lucide:arrow-up-right" size={14} />
                </Link>
                <a
                  className="we-inline-link min-h-8 shrink-0 text-meta! whitespace-nowrap"
                  target="_blank"
                  rel="noreferrer"
                  href={selected.profileUrl}
                >
                  {t("RMP source profile", "RMP 原站档案")}
                  <Iconify iconify="lucide:external-link" size={13} />
                </a>
              </div>
              <div
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-[var(--we-border)] pt-3 text-meta text-muted-foreground tabular-nums"
                data-rmp-scope
              >
                <strong className="text-foreground">
                  {course.subject} {course.catalogNumber}
                </strong>
                <span>{periodLabel}</span>
                <span>
                  {t(
                    `${reviewCount} course ${reviewCount === 1 ? "review" : "reviews"}`,
                    `本课程评论 ${reviewCount} 条`,
                  )}
                </span>
              </div>
            </div>
            <div className="my-3 [&_.we-overview-rmp-scores]:pl-0">
              <InstructorScores
                instructor={selected}
                recent={recent}
                locale={locale}
              />
            </div>
            {selected.association === "unconfirmed" && (
              <p className="we-sample-note we-note-amber">
                {t(
                  "These reviews are excluded from the course-matched total.",
                  "这些评论不计入课程已匹配的评论总数。",
                )}
              </p>
            )}
            {selected.nameDotNumber &&
              summary.instructors.filter(
                (row) => row.nameDotNumber === selected.nameDotNumber,
              ).length > 1 && (
                <p className="we-sample-note">
                  {t(
                    `Separate RMP profile #${selected.professorId} for this instructor`,
                    `该教师的独立 RMP 档案 #${selected.professorId}`,
                  )}
                </p>
              )}
            {(recent
              ? selected.recentQualityCount
              : selected.historicalQualityCount) > 0 &&
              (recent
                ? selected.recentQualityCount
                : selected.historicalQualityCount) < 5 && (
                <p className="we-sample-note">
                  {t(
                    "Fewer than five quality ratings in this period.",
                    "该时间范围内的教学评分少于五条。",
                  )}
                </p>
              )}
          </div>
          {selected.topTags.length > 0 && (
            <div className="we-feedback-row">
              <span>
                {t("Common themes · all time", "常见反馈 · 全部时间")}
              </span>
              <div>
                {selected.topTags.slice(0, 5).map(({ tag, count }) => (
                  <RmpFeedbackTag key={tag} tag={tag} count={count} />
                ))}
              </div>
            </div>
          )}
          <CourseReviewReader
            key={selected.professorId + period}
            instructor={selected}
            locale={locale}
            courseQuery={query}
            recent={recent}
            since={summary.recentSince}
          />
        </section>
      )}
    </div>
  );
}
