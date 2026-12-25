import sources from "./college-entry-snapshot.json" with { type: "json" };
import { rule } from "./college-entry-rules.ts";
import type { RefProgram } from "./reference-model.ts";

const signals: Record<string, [string, string]> = {
  session: ["module or information session", "线上模块或说明会"],
  application: ["application", "申请"],
  advising: ["advising", "顾问面谈"],
  portfolio: ["portfolio", "作品集"],
  audition: ["audition", "试演"],
  interview: ["interview", "面试"],
  exam: ["exam", "考试"],
  premajor: ["pre-major status", "预专业身份"],
  prerequisites: ["prerequisites", "先修课"],
  gpa: ["GPA", "GPA"],
};

// Resolve catalog abbreviations at the college level. New majors inherit
// the matched school headings without joining against a list of major codes.
function schoolName(name: string) {
  const normalized = name
    .toLowerCase()
    .replaceAll("&", " and ")
    .replace(/[^a-z ]/g, " ")
    .replace(
      /\b(undergraduate|fisher|john glenn|col|college|knowlton|school|division|of|and)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  const aliases: Record<string, string> = {
    agriculture: "food agricultural environmental sciences",
    "environment natural resource": "environment natural resources",
    "health rehabilitation sci": "health rehabilitation sciences",
    "chase center civ culture soc": "chase center for civics culture society",
  };
  return aliases[normalized] ?? normalized;
}
export function schoolEvidence(college: string) {
  const target = schoolName(college);
  return (["current", "transfer"] as const).flatMap((kind) => {
    const rows = sources[kind].filter((s) => schoolName(s.name) === target);
    if (rows.length !== 1) return [];
    const terms = rows[0].signals.map((id) => signals[id]).filter(Boolean);
    if (!terms.length) return [];
    const current = kind === "current";
    return [
      rule(
        "directory-" + kind,
        sources.urls[kind],
        current
          ? "Current Columbus students · OSU directory"
          : "External transfers · OSU directory",
        current ? "Columbus 在校生 · OSU 目录" : "外校转学生 · OSU 目录",
        `OSU’s ${rows[0].name} section mentions ${terms.map(([en]) => en).join(", ")}. These topics are automatically extracted across the school. Check which apply to this major.`,
        `自动提取的学院级核对项包括${terms.map(([, zh]) => zh).join("、")}。请在原文 ${rows[0].name} 部分核对本专业适用的条件。`,
      ),
    ];
  });
}

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/\beng\b/g, "engineering")
    .replace(/\bmgmt\b/g, "management")
    .replace(/\beduc\b/g, "education")
    .replace(/\bsci\b/g, "science")
    .replace(/\b(and|of|the)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");
}
const actions: Record<string, [string, string]> = {
  application: ["a separate application", "另行申请"],
  petition: ["a petition", "提交特别申请"],
  portfolio: ["a portfolio review", "作品集审核"],
  audition: ["an audition", "试演"],
};
// Only an exact normalized catalog title can select a program-level fact.
// A specialization, a pre-major and an otherwise similar degree stay separate.
export function majorEvidence(p: RefProgram) {
  if (!p.title || (p.title === "Art" && !p.code.endsWith("-BFA"))) return [];
  const target = normalize(
    p.college === "Business" ? "Business - " + p.title : p.title,
  );
  const matches = sources.criteria.groups.flatMap((group) =>
    group.names
      .filter((name) => normalize(name) === target)
      .map((name) => ({ name, group })),
  );
  if (matches.length !== 1) return [];
  const { name, group } = matches[0];
  const action = actions[group.type];
  const description = group.majorGpa
    ? [
        "a pre-major GPA of " +
          group.gpa +
          " and a major GPA of " +
          group.majorGpa,
        "预专业 GPA " + group.gpa + "、正式专业 GPA " + group.majorGpa,
      ]
    : group.gpa
      ? ["an OSU GPA of " + group.gpa, "OSU GPA " + group.gpa]
      : group.type === "open"
        ? ["no GPA cutoff for declaration", "申报时无 GPA 门槛"]
        : action;
  if (!description) return [];
  return [
    rule(
      "major-criteria",
      sources.urls.criteria,
      "Current students · OSU entry category",
      "在校生 · OSU 申报分类",
      "University Exploration lists " +
        description[0] +
        " for " +
        name +
        ". Check program-specific instructions for your cohort.",
      "University Exploration 将 " +
        name +
        " 列为" +
        description[1] +
        "。请另核对所属年级的专业细则。",
    ),
  ];
}

function formatWindow([m1, d1, m2, d2]: number[], zh = false) {
  const month = (m: number) =>
    new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2000, m - 1, 1)),
    );
  return zh
    ? `${m1} 月 ${d1} 日至 ${m2} 月 ${d2} 日`
    : `${month(m1)} ${d1}–${month(m2)} ${d2}`;
}
export function fisherEvidence() {
  const {
    course,
    credits,
    duration,
    notice,
    gpa,
    hours,
    graded,
    windows,
    writing,
    math,
  } = sources.fisher;
  const url = sources.urls.fisher;
  return [
    rule(
      "fisher-onboarding",
      url,
      "First semester after changing to business",
      "转入 Fisher 商科后的第一学期",
      `Enroll in ${course} (${credits} ${credits === 1 ? "credit" : "credits"}) or attend the ${duration}-hour, in-person Major Change Workshop. Without the course, a registration lock remains until you complete the workshop. Look for sign-up details in your OSU email in the first ${notice} weeks.`,
      `选修 ${course}（${credits} 学分），或参加 ${duration} 小时的线下转专业研讨会（Major Change Workshop）。未选课会被加上注册锁，须参加完研讨会才能解除。开学后的前 ${notice} 周内请查收 OSU 邮箱中的报名通知。`,
    ),
    rule(
      "fisher-current",
      url,
      "Current OSU applicants",
      "OSU 在校生申请条件",
      `You need a ${gpa} OSU GPA, ${hours} credits including eligible transfer or exam credit and at least ${graded} post-high-school, letter-graded OSU credits. Earn at least ${writing.minimum} in ENGLISH 1110 or a WIL GE and ${math.minimum} in MATH 1131 or 1151 or equivalent.`,
      `须有 OSU 累计 GPA ${gpa}、共 ${hours} 学分（可含认可的转入或考试学分），其中至少 ${graded} 学分为高中毕业后在 OSU 修读的字母计分课程。ENGLISH 1110 或 WIL 通识课须达 ${writing.minimum}，MATH 1131、1151 或等效课须达 ${math.minimum}。`,
    ),
    rule(
      "fisher-windows",
      url,
      "Online application windows for current students",
      "校内网申时间",
      `For autumn admission apply ${formatWindow(windows.autumn)}, for spring ${formatWindow(windows.spring)} and for summer ${formatWindow(windows.summer)}. Meeting the criteria does not guarantee admission.`,
      `申请秋季入读为 ${formatWindow(windows.autumn, true)}，春季为 ${formatWindow(windows.spring, true)}，夏季为 ${formatWindow(windows.summer, true)}。满足条件仍需审核。`,
    ),
  ];
}
