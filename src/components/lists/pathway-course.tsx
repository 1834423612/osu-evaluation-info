import {
  officialRatingPaint,
  ratingPaint,
} from "@/lib/evaluations/rating-palette";
import { type ReactElement } from "react";
import Link from "next/link";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Alternatives } from "./pathway-options";
import { areas } from "@/components/planning/degree-checklist";
import { SubjectMark } from "@/components/planning/semester-visuals";
import { text, type Locale } from "@/lib/i18n";
import { periodLabel } from "@/lib/planning/degree-policy";
import { semesterLabel } from "@/lib/planning/workspace";
import { transferGuide } from "@/lib/lists/pathway-transfer";
import type {
  Pathway,
  PathwayItem,
  PathwayTerm,
  Variant,
} from "@/lib/lists/pathway-schedule";
import { HostGuide } from "./pathway-evidence";
import { PathwayPanel } from "./pathway-panel";
import { CourseGradeSummary } from "@/components/catalog/course-grade-summary";

type Props = {
  annotation?: import("@/lib/lists/model").StudyCourse;
  period: string;
  item: PathwayItem;
  terms: PathwayTerm[];
  locale: Locale;
  data: Pathway;
  variant: Variant;
  choose: (original: string, code: string) => void;
};

function CourseRecord({ period, item, locale, data }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { observed, code, classes, distance, syllabi } = item;
  const { metrics, peer } =
    data.substitutions?.results[item.original]?.catalog[code] ??
    data.catalog[code];
  const subject = code.slice(0, code.lastIndexOf(" ")),
    number = code.slice(code.lastIndexOf(" ") + 1);
  return (
    <div className="grid gap-5">
      <div>
        <h3 className="font-semibold">
          {observed
            ? (item.evidenceCampus || data.meta.campusName) +
              " · " +
              semesterLabel(periodLabel(observed), locale)
            : t("No matched offering", "暂无匹配开课记录")}
        </h3>
        {classes !== undefined ? (
          <dl className="my-3 grid grid-cols-3 divide-x divide-blue-100 rounded-xl bg-blue-50 py-4 text-center text-blue-950">
            {[
              [t("Classes", "班号"), classes],
              [t("Distance", "远程班号"), distance],
              [t("Syllabi", "大纲匹配"), syllabi],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-meta">{label}</dt>
                <dd className="text-section-title font-semibold">
                  {value ?? "–"}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="my-3 text-amber-900">
            {t(
              "Catalog only. Verify undergraduate sections.",
              "仅有目录记录，需复核本科班次。",
            )}
          </p>
        )}
        {!item.transfer && (
          <div className="mb-2 empty:hidden">
            <CourseGradeSummary
              campus={item.evidenceCampus || data.meta.campus}
              code={code}
              term={period}
              locale={locale}
            />
          </div>
        )}
        <Button asChild variant="outline" className="min-h-11">
          <Link
            prefetch={false}
            href={{
              pathname: "/",
              query: {
                q: code,
                campus: (data.target?.campus ?? data.meta.campus).toLowerCase(),
                ...(data.target?.shifted || !observed || item.replacement
                  ? { term: period }
                  : {
                      term: observed,
                      course: [
                        observed,
                        subject,
                        number,
                        data.meta.campus,
                      ].join("-"),
                      detailTab: "sections",
                    }),
              },
            }}
          >
            {t("Browse sections", "查看开课班次")}
            <Iconify iconify="lucide:arrow-up-right" />
          </Link>
        </Button>
      </div>
      <div>
        <h3 className="font-semibold">
          {t("OSU student evaluations", "OSU 官方评教")}
        </h3>
        {!metrics.length && (
          <p className="mt-1 text-slate-600">
            {t("No matched evaluations.", "暂未匹配到评教记录。")}
          </p>
        )}
        {metrics.map((m) => (
          <div
            style={officialRatingPaint(m.instrument)}
            key={m.instrument}
            className="mt-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <strong className="text-[var(--rating-ink)]">
                {m.instrument} · {m.score}/5
              </strong>
              <span className="text-meta text-slate-600">
                {m.responseCount} {t("responses through", "份反馈 · 截至")}{" "}
                {m.lastTerm}
              </span>
            </div>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--rating-soft)]"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-[var(--rating-fill)] shadow-[inset_0_-1px_var(--rating-line)]"
                style={{ width: 20 * m.score + "%" }}
              />
            </div>
          </div>
        ))}
      </div>
      {peer && (
        <div
          style={ratingPaint("difficulty")}
          className="rounded-xl bg-[var(--rating-soft)] p-3 text-[var(--rating-ink)]"
        >
          <h3 className="font-semibold">
            {t("RMP difficulty", "RMP 难度")} · {peer.difficulty}/5
          </h3>
          <p className="mt-1 text-meta">
            {peer.reports}{" "}
            {t(
              "matched reports from the last two years. Student-reported difficulty is separate from OSU evaluations.",
              "份近两年匹配报告，学生自报难度与官方评教分开统计。",
            )}
          </p>
        </div>
      )}
    </div>
  );
}

function CourseConditions({ data, item, variant, locale }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { code, original } = item;
  const next = (variant.followUps ?? data.edges)
    .filter(([a]) => a === original)
    .map(([, b]) => b);
  const applicable = item.planningOnly
    ? []
    : variant.degree.filter((d) => d.codes.includes(original));
  return (
    <div className="grid gap-4">
      {item.planningOnly && (
        <p className="rounded-xl bg-amber-50 p-3 text-control text-amber-950">
          {t(
            "Planning only. This bundle changes your workload. Ask your college whether it can replace " +
              original +
              ".",
            "仅用于规划课单负荷。能否替代 " + original + " 须向学院核实。",
          )}
        </p>
      )}
      {!item.planningOnly &&
        (variant.requirements[code] || variant.requirements[original]) && (
          <div className="rounded-xl bg-blue-50 p-3 text-blue-950">
            <h3 className="mb-1 font-semibold">
              {data.authorPlan ? t("Author", "作者") : "BDP"} ·{" "}
              {data.versionLabel}
            </h3>
            {variant.requirements[code] ?? variant.requirements[original]}
          </div>
        )}
      {applicable.length > 0 && (
        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-950">
          <h3 className="mb-1 font-semibold">
            {t("Suggested degree areas", "建议对应要求")}
          </h3>
          {applicable.map((d) => (
            <p key={d.key}>
              {d.tag} · {areas[d.key] ? t(...areas[d.key]) : d.key}
            </p>
          ))}
        </div>
      )}
      {item.tags.length > 0 && (
        <p className="text-meta text-slate-600">
          {t("Catalog attributes", "目录属性")} · {item.tags.join(" / ")}
        </p>
      )}
      <div>
        <h3 className="font-semibold">{t("Enrollment rules", "选课条件")}</h3>
        {item.rules.length ? (
          <ul className="mt-2 grid list-disc gap-2 pl-4 leading-relaxed marker:text-slate-400">
            {item.rules.map((rule, i) => (
              <li key={i}>{rule}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-slate-600">
            {t(
              "No matched rules. Verify in the course catalog.",
              "暂无匹配记录，请核对课程目录。",
            )}
          </p>
        )}
      </div>
      {next.length > 0 && !item.planningOnly && (
        <div>
          <h3 className="mb-2 font-semibold">
            {t("Next in this plan", "本课单的后续课")}
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {next.map((c) => (
              <li
                className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 font-medium"
                key={c}
              >
                <Iconify size={14} iconify="lucide:corner-down-right" />
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
function Inspector({
  props,
  children,
}: {
  props: Props;
  children: ReactElement;
}) {
  const { item, locale } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  return (
    <PathwayPanel
      title={item.code + " · " + item.credits + t(" cr", " 学分")}
      description={item.title}
      initial="conditions"
      panels={[
        {
          id: "conditions",
          label: t("Requirements", "适用要求"),
          body: <CourseConditions {...props} />,
        },
        {
          id: "evidence",
          label: t("Classes & ratings", "开课与评教"),
          body: <CourseRecord {...props} />,
        },
        ...(!item.transfer &&
        transferGuide(props.data.transfers, item.code).length
          ? [
              {
                id: "host",
                label: t("Transfer", "外校对应"),
                body: (
                  <HostGuide
                    transfers={props.data.transfers}
                    code={item.code}
                    locale={locale}
                  />
                ),
              },
            ]
          : []),
      ]}
    >
      {children}
    </PathwayPanel>
  );
}

export function PathwayCourse(props: Props) {
  const { item, variant, locale } = props;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { code, original, title, credits } = item;
  const area = variant.degree.find((d) => d.codes.includes(original));
  const tag = item.planningOnly
    ? null
    : area
      ? area.key === "survey"
        ? t("Survey", "入学")
        : area.tag === "CIV"
          ? t("Civic", "公民")
          : "GE · " + area.tag
      : variant.requirements[code] || variant.requirements[original]
        ? "BDP"
        : null;
  const hours = (
    <span className="ml-auto shrink-0 text-meta font-medium text-slate-600 tabular-nums">
      {credits} {t("cr", "学分")}
    </span>
  );
  if (item.reserved)
    return (
      <li className="flex items-center gap-3 px-3 py-4 sm:px-4">
        <SubjectMark subject="" />
        <div className="grid text-control">
          <strong>{title}</strong>
          <span className="text-meta text-amber-800">
            {t("Reserved, subject to approval", "预留负荷，待审批")}
          </span>
        </div>
        {hours}
      </li>
    );
  const check = variant.review.includes(code);
  const moved = variant.changes[original];
  return (
    <li className="group/row px-1.5 py-1.5 sm:px-2">
      <Inspector props={props}>
        <button
          type="button"
          className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-1.5 py-2.5 text-left hover:bg-slate-50 focus-visible:outline-2 sm:gap-3 sm:px-2"
        >
          <SubjectMark subject={code.split(" ")[0]} size={34} />
          <span className="grid min-w-0 flex-1 gap-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <strong className="text-control font-semibold sm:text-card-title">
                {code}
              </strong>
              {tag && (
                <span
                  className={
                    "rounded-md px-1.5 py-0.5 text-meta leading-tight " +
                    (area
                      ? "bg-[#e5f8f1] text-[#086654]"
                      : "bg-[#edf2ff] text-[#415aa2]")
                  }
                >
                  {tag}
                </span>
              )}
            </span>
            <span className="line-clamp-2 text-meta leading-snug text-slate-600">
              {title}
            </span>
          </span>
          {hours}
          <Iconify
            iconify="lucide:chevron-right"
            className="shrink-0 text-slate-400 group-hover/row:text-slate-700"
            size={15}
          />
        </button>
      </Inspector>
      {(props.annotation?.note || props.annotation?.score) && (
        <p className="mx-2 mb-2 rounded-lg bg-[#fff5de] px-2 py-1.5 text-meta wrap-anywhere whitespace-pre-wrap text-[#62421b]">
          {props.annotation.score && (
            <strong className="mr-2 inline-flex items-center gap-1">
              <Iconify
                iconify="lucide:star"
                size={14}
                style={ratingPaint("star")}
                className="text-[var(--rating-line)] [&_path]:fill-[var(--rating-fill)]"
              />
              {props.annotation.score} / 5
            </strong>
          )}
          {props.annotation.note}
        </p>
      )}
      {(item.transfer ||
        original !== code ||
        !item.classes ||
        check ||
        moved ||
        item.options.length > 0 ||
        !!props.data.substitutions?.results[original]?.bundle ||
        !!props.data.substitutions?.results[original]?.options.length) && (
        <div className="-mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 pr-1 pl-12 text-meta sm:pl-[54px]">
          {item.transfer && (
            <a
              href="#transfer"
              className="inline-flex min-h-11 items-center gap-1 font-medium text-amber-800 underline underline-offset-2"
            >
              {t("Transfer pending", "外修待审")}
              <Iconify size={14} iconify="lucide:arrow-up" />
            </a>
          )}
          {original !== code && (
            <span
              className={
                item.replacement === "planning"
                  ? "text-amber-900"
                  : "text-emerald-800"
              }
            >
              {item.group ? t("Bundle for", "组合替代") : t("Replaces", "替代")}{" "}
              {original}
              {item.planningOnly
                ? t(" · Planning only", " · 仅规划")
                : item.replacement === "planning" && t(" · check", " · 待核实")}
            </span>
          )}
          {!item.classes && !item.transfer && (
            <span className="pb-1 text-amber-800">
              {t("Verify sections", "班次待确认")}
            </span>
          )}
          {check && (
            <span className="inline-flex items-center gap-1 py-1 text-amber-800">
              <Iconify size={14} iconify="lucide:circle-alert" />
              {t("Check requirements", "复核条件")}
            </span>
          )}
          {moved && !item.transfer && (
            <span className="py-1 font-medium text-[#5940ac]">
              {props.data.base[original]
                ? t("Rescheduled", "已调期")
                : t("Added", "新增")}
            </span>
          )}
          <Alternatives {...props} />
        </div>
      )}
    </li>
  );
}
