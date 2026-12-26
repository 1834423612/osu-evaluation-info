import { localizedCampus, localizedTermCode, type Locale } from "../i18n.ts";
import { refCodeParts, referenceCampuses } from "./reference-model.ts";
import type { StudyInput, StudyPlan } from "./reference-solver.ts";
import type { Finding, ReviewCode } from "./study-assessment.ts";
import { reasons } from "./study-finding-copy.ts";
import { studyExportV2, type StudyDocumentV2 } from "./study-export-v2.ts";
import { studySourceUrl } from "./study-source-url.ts";
import type { StudyRisk } from "./study-risk.ts";

type Risk = StudyDocumentV2["risks"][number];
type Evidence = Pick<
  StudyDocumentV2,
  "terms" | "sources" | "entryGuidance" | "review" | "risks"
> & { windows?: readonly StudyRisk[] };
type Pair = { course: string; term: string };
export type Explanation = {
  code: ReviewCode | "event";
  event?: Risk["event"];
  destinationTerm?: string;
  pairs: Pair[];
  title: string;
  basis: string;
  impact: string;
  next: string;
  question: string;
  sources: string[];
};
const validTerm = (value: string) =>
  typeof value === "string" && /^1\d{2}[248]$/.test(value);
const validCourse = (value: string) =>
  typeof value === "string" && !!refCodeParts(value);
const unique = (values: string[]) => [...new Set(values)];
const urls = (values: (string | undefined)[]) =>
  unique(values.flatMap((v) => (v && studySourceUrl(v) === v ? [v] : [])));

function copy(locale: Locale) {
  const t = (en: string, zh: string) => (locale === "zh" ? zh : en);
  const term = (value: string) => localizedTermCode(value, locale);
  const incomplete = t(
    "This analysis is incomplete. Other arrangements may still work.",
    "本次分析未完成，仍可能有其他排法。",
  );
  const meanings: Record<ReviewCode, [string, string]> = {
    forecast_only: [
      t("A projected offering can change.", "预测开课仍可能调整。"),
      t(
        "When can I confirm that these courses will be offered?",
        "什么时候可以确认这些课是否开设？",
      ),
    ],
    rule_conflict: [
      t(
        "Eligibility depends on which rule applies.",
        "能否修读取决于适用的规则。",
      ),
      t(
        "Which version of the enrollment rule applies to my intended term?",
        "我计划修读的学期适用哪个版本的选课规则？",
      ),
    ],
    rule_incomplete: [
      t(
        "One or more enrollment conditions still need verification.",
        "仍有修读条件待核实。",
      ),
      t(
        "Which prerequisites must I finish first, and which courses can I take together?",
        "哪些先修课须提前完成，哪些可以同修？",
      ),
    ],
    degree_unmapped: [
      t(
        "The plan cannot verify all degree requirements.",
        "方案尚无法核实全部学位要求。",
      ),
      t(
        "Which requirements still need confirmation in my degree audit?",
        "学位审核中还有哪些要求需确认？",
      ),
    ],
    entry_pending: [
      t("An admission step may affect enrollment.", "录取手续可能影响选课。"),
      t(
        "Which admission steps apply to my situation, and when should I complete them?",
        "我需要办理哪些录取手续，应在什么时候完成？",
      ),
    ],
    specialization_pending: [
      t(
        "Some courses may require an effective specialization.",
        "部分课程可能要求专业方向已生效。",
      ),
      t(
        "When can my specialization take effect, and which courses require it?",
        "我的专业方向何时能生效，哪些课程需要等到生效后才能选？",
      ),
    ],
    standing_unknown: [
      t("Class standing has not been verified.", "尚未确认年级资格。"),
      t(
        "Which credits count toward standing before registration?",
        "注册前哪些学分计入年级资格？",
      ),
    ],
    visit_review: [
      t(
        "An offering at another campus may require approval.",
        "跨校选课可能需要许可。",
      ),
      t(
        "What approval do I need for courses at another campus, and how would billing and home-campus status be determined?",
        "跨校修课需要哪些许可，学费和主校区归属如何确定？",
      ),
    ],
    visit_blocked: [
      t(
        "The campus rules conflict with the proposed placement.",
        "当前安排与校区规则冲突。",
      ),
      t(
        "Which campus or term would meet the enrollment rules?",
        "改在哪个校区或学期修读能符合条件？",
      ),
    ],
    hours_unknown: [
      t("The total workload is still uncertain.", "总负荷仍待核实。"),
      t(
        "How many credits should count toward the term limit?",
        "应有多少学分计入学期上限？",
      ),
    ],
    load_exceeded: [
      t("The proposed load needs a capacity check.", "安排的负荷需要复核。"),
      t(
        "Which course could I move to remain within my credit limit?",
        "可以调整哪门课以符合学分上限？",
      ),
    ],
    last_window: [
      t(
        "There may be little room to move this course.",
        "这门课可调整的余地可能有限。",
      ),
      t(
        "Which earlier term would keep the next course available?",
        "提前到哪个学期可以保留后续课程的机会？",
      ),
    ],
    no_alternate_found: [
      t("No alternative has been verified yet.", "尚未核实其他可行排法。"),
      t(
        "What alternative can I try if this term does not work?",
        "如果这个学期修不了，还有哪些替代安排？",
      ),
    ],
    search_incomplete: [
      incomplete,
      t(
        "Which constraints should I confirm before trying another schedule?",
        "重新排课前应先确认哪些限制条件？",
      ),
    ],
    section_unverified: [
      t(
        "Meeting times, links or seats remain unconfirmed.",
        "时间、联动班次或余位尚未核实。",
      ),
      t(
        "Which sections must I register for together?",
        "哪些班次必须一起注册？",
      ),
    ],
    existing_conflict: [
      t(
        "A conflict with the existing plan needs review.",
        "已有安排存在待处理的冲突。",
      ),
      t(
        "Which existing placement should I review first?",
        "应先核对哪项已有安排？",
      ),
    ],
    transition_review: [
      t(
        "Eligibility may change with the effective term.",
        "生效学期可能影响修读资格。",
      ),
      t(
        "Which transition rules and deadlines apply to my plan?",
        "我的安排适用哪些过渡规则和截止日期？",
      ),
    ],
    prerequisite_unmet: [
      t(
        "Check eligibility before moving this course. A later term alone may not help.",
        "调整学期前先核对选课资格。只把课程推迟可能仍不符合条件。",
      ),
      t(
        "Which prerequisite courses or placement options satisfy this requirement?",
        "哪些先修课或分级方式能满足这项要求？",
      ),
    ],
    credit_shortfall: [
      t(
        "The plan does not yet cover the credit target.",
        "当前方案尚未覆盖学分目标。",
      ),
      t(
        "What credits are still needed for my degree?",
        "完成学位还需要补哪些学分？",
      ),
    ],
    source_unavailable: [
      t(
        "The available evidence is insufficient for a conclusion.",
        "现有资料不足以得出结论。",
      ),
      t(
        "Which official record should I consult to verify this requirement?",
        "应查阅哪份官方资料来核实这项要求？",
      ),
    ],
  };
  const actions: Record<Finding["action"], string> = {
    ask_advisor: t(
      "Confirm the policy with an advisor.",
      "向顾问确认适用政策。",
    ),
    inspect: t(
      "Check the catalog and your degree audit.",
      "核对课程目录和学位审核。",
    ),
    retry: t("Retry the search before deciding.", "决定前重新搜索。"),
    compare: t("Compare another term.", "试算其他学期。"),
    show_rule: t(
      "Check the current rule before registration.",
      "注册前核对现行规则。",
    ),
  };
  return { t, term, incomplete, meanings, actions };
}

function scheduled(doc: Evidence) {
  return doc.terms.flatMap((t) =>
    validTerm(t.term)
      ? t.courses.flatMap((c) =>
          validCourse(c.code)
            ? [
                {
                  course: c.code,
                  term: t.term,
                  source: c.sourceId,
                  campus: c.campus,
                  home: t.homeCampus,
                },
              ]
            : [],
        )
      : [],
  );
}
function references(doc: Evidence, ids: readonly string[]) {
  return urls(
    doc.sources
      .filter((s) => ids.includes(s.id) && /^s[1-9]\d*$/.test(s.id))
      .map((s) => s.url),
  );
}
function describeRisk(
  r: Risk,
  locale: Locale,
  doc: Evidence,
): Explanation | undefined {
  const sameTrial = (x: Risk) =>
    x.course === r.course &&
    x.term === r.term &&
    x.event === r.event &&
    x.destinationTerm === r.destinationTerm &&
    x.outcome === r.outcome;
  const matching = doc.risks.find(sameTrial);
  const rows = scheduled(doc);
  const current = rows.find((x) => x.course === r.course && x.term === r.term);
  if (!current || !matching) return;
  const destination = matching.destinationTerm;
  if (
    r.event === "forceTerm"
      ? !destination ||
        !validTerm(destination) ||
        !doc.terms.some((t) => t.term === destination)
      : destination !== undefined
  )
    return;
  const { t, term, incomplete } = copy(locale);
  const label = {
    missed: t("Missed course", "错过课程"),
    lostOffering: t("Offering cancelled", "取消开课"),
    forceTerm: t("Fixed term", "指定学期"),
    excludeTerm: t("Excluded term", "排除学期"),
    admissionDelayed: t("Delayed admission", "录取推迟"),
    removePin: t("Removed lock", "解除锁定"),
  }[r.event];
  if (typeof label !== "string") return;
  const places = rows.filter(
    (x) => matching.affected.includes(x.course) && x.course !== current.course,
  );
  const root = { term: current.term, course: current.course };
  const scope =
    current.course +
    " · " +
    term(current.term) +
    (destination ? " → " + term(destination) : "");
  const delay = matching.provenDelayTerms;
  const later = Number.isSafeInteger(delay) && delay !== null && delay > 0;
  const result = {
    witness_on_time: t(
      "A recalculated plan fits the target term under these assumptions.",
      "在这些假设下，重算找到符合目标学期的排法。",
    ),
    witness_later: later
      ? t(
          "A later plan was found. The verified delay is " + delay + " terms.",
          "找到较晚完成的排法，已核实推迟 " + delay + " 个学期。",
        )
      : t(
          "A later plan was found. The minimum delay is unknown.",
          "找到较晚完成的排法，最短推迟时间未知。",
        ),
    proved_no_in_horizon: t(
      "No complete plan is possible within this planning window under the tested conditions.",
      "按本次试算条件，在当前规划期内没有完整排法。",
    ),
    incomplete,
    not_applicable: t(
      "This scenario does not apply to the current plan.",
      "此情景不适用于当前方案。",
    ),
  }[matching.outcome];
  if (typeof result !== "string") return;
  const uncertain =
    matching.outcome === "incomplete" || matching.outcome === "not_applicable";
  const scenario = doc.windows?.find(sameTrial);
  const earlier = uncertain
    ? undefined
    : scenario?.validatedTerms
        .filter(
          (k) =>
            validTerm(k) &&
            k < r.term &&
            scenario.candidateTerms.includes(k) &&
            !scenario.unexploredTerms.includes(k) &&
            !scenario.ruledOutTerms?.includes(k) &&
            doc.terms.some((t) => t.term === k),
        )
        .sort()
        .at(-1);
  const laterCourses = unique(places.map((p) => p.course));
  const impact =
    uncertain || !laterCourses.length
      ? result
      : result +
        " " +
        (matching.conditionalChain
          ? t("Possible downstream courses", "可能关联的后续课")
          : t("Downstream courses to check", "需核实的后续课")) +
        " · " +
        laterCourses.join(", ");
  const next = earlier
    ? t(
        "For planning in advance only, compare the verified option in " +
          term(earlier) +
          ".",
        "仅供事前规划，可比较已核验的 " + term(earlier) + " 排法。",
      )
    : uncertain
      ? t(
          "Check the assumptions and run the analysis again.",
          "核对假设后重新分析。",
        )
      : t(
          "Review downstream requirements with an advisor.",
          "向顾问核对后续课程要求。",
        );
  return {
    code: "event",
    event: r.event,
    ...(destination && { destinationTerm: destination }),
    title: label,
    basis: scope + " · " + t("Scenario analysis", "情景试算"),
    impact,
    next,
    question:
      scope +
      " · " +
      (r.event === "missed"
        ? t(
            "If I miss this course, how can I still meet the prerequisites for later courses?",
            "如果错过这门课，怎样才能满足后续课程的先修要求？",
          )
        : r.event === "admissionDelayed"
          ? t(
              "If my admission is delayed, when can I enroll in this course?",
              "如果录取推迟，我何时能选这门课？",
            )
          : t(
              "If the schedule changes, how can I still meet the prerequisites for later courses?",
              "若课程安排有变，怎样才能满足后续课程的先修要求？",
            )),
    pairs: [root],
    sources: references(doc, current.source ? [current.source] : []),
  };
}

/** Render only typed, cross-referenced facts. Never interpolate issue details,
 * teacher or student names, report titles, error strings, or source labels. */
export function explainFinding(
  finding: Finding | Risk,
  locale: Locale,
  publicEvidence: Evidence,
): Explanation {
  const doc = publicEvidence;
  if ("event" in finding) {
    const rendered = describeRisk(finding, locale, doc);
    if (rendered) return rendered;
  }
  const f =
    "code" in finding && Object.hasOwn(reasons, finding.code)
      ? finding
      : undefined;
  const code = f?.code ?? "source_unavailable";
  const { t, term, meanings, actions } = copy(locale);
  const [impact, prompt] = meanings[code];
  const title = reasons[code][locale === "zh" ? 2 : 1];
  const rows = scheduled(doc).filter(
    (c) =>
      f?.courses.includes(c.course) &&
      (!f.terms.length || f.terms.includes(c.term)),
  );
  const pairs = [
    ...new Map(
      rows.map(({ course, term }) => [term + "|" + course, { course, term }]),
    ).values(),
  ];
  const terms = doc.terms
    .filter((r) => validTerm(r.term) && f?.terms.includes(r.term))
    .map((r) => r.term);
  const ids = rows.flatMap((r) =>
    r.source && f?.sourceIds.includes(r.source) ? [r.source] : [],
  );
  const policy =
    code === "entry_pending" ||
    code === "specialization_pending" ||
    code === "transition_review";
  const sources = policy
    ? urls(doc.entryGuidance.map((e) => e.source))
    : references(doc, ids);
  const limited =
    code === "search_incomplete" &&
    doc.review.search.limitedBy.includes("time");
  const observed =
    code === "forecast_only"
      ? unique(
          doc.sources.flatMap((s) =>
            ids.includes(s.id) &&
            validTerm(s.term) &&
            referenceCampuses.includes(s.campus) &&
            s.url &&
            sources.includes(s.url)
              ? [localizedCampus(s.campus, locale) + " · " + term(s.term)]
              : [],
          ),
        )
      : [];
  const basis = limited
    ? t("The search reached its time limit.", "搜索已到时间上限。")
    : observed.length
      ? t("Observed offerings", "已观察到的开课记录") +
        " · " +
        observed.join(", ")
      : policy
        ? t(
            "Check the admission guidance for this program.",
            "请核对本专业的准入指引。",
          )
        : pairs.length
          ? t("Linked to the scheduled courses below.", "对应下列学期和课程。")
          : terms.length
            ? terms.map(term).join(", ")
            : t("Flagged in the current plan review.", "当前方案复核时标记。");
  const focus = unique(
    rows.map((p) => {
      const campus =
        code === "visit_review" &&
        p.home !== p.campus &&
        referenceCampuses.includes(p.campus) &&
        referenceCampuses.includes(p.home)
          ? " · " +
            t("home ", "归属校区 ") +
            localizedCampus(p.home, locale) +
            t(", offered by ", "，开课校区 ") +
            localizedCampus(p.campus, locale)
          : "";
      return p.course + " (" + term(p.term) + campus + ")";
    }),
  ).slice(0, 3);
  const context = focus.length ? focus : terms.slice(0, 3).map(term);
  const question = [...context, prompt].join(" · ");
  return {
    code,
    title,
    basis,
    impact,
    next:
      f && Object.hasOwn(actions, f.action)
        ? actions[f.action]
        : actions.inspect,
    question,
    sources,
    pairs,
  };
}

export function explainStudy(
  input: StudyInput,
  preview: StudyPlan,
  locale: Locale,
) {
  const doc = studyExportV2(input, preview, locale);
  // Free-text additions and historical attempts have no role in the questions.
  const known = new Set(
    [input.catalog, ...(input.catalogs ?? [])].flatMap((c) =>
      c.offerings.map((o) => o.code),
    ),
  );
  const terms = doc.terms.map((t) => ({
    ...t,
    courses: t.courses.filter((c) => known.has(c.code)),
  }));
  const evidence = { ...doc, terms, windows: preview.risks };
  const priority = { block: 0, review: 1, risk: 2, info: 3 };
  const findings: Finding[] = doc.findings
    .slice()
    .sort((a, b) => priority[a.severity] - priority[b.severity]);
  if (
    doc.entryGuidance.length &&
    !findings.some((f) => f.code === "entry_pending")
  )
    findings.push({
      id: "",
      code: "entry_pending",
      terms: [],
      courses: [],
      sourceIds: [],
      action: "ask_advisor",
      severity: "review",
    });
  const results: Explanation[] = [];
  for (const group of Map.groupBy(findings, (f) => f.code).values()) {
    const merged = {
      ...group[0],
      terms: unique(group.flatMap((f) => f.terms)),
      courses: unique(group.flatMap((f) => f.courses)),
      sourceIds: unique(group.flatMap((f) => f.sourceIds)),
    };
    // Filter each placed row before merging the term and course lists. A term
    // mentioned in one alert cannot be assigned to a second alert's course.
    const scoped = terms.map((t) => ({
      ...t,
      courses: t.courses.filter((c) =>
        group.some(
          (f) =>
            f.courses.includes(c.code) &&
            (!f.terms.length || f.terms.includes(t.term)),
        ),
      ),
    }));
    results.push(
      explainFinding(merged, locale, { ...evidence, terms: scoped }),
    );
  }
  const seen = new Set<string>();
  for (const row of doc.risks) {
    const key = [row.course, row.term, row.event, row.destinationTerm].join(
      "|",
    );
    if (seen.has(key) || !known.has(row.course)) continue;
    seen.add(key);
    results.push(explainFinding(row, locale, evidence));
  }
  return results;
}
