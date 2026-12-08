import { ssleSessionLabel, ssleTermLabel } from "./ssle.ts";
import type { AcademicDay } from "./academic.ts";
import type { OfficialCalendarPresentation } from "./model.ts";

type Label = [en: string, zh: string];
const holidayNames: Label[] = [
  ["Spring Break", "春假"],
  ["Autumn Break", "秋假"],
  ["Academic Winter Recess", "冬季休假"],
  ["Thanksgiving Day", "感恩节"],
  ["Thanksgiving break begins", "感恩节假期开始"],
  [
    "Indigenous People's Day/Columbus Day (observed)",
    "原住民日／哥伦布日（调休）",
  ],
  ["Presidents' Day (observed)", "总统日（调休）"],
  ["New Year's Day", "元旦"],
  ["Christmas Day", "圣诞节"],
  ["Labor Day", "劳动节"],
  ["Memorial Day", "阵亡将士纪念日"],
  ["Veterans Day", "退伍军人节"],
  ["Independence Day (observed)", "独立日（调休）"],
  ["Juneteenth National Independence Day", "六月节"],
  ["Martin Luther King Jr. Day", "马丁·路德·金纪念日"],
];
const names: Label[] = [
  ...holidayNames,
  ["First Day of Classes", "开课日"],
  ["Last Day of Classes", "最后上课日"],
  ["Reading Day", "复习日"],
  ["Commencement", "毕业典礼"],
  ["Asynchronous Learning and Civic Engagement Day", "异步学习与公民参与日"],
  ["Enrollment census date", "选课人数统计日"],
  ["Course registration opens", "选课开始"],
  ["Statement of Account available online", "可在线查看账单"],
  ["Statement of Account available", "账单已发布"],
  ["TOPP enrollment deadline", "TOPP 分期付款计划登记截止"],
  [
    "Last day to change program, plan, or campus",
    "变更专业项目、学习计划或校区截止",
  ],
  [
    "Ohio Residency for Tuition application deadline",
    "州内学费居民资格申请截止",
  ],
  [
    "Appeal deadline for Ohio Residency for Tuition",
    "州内学费居民资格申诉截止",
  ],
  [
    "Ohio Residency for Tuition Purposes online application available",
    "州内学费居民资格申请开放",
  ],
  ["Last day to petition to use Grade Forgiveness Rule", "申请成绩替换截止"],
];
const labels = new Map(names.map((item) => [item[0].toLowerCase(), item]));

function canonicalName(topic: string) {
  return topic
    .replace(/^Martin Luther King Day$/i, "Martin Luther King Jr. Day")
    .replace(/^Independence Day Observed$/i, "Independence Day (observed)")
    .replace(
      /^Appeal Deadline\s*-\s*Ohio Residency for Tuition$/i,
      "Appeal deadline for Ohio Residency for Tuition",
    );
}
const holidayKey = (name: string) =>
  canonicalName(name.trim())
    .toLowerCase()
    .replace(/ \(observed\)$/, "");
const holidayKeys = new Set(holidayNames.map(([name]) => holidayKey(name)));
export function isAcademicHolidayName(topic: string) {
  return holidayKeys.has(holidayKey(topic));
}

function translateScope(scope: string, zh: boolean) {
  if (!zh) return scope;
  return scope
    .split(",")
    .map((part) => {
      const value = part.trim();
      const term =
        /^(spring|summer|autumn) (semester|full term|term\/sessions)$/i.exec(
          value,
        );
      if (term) {
        const seasons: Record<string, string> = {
          spring: "春季",
          summer: "夏季",
          autumn: "秋季",
        };
        const periods: Record<string, string> = {
          semester: "学期",
          "full term": "全学期",
          "term/sessions": "学期及各学段",
        };
        return seasons[term[1].toLowerCase()] + periods[term[2].toLowerCase()];
      }
      const session = /^(\d+)[ -]week session (\d+)$/i.exec(value);
      if (session) return session[1] + " 周第 " + session[2] + " 学段";
      return /^sessions$/i.test(value) ? "各学段" : value;
    })
    .join("、");
}

// Only rewrite complete, recognized phrases. Each rule retains the conditions
// in its title or context. Unknown phrasing stays available verbatim.
function academicLabel(topic: string, zh: boolean) {
  const pick = (en: string, cn: string) => (zh ? cn : en);
  const name = labels.get(canonicalName(topic).toLowerCase());
  if (name) return { title: name[zh ? 1 : 0] };
  let match =
    /^(last day of classes and )?final (?:exams|examinations)(?: \((session courses may have other exam dates)\)| - (finals for session courses may be designated to other dates))?$/i.exec(
      topic,
    );
  if (match)
    return {
      title: match[1]
        ? pick("Last day of classes and final exams", "最后上课日及期末考试")
        : pick("Final exams", "期末考试"),
      detail:
        match[2] || match[3]
          ? pick(
              "Session courses may have other exam dates",
              "学段课程的考试日期可能不同",
            )
          : undefined,
    };
  match = /^last day (?:for (\d+)% refund|of (\d+)% refund period)$/i.exec(
    topic,
  );
  if (match) {
    const rate = (match[1] ?? match[2]) + "%";
    return { title: pick(rate + " refund deadline", rate + " 退款截止") };
  }
  match = /^late payment fee (assessed|increases) - (\$\d+)( total)?$/i.exec(
    topic,
  );
  if (match)
    return {
      title:
        match[1].toLowerCase() === "increases"
          ? pick("Late payment fee increases", "逾期付款费上调")
          : pick("Late payment fee assessed", "开始收取逾期付款费"),
      detail: match[3]
        ? pick(match[2] + " total", "总额 " + match[2])
        : match[2],
    };
  match =
    /^Late Registration Fee \((\$\d+)\) and Late Course Add Fee \((\$\d+) per course(?: added)?\) assessed$/i.exec(
      topic,
    );
  if (match)
    return {
      title: pick(
        "Late registration and course add fees",
        "开始收取逾期注册和加课费",
      ),
      detail: pick(
        match[1] + " for registration, " + match[2] + " per course added",
        "注册 " + match[1] + "，每加一门课 " + match[2],
      ),
    };
  if (
    /^Last day to register for audit \(all students\) or pass\/non-pass \(undergraduate students only\) options for a course$/i.test(
      topic,
    )
  )
    return {
      title: pick(
        "Audit or pass/non-pass deadline",
        "旁听或通过／不通过选项截止",
      ),
      detail: pick(
        "Audit open to all students · Pass/non-pass for undergraduates only",
        "旁听适用于所有学生，通过／不通过仅限本科生",
      ),
    };
  match =
    /^Last (?:day|date) to (add|drop) a course without (?:a petition|petitioning)$/i.exec(
      topic,
    );
  if (match)
    return {
      title:
        match[1].toLowerCase() === "add"
          ? pick("Add without a petition", "无需特别申请的加课截止")
          : pick("Drop without a petition", "无需特别申请的退课截止"),
    };
  if (
    /^Last day to add (?:a )?course (?:online|using online registration) and without instructor['’]s written permission$/i.test(
      topic,
    )
  )
    return {
      title: pick("Online course add deadline", "在线加课截止"),
      detail: pick(
        "Without the instructor’s written permission",
        "无需任课教师书面许可",
      ),
    };
  if (
    /^Last day to drop a course (?:online|using online registration) and without receiving a ["“]W["”] on record$/i.test(
      topic,
    )
  )
    return {
      title: pick("Online course drop deadline", "在线退课截止"),
      detail: pick("Without a W on the academic record", "成绩单不记 W"),
    };
  if (
    /^initial tuition and fee payment deadline; subsequent deadlines on statement of account$/i.test(
      topic,
    )
  )
    return {
      title: pick("Initial tuition and fees due", "首期学杂费到期"),
      detail: pick(
        "Subsequent deadlines are on the Statement of Account",
        "后续付款截止日期见个人账单",
      ),
    };
  match =
    /^Students with an unpaid balance for prior terms (?:will be )?dropped from (spring|summer|autumn) courses$/i.exec(
      topic,
    );
  if (match) {
    const term = match[1][0].toUpperCase() + match[1].slice(1).toLowerCase();
    return {
      title: pick(
        term + " courses dropped for unpaid balances",
        translateScope(term + " semester", true) + "课程因欠费被退选",
      ),
      detail: pick(
        "Applies to unpaid balances from prior terms",
        "适用于仍欠以往学期费用的学生",
      ),
    };
  }
  match =
    /^Last day to petition to use Grade Forgiveness Rule - for a (spring|summer) class forgiving a previously completed OSU class( \(5 p\.m\.\))?$/i.exec(
      topic,
    );
  if (match) {
    const deadline = match[2] ? pick(" · 5 p.m.", " · 下午 5 点") : "";
    return {
      title: pick("Grade forgiveness petition deadline", "申请成绩替换截止"),
      detail:
        pick(
          "For a " +
            match[1].toLowerCase() +
            " course replacing a previously completed OSU course",
          (match[1].toLowerCase() === "spring" ? "春季" : "夏季") +
            "课程须用于替换此前已修完的 OSU 课程",
        ) + deadline,
    };
  }
  if (
    /^Ohio Residency for Tuition Application Deadline - online form and all requested documentation$/i.test(
      topic,
    )
  )
    return {
      title: pick(
        "Ohio residency application deadline",
        "州内学费居民资格申请截止",
      ),
      detail: pick(
        "Submit the online form and all requested documents",
        "提交在线表格及全部所需材料",
      ),
    };
  if (
    /^Last day to do a program, plan or campus change - effective date must be before the first day of the term$/i.test(
      topic,
    )
  )
    return {
      title: pick(
        "Program, plan or campus change deadline",
        "变更专业项目、学习计划或校区截止",
      ),
      detail: pick(
        "Change must take effect before the term starts",
        "变更须在学期开始前生效",
      ),
    };
  if (
    /^Census Date - 15th Day Reporting \(the University reserves the right to refuse registration and\/or fee payment after this date\.?\)$/i.test(
      topic,
    )
  )
    return {
      title: pick("Enrollment census (day 15)", "第 15 天选课人数统计"),
      detail: pick(
        "After this date the university may refuse registration or fee payment",
        "此后学校可能拒绝受理注册或缴费",
      ),
    };
  if (
    /^Registration Opens- refer to Buckeye Link for enrollment appointment$/i.test(
      topic,
    )
  )
    return {
      title: pick("Registration opens", "选课开始"),
      detail: pick(
        "Check Buckeye Link for your enrollment appointment",
        "个人选课时段请查看 Buckeye Link",
      ),
    };
  if (
    /^Outstanding Debt and Enrollment - students with an unpaid balance for prior terms will be dropped from their Summer courses$/i.test(
      topic,
    )
  )
    return {
      title: pick(
        "Summer courses dropped for unpaid balances",
        "夏季课程因欠费被退选",
      ),
      detail: pick(
        "Applies to unpaid balances from prior terms",
        "适用于仍欠以往学期费用的学生",
      ),
    };
  if (
    /^Initial Tuition, Fee and University Residences and Dining Services Payment Deadline - unpaid accounts subject to a late fee beyond this point - subsequent deadlines listed on Statement of Account$/i.test(
      topic,
    )
  )
    return {
      title: pick(
        "Initial tuition, fees, housing and dining payment due",
        "首期学杂费、校内住宿及餐费到期",
      ),
      detail: pick(
        "Unpaid accounts are subject to late fees. See your Statement of Account for subsequent deadlines.",
        "逾期未付可能产生滞纳金，后续截止日期见个人账单",
      ),
    };
  return undefined;
}

function closureText(
  noClasses: boolean,
  offices: string | undefined,
  zh: boolean,
) {
  const facts = [];
  if (noClasses) facts.push(zh ? "停课" : "No classes");
  if (offices)
    facts.push(
      offices.toLowerCase() === "open"
        ? zh
          ? "办公室开放"
          : "offices open"
        : zh
          ? "办公室关闭"
          : "offices closed",
    );
  return facts.join(zh ? "，" : ", ");
}

export function formatAcademicDay(
  day: AcademicDay,
  options?: OfficialCalendarPresentation,
) {
  if (day.ssle) {
    const { action, term, session, time, timeZoneLabel } = day.ssle;
    const locale = options?.locale ?? "en";
    const label = (
      locale === "zh"
        ? {
            opens: "SSLE 问卷开放",
            closes: "SSLE 问卷截止",
            reports: "SSLE 教师报告发布",
          }
        : {
            opens: "SSLE surveys open",
            closes: "SSLE surveys close",
            reports: "SSLE instructor reports available",
          }
    )[action];
    const scope = [
      ssleTermLabel(term, locale),
      ssleSessionLabel(session, locale),
      time && [time, timeZoneLabel].filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      title: options?.mode === "original" ? day.title : label,
      officialScope: scope,
      description: [label, scope, "OSU University Registrar"].join("\n"),
    };
  }
  if (options?.mode !== "concise")
    return { title: day.title, description: "OSU University Registrar" };
  const zh = options.locale === "zh";
  const [topic, ...rest] = day.title.split("|");
  const scope = translateScope(rest.join("|").trim(), zh);
  // Split only an explicitly stated closure, never arbitrary punctuation.
  const closure =
    /^(.*?)(?:;\s*|\s+[-—–]\s+)(?:(no classes)(?:,\s*)?)?(?:offices? (open|closed))?$/i.exec(
      topic.trim(),
    );
  const action = (closure ? closure[1] : topic).trim();
  const impact = closureText(Boolean(closure?.[2]), closure?.[3], zh);
  const local = academicLabel(action, zh);
  const title = local?.title ?? day.content?.text ?? action;
  const secondary = day.content?.secondaryText;
  // If a supplied label abbreviates an unfamiliar condition, keep the full
  // canonical action visible in the secondary line as well as in event details.
  const needsAction = !local && title.toLowerCase() !== action.toLowerCase();
  const context = [
    impact,
    local?.detail,
    needsAction ? action : undefined,
    scope,
  ];
  if (secondary) {
    // Only whole tokens can represent a repeated phrase: session 1 and
    // session 10 remain distinct. Retain meaningful currency and percent signs.
    const words = (text: string) =>
      " " +
      (text.toLowerCase().match(/[\p{L}\p{N}]+|[%$£€]/gu) ?? [])
        .filter((word) => word !== "and")
        .join(" ") +
      " ";
    const known = [day.title, title, ...context]
      .filter((part): part is string => !!part)
      .map(words);
    const additional: string[] = [];
    for (const phrase of secondary.split(/\.\s+(?=[A-Z])/)) {
      const normalized = words(phrase);
      if (
        normalized.trim() &&
        !known.some((text) => text.includes(normalized))
      ) {
        additional.push(phrase);
        known.push(normalized);
      }
    }
    // Separately identify source wording, including a scope that differs
    // from what the Registrar published. Its exact text remains in the detail.
    if (additional.length)
      context.push(
        (zh ? "OSU 校历补充：" : "OSU Content: ") + additional.join(". "),
      );
  }
  const officialScope = context.filter(Boolean).join(" · ");
  const details = [officialScope];
  details.push(
    (zh ? "OSU 注册办公室原文：" : "OSU University Registrar: ") + day.title,
  );
  return {
    title,
    ...(officialScope && { officialScope }),
    description: details.filter(Boolean).join("\n"),
  };
}
