"use client";
import { useEffect, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { CatalogCourse } from "@/lib/catalog/types";
import { nameDotNumberFromEmail } from "@/lib/evaluations/scoring";
import { text, type Locale } from "@/lib/i18n";
import type { RmpInsight } from "@/lib/rmp/insights";
import { rmpPreviews } from "@/lib/rmp/preview-client";
import { Tabs } from "radix-ui";
const sourceStyle =
  "we-source flex min-h-14 min-w-0 items-center gap-1.5 border-b-[3px] border-transparent px-1 py-2 text-left text-[var(--we-muted)] hover:bg-[var(--we-soft)] data-[state=active]:border-[var(--source)] data-[state=active]:text-[var(--we-text)] @min-[26rem]/details:gap-3 @min-[26rem]/details:px-3 [&_strong]:block [&_strong]:text-[13px] [&_small]:block [&_small]:text-[11px] [&_small]:text-[var(--we-muted)]";

/** Both sources stay visible, with their own sample units and identity context. */
export function EvaluationSourcePicker({
  course,
  locale,
}: {
  course: CatalogCourse;
  locale: Locale;
}) {
  const usernames = [
    ...new Set([
      ...course.sections.flatMap((section) =>
        section.instructors.flatMap((instructor) => {
          const identity = nameDotNumberFromEmail(instructor.email);
          return identity ? [identity] : [];
        }),
      ),
      ...(course.evaluation?.instructors.flatMap((instructor) =>
        instructor.nameDotNumber ? [instructor.nameDotNumber] : [],
      ) ?? []),
    ]),
  ]
    .sort()
    .slice(0, 120);
  const key = JSON.stringify({
    subject: course.subject,
    catalogNumber: course.catalogNumber,
    campus: course.campusCode,
    usernames,
    instructorScope: "course-history",
  });
  const [result, setResult] = useState<{
    key: string;
    insight: RmpInsight | null;
  } | null>(null);
  useEffect(() => {
    let active = true;
    void rmpPreviews.request(JSON.parse(key)).then((insight) => {
      if (active) setResult({ key, insight });
    });
    return () => {
      active = false;
    };
  }, [key]);
  const metric = course.evaluation?.primary;
  const loaded = result?.key === key;
  const insight = loaded ? result.insight : null;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const count = (value: number) =>
    value.toLocaleString(locale === "zh" ? "zh-CN" : "en-US");
  const rmpCount = !loaded
    ? t("Loading review count…", "正在读取评论数量…")
    : insight?.status === "available"
      ? insight.identityBasis === "unconfirmed"
        ? t(
            `${count(insight.reviewCount)} unconfirmed ${insight.reviewCount === 1 ? "review" : "reviews"}`,
            `${count(insight.reviewCount)} 条待确认评论`,
          )
        : t(
            `${count(insight.reviewCount)} ${insight.reviewCount === 1 ? "review" : "reviews"} · course history`,
            `${count(insight.reviewCount)} 条评论 · 历届教师`,
          )
      : insight?.status === "no-data"
        ? t("No matching student reviews", "暂无对应学生评论")
        : t("Review count unavailable", "评论数量暂不可用");
  return (
    <Tabs.List
      className="we-source-list mb-3 grid grid-cols-2 border-b border-[var(--we-border)]"
      aria-label={t("Evaluation source", "评价来源")}
    >
      <Tabs.Trigger
        value="official"
        className={`${sourceStyle} we-source-official [--source:var(--we-green)]`}
      >
        <span className="shrink-0 text-[var(--source)]">
          <Iconify iconify="lucide:shield-check" size={19} aria-hidden="true" />
        </span>
        <span>
          <strong>{t("OSU evaluations", "OSU 官方评价")}</strong>
          <small>
            {metric
              ? `${metric.instrument} · ${count(metric.responseCount)} ${t(metric.responseCount === 1 ? "response" : "responses", "份回答")}`
              : t("University surveys", "学校问卷")}
          </small>
        </span>
      </Tabs.Trigger>
      <Tabs.Trigger
        value="rmp"
        className={`${sourceStyle} we-source-rmp [--source:var(--we-blue)]`}
        aria-label={t("RMP student reviews", "RMP 学生评论")}
      >
        <span className="shrink-0 text-[var(--source)]">
          <Iconify
            iconify="lucide:message-square-text"
            size={19}
            aria-hidden="true"
          />
        </span>
        <span>
          <strong>{t("RMP reviews", "RMP 学生评论")}</strong>
          <small>{rmpCount}</small>
        </span>
      </Tabs.Trigger>
    </Tabs.List>
  );
}
