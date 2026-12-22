"use client";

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
import { materialize, type Pathway } from "@/lib/lists/pathway-schedule";
import { mapSwaps } from "@/lib/lists/pathway-comparison";
import { PathwayCover } from "./pathway-shelf";
import { PathwayActions } from "./pathway-actions";
import { Requirements, TransferChoices } from "./pathway-evidence";
import { PathwayOverview } from "./pathway-overview";
import { PathwaySwitcher } from "./pathway-switcher";
import { PathwayTerms } from "./pathway-terms";

export function PathwayReader({ data }: { data: Pathway }) {
  const { locale } = usePreferences();
  const t = (en: string, zh: string) => text(locale, en, zh);
  const search = useSearchParams();
  const selected = data.variants.find(
    (v) => v.id === (search.get("variant") ?? "standard"),
  );
  const variant = selected ?? data.variants[0];
  const compare = data.variants.find(
    (v) => v.id === search.get("compare") && v !== variant,
  );
  const back = new URLSearchParams();
  for (const k of ["pathways", "major", "q", "theme", "host"]) {
    const value = search.get(k);
    if (value) back.set(k, value);
  }
  const choices = mapSwaps(data, variant.id, search.getAll("swap"));
  const terms = materialize(data, variant.id, choices);
  const props = { data, locale, variant };
  function change(
    id: string,
    other: string | undefined,
    next: Record<string, string>,
  ) {
    const params = new URLSearchParams(back);
    params.set("variant", id);
    if (other && other !== id) params.set("compare", other);
    for (const c of Object.values(next)) params.append("swap", c);
    window.history.replaceState(null, "", "?" + params);
  }
  function toggle() {
    const candidate =
      variant.id === "standard"
        ? (data.variants.find((v) => v.id === "light") ?? data.variants[1])
        : data.variants[0];
    change(variant.id, compare ? undefined : candidate?.id, choices);
  }

  return (
    <>
      <AppHeader active="lists" />
      <AppShell
        className="rr-block max-w-none bg-[#f6f8fc] pt-0 sm:pt-0"
        data-telemetry-private
      >
        <div className="mx-auto grid max-w-[1168px] min-w-0 grid-cols-1 gap-5 sm:gap-6">
          <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-2 sm:gap-x-5 sm:gap-y-0">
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
            <div className="col-span-2 row-start-2 flex min-w-0 items-center gap-3 sm:col-span-1 sm:gap-4">
              <div className="shrink-0">
                <PathwayCover code={data.code} size={54} />
              </div>
              <div className="min-w-0">
                <PageHeader
                  title={t(data.title, data.titleZh)}
                  className="mb-0! [&_h1]:text-balance"
                />
                <p className="mt-1 text-meta text-slate-600">
                  {data.code} · Columbus ·{" "}
                  {t("Autumn 2026 entry", "2026 秋入学")}
                </p>
                <p className="mt-0.5 text-meta text-slate-600">
                  {t(data.track, data.trackZh)}
                </p>
              </div>
            </div>
            <PathwayActions {...props} terms={terms} comparing={!!compare} />
            {!selected && (
              <p
                role="alert"
                className="col-span-2 mt-2 text-control text-warning"
              >
                {t(
                  "Unknown version. Showing the four-year plan.",
                  "未找到该版本，当前展示四年基准课单。",
                )}
              </p>
            )}
          </div>
          <div
            id="overview"
            className="min-w-0 scroll-mt-[calc(var(--app-header-height)+1rem)] rounded-2xl border border-[#e2e6ee] bg-white px-3 pt-2 pb-3 shadow-[0_3px_12px_#19346106] sm:px-6 sm:pt-4 sm:pb-5"
          >
            <PathwayOverview
              {...props}
              terms={terms}
              compare={compare}
              onToggle={toggle}
              onAdopt={() => {
                if (compare) change(compare.id, undefined, {});
              }}
            >
              <PathwaySwitcher
                {...props}
                compare={compare}
                onChoose={(v) => {
                  if (compare) change(variant.id, v.id, choices);
                  else if (v.id !== variant.id)
                    change(
                      v.id,
                      undefined,
                      mapSwaps(data, v.id, Object.values(choices)),
                    );
                }}
              />
            </PathwayOverview>
            {Object.keys(choices).length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 rounded-lg bg-emerald-50 px-3 text-meta text-emerald-900">
                <span>
                  {Object.entries(choices)
                    .map(([a, b]) => a + " → " + b)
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
          <Requirements {...props} choices={choices} />
          <TransferChoices
            {...props}
            key={variant.id}
            onlineOnly={back.get("host") === "online"}
          />
          <PathwayTerms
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
            {t(
              "AI-designed example. OSU has not approved this plan. Check your BDP and ask your advisor before registering.",
              "AI 编排示例，未经 OSU 审定。选课前请核对个人 BDP 并咨询顾问。",
            )}
          </p>
        </div>
      </AppShell>
      <AppFooter />
    </>
  );
}
