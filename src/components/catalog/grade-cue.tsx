import { Iconify } from "@/components/ui/icons";
import type { GradeSignal } from "@/lib/history/grade-signal";
import { text, type Locale } from "@/lib/i18n";

export function describeGrade(
  { kind, count, letters }: GradeSignal,
  locale: Locale,
  weighted = false,
) {
  const t = (en: string, zh: string) => text(locale, en, zh);
  const share = count === null ? "" : Math.round((100 * count) / letters) + "%";
  const ratio = weighted ? share : count + "/" + letters;
  switch (kind) {
    case "high":
      return {
        label: t("A band ", "A档 ") + share,
        icon: "lucide:circle-check",
        style: {
          backgroundColor: "light-dark(#d7ffec,#103d31)",
          color: "light-dark(#006740,#4fffb3)",
        },
        explanation: t(
          "Mostly high grades · A/A− " + ratio + " (≥75%), A and B bands ≥95%.",
          "高分集中 · A/A− " + ratio + "（≥75%），A、B 两档合计 ≥95%。",
        ),
      };
    case "low":
      return {
        label: "D/E " + share,
        icon: "lucide:triangle-alert",
        style: {
          backgroundColor: "light-dark(#ffe3eb,#4b2030)",
          color: "light-dark(#be0c3a,#ff91a6)",
        },
        explanation: t(
          "D+, D and E · " + ratio + " (≥15%).",
          "低分较多 · D+、D、E 共 " + ratio + "（≥15%）",
        ),
      };
    case "withdrawals":
      return {
        label: "W " + count,
        icon: "lucide:log-out",
        style: {
          backgroundColor: "light-dark(#ffefd6,#482f14)",
          color: "light-dark(#994100,#ffb358)",
        },
        explanation: t(
          "W marks make up at least 10% of reported marks. The withdrawal rate is unknown.",
          "W 占已公开记录的一成或以上，实际退课率未知。",
        ),
      };
    case "small":
      return {
        label: t("Small sample", "样本少"),
        icon: "lucide:info",
        classes: "bg-muted text-muted-foreground",
        explanation: weighted
          ? t(
              "Less than 30 A–E marks after weighting.",
              "加权后 A–E 成绩不足 30 条。",
            )
          : t("Fewer than 30 A–E marks.", "A–E 成绩不足 30 条。"),
      };
    case "mixed":
      return {
        label: t("Mixed marks", "混合记号"),
        icon: "lucide:info",
        classes: "bg-muted text-muted-foreground",
        explanation: t(
          "At least 10% of reported marks fall outside A–E.",
          "至少一成已公开记录属于 A–E 之外的成绩记号。",
        ),
      };
    case "typical":
      return {
        label: "A/B " + share,
        icon: "lucide:chart-column",
        style: {
          backgroundColor: "light-dark(#e6efff,#1e3356)",
          color: "light-dark(#164eba,#92c9ff)",
        },
        explanation: t(
          "A and B bands · " + ratio + ", including + and −.",
          "A、B 两档共 " + ratio + "，包含加减号。",
        ),
      };
    case "none":
      return null;
  }
}

export function GradeCue({
  signal,
  locale,
  explain = false,
  weighted = false,
}: {
  signal: GradeSignal;
  locale: Locale;
  explain?: boolean;
  weighted?: boolean;
}) {
  const cue = describeGrade(signal, locale, weighted);
  if (!cue) return null;
  const badge = (
    <span
      data-grade-signal={signal.kind}
      title={cue.explanation}
      style={cue.style}
      className={
        "inline-flex shrink-0 items-center justify-center gap-1 rounded-md px-1.5 py-0.5 text-meta font-semibold whitespace-nowrap tabular-nums " +
        (cue.classes ?? "")
      }
    >
      <Iconify iconify={cue.icon} size={14} aria-hidden />
      {cue.label}
    </span>
  );
  return explain ? (
    <span className="flex items-center gap-2 text-meta leading-snug">
      {badge}
      <span>{cue.explanation}</span>
    </span>
  ) : (
    badge
  );
}
