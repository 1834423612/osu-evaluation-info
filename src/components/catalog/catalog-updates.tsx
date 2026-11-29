"use client";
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
import {
  text,
  localizedCampus,
  localizedTerm,
  campusOptions,
  type Locale,
} from "@/lib/i18n";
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
function ChangeCard({ item, locale }: { item: CatalogChange; locale: Locale }) {
  const courseId = `${item.term}-${item.subject}-${item.catalog}-${item.campus}`;
  return (
    <article
      className="relative min-w-0 rounded-[10px] bg-card p-[16px_18px] [border:1px_solid_var(--line)] max-[480px]:p-3.5 [&_h2]:m-[10px_0] [&_h2]:text-section-title [&_h2]:leading-[1.5] [&_h2]:wrap-anywhere [&_h2]:text-foreground"
      data-course-update={item.kind}
      data-update-id={item.id}
    >
      <div className="filter-match-count flex flex-wrap items-center gap-2 text-meta text-muted-foreground">
        <span className="text-meta font-bold text-foreground">
          {item.subject} {item.catalog}
        </span>
        <span>{localizedCampus(item.campus, locale)}</span>
        {item.offering !== "1" ? (
          <span>
            {text(locale, "Offering", "开课编号")} {item.offering}
          </span>
        ) : null}
        <span
          className="inline-flex rounded-[5px] p-[3px_7px] text-meta [color:#386a5d] [background:#eef6f2] [&[data-kind='changed']]:[color:#8b6217] [&[data-kind='changed']]:[background:#fbf4df] [&[data-kind='removed']]:[color:#6d6269] [&[data-kind='removed']]:[background:#f1edef] [&[data-kind='restored']]:[color:#476d95] [&[data-kind='restored']]:[background:#eef3fa]"
          data-kind={item.kind}
        >
          {text(locale, labels[item.kind][0], labels[item.kind][1])}
        </span>
      </div>
      <h2>
        {item.title || text(locale, "Title not provided", "未提供课程名称")}
      </h2>
      <div className="course-credits preview-summary-label helper-text flex flex-wrap items-center gap-[9px_20px] text-meta text-muted-foreground [&_b]:ml-[5px] [&_b]:font-semibold [&_b]:text-secondary-foreground [&_time]:inline-flex [&_time]:items-center [&_time]:gap-[5px]">
        <span>
          {text(locale, "Sections", "班次")}{" "}
          <b>
            {item.beforeSections} → {item.afterSections}
          </b>
        </span>
        <time dateTime={item.observedAt}>
          <Iconify iconify="lucide:clock3" size={12} aria-hidden="true" />
          {timestamp(item.observedAt, locale)}
        </time>
      </div>
      {item.kind === "changed" ? (
        <div className="mt-3 flex flex-wrap gap-[5px] [&_span]:rounded-[4px] [&_span]:p-[3px_6px] [&_span]:text-meta [&_span]:text-muted-foreground [&_span]:[border:1px_solid_var(--line)]">
          {item.fields.map((f) => (
            <span key={f}>{fields[f] ? text(locale, ...fields[f]) : f}</span>
          ))}
        </div>
      ) : null}
      {(item.fields.includes("title") &&
        item.beforeTitle &&
        item.beforeTitle !== item.title) ||
      item.fields.includes("credits") ? (
        <details className="course-credits preview-summary-label helper-text mt-3 text-meta leading-[1.6] text-muted-foreground [&_p]:m-[6px_0] [&_p]:wrap-anywhere [&_summary]:cursor-pointer">
          <summary>{text(locale, "Previous values", "修改前")}</summary>
          {item.fields.includes("title") ? (
            <p>
              {text(locale, "Title", "标题")}: {item.beforeTitle}
            </p>
          ) : null}
          {item.fields.includes("credits") ? (
            <p>
              {text(locale, "Credits", "学分")}: {credits(item.beforeCredits)} →{" "}
              {credits(item.afterCredits)}
            </p>
          ) : null}
        </details>
      ) : null}
      {item.current ? (
        <Link
          className="mt-3 inline-flex min-h-6 items-center gap-1 text-meta text-accent-foreground"
          href={{
            pathname: "/",
            query: {
              q: `${item.subject} ${item.catalog}`,
              term: item.term,
              campus: item.campus,
              course: courseId,
            },
          }}
        >
          {text(locale, "Open course", "查看课程")}
          <Iconify
            iconify="lucide:arrow-up-right"
            size={13}
            aria-hidden="true"
          />
        </Link>
      ) : (
        <span className="course-credits preview-summary-label helper-text mt-[13px] block text-meta text-muted-foreground">
          {text(
            locale,
            "Not in the current catalog · historical copy retained",
            "当前目录未收录 · 历史副本仍保留",
          )}
        </span>
      )}
    </article>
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
  const days = params.get("days") || "30",
    kind = params.get("kind") || "all";
  return (
    <>
      <AppHeader active="updates" />
      <main
        id="main-content"
        tabIndex={-1}
        className="saved-shell explorer-shell page-shell mx-auto w-full max-w-[1480px] flex-1 px-8 pt-9 pb-16 max-sm:px-4 max-sm:pt-6"
      >
        <header className="flex items-center justify-between gap-6 pb-6.5 max-[480px]:flex-col max-[480px]:items-start max-[480px]:gap-3.5 [&_h1]:m-[10px_0] [&_h1]:text-page-title [&_h1]:leading-[1.2] max-[480px]:[&_h1]:text-page-title [&_p]:m-0 [&_p]:text-control [&_p]:leading-[1.6] [&_p]:text-muted-foreground">
          <div>
            <h1>{text(locale, "Course updates", "课程更新")}</h1>
            <p>
              {text(
                locale,
                "New offerings and changes to courses and sections.",
                "新增开课、课程资料与班次调整。",
              )}
            </p>
          </div>
          <a
            className="flex shrink-0 items-center gap-[5px] text-meta [color:#386a5d]"
            href="https://registrar.osu.edu/staff-resources/class-catalog-and-space/circulating-forms-archive/"
            target="_blank"
            rel="noreferrer"
          >
            {text(locale, "Official course approvals", "官方课程审批档案")}
            <Iconify iconify="lucide:arrow-up-right" size={14} />
          </a>
        </header>
        <form
          className="grid grid-cols-[1.2fr_1fr_1fr_1.4fr_auto] gap-3 rounded-[12px] bg-card p-4.5 [border:1px_solid_var(--line)] max-[760px]:grid-cols-[repeat(2,_minmax(0,_1fr))] max-[480px]:gap-3 max-[480px]:p-3.5 [&_[data-choice-select]]:h-9 [&_[data-choice-select]]:w-full [&_[data-choice-select]]:min-w-0 [&_[data-choice-select]]:rounded-[6px] [&_[data-choice-select]]:bg-card [&_[data-choice-select]]:p-[7px_10px] [&_[data-choice-select]]:text-meta [&_[data-choice-select]]:[border:1px_solid_var(--line)] [&_input:not([type='hidden'])]:h-9 [&_input:not([type='hidden'])]:w-full [&_input:not([type='hidden'])]:min-w-0 [&_input:not([type='hidden'])]:rounded-[6px] [&_input:not([type='hidden'])]:bg-card [&_input:not([type='hidden'])]:p-[7px_10px] [&_input:not([type='hidden'])]:text-meta [&_input:not([type='hidden'])]:[border:1px_solid_var(--line)] [&_label]:grid [&_label]:min-w-0 [&_label]:gap-[7px] [&_label]:text-meta [&_label]:text-secondary-foreground [&_label]:content-[start]"
          key={query}
          onSubmit={(event) => {
            event.preventDefault();
            const next = new URLSearchParams();
            for (const [k, v] of new FormData(event.currentTarget))
              if (typeof v === "string" && v) next.set(k, v);
            router.push(`/updates?${next}`);
          }}
        >
          <label>
            {text(locale, "Term", "学期")}
            <ChoiceSelect
              name="term"
              defaultValue={params.get("term") ?? data?.term}
              disabled={!data}
            >
              {data?.terms.map((t) => (
                <option key={t.code} value={t.code}>
                  {localizedTerm(t.label, locale)}
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <label>
            {text(locale, "Campus", "校区")}
            <ChoiceSelect
              name="campus"
              defaultValue={params.get("campus") || "ALL"}
            >
              <option value="ALL">
                {text(locale, "All campuses", "所有校区")}
              </option>
              {campusOptions.map((c) => (
                <option key={c.value} value={c.value.toUpperCase()}>
                  {c[locale]}
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <label>
            {text(locale, "Period", "范围")}
            <ChoiceSelect name="days" defaultValue={days}>
              {[7, 30, 90].map((d) => (
                <option key={d} value={d}>
                  {text(locale, `Last ${d} days`, `最近 ${d} 天`)}
                </option>
              ))}
            </ChoiceSelect>
          </label>
          <label className="max-[760px]:col-[auto]">
            {text(locale, "Course", "课程")}
            <SearchField
              name="q"
              defaultValue={params.get("q") || ""}
              maxLength={80}
              placeholder={text(locale, "Code or title", "课程代码或标题")}
            />
          </label>
          <input type="hidden" name="kind" value={kind} />
          <button
            className="min-h-9 self-end rounded-[6px] bg-primary p-[7px_16px] text-meta font-semibold text-white max-[760px]:col-[1_/_-1]"
            type="submit"
          >
            {text(locale, "Apply", "筛选")}
          </button>
        </form>
        <div className="m-[20px_0] grid grid-cols-[repeat(4,_minmax(0,_1fr))] gap-3 max-[760px]:grid-cols-[repeat(2,_minmax(0,_1fr))] [&_button]:flex [&_button]:items-center [&_button]:justify-between [&_button]:gap-2 [&_button]:rounded-[9px] [&_button]:bg-card [&_button]:p-[13px] [&_button]:text-left [&_button]:text-meta [&_button]:text-muted-foreground [&_button]:[border:1px_solid_var(--line)] [&_button[aria-pressed='true']]:[border-color:#9ebdb0] [&_button[aria-pressed='true']]:[color:#295c4c] [&_button[aria-pressed='true']]:[background:#eff6f2] [&_strong]:text-section-title [&_strong]:leading-[1] [&_strong]:text-foreground [&_strong]:tabular-nums">
          {CHANGE_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              data-kind={k}
              onClick={() => change("kind", kind === k ? "all" : k)}
            >
              <span>{text(locale, labels[k][0], labels[k][1])}</span>
              <strong>{data?.counts[k] ?? "—"}</strong>
            </button>
          ))}
        </div>
        <div className="filter-match-count flex flex-wrap items-center justify-between gap-4 text-meta text-muted-foreground max-[480px]:items-start [&_button]:flex [&_button]:min-h-7.5 [&_button]:items-center [&_button]:gap-[5px] [&_button]:text-meta [&_button]:[color:#386a5d]">
          <span>
            {text(
              locale,
              "Detected by complete syncs · browser timezone",
              "完整同步检测 · 浏览器时区",
            )}
          </span>
          {kind !== "all" ? (
            <button onClick={() => change("kind", "all")}>
              {text(locale, "All changes", "全部变化")}
            </button>
          ) : null}
          <button onClick={() => setAttempt((n) => n + 1)} disabled={loading}>
            <Iconify iconify="lucide:refresh-cw" size={13} />
            {text(locale, "Reload", "刷新")}
          </button>
        </div>
        <details className="course-credits preview-summary-label helper-text m-[6px_0_20px] text-meta leading-[1.65] text-muted-foreground [&_p]:m-[8px_0] [&_p]:max-w-185 [&_summary]:w-[fit-content] [&_summary]:cursor-pointer">
          <summary>{text(locale, "About these records", "记录口径")}</summary>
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
          <div className="grid grid-cols-[repeat(2,_minmax(0,_1fr))] gap-3 max-[760px]:grid-cols-[1fr]">
            {data?.items.map((item) => (
              <ChangeCard key={item.id} item={item} locale={locale} />
            ))}
          </div>
        )}
        {data ? (
          <footer className="mt-6 flex items-center justify-between gap-4 text-meta text-accent-foreground [&_a]:rounded-[6px] [&_a]:bg-card [&_a]:p-[7px_10px] [&_a]:[border:1px_solid_var(--line)]">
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
        {data?.latestCheck ? (
          <p className="course-credits preview-summary-label helper-text mt-5 text-meta text-muted-foreground">
            {text(locale, "Last compared", "最近核对")}{" "}
            {timestamp(data.latestCheck, locale)}
          </p>
        ) : null}
      </main>
      <AppFooter />
    </>
  );
}
