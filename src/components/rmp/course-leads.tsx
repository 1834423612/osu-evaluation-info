"use client";
import { CampusLabel } from "@/components/ui/campus-label";
import Link from "next/link";
import { useState } from "react";
import { Iconify } from "@/components/ui/icons";
import { useRmpResource } from "@/hooks/use-rmp-resource";
import { text, type Locale } from "@/lib/i18n";
import type { RmpCourseLeads } from "@/lib/rmp/course-leads";
import { rating } from "./library-shared";
export function CourseRmpLeads({
  query,
  locale,
}: {
  query: string;
  locale: Locale;
}) {
  const [offset, setOffset] = useState(0);
  const { data, loading, error, retry } = useRmpResource<RmpCourseLeads>(
    `/api/rmp/course/leads?${query}&offset=${offset}`,
  );
  return (
    <section
      className="mt-5.5 pt-4.5 [border-top:1px_solid_var(--line)] [&_>_header]:flex [&_>_header]:items-center [&_>_header]:justify-between [&_>_header]:gap-2.5 [&_a]:inline-flex [&_a]:items-center [&_a]:gap-1 [&_a]:text-meta [&_a]:[color:#446e60] [&_a:focus-visible]:[outline:2px_solid_var(--ring)] [&_a:focus-visible]:outline-offset-[3px] [&_button:focus-visible]:[outline:2px_solid_var(--ring)] [&_button:focus-visible]:outline-offset-[3px] [&_h4]:m-0 [&_h4]:text-card-title [&_h4]:font-semibold [&_h4_small]:ml-[7px] [&_h4_small]:text-card-title [&_h4_small]:text-muted-foreground"
      data-rmp-leads
      aria-label={text(locale, "Other course reviews", "其他课程评价")}
    >
      <header>
        <h4>
          {text(locale, "Other RMP profiles", "其他 RMP 档案")}
          {data?.total ? <small>{data.total}</small> : null}
        </h4>
        <Link href="/rmp" target="_blank">
          {text(locale, "Faculty library", "教师库")}
          <Iconify iconify="lucide:arrow-up-right" size={12} />
        </Link>
      </header>
      <p className="m-[8px_0_12px] text-meta leading-[1.7] text-muted-foreground [&_button]:underline">
        {text(
          locale,
          "Course labels match; identity or official teaching history is unconfirmed. These ratings stay separate.",
          "课程标注匹配，官方身份或任课记录待确认；评分单独展示。",
        )}
      </p>
      {loading ? (
        <p
          className="m-[8px_0_12px] text-meta leading-[1.7] text-muted-foreground [&_button]:underline"
          role="status"
        >
          {text(locale, "Checking saved profiles…", "正在查找其他档案…")}
        </p>
      ) : error ? (
        <p
          className="m-[8px_0_12px] text-meta leading-[1.7] text-muted-foreground [&_button]:underline"
          role="alert"
        >
          {text(
            locale,
            "Could not load related profiles.",
            "相关档案暂不可用。",
          )}{" "}
          <button onClick={retry}>{text(locale, "Retry", "重试")}</button>
        </p>
      ) : !data?.profiles.length ? (
        <p className="m-[8px_0_12px] text-meta leading-[1.7] text-muted-foreground [&_button]:underline">
          {text(
            locale,
            "No other course-labeled profiles.",
            "暂无其他匹配本课程标注的档案。",
          )}
        </p>
      ) : null}
      {data?.profiles.map((p) => (
        <article
          className="mt-2.5 rounded-[8px] p-[13px] [background:#fffcf6] [border:1px_solid_#e6d8bd]"
          key={p.id}
          data-rmp-lead={p.id}
        >
          <div className="flex flex-wrap items-center gap-[7px_10px] [&_>_span]:inline-flex [&_>_span]:items-center [&_>_span]:gap-1 [&_>_span]:rounded-[4px] [&_>_span]:p-[3px_5px] [&_>_span]:text-meta [&_>_span]:[color:#875c23] [&_>_span]:[background:#fff0d3] [&_strong]:text-control [&_strong]:font-semibold [&_strong]:wrap-anywhere">
            <strong>
              {p.name}
              {p.username && (
                <small className="ml-1 text-meta font-normal text-muted-foreground">
                  ({p.username})
                </small>
              )}
            </strong>
            <span>
              <Iconify iconify="lucide:alert-triangle" size={11} />
              {p.username
                ? text(locale, "Teaching link unconfirmed", "任课关联待确认")
                : text(locale, "RMP profile unlinked", "RMP 档案未关联")}
            </span>
          </div>
          <p className="filter-match-count m-[7px_0] text-meta wrap-anywhere text-muted-foreground">
            {p.department} · <CampusLabel value={p.campuses} locale={locale} />
          </p>
          <div className="m-[10px_0_12px] flex flex-wrap gap-[7px_14px] text-meta text-secondary-foreground [&_b]:ml-1 [&_b]:text-control">
            <span>
              {text(locale, "RMP course · All time", "RMP 本课程 · 历年")}{" "}
              <b>{rating(p.courseQuality)}</b>/5
            </span>
            <span>
              {text(locale, "Difficulty", "难度")} {rating(p.courseDifficulty)}
              /5
            </span>
            <span>
              {p.courseReviewCount}{" "}
              {text(
                locale,
                p.courseReviewCount === 1 ? "review" : "reviews",
                "条评价",
              )}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-[7px_10px] pt-2.5 [border-top:1px_solid_#e9dfcd] [&_>_span]:text-meta [&_>_span]:text-muted-foreground [&_a]:text-meta [&_a]:wrap-anywhere">
            <span>{text(locale, "RMP labels", "RMP 标注")}</span>
            {p.courseLabels.map((code) => (
              <Link
                key={code}
                href={`/rmp/${p.id}?course=${encodeURIComponent(code)}`}
                target="_blank"
                rel="noopener"
              >
                {code}
                <Iconify iconify="lucide:arrow-up-right" size={11} />
              </Link>
            ))}
            <Link href={`/rmp/${p.id}`} target="_blank" rel="noopener">
              {text(locale, "All course reviews", "全部课程评价")}
              <Iconify iconify="lucide:arrow-up-right" size={11} />
            </Link>
          </div>
        </article>
      ))}
      {data && (offset > 0 || data.nextOffset !== null) ? (
        <nav
          className="mt-3 flex justify-center gap-[15px] text-meta [&_button]:rounded-[5px] [&_button]:p-[6px_9px] [&_button]:[border:1px_solid_var(--line)] [&_button:disabled]:opacity-[0.4]"
          aria-label={text(locale, "Other profile pages", "其他档案分页")}
        >
          <button
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - 24))}
          >
            {text(locale, "Previous", "上一页")}
          </button>
          <span>{Math.floor(offset / 24) + 1}</span>
          <button
            disabled={data.nextOffset === null}
            onClick={() => setOffset(data.nextOffset ?? offset)}
          >
            {text(locale, "Next", "下一页")}
          </button>
        </nav>
      ) : null}
    </section>
  );
}
