"use client";
import { ratingPaint } from "@/lib/evaluations/rating-palette";
import { TermCampusContext } from "@/components/ui/campus-label";
import { PageHeader } from "@/components/ui/page-header";
import { StateNotice } from "@/components/ui/workspace-panel";
import { AppShell } from "@/components/layout/app-shell";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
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
import { text, type Locale } from "@/lib/i18n";
import { sharingDate } from "@/lib/saved/share-links";
import { RecommendationFilters } from "./recommendation-filters";
import {
  toItem,
  type Index,
  type Picked,
} from "@/lib/catalog/recommendation-score";
import {
  initialOptions,
  localEvidence,
  programs,
  recommend,
  type Match,
  type Options,
} from "@/lib/catalog/recommendation-plan";
import {
  planningScope,
  planningState,
  PLANNING_EVENT,
  PLANNING_SCOPE_EVENT,
} from "@/lib/planning/client-sync";
import type { Plan } from "@/lib/planning/model";

type Page = Index & { next: number | null };
async function loadIndex(
  kind: PopularKind,
  term: string,
  campus: string,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ kind, index: "1", term, campus });
  async function page() {
    const result = await fetch("/api/popular?" + query, { signal });
    if (!result.ok) throw Error();
    return result.json();
  }
  const index: Page | PopularResult = await page();
  if ("items" in index) return index;
  while (index.next !== null) {
    if (index.next !== index.candidates.length || index.next > 50000)
      throw Error();
    query.set("offset", String(index.next));
    const more: Page = await page();
    if (
      more.revision !== index.revision ||
      more.term !== index.term ||
      more.campus !== index.campus ||
      !more.candidates.length
    )
      throw Error();
    index.candidates.push(...more.candidates);
    index.next = more.next;
  }
  return index;
}
function DiscoveryRow({
  item,
  pick,
  match,
  locale,
  onOpen,
  missing,
}: {
  item: PopularItem;
  pick?: Picked;
  match?: Match;
  locale: Locale;
  onOpen: () => void;
  missing?: string[];
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const course = item.course;
  const metric = pick?.candidate.rating ?? course?.evaluation?.primary;
  const peer = pick?.candidate.peer;
  const style =
    "group grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-4 text-left hover:bg-card focus-visible:outline-2 focus-visible:outline-ring @min-[43rem]/ranking:grid-cols-[minmax(0,1fr)_12rem_auto] @min-[43rem]/ranking:px-3 @min-[60rem]/ranking:grid-cols-[minmax(0,1fr)_13rem_14rem_auto]";
  const body = (
    <>
      <span className="grid min-w-0 gap-1 wrap-anywhere">
        {course && (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <strong className="font-mono text-control font-semibold text-primary">
              {course.subject} {course.catalogNumber}
            </strong>
            {item.focusSection && (
              <span className="text-meta tabular-nums">
                {t("Class", "班次")} #{item.focusSection}
              </span>
            )}
            <span className="text-meta text-muted-foreground">
              <TermCampusContext value={item.context} locale={locale} />
            </span>
          </span>
        )}
        <strong className="text-body leading-snug font-semibold group-hover:underline group-hover:underline-offset-4">
          {pick?.teacher ?? course?.title ?? item.label}
        </strong>
        {pick?.teacher && (
          <span className="text-control text-muted-foreground">
            {course?.title}
          </span>
        )}
        {pick && (
          <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-meta text-muted-foreground">
            {match?.rule && (
              <span className="font-medium text-primary">
                {match.rule.remaining
                  ? t("Remaining", "待修")
                  : t("Possible match", "可能匹配")}{" "}
                · {match.rule.title}
              </span>
            )}
            {match?.taken && <span>{t("In your plan", "已在规划中")}</span>}
            <span>
              {pick.candidate.count}{" "}
              {t(pick.candidate.count === 1 ? "section" : "sections", "个班次")}
            </span>
            {match?.status === "unknown" && (
              <span>{t("Check prerequisites", "先修待核对")}</span>
            )}
            {match?.status === "conditional" && (
              <span>{t("Pending current coursework", "取决于在修课程")}</span>
            )}
            {pick.favorite && <span>{t("Frequently saved", "常被收藏")}</span>}
          </span>
        )}
      </span>
      <span className="col-start-1 grid min-w-0 gap-0.5 text-meta text-muted-foreground tabular-nums @min-[60rem]/ranking:col-start-2 @min-[60rem]/ranking:row-start-1">
        {metric ? (
          <>
            <span>
              <strong
                style={ratingPaint(metric.instrument)}
                className="rounded-md bg-[var(--rating-soft)] px-1 text-lg font-semibold text-[var(--rating-ink)]"
              >
                {metric.score.toFixed(2)}
              </strong>{" "}
              / 5 · {metric.instrument}
            </span>
            <span>
              {metric.responseCount} {t("responses", "份答卷")} ·{" "}
              {metric.lastTerm}
            </span>
            {metric.confidence === "limited" && (
              <span>{t("Limited evidence", "证据有限")}</span>
            )}
          </>
        ) : missing?.includes("SSLE / SEI") ? (
          t("Official scores unavailable", "正式评教暂不可用")
        ) : (
          t("No official score", "暂无正式评分")
        )}
      </span>
      {pick && (
        <span className="col-start-1 grid min-w-0 gap-0.5 text-meta text-muted-foreground tabular-nums @min-[43rem]/ranking:col-start-2 @min-[43rem]/ranking:row-span-2 @min-[43rem]/ranking:row-start-1 @min-[60rem]/ranking:col-start-3 @min-[60rem]/ranking:row-span-1">
          {peer ? (
            <>
              <span>
                RMP · {t("Quality", "质量")}{" "}
                <b
                  style={ratingPaint("RMP", peer.quality != null)}
                  className="text-[var(--rating-ink)]"
                >
                  {peer.quality?.toFixed(1) ?? "—"}
                </b>{" "}
                ({peer.reviews})
              </span>
              <span>
                {t("Difficulty", "难度")}{" "}
                <b
                  style={ratingPaint("difficulty", peer.difficulty != null)}
                  className="text-[var(--rating-ink)]"
                >
                  {peer.difficulty?.toFixed(1) ?? "—"}
                </b>{" "}
                ({peer.reports}) · {t("2 years", "近两年")}
              </span>
            </>
          ) : missing?.includes("RMP") ? (
            t("RMP unavailable", "RMP 暂不可用")
          ) : (
            t("No recent RMP sample", "RMP 近两年暂无样本")
          )}
        </span>
      )}
      <Iconify
        className="col-start-2 row-start-1 text-muted-foreground group-hover:text-primary @min-[43rem]/ranking:col-start-3 @min-[60rem]/ranking:col-start-4"
        iconify={course ? "lucide:chevron-right" : "lucide:arrow-up-right"}
        size={18}
      />
    </>
  );
  return (
    <li>
      {course ? (
        <button className={style} onClick={onOpen}>
          {body}
        </button>
      ) : (
        <Link href={(item.href ?? "/rmp") as Route} className={style}>
          {body}
        </Link>
      )}
    </li>
  );
}

export function PopularPage() {
  const {
    locale,
    saved,
    toggleSaved,
    enrollmentWatch,
    enrollmentWatchInterval,
    setEnrollmentWatch,
    setEnrollmentWatchInterval,
  } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const params = useSearchParams(),
    raw = params.get("kind");
  const kind: PopularKind =
    raw === "section" || raw === "instructor" ? raw : "course";
  const term = params.get("term") ?? "",
    campus = params.get("campus") ?? "";
  const [data, setData] = useState<Page | PopularResult | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [retry, setRetry] = useState(0),
    [chosen, setChosen] = useState<PopularItem | null>(null);
  const [options, setOptions] = useState<Options>(initialOptions),
    [plan, setPlan] = useState<Plan | null>(null);
  const [limit, setLimit] = useState(24);
  useEffect(() => {
    function update() {
      let plan: Plan | null = null;
      try {
        plan = planningState(planningScope()).plan;
      } catch {
        /* Local storage can be unavailable. */
      }
      setPlan(plan);
      const paths = programs(plan);
      setOptions((x) => ({
        ...x,
        program: paths.length === 1 ? paths[0].id : "",
        rule: "",
      }));
    }
    const events = [PLANNING_EVENT, PLANNING_SCOPE_EVENT, "storage"];
    const refresh = (event: Event) => {
      if (
        event instanceof StorageEvent &&
        event.key &&
        !event.key.startsWith("course-atlas:private-planning:")
      )
        return;
      update();
    };
    events.forEach((name) => window.addEventListener(name, refresh));
    update();
    return () =>
      events.forEach((name) => window.removeEventListener(name, refresh));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    loadIndex(kind, term, campus, c.signal)
      .then((value) => {
        if (!c.signal.aborted) {
          setData(value);
          setLoading(false);
          setError(false);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) {
          setLoading(false);
          setError(true);
        }
      });
    return () => c.abort();
  }, [kind, term, campus, retry]);
  const index = data && "candidates" in data ? data : null;
  const matches = useMemo(
    () =>
      index
        ? localEvidence(index, plan, options.program, options.rule)
        : new Map(),
    [index, plan, options.program, options.rule],
  );
  const deferred = useDeferredValue(options);
  const ranked = useMemo(
    () => (index ? recommend(index, kind, deferred, matches) : []),
    [index, kind, deferred, matches],
  );
  const legacy = data && "items" in data ? data.items : [];
  const items = index
    ? ranked.slice(0, limit).map((row) => toItem(index, row, kind))
    : legacy;
  const count = index ? ranked.length : items.length;
  const id = params.get("course"),
    focus = params.get("focusSection");
  const selected =
    chosen?.course?.id === id && (!focus || chosen?.focusSection === focus)
      ? chosen
      : items.find(
          (x) => x.course?.id === id && (!focus || x.focusSection === focus),
        );
  function scope(kind: string, term: string, campus: string) {
    setLoading(true);
    setChosen(null);
    setLimit(24);
    if (
      term !== (params.get("term") ?? "") ||
      campus !== (params.get("campus") ?? "")
    )
      setOptions((o) => ({ ...o, subject: "" }));
    window.history.replaceState(
      null,
      "",
      "/popular?" + new URLSearchParams({ kind, term, campus }),
    );
  }
  function open(item: PopularItem) {
    if (!item.course) return;
    setChosen(item);
    const query = new URLSearchParams({
      kind,
      course: item.course.id,
      detailTab: "sections",
      term,
      campus,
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
          title={t("Discover courses", "发现好课")}
          description={
            data ? (
              <>
                <span className="hidden sm:inline">
                  {t("Catalog snapshot", "目录快照")} ·{" "}
                  {sharingDate(data.asOf, locale)}
                </span>
                <span className="sm:hidden">
                  {t("Catalog", "目录快照")} · {data.asOf.slice(0, 10)}
                </span>
              </>
            ) : null
          }
          actions={
            <Button
              variant="ghost"
              className="min-h-11 text-primary max-sm:w-11"
              aria-label={t("Refresh", "刷新")}
              disabled={loading}
              onClick={() => {
                setLoading(true);
                setRetry((x) => x + 1);
              }}
            >
              <Iconify
                iconify="lucide:refresh-cw"
                size={16}
                className={loading ? "motion-safe:animate-spin" : undefined}
              />
              <span className="max-sm:sr-only">{t("Refresh", "刷新")}</span>
            </Button>
          }
        />
        <div
          className="rr-block mr-5 min-w-0 sm:mr-3 xl:mr-9 2xl:mr-0"
          data-telemetry-private=""
        >
          {index && (
            <RecommendationFilters
              locale={locale}
              index={index}
              options={options}
              plan={plan}
              loading={loading}
              onScope={(term, campus) => scope(kind, term, campus)}
              onChange={(o) => {
                setOptions(o);
                setLimit(24);
              }}
            />
          )}
          <section className="@container/ranking min-w-0" aria-busy={loading}>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-1 gap-y-1 border-b border-border sm:mt-4">
              <Tabs value={kind} onValueChange={(k) => scope(k, term, campus)}>
                <TabsList
                  variant="line"
                  className="flex-nowrap gap-2 p-0 pb-1"
                  aria-label={t("Discover", "推荐类型")}
                >
                  {(["course", "section", "instructor"] as const).map((k) => (
                    <TabsTrigger
                      disabled={loading}
                      key={k}
                      value={k}
                      className="min-h-11 flex-none px-2 font-semibold after:bg-primary data-[state=active]:text-primary max-sm:px-1"
                    >
                      {k === "course"
                        ? t("Courses", "课程")
                        : k === "section"
                          ? t("Sections", "班次")
                          : t("Instructors", "教师")}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              {!loading && !error && (
                <span
                  role="status"
                  className="py-2 text-control text-muted-foreground tabular-nums"
                >
                  {count}{" "}
                  <span className="max-sm:sr-only">
                    {t("results", "条结果")}
                  </span>
                </span>
              )}
            </div>
            {index && !error && (
              <>
                {index.missing.length > 0 && (
                  <StateNotice>
                    {index.missing.join(", ")}{" "}
                    {t(
                      "unavailable. Results use partial data.",
                      "暂不可用，当前结果仅依据其余数据。",
                    )}
                  </StateNotice>
                )}
                <div className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2 text-meta text-muted-foreground">
                  <span>
                    {t("Course history at this campus", "本校区课程历史评分")}
                  </span>
                  <details className="group min-w-0 open:w-full">
                    <summary className="cursor-pointer font-medium text-primary">
                      {t("Ranking details", "查看推荐依据")}
                    </summary>
                    <div className="mt-2 grid max-w-[80ch] gap-2 text-control leading-relaxed">
                      <span>
                        {t(
                          "Plan matching and interests stay in your browser. Official scores use the latest instrument, with a two-year half-life. SSLE and SEI are separate. RMP counts in parentheses cover two years of verified course and instructor matches. All ratings use a five-point scale.",
                          "规划匹配与兴趣筛选仅在浏览器内进行。正式评教采用最新量表，按两年半衰期加权，SSLE 与 SEI 分开计算。RMP 仅统计近两年课程和教师身份已确认的记录，括号内为样本数。评分满分均为 5 分。",
                        )}
                      </span>
                      <span>
                        {t(
                          "Small samples move toward the campus average for that measure. Ranking uses 30 prior responses for official scores and 10 for RMP quality. Displayed scores and filters use the original values. Difficulty preferences affect ranking only.",
                          "排序将小样本向同校区、同量表均值收缩，正式评教加入 30 份先验答卷，RMP 质量加入 10 份。筛选和展示使用收缩前的评分。难度偏好只影响排序。",
                        )}
                      </span>
                      <span>
                        {t(
                          "Open requirements, number of sections and popular saves also contribute. Course saves count once across terms on the same campus. Other subjects appear before repeated classes. We exclude known prerequisite gaps when your plan contains coursework. Check all restrictions before registering.",
                          "待修要求、开班数量与热门收藏也参与排序。同校区同课号的热门收藏跨学期只计一次。优先展示不同学科和课号。有修课记录时，排除明确不满足先修条件的课程。注册前请核对全部限制。",
                        )}
                      </span>
                    </div>
                  </details>
                </div>
              </>
            )}
            {loading ? (
              <p role="status">{t("Loading…", "正在读取…")}</p>
            ) : error ? (
              <StateNotice>
                {t(
                  "This term or campus is unavailable.",
                  "当前学期或校区暂不可用。",
                )}{" "}
                <Button
                  variant="link"
                  onClick={() => {
                    scope(kind, "", "");
                    setRetry((x) => x + 1);
                  }}
                >
                  {t("Open latest catalog", "打开最新目录")}
                </Button>
              </StateNotice>
            ) : !items.length ? (
              <EmptyResult layout="stack" size={56}>
                {index
                  ? t(
                      "No matches. Try another goal or reset filters.",
                      "没有匹配结果，可切换目标或重置筛选。",
                    )
                  : t(
                      "No recommendations in this subject yet",
                      "该学科暂无推荐",
                    )}
              </EmptyResult>
            ) : (
              <>
                <ul className="grid min-w-0 list-none divide-y divide-border p-0">
                  {items.map((item, i) => (
                    <DiscoveryRow
                      key={item.key}
                      locale={locale}
                      item={item}
                      pick={ranked[i]}
                      missing={index?.missing}
                      match={matches.get(ranked[i]?.candidate)}
                      onOpen={() => open(item)}
                    />
                  ))}
                </ul>
                {items.length < count && (
                  <Button
                    className="my-3 min-h-11 w-full"
                    variant="outline"
                    onClick={() => setLimit((x) => x + 24)}
                  >
                    {t("Show more", "显示更多")} · {items.length} / {count}
                  </Button>
                )}
              </>
            )}
          </section>
        </div>
        {selected?.course && (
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
        )}
      </AppShell>
      <AppFooter />
    </>
  );
}
