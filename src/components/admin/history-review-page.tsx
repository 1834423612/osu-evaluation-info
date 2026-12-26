"use client";

import { useEffect, useState } from "react";
import { AdminHeading } from "./admin-tools";
import { AppShell } from "@/components/layout/app-shell";
import { AppHeader } from "@/components/layout/app-header";
import { AppFooter } from "@/components/layout/app-footer";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceSelect } from "@/components/ui/choice-select";
import { SearchField } from "@/components/ui/search-field";
import { Iconify } from "@/components/ui/icons";
import { termKey } from "@/components/catalog/history-sources";
import { usePreferences } from "@/hooks/use-preferences";
import { useAdminAccess, refreshAdminAccess } from "@/hooks/use-admin-access";
import { cn } from "@/lib/utils";
import {
  HistoryReviewCase,
  HistoryDecision,
  reviewCategory,
  type RecordItem,
} from "./history-review-case";

type Params = { campus: string; q: string; filter: string };
type Queue = { ready: boolean; items: RecordItem[] };
type Props = { initial: Params };
const campuses = ["COL", "LMA", "MNS", "MRN", "NWK", "WST"];
const filters = [
  "pending",
  "done",
  "all",
  "format",
  "verified",
  "complex",
] as const;
const pageSize = 50;
const matches = {
  all: () => true,
  pending: (r: RecordItem) =>
    r.state === "pending" || r.state === "investigate",
  format: (r: RecordItem) => reviewCategory(r) === "format",
  verified: (r: RecordItem) => reviewCategory(r) === "verified",
  complex: (r: RecordItem) => reviewCategory(r) === "complex",
  done: (r: RecordItem) => r.state === "release" || r.state === "hold",
};
function search(value: string) {
  return value.toUpperCase().replace(/\s+/g, "");
}
function contains(item: RecordItem, q: string) {
  return (
    !q ||
    [
      item.code,
      item.number,
      item.term,
      item.campus,
      termKey(item.term),
      termKey(item.term).replace("20", ""),
      ...item.claims.map((c) => c.subject + c.catalog),
    ].some((s) => search(s).includes(search(q)))
  );
}

export function HistoryReviewPage({ initial }: Props) {
  const access = useAdminAccess();
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  return (
    <>
      <AppHeader active="rmp" />
      <AppShell
        className="saved-shell explorer-shell rr-block"
        data-telemetry-private
      >
        {access.admin ? (
          <ReviewQueue key={access.accountId} initial={initial} t={t} />
        ) : (
          <AdminHeading
            section="bindings"
            title={
              access.loading
                ? t("Checking access…", "正在检查权限…")
                : t("Administrator access required", "需要管理员权限")
            }
          />
        )}
      </AppShell>
      <AppFooter />
    </>
  );
}

function ReviewQueue({
  initial,
  t,
}: Props & { t: (en: string, zh: string) => string }) {
  const [params, setParams] = useState(() => ({
    q: initial.q,
    campus: campuses.includes(initial.campus) ? initial.campus : "",
    filter:
      filters.find((f) => f === initial.filter) ??
      (initial.q ? "all" : "pending"),
  }));
  const [page, setPage] = useState(0);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<RecordItem[]>([]);
  const [error, setError] = useState<"stale" | "load" | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [saved, setSaved] = useState(0);
  const { q, campus, filter } = params;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/admin/history", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 403 || response.status === 401)
          refreshAdminAccess();
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!controller.signal.aborted) {
          setQueue(data);
          setError(null);
        }
      } catch {
        if (!controller.signal.aborted) {
          setQueue(null);
          setError("load");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [refresh]);
  function reload(count = 0) {
    setSaved(count);
    setSelected([]);
    setPage(0);
    setLoading(true);
    setRefresh((n) => n + 1);
  }
  function change(next: Partial<typeof params>) {
    const value = { ...params, ...next };
    setParams(value);
    setSelected([]);
    setPage(0);
    setSaved(0);
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(value)) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    window.history.replaceState(null, "", url);
  }
  const scoped =
    queue?.items.filter(
      (r) =>
        (!campus ||
          campus === r.campus ||
          r.claims.some((c) => c.campus === campus)) &&
        contains(r, q),
    ) ?? [];
  const results = scoped.filter(matches[filter]);
  const rows = results.slice(page * pageSize, (page + 1) * pageSize);
  const disabled = !queue?.ready || loading || !!error;
  const labels = {
    pending: t("To review", "待处理"),
    format: t("Trailing zeros", "仅差尾零"),
    verified: t("Verified changes", "已查证变更"),
    complex: t("Other", "其他冲突"),
    done: t("Reviewed", "已处理"),
    all: t("All", "全部"),
  };
  const icons = {
    pending: "lucide:inbox",
    format: "lucide:git-compare-arrows",
    verified: "lucide:badge-check",
    complex: "lucide:layers",
    done: "lucide:circle-check",
    all: "lucide:list",
  };
  const hint = t("Course, term or class", "搜索课程、学期或班号");
  return (
    <>
      <AdminHeading
        section="bindings"
        title={t("Course history review", "历年记录复核")}
        description={t(
          "Compare historical files with evaluations. Verified changes show the official decision, supporting university record and course code to restore.",
          "逐班对照历史文件与评教记录。已查证的课号或学科变更附有变更依据和校方佐证，恢复时使用变更后的课号。",
        )}
        actions={
          <Button
            variant="outline"
            data-testid="review-refresh"
            disabled={loading}
            onClick={() => reload()}
          >
            <Iconify
              iconify="lucide:refresh-cw"
              className={loading ? "motion-safe:animate-spin" : ""}
            />
            {t("Refresh", "刷新")}
          </Button>
        }
      />
      <div aria-live="polite" className="space-y-2 text-control">
        {queue && !queue.ready && (
          <p
            data-testid="review-readonly"
            className="mb-3 rounded-lg bg-[#fff1d7] px-4 py-3"
          >
            {t(
              "Read only · The review log has not been installed. You can still compare sources.",
              "只读 · 尚未安装复核记录表，仍可检索和对照来源。",
            )}
          </p>
        )}
        {error && (
          <p
            role="alert"
            data-testid="review-error"
            className="mb-3 rounded-lg bg-[#fff1d7] px-4 py-3"
          >
            {error === "stale"
              ? t(
                  "The evidence or review changed. Nothing was saved. Refresh before continuing.",
                  "证据或处理状态已变化，本次未保存。请刷新后重新对照。",
                )
              : t(
                  "Could not load the review queue. Refresh to try again.",
                  "未能读取复核列表，请刷新重试。",
                )}
          </p>
        )}
        {saved > 0 && (
          <p className="mb-3 text-[#216454]">
            {t("Review saved", "已保存复核结果")} · {saved}
          </p>
        )}
        {loading && (
          <p className="mb-3 text-muted-foreground">
            {t("Comparing published sources…", "正在比对已发布的来源…")}
          </p>
        )}
      </div>
      {queue && (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,31rem)_10rem_auto]">
            <div className="relative">
              <Iconify
                iconify="lucide:search"
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
              />
              <SearchField
                appearance="field"
                data-testid="review-search"
                className="pl-10 max-sm:pl-9"
                aria-label={hint}
                placeholder={t("Search classes", "搜索班次")}
                maxLength={80}
                value={q}
                onValueChange={(value) => change({ q: value })}
              />
            </div>
            <ChoiceSelect
              className="h-full min-w-24 bg-card"
              aria-label={t("Campus", "校区")}
              value={campus}
              onValueChange={(value) => change({ campus: value })}
            >
              <option value="">{t("All campuses", "所有校区")}</option>
              {campuses.map((code) => (
                <option value={code} key={code}>
                  {code}
                </option>
              ))}
            </ChoiceSelect>
            {(campus || q) && (
              <Button
                variant="ghost"
                className="col-span-full w-fit sm:col-span-1"
                onClick={() => change({ campus: "", q: "" })}
              >
                {t("Clear search", "清空筛选")}
              </Button>
            )}
          </div>
          <div
            className="my-4 grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6"
            role="group"
            aria-label={t("Filter by status or difference", "按状态或差异筛选")}
          >
            {filters.map((f) => (
              <Button
                key={f}
                variant="outline"
                aria-pressed={filter === f}
                onClick={() => change({ filter: f })}
                data-testid={"review-filter-" + f}
                className={cn(
                  "h-auto min-w-0 justify-between gap-1 rounded-lg px-2 py-2 whitespace-normal max-sm:h-auto max-sm:flex-col max-sm:text-meta sm:px-3 sm:py-3",
                  f === "verified"
                    ? "aria-pressed:border-blue-600 aria-pressed:bg-blue-50 aria-pressed:text-blue-900"
                    : "aria-pressed:border-[#257567] aria-pressed:bg-[#e2f2ef] aria-pressed:text-[#124c43]",
                )}
              >
                <span className="flex min-w-0 items-center gap-2 text-center [overflow-wrap:anywhere] sm:text-left">
                  <Iconify iconify={icons[f]} className="max-sm:hidden" />
                  {labels[f]}
                </span>
                <strong className="sm:text-title text-body font-semibold tabular-nums">
                  {scoped.filter(matches[f]).length}
                </strong>
              </Button>
            ))}
          </div>
          <section
            className="rounded-xl border border-border bg-card"
            aria-label={t("Disputed classes", "有分歧的班次")}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-border bg-muted/60 px-3 py-2 sm:px-5">
              <label className="flex cursor-pointer items-center gap-3 text-control">
                <Checkbox
                  data-testid="review-select-page"
                  disabled={disabled || !rows.length}
                  checked={
                    selected.length === 0
                      ? false
                      : selected.length === rows.length
                        ? true
                        : "indeterminate"
                  }
                  onCheckedChange={(on) =>
                    setSelected(on ? rows.map((r) => r.key) : [])
                  }
                />
                {t("This page", "本页全选")} · {rows.length}
              </label>
              <Button
                data-testid="review-bulk"
                size="sm"
                disabled={disabled || !selected.length}
                onClick={() =>
                  setDialog(rows.filter((r) => selected.includes(r.key)))
                }
              >
                <Iconify iconify="lucide:list-checks" />
                {t("Review selected", "批量处理")} · {selected.length}
              </Button>
            </div>
            <ul className="divide-y divide-border">
              {rows.map((item) => (
                <HistoryReviewCase
                  key={item.key}
                  item={item}
                  selected={selected.includes(item.key)}
                  disabled={disabled}
                  onSelect={(on) =>
                    setSelected((ids) =>
                      on
                        ? [...ids, item.key]
                        : ids.filter((id) => id !== item.key),
                    )
                  }
                  onOpen={() => setDialog([item])}
                  t={t}
                />
              ))}
            </ul>
            {!rows.length && (
              <div className="grid justify-items-center gap-2 p-8 text-center text-control text-muted-foreground">
                <Iconify iconify="lucide:list-todo" size={28} />
                {q || campus
                  ? t(
                      "No matching classes. Course-level identity issues are separate from class conflicts.",
                      "未找到匹配的班次。课程层级或身份差异不属于班号冲突。",
                    )
                  : t("No classes in this view.", "此分类暂无班次。")}
              </div>
            )}
          </section>
          {results.length > pageSize && (
            <div className="mt-4 flex items-center justify-center gap-4">
              <Button
                variant="outline"
                disabled={!page}
                onClick={() => {
                  setSelected([]);
                  setPage(page - 1);
                }}
              >
                {t("Previous", "上一页")}
              </Button>
              {page + 1} / {Math.ceil(results.length / pageSize)}
              <Button
                variant="outline"
                disabled={(page + 1) * pageSize >= results.length}
                onClick={() => {
                  setSelected([]);
                  setPage(page + 1);
                }}
              >
                {t("Next", "下一页")}
              </Button>
            </div>
          )}
        </>
      )}
      {!!dialog.length && (
        <HistoryDecision
          items={dialog}
          t={t}
          onClose={() => setDialog([])}
          onResult={(status) => {
            setDialog([]);
            if (status === 409) {
              setSelected([]);
              setError("stale");
              setSaved(0);
            } else if (status === 401 || status === 403) {
              setQueue(null);
              refreshAdminAccess();
              setError("load");
            } else reload(dialog.length);
          }}
        />
      )}
    </>
  );
}
