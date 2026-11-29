"use client";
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
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
      >
        <div className="page-header mb-7 flex flex-wrap items-start justify-between gap-5">
          <div>
            <h1 className="m-0 text-page-title font-semibold">
              <Iconify iconify="lucide:sparkles" size={22} />
              {text(locale, "Popular courses", "发现好课")}
            </h1>
            <p>
              {text(
                locale,
                "A fresh mix of courses, ratings and teaching options",
                "从课程、评价与教学安排中，探索新的选择",
              )}
            </p>
          </div>
          <Button
            variant="outline"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setRetry((x) => x + 1);
            }}
          >
            <Iconify iconify="lucide:refresh-cw" size={14} />
            {text(locale, "Refresh", "刷新")}
          </Button>
        </div>
        <section className="mb-4 w-full min-w-0 rounded-[18px] bg-card p-6 [border:1px_solid_var(--line)] max-[600px]:p-3.5">
          <label className="flex flex-wrap items-center gap-3">
            <span className="text-control leading-[1.65] text-muted-foreground">
              {text(locale, "Subject", "学科")}
            </span>
            <select
              className="min-h-10.5 w-auto min-w-45 rounded-[8px] bg-card p-[9px_12px] text-control text-foreground [border:1px_solid_var(--line)] [&:focus-visible]:[outline:2px_solid_var(--ring)] [&:focus-visible]:outline-offset-[2px]"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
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
            </select>
          </label>
          <div
            className={
              "mb-3 flex items-center justify-between gap-3" + " " + "flex-wrap"
            }
          >
            <Tabs value={kind} onValueChange={chooseKind}>
              <TabsList>
                <TabsTrigger value="course">
                  {text(locale, "Courses", "课程")}
                </TabsTrigger>
                <TabsTrigger value="section">
                  {text(locale, "Sections", "班次")}
                </TabsTrigger>
                <TabsTrigger value="instructor">
                  {text(locale, "Instructors", "教师")}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {data ? (
              <small className="text-control leading-[1.65] text-muted-foreground">
                {sharingDate(data.asOf, locale)}
              </small>
            ) : null}
          </div>
          {loading ? (
            <p role="status">{text(locale, "Loading…", "正在读取…")}</p>
          ) : error ? (
            <p
              role="status"
              className="rounded-[8px] p-[12px_14px] text-control wrap-anywhere [background:var(--subtle-surface)] [border:1px_solid_var(--line)]"
            >
              {text(
                locale,
                "Recommendations are unavailable. Retry later.",
                "推荐暂不可用，请稍后重试。",
              )}
            </p>
          ) : !data?.items.length ? (
            <EmptyResult layout="stack" size={56}>
              {text(
                locale,
                "No recommendations in this subject yet",
                "该学科暂无推荐",
              )}
            </EmptyResult>
          ) : (
            <ul className="m-[24px_0] grid grid-cols-[repeat(2,_minmax(0,_1fr))] gap-3.5 p-0 [list-style:none] max-[600px]:grid-cols-[1fr] max-[600px]:gap-2.5">
              {data.items.map((item) => {
                const body = (
                  <>
                    <div className="flex w-full items-center gap-2.5">
                      <span className="min-w-0 [flex:1]">
                        {item.course ? (
                          <small className="mb-[9px] block text-meta font-semibold tracking-[0.07em] text-primary">
                            {item.course.subject} {item.course.catalogNumber}
                          </small>
                        ) : null}
                        <strong
                          className={
                            item.course
                              ? "block text-body leading-[1.6] font-semibold wrap-anywhere"
                              : undefined
                          }
                        >
                          {item.course?.title ?? item.label}
                        </strong>
                      </span>
                      <Iconify
                        className={item.course ? undefined : "shrink-0"}
                        iconify="lucide:arrow-up-right"
                        size={16}
                      />
                    </div>
                    <div className="filter-match-count mt-4 flex items-center gap-2.5 text-meta text-muted-foreground">
                      <span className="first:[flex:1]">{item.context}</span>
                      {item.course?.evaluation?.primary ? (
                        <span className="inline-flex items-center gap-1 rounded-[7px] p-[4px_7px] text-meta tabular-nums [border:1px_solid_var(--line)] first:[flex:1]">
                          <Iconify iconify="lucide:star" size={12} />
                          {item.course.evaluation.primary.score.toFixed(1)} / 5
                          · {item.course.evaluation.primary.instrument}
                        </span>
                      ) : null}
                    </div>
                  </>
                );
                return (
                  <li key={item.key}>
                    {item.course ? (
                      <button
                        className="flex min-h-34 w-full min-w-0 flex-col justify-between rounded-[16px] bg-card p-5.5 text-left text-foreground [border:1px_solid_var(--line)] [transition:border-color_180ms,_box-shadow_180ms,_transform_180ms] max-[600px]:min-h-30 max-[600px]:p-4.5 [&:hover]:[transform:translateY(-2px)] [&:hover]:[border-color:var(--accent-border)] [&:hover]:[box-shadow:0_7px_24px_#5a1d2a07] [@media_(prefers-reduced-motion:_reduce)]:[transition:none] [@media_(prefers-reduced-motion:_reduce)]:[&:hover]:[transform:none]"
                        onClick={() => open(item)}
                      >
                        {body}
                      </button>
                    ) : (
                      <Link
                        className="flex w-full min-w-0 items-center gap-3 rounded-[9px] bg-card p-3.5 text-left text-foreground [border:1px_solid_var(--line)] max-[420px]:flex-wrap max-[420px]:gap-2 max-[420px]:p-[12px_10px] [&:hover]:[background:var(--subtle-surface)]"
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
          <small className="text-control leading-[1.65] text-muted-foreground">
            {text(
              locale,
              "Explore a suggestion to check its latest course details.",
              "打开推荐，查看最新课程详情。",
            )}
          </small>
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
      </main>
      <AppFooter />
    </>
  );
}
