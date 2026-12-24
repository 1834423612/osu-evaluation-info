"use client";

import { useId, useMemo } from "react";
import { StudySubjectPicker } from "./study-subject-picker";
import {
  paceCodes as codes,
  studyCourses,
} from "@/lib/planning/study-subjects";
import type { RefTree } from "@/lib/planning/reference-model";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { text, type Locale } from "@/lib/i18n";
import {
  domains,
  type Domain,
  type Pace,
} from "@/lib/planning/study-preferences";

export type PaceSettings = {
  pace: Pace;
  challenge: string;
  interests: string;
  maxHeavy: number;
};

export const initialPace: PaceSettings = {
  pace: {},
  challenge: "",
  interests: "",
  maxHeavy: 20,
};
const limits = [20, 0, 1, 2, 3, 4];
const levels = ["gentle", "normal", "confident"] as const;

function validPace(pace: Pace) {
  return (
    !!pace &&
    typeof pace === "object" &&
    !Array.isArray(pace) &&
    Object.entries(pace).every(
      ([key, level]) =>
        domains.includes(key as Domain) && levels.includes(level),
    )
  );
}

export function invalidPaceCodes(value: PaceSettings) {
  const challenge = codes(value.challenge, false),
    interests = codes(value.interests, true);
  if (
    Array.isArray(challenge) &&
    Array.isArray(interests) &&
    interests.some((i) => challenge.includes(i))
  )
    return ["challenge", "interests"] as const;
  return (["challenge", "interests"] as const).filter(
    (field) => !Array.isArray(codes(value[field], field === "interests")),
  );
}

export function parsePace(value: PaceSettings) {
  const sensitive = codes(value.challenge, false);
  const interests = codes(value.interests, true);
  if (
    !Array.isArray(sensitive) ||
    !Array.isArray(interests) ||
    interests.some((i) => sensitive.includes(i)) ||
    !limits.includes(value.maxHeavy) ||
    !validPace(value.pace)
  )
    return null;
  return { sensitive, interests, heavyLimit: value.maxHeavy, pace: value.pace };
}

export function StudyPace({
  locale,
  value,
  onChange,
  idPrefix,
  tree,
}: {
  locale: Locale;
  value: PaceSettings;
  onChange: (value: PaceSettings) => void;
  idPrefix?: string;
  tree?: RefTree;
}) {
  const generated = useId();
  const id = idPrefix ?? generated;
  const t = (en: string, zh: string) => text(locale, en, zh);
  const names: Record<Domain, string> = {
    quantitative: t("Math & data", "数学与数据"),
    coding: t("Coding", "编程"),
    laboratory: t("Labs & fieldwork", "实验与实践"),
    reading: t("Reading", "阅读"),
    writing: t("Writing", "写作"),
    studio: t("Studio work", "创作与设计"),
  };
  const labels = {
    gentle: t("Harder", "较吃力"),
    normal: t("Usual", "一般"),
    confident: t("Easier", "较轻松"),
  };
  const courses = useMemo(() => studyCourses(tree), [tree]);
  function codeField(field: "challenge" | "interests") {
    const subjects = field === "interests";
    return (
      <StudySubjectPicker
        locale={locale}
        courses={courses}
        id={id + field}
        subjectsOnly={subjects}
        value={value[field]}
        other={subjects ? value.challenge : value.interests}
        label={
          subjects
            ? t("Subjects to explore", "感兴趣的学科")
            : t("Challenging courses or subjects", "你觉得吃力的课程或学科")
        }
        onChange={(next) => onChange({ ...value, [field]: next })}
      />
    );
  }
  return (
    <div data-telemetry-private="" className="rr-block min-w-0 text-control">
      <div className="grid min-w-0 gap-4 @min-[700px]/ref:grid-cols-2 @min-[700px]/ref:gap-6">
        <div className="min-w-0">
          <p className="mt-0 mb-3 text-meta text-muted-foreground">
            {t(
              "These preferences help the planner suggest courses and spread out harder work.",
              "规划会参考你的偏好推荐课程，尽量将较吃力的课分开安排。",
            )}
          </p>
          <div
            aria-hidden="true"
            className="grid grid-cols-[40%_1fr_1fr_1fr] items-end pb-1 text-center text-meta font-medium wrap-anywhere text-muted-foreground"
          >
            <span className="text-start">{t("Type of work", "学习内容")}</span>
            {levels.map((level) => (
              <span key={level}>{labels[level]}</span>
            ))}
          </div>
          {domains.map((domain) => {
            const selected = value.pace?.[domain] ?? "normal";
            return (
              <div
                key={domain}
                className="grid grid-cols-[40%_minmax(0,1fr)] items-center border-t border-border"
              >
                <span id={id + domain} className="pe-1 wrap-anywhere">
                  {names[domain]}
                </span>
                <RadioGroup
                  aria-labelledby={id + domain}
                  orientation="horizontal"
                  value={selected}
                  className="grid-cols-3 gap-0"
                  onValueChange={(level) =>
                    onChange({
                      ...value,
                      pace: { ...value.pace, [domain]: level },
                    })
                  }
                >
                  {levels.map((level) => (
                    <RadioGroupItem
                      key={level}
                      value={level}
                      aria-label={labels[level]}
                      className="group/rating grid aspect-auto size-auto min-h-11 cursor-pointer place-items-center rounded-sm border-0 shadow-none hover:bg-muted focus-visible:z-10"
                    >
                      <span className="size-4 rounded-full border border-muted-foreground group-data-[state=checked]/rating:border-[5px] group-data-[state=checked]/rating:border-primary" />
                    </RadioGroupItem>
                  ))}
                </RadioGroup>
              </div>
            );
          })}
          {!validPace(value.pace) && (
            <p role="alert" className="m-0 text-meta text-destructive">
              {t(
                "Choose a listed rating for each type of work.",
                "请从每行的三个选项中选择一项。",
              )}
            </p>
          )}
        </div>
        <div className="grid min-w-0 content-start gap-4">
          {codeField("challenge")}
          <div className="grid min-w-0 gap-1">
            <span id={id + "-cap"} className="font-medium">
              {t("Challenging course limit per term", "每学期吃力课程上限")}
            </span>
            <RadioGroup
              aria-labelledby={id + "-cap"}
              aria-describedby={id + "-rule"}
              orientation="horizontal"
              value={String(value.maxHeavy)}
              onValueChange={(limit) =>
                onChange({ ...value, maxHeavy: Number(limit) })
              }
              className="grid-cols-[minmax(60px,1.35fr)_repeat(5,minmax(0,1fr))] gap-0 rounded-md bg-muted"
            >
              {limits.map((limit) => (
                <RadioGroupItem
                  key={limit}
                  value={String(limit)}
                  className="grid aspect-auto size-auto min-h-11 cursor-pointer place-items-center rounded-md border-0 text-control text-foreground tabular-nums shadow-none transition-none hover:bg-accent focus-visible:z-10 data-[state=checked]:bg-primary data-[state=checked]:font-semibold data-[state=checked]:text-primary-foreground"
                >
                  {limit === 20 ? t("No cap", "不限") : limit}
                </RadioGroupItem>
              ))}
            </RadioGroup>
            <span id={id + "-rule"} className="text-meta text-muted-foreground">
              {t(
                "Each course on your list or marked Harder counts once. A prerequisite link alone does not count.",
                "标为“较吃力”或列在上方的课程，每门只算一次。仅有先修关系的课程不计入上限。",
              )}
              {value.maxHeavy !== 20 && limits.includes(value.maxHeavy) && (
                <span className="mt-1 block text-warning">
                  {t(
                    "A strict limit may leave required courses unscheduled.",
                    "设置上限后，部分必修课可能无法排入。",
                  )}
                </span>
              )}
            </span>
            {!limits.includes(value.maxHeavy) && (
              <span role="alert" className="text-meta text-destructive">
                {t(
                  "Choose no cap or a number from 0 to 4.",
                  "请选择不限或 0 至 4 门。",
                )}
              </span>
            )}
          </div>
          {codeField("interests")}
        </div>
      </div>
    </div>
  );
}
