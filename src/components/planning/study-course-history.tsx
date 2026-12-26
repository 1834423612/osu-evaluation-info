import { useMemo, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { PlanningEvidence } from "./planning-evidence";
import type { StudyInput, StudyPlan } from "@/lib/planning/reference-solver";
import { refCodeParts } from "@/lib/planning/reference-model";
import { historyIndex } from "@/lib/planning/study-offering-evidence";
import { localizedTermCode, text, type Locale } from "@/lib/i18n";
import type { HistoryPage } from "@/lib/planning/reference-model";
import type { OfferingEvidence } from "@/lib/planning/study-offering-evidence";

type Props = { evidence: OfferingEvidence; locale: Locale };

function summary({ evidence, locale }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const {
    observed,
    known,
    requestedSeasons: total,
    lastOffered,
    reason,
  } = evidence;
  if (reason === "rule_season")
    return t(
      "Season from course rules. No section verified.",
      "仅有开课季节规则，实际班次未知。",
    );
  if (!known) return t("Insufficient records for this season", "同季资料不足");
  if (!observed && known === total)
    return t(
      `No offerings found in ${total} verified seasons`,
      `已核实 ${total} 个同季，均未见开课`,
    );
  const season = evidence.observations.at(-1)?.term[3];
  const period =
    season === "8"
      ? t("autumns", "秋季")
      : season === "2"
        ? t("springs", "春季")
        : season === "4"
          ? t("summers", "夏季")
          : t("seasons", "同季");
  const scope = t(
    `${known} of ${total} ${period} verified · offered in ${observed}`,
    `近 ${total} 个${period}可核实 ${known} 个，其中 ${observed} 个开过`,
  );
  if (!lastOffered) return scope;
  const latest = localizedTermCode(lastOffered, locale);
  return scope + t(" · Last offered " + latest, " · 上次 " + latest);
}

export function HistorySummary(props: Props & { detailed?: boolean }) {
  const { evidence, locale } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const caption =
    !props.detailed && evidence.known && evidence.observed
      ? t(
          `Last ${evidence.requestedSeasons} seasons · ${evidence.observed} with records`,
          `近 ${evidence.requestedSeasons} 个同季 · ${evidence.observed} 次有开课记录`,
        )
      : summary(props);
  const warning =
    evidence.reason === "recent_absence"
      ? t("Not offered last season", "上个同季未开")
      : evidence.reason === "old"
        ? t("Older record", "记录较旧")
        : evidence.reason === "ambiguous"
          ? t("Check course identity", "课程身份待核")
          : "";
  return (
    <span
      data-study-history={evidence.reason}
      className="grid min-w-0 gap-0.5 text-meta leading-snug text-muted-foreground tabular-nums"
    >
      {(warning || evidence.simulationOnly) && (
        <span className="font-medium text-warning">
          {[
            warning,
            evidence.simulationOnly ? t("Comparison only", "仅供比较") : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      )}
      <span className="inline-flex min-w-0 items-start gap-1.5">
        <Iconify
          iconify="lucide:history"
          size={14}
          className="mt-0.5 shrink-0"
        />
        <span title={props.detailed ? undefined : summary(props)}>
          {caption}
        </span>
      </span>
    </span>
  );
}

export function HistoryRecord({
  evidence,
  source,
  locale,
}: Props & { source?: HistoryPage }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const labels = {
    offered: t("Offered", "有开课"),
    absent: t("No offering found", "未见开课"),
    unknown: t("No data", "资料缺失"),
    ambiguous: t("Match unclear", "匹配存疑"),
  };
  return (
    <div data-history-record="" className="grid min-w-0 scroll-mt-4 gap-2">
      <HistorySummary detailed {...{ evidence, locale }} />
      <dl className="m-0 grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-1.5">
        {evidence.observations.map(({ term, state }) => {
          const date = source?.terms.find((r) => r.term === term)?.publishedAt;
          return (
            <div
              key={term}
              data-history-state={state}
              className={
                "grid min-w-0 content-start gap-1 rounded-md px-1.5 py-2 text-center text-meta wrap-anywhere " +
                (state === "offered"
                  ? "bg-success-soft text-success"
                  : state === "ambiguous"
                    ? "bg-warning-soft text-warning"
                    : "bg-muted text-foreground")
              }
            >
              <dt className="font-semibold tabular-nums">
                {localizedTermCode(term, locale)}
              </dt>
              <dd className="m-0 grid justify-items-center gap-1 font-medium">
                <Iconify
                  iconify={
                    state === "offered"
                      ? "lucide:circle-check"
                      : state === "absent"
                        ? "lucide:circle-minus"
                        : state === "ambiguous"
                          ? "lucide:circle-alert"
                          : "lucide:circle-help"
                  }
                  size={20}
                />
                {labels[state]}
              </dd>
              {date && (
                <dd className="m-0 text-muted-foreground tabular-nums">
                  <span className="sr-only">{t("Published ", "发布于 ")}</span>
                  <time dateTime={date}>{date.slice(0, 10)}</time>
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      {source && (
        <span className="text-meta text-muted-foreground">
          {t("Catalog history through ", "历史目录截至 ")}
          <time dateTime={source.asOf}>{source.asOf.slice(0, 10)}</time> ·{" "}
          {source.campus}
        </span>
      )}
      {evidence.known < evidence.requestedSeasons && (
        <p className="m-0 text-meta text-muted-foreground">
          {t(
            "Missing or ambiguous seasons are excluded from verified counts.",
            "资料缺失或匹配存疑的学期不计入已核实学期。",
          )}
        </p>
      )}
    </div>
  );
}

type GapProps = { input: StudyInput; preview: StudyPlan; locale: Locale };
// Reuse the accepted snapshot on this device. Never send a course list to
// the history endpoint or rank a missing year as a verified absence.
export function HistoryGaps({ input, preview, locale }: GapProps) {
  if (
    input.history?.state !== "ready" ||
    !input.options.forecast ||
    !preview.gaps.length
  )
    return null;
  const codes = [
    ...new Set(
      preview.gaps
        .flatMap((g) => [g.title, ...(g.options ?? [])])
        .filter((v) => refCodeParts(v)),
    ),
  ];
  if (!codes.length) return null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const title = t("Check past offerings", "核查未排入课程的开课记录");
  return (
    <PlanningEvidence
      title={title}
      description={t(
        "Historical sections do not confirm future availability or eligibility.",
        "历史开课记录不能确定未来班次和选课资格。",
      )}
      trigger={
        <button
          type="button"
          className="inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-md py-1 text-left text-control font-medium text-[#155e55] hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          data-history-verify=""
        >
          <Iconify iconify="lucide:history" size={17} className="shrink-0" />
          {title} · {codes.length}
          <Iconify
            iconify="lucide:chevron-right"
            size={16}
            className="shrink-0"
          />
        </button>
      }
    >
      <GapLookup {...{ input, preview, locale, codes }} />
    </PlanningEvidence>
  );
}

function GapLookup({
  input,
  preview,
  locale,
  codes,
}: GapProps & { codes: string[] }) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const [code, pick] = useState(codes[0]);
  const index = useMemo(() => historyIndex(input), [input]);
  const latest = input.catalog.terms.toSorted().at(-1) ?? "";
  const seasons = new Set<string>();
  const examples = preview.terms.filter(({ term }) => {
    if (term <= latest || seasons.has(term[3])) return false;
    seasons.add(term[3]);
    return true;
  });
  const pages = input.history?.pages.filter((p) => p.page === 0) ?? [];
  return (
    <div className="grid min-w-0 gap-4">
      <label className="grid min-w-0 gap-1 text-meta font-medium">
        {t("Unplaced course or alternative", "未排入的课程或备选课")}
        <select
          value={code}
          onChange={(e) => pick(e.target.value)}
          className="min-h-11 min-w-0 rounded-md border border-border bg-card px-2 text-control focus-visible:outline-2 focus-visible:outline-ring"
        >
          {codes.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <a
        className="inline-flex min-h-11 w-fit max-w-full items-center gap-1 rounded-md text-control font-medium text-[#155e55] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
        href="https://classes.osu.edu/"
        target="_blank"
        rel="noreferrer"
      >
        {t("Verify with OSU class search", "前往 OSU 官方查询开课情况")}{" "}
        <Iconify
          iconify="lucide:arrow-up-right"
          size={15}
          className="shrink-0"
        />
      </a>
      {pages.map((page) => (
        <section
          key={page.campus}
          className="grid min-w-0 gap-3 border-t border-border pt-2"
        >
          <strong>
            {code} · {page.campus}
          </strong>
          {examples.map(({ term }) => {
            const evidence = index.summary(code, term, page.campus);
            return evidence ? (
              <HistoryRecord
                key={term}
                {...{ evidence, locale }}
                source={page}
              />
            ) : null;
          })}
        </section>
      ))}
    </div>
  );
}
