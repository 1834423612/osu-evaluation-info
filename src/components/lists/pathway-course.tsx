import { type ReactElement } from "react";
import Link from "next/link";
import { Iconify } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetHeader,
  SheetTitle,
  SheetContent,
  SheetTrigger,
  SheetDescription,
  SheetClose,
} from "@/components/ui/sheet";
import { areas } from "@/components/planning/degree-checklist";
import { SubjectMark } from "@/components/planning/semester-visuals";
import { text, type Locale } from "@/lib/i18n";
import { periodLabel } from "@/lib/planning/degree-policy";
import { semesterLabel } from "@/lib/planning/workspace";
import { transferGuide } from "@/lib/lists/pathway-transfer";
import type {
  Pathway,
  PathwayItem,
  Variant,
} from "@/lib/lists/pathway-schedule";
import { HostGuide } from "./pathway-evidence";
import { PathwayPanel } from "./pathway-panel";

type Props = {
  period: string;
  item: PathwayItem;
  locale: Locale;
  data: Pathway;
  variant: Variant;
  choose: (original: string, code: string) => void;
};

function Alternatives({ period, item, locale, data, choose }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { code, original, options } = item;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-xl px-2 text-meta font-medium text-[#5641b0] hover:bg-violet-50 focus-visible:outline-2"
          aria-label={t("Alternatives for " + original, original + " 的备选课")}
        >
          <Iconify iconify="lucide:arrow-left-right" size={15} />
          {t("Swap", "备选")} {options.length}
        </button>
      </SheetTrigger>
      <SheetContent className="w-full max-w-lg gap-0 bg-white">
        <SheetHeader className="max-[600px]:pt-0">
          <SheetTitle className="text-section-title">
            {t("Alternatives for " + original, original + " 的备选课")}
          </SheetTitle>
          <SheetDescription>
            {data.authorPlan
              ? t(
                  "Author suggestions. Confirm credit and eligibility.",
                  "作者提供的备选，请核对学分和资格。",
                )
              : t(
                  "Same season, credits and GE area. Check exclusions and seats before switching.",
                  "同季、同学分、相同通识类别。切换前请核对互斥规则与余位。",
                )}
          </SheetDescription>
        </SheetHeader>
        <div className="grid min-h-0 gap-2 overflow-y-auto overscroll-contain px-4 pt-1 pb-6">
          {[original, ...options].map((c, i) => {
            const record = data.catalog[c].seasons[period[3]];
            return (
              <SheetClose key={c} asChild>
                <button
                  type="button"
                  aria-pressed={c === code}
                  onClick={() => choose(original, c)}
                  className="flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 p-3 text-left hover:border-indigo-300 aria-pressed:border-[#715bc4] aria-pressed:bg-[#f4f2ff]"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#eae6ff] font-semibold text-[#5241a6]">
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="grid gap-0.5 text-control">
                    <strong>{c}</strong>
                    <span className="text-slate-600">{record.title}</span>
                  </span>
                  {c === code && (
                    <Iconify
                      iconify="lucide:check"
                      className="ml-auto shrink-0 text-[#5340b3]"
                    />
                  )}
                </button>
              </SheetClose>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CourseRecord({ period, item, locale, data }: Props) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { observed, code, classes, distance, syllabi } = item;
  const { metrics, peer } = data.catalog[code];
  const subject = code.slice(0, code.lastIndexOf(" ")),
    number = code.slice(code.lastIndexOf(" ") + 1);
  return (
    <div className="grid gap-5">
      <div>
        <h3 className="font-semibold">
          {observed
            ? data.meta.campusName +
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
        <Button asChild variant="outline" className="min-h-11">
          <Link
            prefetch={false}
            href={{
              pathname: "/",
              query: {
                q: code,
                campus: (data.target?.campus ?? data.meta.campus).toLowerCase(),
                ...(data.target?.shifted || !observed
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
          <div key={m.instrument} className="mt-3">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <strong>
                {m.instrument} · {m.score}/5
              </strong>
              <span className="text-meta text-slate-600">
                {m.responseCount} {t("responses through", "份反馈 · 截至")}{" "}
                {m.lastTerm}
              </span>
            </div>
            <div
              className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"
              aria-hidden="true"
            >
              <div
                className="h-full rounded-full bg-[#2cae98]"
                style={{ width: 20 * m.score + "%" }}
              />
            </div>
          </div>
        ))}
      </div>
      {peer && (
        <div className="rounded-xl bg-[#fff4e4] p-3 text-amber-950">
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
  const applicable = variant.degree.filter((d) => d.codes.includes(original));
  return (
    <div className="grid gap-4">
      {variant.requirements[code] && (
        <div className="rounded-xl bg-blue-50 p-3 text-blue-950">
          <h3 className="mb-1 font-semibold">
            {data.authorPlan ? t("Author", "作者") : "BDP"} ·{" "}
            {data.versionLabel}
          </h3>
          {variant.requirements[code]}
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
      {next.length > 0 && (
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
  const tag = area
    ? area.key === "survey"
      ? t("Survey", "入学")
      : area.tag === "CIV"
        ? t("Civic", "公民")
        : "GE · " + area.tag
    : variant.requirements[code]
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
      {(item.transfer ||
        original !== code ||
        !item.classes ||
        check ||
        moved ||
        item.options.length > 0) && (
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
            <span className="text-emerald-800">
              {t("Replaces", "替代")} {original}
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
          {item.options.length > 0 && <Alternatives {...props} />}
        </div>
      )}
    </li>
  );
}
