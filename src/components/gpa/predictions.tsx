import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Iconify } from "@/components/ui/icons";
import { TabsContent } from "@/components/ui/tabs";
import {
  displayGpa,
  projectGoal,
  type GpaSummary,
} from "@/lib/gpa/calculation";
import { text, type Locale } from "@/lib/i18n";
import type { Plan } from "@/lib/planning/model";
import { NumberField, numberValue } from "./number-field";
import { WhatIf } from "./what-if";

const defaults = { target: "3.5", load: "15" };
function readPrefs(key: string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      typeof value?.target === "string" &&
      numberValue(value.target, 0, 4) !== null &&
      typeof value?.load === "string" &&
      numberValue(value.load, 0.5, 99) !== null
    )
      return { target: value.target as string, load: value.load as string };
  } catch {
    /* Unavailable storage must not block calculation. */
  }
  return defaults;
}

function GoalResult({
  locale,
  projection,
  terms,
  load,
  target,
}: {
  locale: Locale;
  projection: ReturnType<typeof projectGoal>;
  terms: number;
  load: number;
  target: number;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const { needed, best, minimum } = projection;
  const feasible = minimum !== null && minimum <= terms;
  return (
    <section
      role="status"
      data-goal-result
      className="grid content-start gap-4 rounded-2xl border border-border bg-card p-4 sm:p-6"
    >
      <h2 className="text-card-title font-semibold">
        {t("GPA needed across future courses", "后续课程所需平均 GPA")}
      </h2>
      <p className="text-page-title leading-none font-semibold text-primary tabular-nums">
        {feasible
          ? displayGpa(Math.min(4, needed))
          : t("Above 4.000", "超过 4.000")}
      </p>
      <p className="text-control text-muted-foreground">
        {t(
          "Across " +
            Number((load * terms).toFixed(3)) +
            " more GPA hours to finish at " +
            target +
            ".",
          "再修 " +
            Number((load * terms).toFixed(3)) +
            " 个 GPA 学分后，累计 GPA 目标为 " +
            target +
            "。",
        )}
      </p>
      <div className="rounded-xl bg-muted/65 p-4">
        <p className="flex flex-wrap items-baseline justify-between gap-2 text-control">
          <span>{t("With all A grades", "若后续全部为 A")}</span>
          <strong className="text-section-title font-semibold tabular-nums">
            {best < 4 && displayGpa(best) === "4.000"
              ? "< 4.000"
              : displayGpa(best)}
          </strong>
        </p>
        <div
          aria-hidden="true"
          className="relative my-3 h-2 rounded-full bg-border"
        >
          <div
            className="h-full rounded-full bg-teal-700"
            style={{ width: best * 25 + "%" }}
          />
          <div
            className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-primary"
            style={{ left: target * 25 + "%" }}
          />
        </div>
        <p className="text-control">
          {minimum === null
            ? t(
                "Even straight A’s cannot bring a lower GPA to exactly 4.000 in a finite number of semesters.",
                "已有低于 4.0 的成绩时，即使后续全部拿 A，累计 GPA 也只能接近 4.000。",
              )
            : minimum === 0
              ? t(
                  "Your starting GPA already meets this goal.",
                  "当前 GPA 已达到目标。",
                )
              : minimum === 1
                ? t(
                    "You could reach this goal in one semester.",
                    "最快可在 1 个学期后达到目标。",
                  )
                : t(
                    "At least " + minimum + " semesters to reach this goal.",
                    "至少需要 " + minimum + " 个学期达到目标。",
                  )}
        </p>
      </div>
      <p className="text-meta text-muted-foreground">
        {t(
          "Estimates are displayed to three decimals. The goal uses unrounded values.",
          "结果显示至小数点后三位。是否达标按舍入前的数值判断。",
        )}
      </p>
    </section>
  );
}

export function Predictions({
  account,
  locale,
  plan,
  total,
}: {
  account: string | null;
  locale: Locale;
  plan: Plan;
  total: GpaSummary;
}) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const key =
    "course-atlas:gpa:goal:v1:" + (account ? "account:" + account : "guest");
  const [prefs, setPrefs] = useState(() => readPrefs(key));
  const [storageError, setStorageError] = useState(false);
  const [priorHours, setPriorHours] = useState<string>();
  const [priorGrade, setPriorGrade] = useState<string>();
  const [termCount, setTermCount] = useState("1");
  const hours = priorHours ?? String(total.units);
  const grade =
    priorGrade ?? (total.gpa === null ? "0" : displayGpa(total.gpa));
  const gpa =
    priorGrade === undefined ? (total.gpa ?? 0) : numberValue(grade, 0, 4);
  const units = numberValue(hours, 0, 9999);
  const prior = gpa === null || units === null ? null : { gpa, units };
  const target = numberValue(prefs.target, 0, 4);
  const load = numberValue(prefs.load, 0.5, 99);
  const terms = numberValue(termCount, 1, 40, true);
  function setGoal(next: typeof defaults) {
    setPrefs(next);
    if (
      numberValue(next.target, 0, 4) === null ||
      numberValue(next.load, 0.5, 99) === null
    )
      return;
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }
  function restore() {
    setPriorHours(undefined);
    setPriorGrade(undefined);
  }
  const baseline = (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="flex flex-wrap items-center justify-between gap-1 text-card-title font-semibold">
        {t("Starting record", "起始成绩")}
        <Button
          size="sm"
          variant="ghost"
          className="text-primary"
          onClick={restore}
          disabled={priorHours === undefined && priorGrade === undefined}
        >
          {t("Use plan", "使用规划成绩")}
        </Button>
      </h2>
      <p className="mt-1 text-meta text-muted-foreground">
        {t(
          "Use your transcript to override these values for both estimates. Enter 0 hours to start fresh.",
          "两种试算共用这组数据，可按成绩单修改。起始学分填 0 即可从头计算。",
        )}
      </p>
      <div className="mt-4 grid items-end gap-3 min-[390px]:grid-cols-2">
        <NumberField
          locale={locale}
          label={t("Starting GPA", "起始 GPA")}
          value={grade}
          change={setPriorGrade}
          min={0}
          max={4}
          step={0.01}
        />
        <NumberField
          locale={locale}
          label={t("Prior GPA hours", "已有 GPA 学分")}
          value={hours}
          change={setPriorHours}
          min={0}
          max={9999}
          step={1}
        />
      </div>
    </section>
  );
  return (
    <>
      <TabsContent
        forceMount
        value="try"
        className="grid min-w-0 items-start gap-4 data-[state=inactive]:hidden lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
      >
        <WhatIf locale={locale} plan={plan} prior={prior} />
        {baseline}
      </TabsContent>
      <TabsContent
        value="goal"
        className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
      >
        <div className="grid min-w-0 gap-4">
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <h2 className="flex flex-wrap items-center justify-between gap-1 text-card-title font-semibold">
              {t("Set a cumulative goal", "设定累计 GPA 目标")}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  restore();
                  setGoal(defaults);
                  setTermCount("1");
                }}
              >
                <Iconify iconify="lucide:rotate-ccw" />
                {t("Reset", "重置")}
              </Button>
            </h2>
            <div className="mt-3 grid items-end gap-3 min-[390px]:grid-cols-2">
              <NumberField
                locale={locale}
                label={t("Target GPA", "目标 GPA")}
                value={prefs.target}
                change={(target) => setGoal({ ...prefs, target })}
                min={0}
                max={4}
                step={0.01}
              />
              <NumberField
                locale={locale}
                label={t("GPA hours per term", "平均每学期 GPA 学分")}
                value={prefs.load}
                change={(load) => setGoal({ ...prefs, load })}
                min={0.5}
                max={99}
                step={1}
              />
              <NumberField
                locale={locale}
                label={t("Semesters", "学期数")}
                value={termCount}
                change={setTermCount}
                min={1}
                max={40}
                step={1}
                integer
              />
              <p className="self-end text-meta text-muted-foreground">
                {storageError
                  ? t(
                      "Local save unavailable. You can still calculate.",
                      "无法在本机保存，仍可继续计算。",
                    )
                  : t(
                      "Only your goal and average hours are saved on this device.",
                      "仅在本机记住目标和平均学分。",
                    )}
              </p>
            </div>
          </section>
          {baseline}
        </div>
        {prior && target !== null && load !== null && terms !== null ? (
          <GoalResult
            locale={locale}
            projection={projectGoal({ ...prior, load, target, terms })}
            terms={terms}
            load={load}
            target={target}
          />
        ) : (
          <p role="status" className="text-control text-muted-foreground">
            {t(
              "Check the highlighted fields to see your projection.",
              "请检查标记的输入项以查看预测。",
            )}
          </p>
        )}
      </TabsContent>
    </>
  );
}
