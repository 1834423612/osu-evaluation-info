"use client";
import { CampusSelect } from "@/components/ui/campus-select";
import { CampusLabel } from "@/components/ui/campus-label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { AppShell } from "@/components/layout/app-shell";

import { SearchField } from "@/components/ui/search-field";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Iconify } from "@/components/ui/icons";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { EmptyResult } from "@/components/brand/empty-result";
import { usePreferences } from "@/hooks/use-preferences";
import { text, localizedTerm, localizedCampus, type Locale } from "@/lib/i18n";
import {
  CHANGE_KINDS,
  type ChangesResponse,
  type CatalogChange,
} from "@/lib/catalog/changes";
const labels = {
  added: ["New offerings", "新增开课"],
  restored: ["Reappeared", "恢复开课"],
  changed: ["Changed", "内容调整"],
  removed: ["No longer listed", "不再收录"],
} as const;
const fields: Record<string, [string, string]> = {
  code: ["Course code", "课程代码"],
  title: ["Title", "标题"],
  description: ["Description", "课程介绍"],
  credits: ["Credits", "学分"],
  level: ["Level", "课程层次"],
  grading: ["Grading", "评分方式"],
  attributes: ["Attributes", "课程属性"],
  sections: ["Sections", "班次"],
  teachers: ["Teachers", "教师"],
  schedule: ["Schedule", "上课时间"],
  locations: ["Location", "地点"],
  delivery: ["Delivery", "授课方式"],
};
function timestamp(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(value));
}
function credits(value: (string | null)[] | null) {
  return value?.[0]
    ? value[1] && value[1] !== value[0]
      ? `${value[0]}–${value[1]}`
      : value[0]
    : "—";
}
const changeIcons = {
  added: "lucide:plus",
  restored: "lucide:rotate-ccw",
  changed: "lucide:pencil",
  removed: "lucide:minus",
} as const;
function ChangeLabel({
  kind,
  locale,
}: {
  kind: CatalogChange["kind"];
  locale: Locale;
}) {
  return (
    <span
      data-kind={kind}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-meta font-semibold data-[kind=added]:bg-emerald-50 data-[kind=added]:text-emerald-800 data-[kind=changed]:bg-amber-50 data-[kind=changed]:text-amber-900 data-[kind=removed]:bg-secondary data-[kind=removed]:text-muted-foreground data-[kind=restored]:bg-sky-50 data-[kind=restored]:text-sky-800"
    >
      <Iconify iconify={changeIcons[kind]} size={14} aria-hidden="true" />
      {text(locale, labels[kind][0], labels[kind][1])}
    </span>
  );
}

function ChangeRow({ item, locale }: { item: CatalogChange; locale: Locale }) {
  const code = `${item.subject} ${item.catalog}`;
  const titleChanged =
    item.fields.includes("title") &&
    item.beforeTitle &&
    item.beforeTitle !== item.title;
  const creditsChanged = item.fields.includes("credits");
  return (
    <article
      className="@container/row min-w-0 border-b border-border py-3 last:border-b-0"
      data-course-update={item.kind}
      data-update-id={item.id}
    >
      <div className="grid items-baseline gap-x-4 gap-y-1.5 @min-[42rem]/row:grid-cols-[8.5rem_minmax(0,1fr)_auto]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 @min-[42rem]/row:grid">
          <ChangeLabel kind={item.kind} locale={locale} />
          <span className="text-meta text-muted-foreground @min-[42rem]/row:pl-2">
            <CampusLabel value={item.campus} locale={locale} />
          </span>
        </div>
        <div className="grid min-w-0 gap-1">
          <h2 className="text-card-title font-semibold wrap-anywhere">
            <span className="mr-2 inline-block text-foreground tabular-nums">
              {code}
            </span>
            {item.title || text(locale, "Title not provided", "未提供课程名称")}
          </h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-muted-foreground tabular-nums">
            {item.offering !== "1" && (
              <span>
                {text(locale, "Offering", "开课编号")} {item.offering}
              </span>
            )}
            <span>
              {text(locale, "Sections", "班次")}{" "}
              <strong className="font-medium text-foreground">
                {item.beforeSections} → {item.afterSections}
              </strong>
            </span>
            <time dateTime={item.observedAt}>
              {timestamp(item.observedAt, locale)}
            </time>
          </div>
          {item.kind === "changed" && item.fields.length > 0 && (
            <div className="text-meta text-muted-foreground">
              {item.fields
                .map((f) => (fields[f] ? text(locale, ...fields[f]) : f))
                .join(" · ")}
            </div>
          )}
          {(titleChanged || creditsChanged) && (
            <details className="group/changes text-meta">
              <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 font-medium text-primary hover:underline [&::-webkit-details-marker]:hidden">
                <Iconify
                  iconify="lucide:chevron-right"
                  size={14}
                  className="group-open/changes:rotate-90"
                />
                {text(locale, "Compare changes", "对比改动")}
              </summary>
              <dl className="grid gap-2 rounded-md bg-secondary/60 p-3 wrap-anywhere">
                {titleChanged && (
                  <div>
                    <dt className="mb-1 text-muted-foreground">
                      {text(locale, "Previous title", "原课程名称")}
                    </dt>
                    <dd>{item.beforeTitle}</dd>
                  </div>
                )}
                {creditsChanged && (
                  <div className="flex flex-wrap gap-x-2">
                    <dt className="text-muted-foreground">
                      {text(locale, "Credits", "学分")}
                    </dt>
                    <dd className="tabular-nums">
                      {credits(item.beforeCredits)} →{" "}
                      {credits(item.afterCredits)}
                    </dd>
                  </div>
                )}
              </dl>
            </details>
          )}
          {!item.current && (
            <p className="text-meta text-muted-foreground">
              {text(
                locale,
                "Not in the current catalog · historical copy retained",
                "当前目录未收录 · 历史副本仍保留",
              )}
            </p>
          )}
        </div>
        {item.current && (
          <Link
            className="inline-flex min-h-9 w-fit items-center gap-1 text-meta font-semibold text-primary hover:underline"
            aria-label={text(
              locale,
              `Open course · ${code}`,
              `查看课程 · ${code}`,
            )}
            href={{
              pathname: "/",
              query: {
                q: code,
                term: item.term,
                campus: item.campus,
                course: `${item.term}-${item.subject}-${item.catalog}-${item.campus}`,
              },
            }}
          >
            {text(locale, "Open course", "查看课程")}
            <Iconify
              iconify="lucide:arrow-up-right"
              size={14}
              aria-hidden="true"
            />
          </Link>
        )}
      </div>
    </article>
  );
}
const selectStyle =
  "min-h-11 rounded-none border-0 bg-transparent px-1 font-semibold text-foreground hover:bg-card data-[state=open]:text-primary";
const settingStyle =
  "flex min-w-0 flex-wrap items-center justify-between gap-x-3 text-control text-muted-foreground";

function UpdateSearch({
  query,
  data,
  locale,
}: {
  query: string;
  data: ChangesResponse | null;
  locale: Locale;
}) {
  const router = useRouter();
  const params = new URLSearchParams(query);
  const [term, setTerm] = useState(params.get("term"));
  const [campus, setCampus] = useState(params.get("campus") || "ALL");
  const [days, setDays] = useState(params.get("days") || "30");
  const termCode = term ?? data?.term;
  const termName = data?.terms.find((value) => value.code === termCode)?.label;

  return (
    <form
      className="min-w-0"
      onSubmit={(event) => {
        event.preventDefault();
        const next = new URLSearchParams();
        for (const [name, value] of new FormData(event.currentTarget))
          if (typeof value === "string" && value) next.set(name, value);
        router.push(`/updates?${next}`);
      }}
    >
      <div className="flex min-h-12 items-center gap-2 rounded-lg border border-border bg-card pr-1 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
        <label className="flex min-h-12 min-w-0 flex-1 cursor-text items-center gap-2 self-stretch pl-3">
          <Iconify
            iconify="lucide:search"
            size={18}
            aria-hidden="true"
            className="shrink-0 text-muted-foreground"
          />
          <SearchField
            name="q"
            className="min-h-10 min-w-0 flex-1 bg-transparent text-base outline-none"
            aria-label={text(locale, "Course", "课程")}
            defaultValue={params.get("q") || ""}
            maxLength={80}
            placeholder={text(locale, "Code or title", "课程代码或标题")}
          />
        </label>
        <input type="hidden" name="kind" value={params.get("kind") || "all"} />
        <Button type="submit">{text(locale, "Apply", "筛选")}</Button>
      </div>
      <details className="group/range mt-1" data-update-range>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-meta leading-5 hover:text-primary [&::-webkit-details-marker]:hidden">
          <Iconify
            iconify="lucide:sliders-horizontal"
            size={15}
            aria-hidden="true"
            className="shrink-0 text-primary"
          />
          <span className="min-w-0 flex-1">
            {termName ? localizedTerm(termName, locale) : termCode || "…"}
            {" · "}
            {localizedCampus(campus, locale)}
            {" · "}
            {text(locale, `${days} days`, `最近 ${days} 天`)}
          </span>
          <Iconify
            iconify="lucide:chevron-down"
            size={16}
            aria-hidden="true"
            className="shrink-0 group-open/range:rotate-180"
          />
        </summary>
        <div className="mb-3 divide-y divide-border border-y border-border">
          <label className={settingStyle}>
            {text(locale, "Term", "学期")}
            <ChoiceSelect
              className={selectStyle}
              name="term"
              value={termCode ?? ""}
              disabled={!data}
              onValueChange={setTerm}
            >
              {data?.terms.map((t) => (
                <option key={t.code} value={t.code}>
                  {localizedTerm(t.label, locale)}
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <label className={settingStyle}>
            {text(locale, "Campus", "校区")}
            <CampusSelect
              className={selectStyle}
              locale={locale}
              includeAll
              name="campus"
              value={campus}
              onValueChange={setCampus}
            />
          </label>
          <label className={settingStyle}>
            {text(locale, "Period", "范围")}
            <ChoiceSelect
              className={selectStyle}
              name="days"
              value={days}
              onValueChange={setDays}
            >
              {[7, 30, 90].map((d) => (
                <option key={d} value={d}>
                  {text(locale, `Last ${d} days`, `最近 ${d} 天`)}
                </option>
              ))}
            </ChoiceSelect>
          </label>
        </div>
      </details>
    </form>
  );
}
export function CatalogUpdates({ query }: { query: string }) {
  const { locale } = usePreferences(),
    router = useRouter();
  const [attempt, setAttempt] = useState(0),
    [state, setState] = useState<{
      key: string;
      data: ChangesResponse | null;
      error: boolean;
    } | null>(null);
  const api = `/api/catalog/changes?${query}`,
    key = `${api}:${attempt}`,
    params = new URLSearchParams(query);
  const data = state?.key === key ? state.data : null,
    error = state?.key === key && state.error,
    loading = state?.key !== key;
  useEffect(() => {
    const controller = new AbortController();
    void fetch(api, {
      cache: "no-store",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error("Unavailable");
        return (await r.json()) as ChangesResponse;
      })
      .then((data) => {
        if (!controller.signal.aborted) setState({ key, data, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setState({ key, data: null, error: true });
      });
    return () => controller.abort();
  }, [api, key]);
  function change(name: string, value: string) {
    const next = new URLSearchParams(query);
    next.delete("cursor");
    next.set(name, value);
    router.push(`/updates?${next}`);
  }
  const kind = params.get("kind") || "all";
  return (
    <>
      <AppHeader active="updates" />
      <AppShell className="saved-shell explorer-shell @container/updates">
        <PageHeader
          title={text(locale, "Course updates", "课程更新")}
          className="mb-3 gap-y-1 sm:mb-4"
          actions={
            <a
              className="inline-flex min-h-9 items-center gap-1 text-meta text-muted-foreground hover:text-primary hover:underline"
              href="https://registrar.osu.edu/staff-resources/class-catalog-and-space/circulating-forms-archive/"
              target="_blank"
              rel="noreferrer"
            >
              {text(locale, "Official course approvals", "官方课程审批档案")}
              <Iconify iconify="lucide:arrow-up-right" size={14} />
            </a>
          }
        />
        <div className="grid min-w-0 items-start gap-x-6 gap-y-2 @min-[58rem]/updates:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="min-w-0 @min-[58rem]/updates:rounded-xl @min-[58rem]/updates:border @min-[58rem]/updates:border-border @min-[58rem]/updates:bg-card @min-[58rem]/updates:p-3">
            <UpdateSearch
              key={query}
              query={query}
              data={data}
              locale={locale}
            />
            <ToggleGroup
              type="single"
              spacing={1}
              value={kind === "all" ? "" : kind}
              onValueChange={(next) => change("kind", next || "all")}
              aria-label={text(locale, "Change type", "变更类型")}
              className="my-1 grid w-full grid-cols-2 gap-1.5 @min-[35rem]/updates:grid-cols-4 @min-[58rem]/updates:grid-cols-1"
            >
              {CHANGE_KINDS.map((k) => (
                <ToggleGroupItem
                  key={k}
                  value={k}
                  data-kind={k}
                  className="min-h-11 justify-between gap-1 border border-border bg-card px-2 text-left text-meta hover:border-primary/60 hover:bg-card data-[state=on]:border-primary data-[state=on]:bg-primary/5 data-[state=on]:font-semibold data-[state=on]:text-primary data-[state=on]:inset-ring-1 data-[state=on]:inset-ring-primary max-sm:min-h-11 @min-[58rem]/updates:px-3 @min-[58rem]/updates:text-control"
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <Iconify
                      iconify={changeIcons[k]}
                      size={16}
                      aria-hidden="true"
                      className="@max-[22rem]/updates:hidden"
                    />
                    {text(locale, labels[k][0], labels[k][1])}
                  </span>
                  <strong className="text-control font-semibold tabular-nums">
                    {data?.counts[k] ?? "—"}
                  </strong>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <div className="mt-2 flex flex-wrap items-start justify-between gap-2 text-meta text-muted-foreground">
              <details className="min-w-0 flex-1 [&_p]:my-2">
                <summary className="w-fit cursor-pointer py-2 hover:text-foreground">
                  {text(locale, "About these records", "记录口径")}
                </summary>
                <p>
                  {text(
                    locale,
                    "Detected by complete syncs · browser timezone",
                    "完整同步检测 · 浏览器时区",
                  )}
                </p>
                <p>
                  {text(
                    locale,
                    "New means added to this term and campus since the previous complete check; it does not establish when OSU first created the course. Times are our detection times. A term’s first snapshot establishes a baseline.",
                    "新增指上次完整检查后出现在该学期、该校区的开课记录，不代表学校首次设立该课。时间为本站检测时间；每个学期首次同步只建立基线。",
                  )}
                </p>
                <p>
                  {text(
                    locale,
                    "Live seats are separate. Official proposals and approvals are in the registrar archive linked above.",
                    "实时空位单独查询；正式提案与审批记录请查看上方官方档案。",
                  )}
                </p>
                {data?.baselineSince ? (
                  <p>
                    {text(locale, "Records since", "开始记录于")}{" "}
                    {timestamp(data.baselineSince, locale)}
                  </p>
                ) : null}
              </details>
              {kind !== "all" && (
                <Button
                  variant="link"
                  size="sm"
                  onClick={() => change("kind", "all")}
                >
                  {text(locale, "All changes", "全部变化")}
                </Button>
              )}
            </div>
          </div>
          <div className="min-w-0" aria-busy={loading}>
            <div className="flex items-center justify-between gap-x-2 border-b border-border pb-1 text-meta text-muted-foreground">
              <span>
                {data?.latestCheck && (
                  <>
                    {text(locale, "Last compared", "最近核对")}{" "}
                    <time dateTime={data.latestCheck}>
                      {timestamp(data.latestCheck, locale)}
                    </time>
                  </>
                )}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setAttempt((n) => n + 1)}
                disabled={loading}
              >
                <Iconify iconify="lucide:refresh-cw" size={14} />
                <span className="@max-[23rem]/updates:sr-only">
                  {text(locale, "Reload", "刷新")}
                </span>
              </Button>
            </div>
            {data?.archived ? (
              <p className="rounded-[7px] p-[10px_13px] text-meta [color:#7c5712] [background:#fff9eb] [border:1px_solid_#e7d4a5]">
                {text(
                  locale,
                  "OSU no longer lists this term; retained history is shown.",
                  "官方已不再列出此学期，当前展示留存记录。",
                )}
              </p>
            ) : null}
            {data?.pendingBatches ? (
              <p className="rounded-[7px] p-[10px_13px] text-meta [color:#7c5712] [background:#fff9eb] [border:1px_solid_#e7d4a5]">
                {text(
                  locale,
                  "Some historical comparisons are still being indexed.",
                  "部分历史变化记录正在整理中。",
                )}
              </p>
            ) : null}
            {loading ? (
              <p
                className="grid [justify-items:center] gap-2 p-[40px_12px] text-control text-muted-foreground [&_a]:text-accent-foreground [&_a]:underline"
                role="status"
              >
                <Iconify
                  iconify="lucide:loader-circle"
                  className="[animation:spin_1s_linear_infinite] [@media_(prefers-reduced-motion:_reduce)]:[animation:none]!"
                  size={18}
                />
                {text(locale, "Loading updates…", "正在读取更新…")}
              </p>
            ) : error ? (
              <div
                className="grid [justify-items:center] gap-2 p-[40px_12px] text-control text-muted-foreground [&_a]:text-accent-foreground [&_a]:underline"
                role="alert"
              >
                <p>
                  {text(
                    locale,
                    "Course updates are unavailable. Try again.",
                    "课程更新暂不可用，请重试。",
                  )}
                </p>
                <Link href="/updates">
                  {text(locale, "Reset filters", "重置筛选")}
                </Link>
              </div>
            ) : data && !data.items.length ? (
              <EmptyResult layout="stack">
                {data.pendingBatches && !data.comparisonSince
                  ? text(
                      locale,
                      "Change history is being indexed.",
                      "正在整理变化记录。",
                    )
                  : !data.comparisonSince
                    ? text(
                        locale,
                        "Baseline recorded; waiting for the next complete check.",
                        "已建立基线，等待下一次完整同步。",
                      )
                    : text(
                        locale,
                        "No changes match these filters.",
                        "所选范围内暂无匹配变化。",
                      )}
              </EmptyResult>
            ) : (
              <div className="min-w-0">
                {data?.items.map((item) => (
                  <ChangeRow key={item.id} item={item} locale={locale} />
                ))}
              </div>
            )}
            {data ? (
              <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-meta text-foreground [&_a]:rounded-md [&_a]:border [&_a]:border-border [&_a]:bg-card [&_a]:px-3 [&_a]:py-2 [&_a]:hover:border-primary [&_a]:hover:text-primary">
                {params.has("cursor") ? (
                  <Link
                    href={`/updates?${new URLSearchParams([...params].filter(([k]) => k !== "cursor"))}`}
                  >
                    {text(locale, "Back to latest", "返回最新")}
                  </Link>
                ) : (
                  <span />
                )}
                {data.nextCursor ? (
                  <Link
                    href={`/updates?${new URLSearchParams({ ...Object.fromEntries(params), cursor: data.nextCursor })}`}
                  >
                    {text(locale, "Earlier updates", "较早更新")} →
                  </Link>
                ) : null}
              </footer>
            ) : null}
          </div>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}
