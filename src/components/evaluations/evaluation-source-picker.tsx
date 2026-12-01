"use client";
import { useEffect, useState } from "react";
import { Iconify } from "@/components/ui/icons";
import type { CatalogCourse } from "@/lib/catalog/types";
import { nameDotNumberFromEmail } from "@/lib/evaluations/scoring";
import { text, type Locale } from "@/lib/i18n";
import type { RmpInsight } from "@/lib/rmp/insights";
import { rmpPreviews } from "@/lib/rmp/preview-client";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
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
    <TabsList
      variant="sources"
      className="mx-0"
      aria-label={t("Evaluation source", "评价来源")}
    >
      <TabsTrigger value="official">
        <Iconify iconify="lucide:shield-check" size={15} aria-hidden="true" />
        <strong className="min-w-0 text-control leading-tight wrap-anywhere">
          {t("OSU official", "OSU 官方评价")}
        </strong>
        <small className="col-span-full min-w-0 text-meta font-normal wrap-anywhere text-muted-foreground">
          {metric
            ? `${metric.instrument} · ${count(metric.responseCount)} ${t(metric.responseCount === 1 ? "response" : "responses", "份回答")}`
            : course.evaluation?.status === "no-data"
              ? t("No published evaluations", "暂无公开评价")
              : t("Evaluation count unavailable", "评价数量暂不可用")}
        </small>
      </TabsTrigger>
      <TabsTrigger value="rmp">
        <Iconify
          iconify="lucide:message-square-text"
          size={15}
          aria-hidden="true"
        />
        <strong className="min-w-0 text-control leading-tight wrap-anywhere">
          {locale === "zh" ? (
            "RMP 学生评论"
          ) : (
            <>
              RMP <span className="max-sm:sr-only">student </span>reviews
            </>
          )}
        </strong>
        <small className="col-span-full min-w-0 text-meta font-normal wrap-anywhere text-muted-foreground">
          {rmpCount}
        </small>
      </TabsTrigger>
    </TabsList>
  );
}
