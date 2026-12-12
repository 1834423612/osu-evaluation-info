"use client";
import { TermCampusContext } from "@/components/ui/campus-label";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useSearchParams } from "next/navigation";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyResult } from "@/components/brand/empty-result";
import { CourseCard } from "./course-card";
import { usePreferences } from "@/hooks/use-preferences";
import type {
  PopularResult,
  PopularItem,
  PopularKind,
} from "@/lib/user-data/statistics";
import { text } from "@/lib/i18n";
import { sharingDate } from "@/lib/saved/share-links";
const resultStyle =
  "group grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 py-4 text-left text-foreground hover:bg-card focus-visible:outline-2 focus-visible:outline-ring @min-[34rem]/ranking:grid-cols-[minmax(0,1fr)_8rem_auto] @min-[50rem]/ranking:grid-cols-[minmax(0,1fr)_14rem_9rem_auto] @min-[50rem]/ranking:gap-x-5 @min-[50rem]/ranking:px-3";

export function PopularPage() {
  const {
      locale,
      saved,
      toggleSaved,
      enrollmentWatch,
      enrollmentWatchInterval,
      setEnrollmentWatch,
      setEnrollmentWatchInterval,
    } = usePreferences(),
    params = useSearchParams();
  const raw = params.get("kind"),
    kind: PopularKind =
      raw === "section" || raw === "instructor" ? raw : "course";
  const [data, setData] = useState<PopularResult | null>(null),
    [error, setError] = useState(false),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0),
    [subject, setSubject] = useState(""),
    [chosen, setChosen] = useState<PopularItem | null>(null);
  useEffect(() => {
    const c = new AbortController();
    fetch(
      "/api/popular?" +
        new URLSearchParams({ kind, subject, seed: String(retry) }),
      { signal: c.signal },
    )
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((value) => {
        if (!c.signal.aborted) {
          setData(value);
          setError(false);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) {
          setData(null);
          setError(true);
          setLoading(false);
        }
      });
    return () => c.abort();
  }, [kind, retry, subject]);
  const selected =
    (chosen?.course?.id === params.get("course")
      ? chosen
      : data?.items.find(
          (x) =>
            x.course?.id === params.get("course") &&
            (!params.get("focusSection") ||
              x.focusSection === params.get("focusSection")),
        )) ?? null;
  function chooseKind(value: string) {
    setLoading(true);
    setChosen(null);
    window.history.replaceState(
      null,
      "",
      "/popular?" + new URLSearchParams({ kind: value }),
    );
  }
  function open(item: PopularItem) {
    if (!item.course) return;
    setChosen(item);
    const query = new URLSearchParams({
      kind,
      course: item.course.id,
      detailTab: "sections",
    });
    if (item.focusSection) query.set("focusSection", item.focusSection);
    window.history.pushState(
      { courseDetail: item.course.id, courseDetailDepth: 1 },
      "",
      "/popular?" + query,
    );
  }
  return (
    <>
      <AppHeader active="popular" />
      <AppShell className="saved-shell explorer-shell">
        <PageHeader
          title={text(locale, "Popular courses", "发现好课")}
          description={
            data ? (
              <span aria-live="polite">
                {text(locale, "Updated", "更新于")}{" "}
                {sharingDate(data.asOf, locale)}
              </span>
            ) : null
          }
          actions={
            <Button
              variant="ghost"
              className="text-primary"
              disabled={loading}
              onClick={() => {
                setLoading(true);
                setRetry((x) => x + 1);
              }}
            >
              <Iconify
                iconify="lucide:refresh-cw"
                size={15}
                className={loading ? "motion-safe:animate-spin" : undefined}
              />
              {text(locale, "Refresh", "刷新")}
            </Button>
          }
        />
        <section className="@container/ranking min-w-0" aria-busy={loading}>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-8 gap-y-1 border-b-2 border-foreground">
            <Tabs value={kind} onValueChange={chooseKind}>
              <TabsList
                variant="line"
                className="flex-nowrap gap-2 p-0 pb-1"
                aria-label={text(locale, "Discover", "推荐类型")}
              >
                {(["course", "section", "instructor"] as const).map((value) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="flex-none px-2 font-semibold after:bg-primary data-[state=active]:text-primary max-sm:min-h-10 max-sm:px-1"
                  >
                    {value === "course"
                      ? text(locale, "Courses", "课程")
                      : value === "section"
                        ? text(locale, "Sections", "班次")
                        : text(locale, "Instructors", "教师")}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            <label className="flex flex-wrap items-center gap-2">
              <span className="text-control leading-[1.65] text-muted-foreground">
                {text(locale, "Subject", "学科")}
              </span>
              <ChoiceSelect
                aria-label={text(locale, "Subject", "学科")}
                className="min-h-11 rounded-none border-0 bg-transparent px-1 font-semibold text-primary hover:bg-card"
                value={subject}
                onValueChange={(value) => {
                  setSubject(value);
                  setLoading(true);
                }}
              >
                <option value="">
                  {text(locale, "All subjects", "全部学科")}
                </option>
                {(data?.subjects ?? []).map((code) => (
                  <option value={code} key={code}>
                    {code}
                  </option>
                ))}
              </ChoiceSelect>
            </label>
          </div>
          {loading ? (
            <p role="status">{text(locale, "Loading…", "正在读取…")}</p>
          ) : error ? (
            <StateNotice>
              {text(
                locale,
                "Recommendations are unavailable. Retry later.",
                "推荐暂不可用，请稍后重试。",
              )}
            </StateNotice>
          ) : !data?.items.length ? (
            <EmptyResult layout="stack" size={56}>
              {text(
                locale,
                "No recommendations in this subject yet",
                "该学科暂无推荐",
              )}
            </EmptyResult>
          ) : (
            // Full rows are tappable. Keep their right edge clear of the feedback dock.
            <ul className="mr-5 grid min-w-0 list-none divide-y divide-border p-0 sm:mr-3 xl:mr-9 2xl:mr-0">
              {data.items.map((item) => {
                const body = (
                  <>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 @min-[34rem]/ranking:col-start-1 @min-[34rem]/ranking:row-start-1">
                      {item.course ? (
                        <span className="flex w-full flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <span className="font-mono text-control font-semibold text-primary">
                            {item.course.subject} {item.course.catalogNumber}
                          </span>
                          {item.focusSection && (
                            <span className="text-meta text-muted-foreground tabular-nums">
                              {text(locale, "Class", "班次")} #
                              {item.focusSection}
                            </span>
                          )}
                        </span>
                      ) : (
                        <Iconify
                          iconify="lucide:graduation-cap"
                          size={18}
                          className="text-primary"
                        />
                      )}
                      <strong className="text-body leading-snug font-semibold wrap-anywhere group-hover:underline group-hover:underline-offset-4">
                        {item.course?.title ?? item.label}
                      </strong>
                    </span>
                    {item.context && (
                      <span className="col-start-1 row-start-2 min-w-0 text-meta leading-relaxed text-muted-foreground @min-[50rem]/ranking:col-start-2 @min-[50rem]/ranking:row-start-1">
                        {item.kind === "instructor" ? (
                          item.context
                        ) : (
                          <TermCampusContext
                            value={item.context}
                            locale={locale}
                          />
                        )}
                      </span>
                    )}
                    {item.course?.evaluation?.primary ? (
                      <span className="col-start-1 row-start-3 flex flex-wrap items-baseline gap-x-1 text-meta text-muted-foreground tabular-nums @min-[34rem]/ranking:col-start-2 @min-[34rem]/ranking:row-span-2 @min-[34rem]/ranking:row-start-1 @min-[34rem]/ranking:justify-self-end @min-[50rem]/ranking:col-start-3 @min-[50rem]/ranking:row-span-1">
                        <strong className="text-body leading-none font-semibold text-foreground @min-[34rem]/ranking:text-xl">
                          {item.course.evaluation.primary.score.toFixed(1)}
                        </strong>
                        / 5 · {item.course.evaluation.primary.instrument}
                      </span>
                    ) : null}
                    <Iconify
                      className="col-start-2 row-start-1 shrink-0 text-muted-foreground group-hover:text-primary @min-[34rem]/ranking:col-start-3 @min-[50rem]/ranking:col-start-4"
                      iconify={
                        item.course
                          ? "lucide:chevron-right"
                          : "lucide:arrow-up-right"
                      }
                      size={17}
                    />
                  </>
                );
                return (
                  <li key={item.key}>
                    {item.course ? (
                      <button
                        className={resultStyle}
                        onClick={() => open(item)}
                      >
                        {body}
                      </button>
                    ) : (
                      <Link
                        className={resultStyle}
                        href={(item.href ?? "/rmp") as Route}
                      >
                        {body}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        {selected?.course ? (
          <div className="hidden">
            <CourseCard
              key={selected.key}
              course={selected.course}
              locale={locale}
              saved={saved.some((x) => x.id === selected.course!.id)}
              onSave={toggleSaved}
              enrollmentWatch={enrollmentWatch}
              enrollmentWatchInterval={enrollmentWatchInterval}
              onEnrollmentWatchChange={setEnrollmentWatch}
              onEnrollmentWatchIntervalChange={setEnrollmentWatchInterval}
            />
          </div>
        ) : null}
      </AppShell>
      <AppFooter />
    </>
  );
}
