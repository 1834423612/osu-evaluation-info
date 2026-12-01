"use client";
import { TermCampusContext } from "@/components/ui/campus-label";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { PageHeader } from "@/components/ui/page-header";
import { WorkspacePanel, StateNotice } from "@/components/ui/workspace-panel";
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
          actions={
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
          }
        />
        <WorkspacePanel className="@container/ranking">
          <label className="flex flex-wrap items-center gap-3">
            <span className="text-control leading-[1.65] text-muted-foreground">
              {text(locale, "Subject", "学科")}
            </span>
            <ChoiceSelect
              className="w-auto min-w-44"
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
          <div
            className={
              "my-3 flex items-center justify-between gap-3" + " " + "flex-wrap"
            }
          >
            <Tabs value={kind} onValueChange={chooseKind}>
              <TabsList variant="categories">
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
            <ul className="my-2 grid list-none divide-y divide-border p-0">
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
                    <div className="filter-match-count flex flex-wrap items-center gap-2.5 text-meta text-muted-foreground">
                      <span className="min-w-0 flex-1">
                        {item.kind === "instructor" ? item.context : (
                          <TermCampusContext value={item.context} locale={locale} />
                        )}
                      </span>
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
                        className="grid w-full min-w-0 gap-2 py-3 text-left hover:bg-muted @min-[560px]/ranking:grid-cols-[minmax(0,1fr)_minmax(12rem,0.5fr)] @min-[560px]/ranking:items-center"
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
        </WorkspacePanel>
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
