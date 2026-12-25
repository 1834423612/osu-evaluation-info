import type {
  Content,
  ContentText,
  TDocumentDefinitions,
  TableCell,
} from "pdfmake/interfaces";
import type { StudyDocumentV2 } from "./study-export-v2.ts";
import { localizedTermCode } from "../i18n.ts";
import { reasons } from "./study-finding-copy.ts";
import { catalogSource, studySourceUrl } from "./study-source-url.ts";

type Term = StudyDocumentV2["terms"][number];
type Finding = StudyDocumentV2["findings"][number];
type Source = StudyDocumentV2["sources"][number];
type Unit = { render: () => Content; height: number };
type Section = { head: Unit; again: Unit; rows: Unit[]; whole: boolean };
type Check = { title: string; render: () => Content[] };
const unit = (render: () => Content): Unit => ({ render, height: 0 });
const latin = "WahoStudy",
  cjk = "WahoStudySC";
const ink = "#142D40",
  muted = "#405A6D",
  teal = "#00665F",
  accent = "#991C38";
const margin = 36,
  top = 44,
  bottom = 44,
  bodyHeight = 792 - top - bottom - 2;
const han = /[\p{Script=Han}\u3000-\u303f\uff01-\uffef]/u;

function language(doc: StudyDocumentV2) {
  return doc.locale ?? (doc.terms.some((t) => han.test(t.label)) ? "zh" : "en");
}
export function needsStudyCjk(doc: StudyDocumentV2) {
  return (
    language(doc) === "zh" ||
    han.test(doc.program.title + doc.program.version) ||
    doc.terms.some(
      (t) =>
        han.test(t.label) ||
        t.courses.some((c) => c.title && han.test(c.title)),
    ) ||
    doc.entryGuidance.some((g) => han.test(g.title + g.detail))
  );
}
function text(
  value: string,
  style: Partial<ContentText> & { id?: string } = {},
): ContentText {
  return {
    text: value,
    wordBreak: /\S{26}/u.test(value) ? "break-all" : "normal",
    ...style,
  };
}
function link(label: string, value: string): ContentText {
  const url = studySourceUrl(value);
  return text(
    label,
    url
      ? { link: url, decoration: "underline", color: teal }
      : { color: muted },
  );
}
function table(cells: TableCell[]): Content {
  return {
    table: { widths: [103, "*", 42, 50, 106], body: [cells] },
    layout: {
      hLineWidth: (i: number) => (i ? 0.45 : 0),
      vLineWidth: () => 0,
      hLineColor: () => "#D5DFE5",
      paddingLeft: () => 5,
      paddingRight: () => 5,
      paddingTop: () => 3,
      paddingBottom: () => 3,
    },
  };
}

function termSection(
  term: Term,
  zh: boolean,
  sources: Map<string, Source>,
): Section {
  const head = (continued: boolean) =>
    unit(() => {
      const label =
        term.label + (continued ? (zh ? " · 续" : " · continued") : "");
      const stats = [
        term.term,
        term.homeCampus,
        term.blocked
          ? zh
            ? "暂停"
            : "Blocked"
          : term.published
            ? zh
              ? "已发布"
              : "Published"
            : zh
              ? "预测"
              : "Forecast",
        (zh ? "已知 " : "Known ") + term.knownCredits,
        (zh ? "预留 " : "Reserved ") + term.reservedHours,
        (zh ? "预计总负荷 " : "Projected load ") +
          (term.totalLoad ?? (zh ? "待核" : "pending")),
      ];
      const titles = zh
        ? ["课程", "名称", "校区", "学分", "证据与来源"]
        : ["Course", "Title", "Campus", "Credits", "Evidence & source"];
      return {
        stack: [
          {
            columns: [
              text(label, { bold: true, fontSize: 11.5 }),
              {
                ...text(stats.join("   ·   "), {
                  fontSize: 8,
                  color: muted,
                  alignment: "right",
                  margin: [0, 2, 0, 0],
                }),
                width: "auto",
              },
            ],
            margin: [0, 11, 0, 4],
          },
          table(
            titles.map((title, i) => ({
              ...text(title, {
                bold: true,
                fontSize: 8.5,
                color: ink,
                alignment: i === 3 ? "right" : "left",
              }),
              fillColor: "#E8EFF3",
            })),
          ),
        ],
      };
    });
  const rows = term.courses.map((c) =>
    unit(() => {
      const source = c.sourceId ? sources.get(c.sourceId) : null;
      const origin = {
        existing: zh ? "原有" : "Existing",
        suggested: zh ? "建议" : "Suggested",
        practicum: zh ? "实践" : "Practicum",
      }[c.source];
      const marker = [origin, c.needsReview ? (zh ? "待核对" : "Check") : ""]
        .filter(Boolean)
        .join(" · ");
      const evidence: Content[] = [
        text(c.evidenceLevel, {
          font: latin,
          color: c.evidenceLevel === "known_hours" ? muted : accent,
          fontSize: 8.5,
        }),
      ];
      if (source)
        evidence.push({
          text: [
            link(
              [source.id, source.kind, source.term].join(" · "),
              source.url ?? catalogSource,
            ),
          ],
          font: latin,
          fontSize: 8,
        });
      else if (c.observedTerm)
        evidence.push(text(c.observedTerm, { fontSize: 8, color: muted }));
      const title: Content[] = [
        text(c.title || (zh ? "未提供名称" : "Title unavailable")),
      ];
      if (c.history) {
        const h = c.history;
        title.push(
          text(
            h.known
              ? [
                  h.reason,
                  h.observed + "/" + h.known,
                  ...h.observations.map((o) => o.term + " " + o.state),
                ].join(" · ")
              : (zh ? "历史不足" : "No verified history") + " · " + h.reason,
            { font: h.known ? latin : undefined, fontSize: 8, color: muted },
          ),
        );
      }
      const credits =
        c.credits !== null
          ? String(c.credits)
          : c.estimatedHours !== null
            ? "~" + c.estimatedHours
            : "—";
      return table([
        {
          stack: [
            text(c.code, {
              font: latin,
              bold: true,
              fontSize:
                c.code.length > 18 ? 6.65 : c.code.length > 13 ? 7.5 : 9,
              margin: [0, c.code.length > 13 ? 2 : 0, 0, 0],
              noWrap: true,
            }),
            text(marker, {
              color: c.needsReview ? accent : muted,
              fontSize: 8,
            }),
          ],
        },
        { stack: title },
        text(c.campus, { font: latin }),
        text(credits, { font: latin, alignment: "right" }),
        { stack: evidence },
      ]);
    }),
  );
  if (!rows.length)
    rows.push(
      unit(() =>
        text(zh ? "本学期没有排课。" : "No courses planned.", {
          margin: [5, 4, 0, 0],
          color: muted,
        }),
      ),
    );
  return { head: head(false), again: head(true), rows, whole: true };
}

function checklist(
  doc: StudyDocumentV2,
  zh: boolean,
  sources: Map<string, Source>,
): Check[] {
  const checks: Check[] = [];
  const groups = Map.groupBy(doc.findings, (f) =>
    [f.code, f.severity].join("/"),
  );
  const actions = {
    ask_advisor: zh ? "请顾问确认适用条件" : "Ask an advisor about eligibility",
    compare: zh ? "比较其他方案" : "Compare alternative plans",
    inspect: zh ? "查看课程详情" : "Inspect course details",
    retry: zh ? "重新搜索" : "Repeat the search",
    show_rule: zh ? "查阅适用规则" : "Check the applicable rule",
  };
  for (const group of groups.values()) {
    const f = group[0];
    const [topic, en, cn] = reasons[f.code];
    const collect = (key: "terms" | "courses" | "sourceIds") => [
      ...new Set(group.flatMap((i: Finding) => i[key])),
    ];
    const question = {
      entry: zh
        ? "修读前还须满足哪些条件？"
        : "Which enrollment conditions still apply?",
      offerings: zh
        ? "开课和学分以哪份目录为准？"
        : "Which catalog confirms the offering and credits?",
      campus: zh
        ? "何时可以在目标校区选课？"
        : "When may I enroll at the intended campus?",
      degree: zh
        ? "这些课程满足哪些学位要求？"
        : "Which degree requirements will these courses meet?",
      meetings: zh
        ? "哪些班次需要一起注册？"
        : "Which sections must I register for together?",
      search: zh ? "还有哪些可选路径？" : "What other routes could I consider?",
    }[topic];
    const steps = [...new Set(group.map((g) => actions[g.action]))].join(
      zh ? "、" : " and ",
    );
    checks.push({
      title: zh ? cn : en,
      render: () => {
        const details = [
          f.code,
          f.severity,
          collect("terms").join(", "),
          collect("courses").join(", "),
        ].filter(Boolean);
        const refs = collect("sourceIds")
          .map((id) => sources.get(id))
          .filter((s): s is Source => !!s);
        const links = refs.map((s) =>
          link(
            [s.id, s.campus, s.term, s.kind].join(" ") + "    ",
            s.url ?? catalogSource,
          ),
        );
        return [
          {
            text: [
              text(details.join("  ·  "), { font: latin }),
              ...(links.length
                ? []
                : [
                    zh
                      ? "   ·   暂无已验证的课程来源"
                      : "   ·   No verified course source",
                  ]),
            ],
            fontSize: 8.5,
            color: muted,
          },
          text(
            steps + (zh ? "。请问顾问，" : ". For your advisor   ") + question,
          ),
          ...(links.length ? [{ text: links, fontSize: 8.5 }] : []),
        ];
      },
    });
  }
  const seen = new Set<string>();
  for (const g of doc.entryGuidance) {
    const key = JSON.stringify([g.title, g.detail, g.source]);
    if (seen.has(key)) continue;
    seen.add(key);
    checks.push({
      title: g.title,
      render: () => [
        text(g.detail),
        {
          text: [
            link(zh ? "学院指引" : "College guidance", g.source),
            zh
              ? "     请问顾问，哪项手续适用于我的入学路径？"
              : "     For your advisor   Which steps apply to my entry route?",
          ],
          color: muted,
        },
      ],
    });
  }
  for (const r of doc.risks) {
    const key = JSON.stringify(r);
    if (seen.has(key)) continue;
    seen.add(key);
    const event = {
      missed: ["Missed course", "错过课程"],
      excludeTerm: ["Term excluded", "排除学期"],
      forceTerm: ["Fixed term", "指定学期"],
      lostOffering: ["Offering cancelled", "取消开课"],
      admissionDelayed: ["Admission delayed", "录取推迟"],
      removePin: ["Lock removed", "取消锁定"],
    }[r.event][zh ? 1 : 0];
    const destination = r.destinationTerm
      ? localizedTermCode(r.destinationTerm, zh ? "zh" : "en")
      : undefined;
    const question = destination
      ? zh
        ? "请问顾问，改到 " + destination + " 修读会影响后续课程的先修要求吗？"
        : "For your advisor   Would taking this course in " +
          destination +
          " affect prerequisites for later courses?"
      : zh
        ? "请问顾问，可在哪个学期补修？"
        : "For your advisor   When could I take this course instead?";
    const verdict = {
      incomplete: ["Unresolved", "尚无结论"],
      witness_on_time: ["On-time option found", "找到按时完成的方案"],
      witness_later: ["Later option found", "找到较晚完成的方案"],
      proved_no_in_horizon: ["No option within this window", "规划期内无解"],
      not_applicable: ["Does not apply", "不适用"],
    }[r.outcome][zh ? 1 : 0];
    checks.push({
      title: [
        r.course,
        r.term,
        r.destinationTerm ? event + " " + r.destinationTerm : event,
        verdict,
      ].join(" · "),
      render: () => [
        text(
          [
            r.course,
            r.term,
            r.event,
            r.outcome,
            r.conditionalChain ? (zh ? "条件链" : "Conditional chain") : "",
            r.affected.join(", "),
            r.provenDelayTerms === null
              ? ""
              : (zh ? "已证实推迟学期数 " : "Proven delay in terms ") +
                r.provenDelayTerms,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
        text(question, { color: muted }),
      ],
    });
  }
  return checks;
}

function searchSummary(doc: StudyDocumentV2, zh: boolean) {
  const { search } = doc.review;
  const languageIndex = zh ? 1 : 0;
  const scope = {
    degree: ["Degree requirements", "学位要求"],
    route: ["Campus route", "校区路径"],
    term: ["Term plan", "学期计划"],
    section: ["Class sections", "班次"],
  }[search.scope][languageIndex];
  const result = {
    feasible: ["a plan was found", "已找到方案"],
    infeasible: ["no plan fits these conditions", "当前条件下无解"],
    invalid_input: ["check your inputs", "请检查输入"],
    unknown: ["no conclusion yet", "尚无结论"],
    cancelled: ["search cancelled", "已取消搜索"],
  }[search.result][languageIndex];
  const notes = {
    forecast_hours: ["estimated credits", "含估算学分"],
    target_estimate: ["estimated credit target", "学分目标为估算值"],
    eligibility_unconfirmed: ["eligibility pending", "资格待核"],
    limit_not_recorded: ["unrecorded search limit", "搜索限制未记录"],
  };
  const limited = search.limitedBy.some(
    (limit) => limit !== "missing_evidence" && limit !== "catalog_partial",
  );
  return [
    scope + " · " + result,
    limited ? (zh ? "仅检查了部分选项" : "Only some options were checked") : "",
    search.limitedBy.includes("missing_evidence")
      ? zh
        ? "资料不足"
        : "Missing evidence"
      : "",
    search.limitedBy.includes("catalog_partial")
      ? zh
        ? "目录不完整"
        : "Partial catalog"
      : "",
    search.outputTruncated
      ? zh
        ? "仅展示部分结果"
        : "Only some results are shown"
      : "",
    ...doc.assumptions.map((note) => notes[note][languageIndex]),
  ]
    .filter(Boolean)
    .join("   ·   ");
}

function intro(doc: StudyDocumentV2, checks: Check[], zh: boolean): Unit {
  const r = doc.review;
  const term = (code: string | null) =>
    code ? localizedTermCode(code, zh ? "zh" : "en") : "—";
  const route = doc.terms
    .filter((t, i, a) => !i || a[i - 1].homeCampus !== t.homeCampus)
    .map((t) => t.homeCampus + " (" + t.label + ")")
    .join("  /  ");
  const coverage = {
    covered: "已覆盖",
    partial: "部分覆盖",
    unknown: "未确定",
    invalid: "无效",
  };
  const certainty = {
    conditional: "有条件",
    verified_in_scope: "范围内已核验",
    insufficient: "证据不足",
    blocked: "已阻止",
  };
  const apply = {
    acknowledge: "确认后应用",
    scenario_only: "仅供模拟",
    ready: "可以应用",
    blocked: "不可应用",
  };
  return unit(() => ({
    stack: [
      text(doc.program.title, {
        fontSize: 19,
        bold: true,
        margin: [0, 0, 0, 4],
      }),
      text(
        [
          doc.program.code,
          doc.program.career,
          (zh ? "要求版本 " : "Requirements ") + doc.program.version,
        ].join("   ·   "),
        { bold: true, color: muted, margin: [0, 0, 0, 6] },
      ),
      text(
        [
          (zh ? "目标 " : "Target ") + term(r.targetTerm),
          (zh ? "排至 " : "Planned through ") + term(r.witnessEndTerm),
          (zh ? "学分目标 " : "Credit target ") +
            (doc.degreeTarget?.credits ?? "—"),
          (zh ? "学期上限 " : "Term limit ") + doc.termCreditLimit,
        ].join("   ·   "),
      ),
      text((zh ? "主校区  " : "Home campus  ") + (route || "—")),
      text(
        (zh
          ? [
              "覆盖范围   " + coverage[r.coverage],
              certainty[r.certainty],
              apply[r.apply],
            ]
          : [
              "Coverage   " + r.coverage,
              r.certainty.replaceAll("_", " "),
              r.apply.replaceAll("_", " "),
            ]
        ).join("   ·   "),
        {
          fontSize: 10.5,
          bold: true,
          color: r.apply === "blocked" ? accent : teal,
          margin: [0, 6, 0, 2],
        },
      ),
      text(searchSummary(doc, zh), { fontSize: 8.5, color: muted }),
      {
        text: [
          link(zh ? "OSU 官方课程查询" : "OSU class search", catalogSource),
          zh
            ? "    选课前请核对资格、班次与余位。"
            : "    Confirm eligibility, sections and seats before enrolling.",
        ],
        margin: [0, 4, 0, 0],
        fontSize: 8.5,
      },
      ...(checks.length
        ? [
            text(zh ? "优先核对" : "Check first", {
              bold: true,
              color: accent,
              margin: [0, 8, 0, 2],
            }),
            ...checks.slice(0, 3).map((c, i) =>
              text(i + 1 + ".   " + c.title, {
                linkToDestination: "check" + i,
                color: teal,
                decoration: "underline",
              }),
            ),
          ]
        : []),
    ],
  }));
}

// First measure the real glyphs and wrapped table cells on an unbounded page.
// pdfmake annotates its inputs, so every render supplies a fresh object tree.
function measuredCover(cover: Unit, sections: Section[], font: string) {
  const units = [
    cover,
    ...sections.flatMap((s) => [s.head, s.again, ...s.rows]),
  ];
  const markers: number[] = [];
  const marker = (i: number) => ({
    text: ".",
    id: "measure" + i,
    fontSize: 1,
    lineHeight: 0.05,
  });
  const defaultStyle = { font, fontSize: 9.2, color: ink, lineHeight: 1.03 };
  const measure: TDocumentDefinitions = {
    pageSize: { width: 612, height: "auto" },
    pageMargins: [margin, 0, margin, 0],
    defaultStyle,
    content: [
      ...units.flatMap((u, i) => [marker(i), u.render()]),
      marker(units.length),
    ],
    pageBreakBefore(node) {
      if (node.id?.startsWith("measure"))
        markers[Number(node.id.slice(7))] = node.startPosition.top;
      return false;
    },
  };
  function paginate() {
    units.forEach((u, i) => {
      u.height = markers[i + 1] - markers[i];
      if (!(u.height > 0)) throw Error("study_pdf_measurement");
    });
    const pages: Content[][] = [[cover.render()]];
    let available = bodyHeight - cover.height;
    function advance() {
      pages.push([]);
      available = bodyHeight;
    }
    for (const section of sections) {
      const { rows, head, again } = section;
      const full = head.height + rows.reduce((n, r) => n + r.height, 0);
      if (section.whole && full <= bodyHeight && full > available) advance();
      let start = 0;
      while (start < rows.length) {
        const heading = start ? again : head;
        const firstRows = rows[start].height + (rows[start + 1]?.height ?? 0);
        if (heading.height + firstRows > available && pages.at(-1)!.length)
          advance();
        let end = start;
        let size = heading.height;
        while (end < rows.length && size + rows[end].height <= available)
          size += rows[end++].height;
        if (end === start) size += rows[end++].height;
        // Move a pair together when the last page would contain a lone row.
        if (
          end - start >= 3 &&
          end === rows.length - 1 &&
          again.height + rows[end - 1].height + rows[end].height <= bodyHeight
        )
          size -= rows[--end].height;
        pages
          .at(-1)!
          .push(
            heading.render(),
            ...rows.slice(start, end).map((r) => r.render()),
          );
        available -= size;
        start = end;
        if (start < rows.length) advance();
      }
    }
    return pages.map((stack, i): Content => ({
      stack,
      pageBreak: i ? "before" : undefined,
    }));
  }
  return { measure, paginate, defaultStyle };
}

export function studyPdfLayout(doc: StudyDocumentV2) {
  const zh = language(doc) === "zh";
  const sources = new Map(doc.sources.map((s) => [s.id, s]));
  const checks = checklist(doc, zh, sources);
  const parts = doc.terms.map((t) => termSection(t, zh, sources));
  if (checks.length) {
    const title = zh ? "复核清单" : "Review checklist";
    const heading = (continued: boolean) =>
      unit(() =>
        text(title + (continued ? (zh ? " · 续" : " · continued") : ""), {
          fontSize: 13,
          bold: true,
          color: accent,
          margin: [0, 11, 0, 4],
        }),
      );
    parts.push({
      head: heading(false),
      again: heading(true),
      whole: false,
      rows: checks.map((check, i) =>
        unit(() => ({
          stack: [
            text(i + 1 + ".   " + check.title, {
              id: "check" + i,
              bold: true,
              fontSize: 10,
              margin: [0, 0, 0, 2],
            }),
            ...check.render(),
          ],
          margin: [0, 6, 0, 2],
        })),
      ),
    });
  }
  const { measure, paginate, defaultStyle } = measuredCover(
    intro(doc, checks, zh),
    parts,
    needsStudyCjk(doc) ? cjk : latin,
  );
  const range = [...new Set([doc.terms[0]?.label, doc.terms.at(-1)?.label])]
    .filter(Boolean)
    .join(" – ");
  function finish(): TDocumentDefinitions {
    return {
      pageSize: "LETTER",
      pageMargins: [margin, top, margin, bottom],
      defaultStyle,
      info: { title: zh ? "WahO! 学业规划" : "WahO! Study plan" },
      header: text(zh ? "WahO!    /    学业规划" : "WahO!    /    Study plan", {
        bold: true,
        fontSize: 9,
        color: accent,
        margin: [margin, 18, margin, 0],
      }),
      footer: (page, count) => ({
        columns: [
          text(range),
          text(page + " / " + count, { alignment: "right" }),
        ],
        margin: [margin, 12, margin, 0],
        fontSize: 8.5,
        color: muted,
      }),
      content: paginate(),
    };
  }
  return { measure, finish };
}
