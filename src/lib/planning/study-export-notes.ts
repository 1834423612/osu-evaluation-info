import { localizedTermCode, type Locale } from "../i18n.ts";
import type { StudyDocumentV2 } from "./study-export-v2.ts";
import { reasons } from "./study-finding-copy.ts";
import { studySourceUrl } from "./study-source-url.ts";

export type ScheduleNote = {
  kind: "campus" | "entry" | "check" | "scenario";
  title: string;
  detail: string;
  url?: string;
};

export function campusNotes(
  terms: { label: string; homeCampus: string | null }[],
  locale: Locale,
): ScheduleNote[] {
  const moves = terms.flatMap((row, i) => {
    const previous = terms[i - 1];
    return previous?.homeCampus &&
      row.homeCampus &&
      previous.homeCampus !== row.homeCampus
      ? [row.label + "   " + previous.homeCampus + " → " + row.homeCampus]
      : [];
  });
  if (!moves.length) return [];
  return [
    {
      kind: "campus",
      title: locale === "zh" ? "校区转换" : "Campus change",
      detail: moves.join("    ·    "),
    },
  ];
}

export function studyNotes(
  doc: StudyDocumentV2,
  locale: Locale,
): ScheduleNote[] {
  const notes: ScheduleNote[] = [];
  const zh = locale === "zh";
  const t = (en: string, cn: string) => (zh ? cn : en);
  const term = (code: string) => localizedTermCode(code, locale);
  for (const { title, detail, source } of doc.entryGuidance) {
    const url = studySourceUrl(source);
    notes.push({ kind: "entry", title, detail, ...(url && { url }) });
  }
  const actions = {
    ask_advisor: t("Ask an advisor about eligibility", "请顾问确认适用条件"),
    compare: t("Compare alternative plans", "比较其他方案"),
    inspect: t("Inspect course details", "查看课程详情"),
    retry: t("Repeat the search", "重新搜索"),
    show_rule: t("Check the applicable rule", "查阅适用规则"),
  };
  const groups = Map.groupBy(doc.findings, (f) =>
    [f.code, f.severity].join("/"),
  );
  for (const group of groups.values()) {
    const f = group[0];
    const list = (key: "terms" | "courses") => [
      ...new Set(group.flatMap((i) => i[key])),
    ];
    const detail = [
      [...new Set(group.map((g) => actions[g.action]))].join(
        zh ? "、" : " and ",
      ),
      list("terms").map(term).join(", "),
      list("courses").join(", "),
    ]
      .filter(Boolean)
      .join("   ·   ");
    notes.push({ kind: "check", title: reasons[f.code][zh ? 2 : 1], detail });
  }
  for (const risk of doc.risks) {
    const event = {
      missed: t("Missed course", "错过课程"),
      excludeTerm: t("Term excluded", "排除学期"),
      forceTerm: t("Fixed term", "指定学期"),
      lostOffering: t("Offering cancelled", "取消开课"),
      admissionDelayed: t("Admission delayed", "录取推迟"),
      removePin: t("Lock removed", "取消锁定"),
    }[risk.event];
    const outcome = {
      incomplete: t("Unresolved", "尚无结论"),
      witness_on_time: t("On-time option found", "找到按时完成的方案"),
      witness_later: t("Later option found", "找到较晚完成的方案"),
      proved_no_in_horizon: t("No option within this window", "规划期内无解"),
      not_applicable: t("Does not apply", "不适用"),
    }[risk.outcome];
    const target = risk.destinationTerm ? term(risk.destinationTerm) : null;
    const title = [
      risk.course,
      term(risk.term),
      target ? event + " " + target : event,
      outcome,
    ].join(" · ");
    const detail = [
      risk.conditionalChain ? t("Conditional chain", "条件链") : "",
      risk.affected.length
        ? t("Affected courses ", "受影响课程 ") + risk.affected.join(", ")
        : "",
      risk.provenDelayTerms === null
        ? ""
        : t("Proven delay in terms ", "已证实推迟学期数 ") +
          risk.provenDelayTerms,
      target
        ? t(
            "For your advisor   Would taking this course in " +
              target +
              " affect prerequisites for later courses?",
            "请问顾问，改到 " + target + " 修读会影响后续课程的先修要求吗？",
          )
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
    notes.push({ kind: "scenario", title, detail });
  }
  return [
    ...new Map(notes.map((note) => [JSON.stringify(note), note])).values(),
  ];
}
