"use client";

import type { Study } from "@/lib/lists/model";
import { ComparisonTray, type Pair } from "./pathway-tray";
import { startTransition, useOptimistic, useState } from "react";
import { EntryControls, ContextNotice } from "./pathway-context";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { AppShell } from "@/components/layout/app-shell";
import { AppFooter } from "@/components/layout/app-footer";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { usePreferences } from "@/hooks/use-preferences";
import { text } from "@/lib/i18n";
import {
  materialize,
  selectionKey,
  type Pathway,
} from "@/lib/lists/pathway-schedule";
import { useCourseOptions } from "./use-course-options";
import { useBundleCatalog } from "./use-bundle-catalog";
import {
  bindSelections,
  readSelections,
  summarizeSelection,
} from "@/lib/lists/course-selections";
import { projectPathway } from "@/lib/lists/pathway-comparison";
import { PathwayCover } from "./pathway-shelf";
import { PathwayActions } from "./pathway-actions";
import { Requirements, TransferChoices } from "./pathway-evidence";
import { PathwayOverview } from "./pathway-overview";
import { PathwaySwitcher } from "./pathway-switcher";
import { PathwayTerms } from "./pathway-terms";

export function PathwayReader({ data }: { data: Pathway }) {
  return (
    <>
      <AppHeader active="lists" />
      <AppShell
        className="rr-block max-w-none bg-background pt-4 sm:pt-6"
        data-telemetry-private
      >
        <PathwayBody data={data} />
      </AppShell>
      <AppFooter />
    </>
  );
}
export function PathwayBody({
  data: source,
  embedded = false,
  initialVariant,
  preview = false,
  authorStudy,
  onVariant,
}: {
  data: Pathway;
  embedded?: boolean;
  initialVariant?: string;
  preview?: boolean;
  authorStudy?: Study;
  onVariant?: (index: number) => void;
}) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const url = useSearchParams();
  const [state, setState] = useState(() =>
    embedded && initialVariant
      ? new URLSearchParams({ variant: initialVariant }).toString()
      : "",
  );
  const [draftPair, stage] = useState<Pair | null>(null);
  // History changes update the address before Next publishes the new search
  // params. Keep the next click in sync with the plan the reader just chose.
  const [query, show] = useOptimistic(embedded ? state : url.toString());
  const search = new URLSearchParams(query);
  const projected = projectPathway(
    source,
    search.get("campus"),
    search.get("entry"),
  );
  function apply(params: URLSearchParams) {
    if (embedded) setState(params.toString());
    else
      startTransition(() => {
        show(params.toString());
        window.history.replaceState(null, "", "?" + params);
      });
  }
  function context(key: string, value: string) {
    const params = new URLSearchParams(
      embedded ? state : window.location.search,
    );
    params.set(key, value);
    apply(params);
  }
  const subtitle = [
    projected.code === "PLAN" ? "" : projected.code,
    t(projected.track, projected.trackZh),
  ]
    .filter(Boolean)
    .join(" · ");
  const selected = projected.variants.find(
    (v) => v.id === (search.get("variant") ?? "standard"),
  );
  const variant = selected ?? projected.variants[0];
  const options = useCourseOptions(projected, variant);
  const swaps = search.getAll("swap");
  const custom = swaps.some((s) => {
    const [code, key] = s.split("|");
    const row = options.rows?.[code];
    return (
      row?.bundle &&
      key?.includes(" + ") &&
      !row.options.some((o) => selectionKey(o.codes) === key)
    );
  });
  const directory = useBundleCatalog(projected.release, custom);
  const data = options.rows
    ? bindSelections(projected, variant, options.rows, directory.catalog, swaps)
    : projected;
  const compare = data.variants.find(
    (v) => v.id === search.get("compare") && v !== variant,
  );
  const pair: Pair | null =
    draftPair ?? (compare ? [variant.id, compare.id] : null);
  const back = new URLSearchParams();
  for (const k of ["pathways", "major", "q", "theme", "host"]) {
    const value = search.get(k);
    if (value) back.set(k, value);
  }
  const choices = readSelections(data, variant.id, swaps);
  const missing = Object.keys(choices).length < swaps.length;
  const pending = missing && (options.loading || directory.loading);
  const failed = options.failed || directory.failed;
  const terms = materialize(data, variant.id, choices);
  const props = {
    data,
    locale,
    variant: Object.keys(choices).length
      ? summarizeSelection(
          variant,
          terms,
          projected.target.shifted || data.authorPlan,
        )
      : variant,
  };
  function change(
    id: string,
    other: string | undefined,
    next: Record<string, string>,
  ) {
    const params = new URLSearchParams(back);
    params.set("variant", id);
    const index = projected.variants.findIndex((v) => v.id === id);
    if (index >= 0) onVariant?.(index);
    if (other && other !== id) params.set("compare", other);
    for (const [code, c] of Object.entries(next)) {
      const legacy = Object.entries(data.options).some(
        ([key, opts]) => key.slice(2) === code && opts.includes(c),
      );
      params.append("swap", !embedded && legacy ? c : code + "|" + c);
    }
    const activeSearch = embedded
      ? search
      : new URLSearchParams(window.location.search);
    for (const k of ["campus", "entry"])
      if (activeSearch.get(k)) params.set(k, activeSearch.get(k)!);
    apply(params);
  }
  // The root already reserves 6rem via scroll-pt-24. Anchor margins
  // add only the remaining sticky controls and the breathing room.
  function jump(id: string) {
    requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      }),
    );
  }
  function updatePair(next: Pair) {
    stage(next);
    if (compare) change(variant.id, undefined, choices);
  }
  function chooseVersion(id: string) {
    if (!pair) {
      if (id !== variant.id) change(id, undefined, choices);
      return;
    }
    if (pair[0] === id) updatePair(["", pair[1]]);
    else if (pair[1] === id) updatePair([pair[0], ""]);
    else if (!pair[0]) updatePair([id, pair[1]]);
    else updatePair([pair[0], id]);
  }
  function start() {
    if (!pair?.[0] || !pair[1] || pair[0] === pair[1]) return;
    stage(null);
    change(pair[0], pair[1], pair[0] === variant.id ? choices : {});
    jump("overview");
  }
  function close() {
    stage(null);
    if (compare) change(variant.id, undefined, choices);
  }
  return (
    <div
      data-telemetry-private
      data-pathway-preview={preview || undefined}
      className={
        "mx-auto grid w-full max-w-[1168px] min-w-0 grid-cols-1 gap-5 sm:gap-6 " +
        (pair
          ? "[--comparison-height:6rem] sm:[--comparison-height:4.25rem]"
          : "[--comparison-height:0rem]")
      }
    >
      {pair && (
        <ComparisonTray
          locale={locale}
          variants={data.variants}
          pair={pair}
          active={!!compare}
          update={updatePair}
          compare={start}
          close={close}
        />
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-3 sm:gap-x-5">
        {!embedded && (
          <Link
            prefetch={false}
            className="inline-flex min-h-11 w-fit items-center gap-1.5 text-meta font-medium text-slate-600 hover:text-primary hover:underline sm:col-span-2"
            href={{
              pathname: "/lists",
              query: Object.fromEntries(back),
              hash: "pathways",
            }}
          >
            <Iconify iconify="lucide:arrow-left" size={16} />
            {t("All pathways", "全部专业课单")}
          </Link>
        )}
        <div className="col-span-2 row-start-2 flex min-w-0 items-center gap-3 sm:col-span-1 sm:gap-4">
          <div className="shrink-0 max-sm:[&_svg]:size-14">
            <PathwayCover code={data.code} size={78} />
          </div>
          <div className="min-w-0 flex-1">
            {embedded ? (
              <h2 className="text-section-title font-semibold wrap-anywhere">
                {t(data.title, data.titleZh)}
              </h2>
            ) : (
              <PageHeader
                title={t(data.title, data.titleZh)}
                className="mb-0! [&_h1]:text-balance"
              />
            )}
            {subtitle && (
              <p className="mt-0.5 text-meta wrap-anywhere text-muted-foreground">
                {subtitle}
              </p>
            )}
            <EntryControls data={data} locale={locale} onChange={context} />
          </div>
        </div>
        {!preview && (
          <PathwayActions
            {...props}
            terms={terms}
            comparing={!!compare}
            blocked={missing}
          />
        )}
        {!selected && (
          <p role="alert" className="col-span-2 mt-2 text-control text-warning">
            {t(
              "Unknown version. Showing the four-year plan.",
              "未找到该版本，当前展示四年基准课单。",
            )}
          </p>
        )}
      </div>
      <ContextNotice data={data} locale={locale} />
      <div
        id="overview"
        className="min-w-0 scroll-mt-[calc(var(--app-header-height)+var(--comparison-height)-5rem)] rounded-2xl border border-[#e3ddd5] bg-white px-3 pt-2 pb-3 shadow-[0_2px_7px_#3e302207] sm:px-6 sm:pt-4 sm:pb-5"
      >
        <PathwayOverview
          {...props}
          terms={terms}
          compare={compare}
          picking={!!pair}
          onToggle={() => {
            stage(["", ""]);
            jump("overview");
          }}
          onAdopt={() => {
            stage(null);
            if (compare) change(compare.id, undefined, {});
          }}
        >
          <PathwaySwitcher
            {...props}
            pair={pair}
            onChoose={(v) => chooseVersion(v.id)}
          />
        </PathwayOverview>
        {Object.keys(choices).length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 rounded-lg bg-emerald-50 px-3 text-meta text-emerald-900">
            <span>
              {Object.entries(choices)
                .map(([a, b]) => {
                  const pool = data.substitutions?.results[a];
                  const opt = pool?.options.find(
                    (o) => selectionKey(o.codes) === b,
                  );
                  const delta =
                    pool && opt ? opt.credits - pool.requiredCredits : 0;
                  return (
                    a +
                    " → " +
                    b +
                    (opt && opt.codes.length > 1
                      ? " · " +
                        opt.credits +
                        t(" cr", " 学分") +
                        (delta > 0 ? " (+" + delta + ")" : "") +
                        (opt.planningOnly
                          ? t(" · Planning only", " · 仅规划")
                          : opt.status === "planning"
                            ? t(" · Verify", " · 待核实")
                            : "")
                      : "")
                  );
                })
                .join(" · ")}
            </span>
            <Button
              className="ml-auto min-h-11 px-0 text-emerald-900"
              variant="link"
              onClick={() => change(variant.id, compare?.id, {})}
            >
              <Iconify iconify="lucide:rotate-ccw" />
              {t("Reset swaps", "还原换课")}
            </Button>
          </div>
        )}
      </div>
      {(failed || missing) && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-4 py-2 text-meta text-amber-950"
        >
          <Iconify iconify="lucide:info" size={16} />
          {pending
            ? t("Checking your replacements…", "正在核对已选替换课…")
            : failed
              ? t(
                  "More alternatives could not be loaded.",
                  "未能获取更多备选课。",
                )
              : t(
                  "A swap does not apply here. Review the current courses before saving.",
                  "部分换课不适用，请核对当前课单后再保存。",
                )}
          {failed && (
            <Button
              variant="link"
              onClick={directory.failed ? directory.retry : options.refresh}
            >
              {t("Retry", "重试")}
            </Button>
          )}
          {missing && !pending && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => change(variant.id, compare?.id, choices)}
            >
              {t("Keep displayed courses", "采用当前显示的课单")}
            </Button>
          )}
        </div>
      )}
      <Requirements {...props} choices={choices} />
      <TransferChoices
        {...props}
        key={variant.id}
        onlineOnly={back.get("host") === "online"}
      />
      <PathwayTerms
        annotations={
          authorStudy?.versions[projected.variants.indexOf(variant)]?.courses
        }
        {...props}
        terms={terms}
        choose={(original, code) => {
          const next = { ...choices };
          if (original === code) delete next[original];
          else next[original] = code;
          change(variant.id, compare?.id, next);
        }}
      />
      <p className="text-meta text-slate-600">
        {data.authorPlan
          ? t(
              "Author example. Confirm requirements with an advisor.",
              "作者编排示例，实际要求请与顾问核对。",
            )
          : t(
              "AI-designed example. OSU has not approved this plan. Check your BDP and ask your advisor before registering.",
              "AI 编排示例，未经 OSU 审定。选课前请核对个人 BDP 并咨询顾问。",
            )}
      </p>
    </div>
  );
}
