// Offline companion to run-study-comparison.mjs. Verify every input before
// selecting display fields. No solver, examples or requests run in the page.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { degreeTarget } from "../../src/lib/planning/degree-targets.ts";
import { planningHorizon } from "../../src/lib/planning/degree-policy.ts";
import { runComparison, studyScenarios } from "./run-study-comparison.mjs";
import { summarize } from "./study-comparison.mjs";

const extras = studyScenarios.slice(1);
const usage =
  "node scripts/planning/render-study-comparison.mjs --report DEFAULT.json --out NEW.html [--cohort development|holdout|all] " +
  extras
    .map((key) => "[--" + key + " " + key.toUpperCase() + ".json]")
    .join(" ");
const periods = planningHorizon("1268", 8, false);

function official(link) {
  try {
    const u = new URL(link);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      /(^|\.)(osu|ohio-state)\.edu$/i.test(u.hostname)
    )
      return [u.href];
  } catch {
    /* Unusable source links are omitted. */
  }
  return [];
}

function displayCase(example, program) {
  const {
    id,
    code,
    title,
    college,
    version,
    versionLabel,
    sample,
    track,
    trackZh,
    assumptions,
    assumptionsZh,
    minimum,
    terms,
    units,
    milestones,
    edges,
    sources,
  } = example;
  assert(
    terms.length === 8 &&
      units.length === 8 &&
      terms.every(
        (courses, i) =>
          courses.length === units[i].length &&
          units[i].every((n) => Number.isFinite(n) && n >= 0),
      ),
    "Invalid reference credits for " + code,
  );
  const target = degreeTarget(program, "1268", versionLabel);
  return {
    id,
    code,
    title,
    college,
    version,
    versionLabel,
    sample,
    track,
    trackZh,
    assumptions,
    assumptionsZh,
    minimum,
    terms,
    units,
    milestones,
    edges,
    sources: [...new Set([...sources, target.source].flatMap(official))],
    targetSource: official(target.source)[0],
    targetNotes: target.notes,
    targetNotesZh: target.notesZh,
    degree: program.degree,
    target: target.hours,
    verified: target.verified,
    plans: {},
  };
}

function displayPlan({ plan, options }, row) {
  const issue = ({ kind, title, detail, distribution }) => ({
    kind,
    title,
    detail,
    ...(distribution && {
      distribution: {
        actual: distribution.actual,
        target: distribution.target,
        metric: distribution.metric,
        comparison: distribution.comparison,
      },
    }),
  });
  const field = plan.terms.map(({ practicum: r }) =>
    r ? { code: r.code, hours: r.hours, seminar: r.seminar } : null,
  );
  // CSE is an optional display-only proxy. The benchmark's fixed
  // quantitative definition and saved row/summary contracts are unchanged.
  const codingStack = plan.terms.reduce(
    (n, t) =>
      n +
      Math.max(
        0,
        plan.picks.filter((p) => p.term === t.term && p.code.startsWith("CSE "))
          .length - 1,
      ),
    0,
  );
  return {
    row,
    field,
    reservedHours: field.reduce((n, r) => n + (r?.hours ?? 0), 0),
    codingStack,
    blocked:
      plan.blockedByExisting === true ||
      plan.terms.some(
        (t) => t.blocked === true && plan.picks.some((p) => p.term === t.term),
      ),
    limit: options.limit,
    loads: plan.terms.map((t) => t.load),
    picks: plan.picks.map(
      ({
        code,
        term,
        observedTerm,
        credits,
        estimatedHours,
        conditional,
        review,
        prerequisites,
      }) => ({
        code,
        at: periods.indexOf(term) + 1,
        observedTerm,
        credits: credits ?? estimatedHours,
        projected: credits == null,
        conditional,
        review,
        prerequisites,
      }),
    ),
    gaps: plan.gaps.map(issue),
    checks: (plan.checks ?? []).map(issue),
    degree: (plan.degree ?? [])
      .filter((d) => ["missing", "partial", "review"].includes(d.state))
      .map(({ key, state, codes }) => ({ key, state, codes })),
  };
}

export async function renderComparison(args, examples) {
  const { values: v } = parseArgs({
    args,
    options: Object.fromEntries(
      ["report", "out", "cohort", ...extras].map((k) => [
        k,
        { type: "string" },
      ]),
    ),
  });
  const { cohort = "development", report, out } = v;
  assert(
    report && /\.html$/i.test(out) && Object.values(v).every(Boolean),
    usage,
  );
  const dir = await realpath(dirname(resolve(out)));
  const rel = relative(fileURLToPath(new URL("../../", import.meta.url)), dir);
  assert(
    rel === ".." || rel.startsWith(".." + sep),
    "Choose an output directory outside the checkout",
  );
  const cases = [],
    groups = {};
  const selected = examples.cases.filter(
    (e) => cohort === "all" || e.sample === cohort,
  );
  for (const scenario of studyScenarios) {
    const path = scenario === "default" ? report : v[scenario];
    if (!path) continue;
    const { results, rows } = await runComparison(
      ["--verify", path, "--cohort", cohort, "--scenario", scenario],
      examples,
    );
    results.forEach((result, i) => {
      if (scenario === "default")
        cases.push(displayCase(selected[i], result.program));
      const item = cases[i];
      assert(
        item.id === result.id &&
          item.degree === result.program.degree &&
          result.options.degree.target === item.target,
        "Scenario mismatch for " + item.code,
      );
      item.plans[scenario] = displayPlan(result, rows[i]);
    });
    for (const key of cohort === "all"
      ? ["all", "development", "holdout"]
      : [cohort]) {
      const subset = rows.filter(
        (_, i) => key === "all" || selected[i].sample === key,
      );
      const plans = cases
        .filter((c) => key === "all" || c.sample === key)
        .map((c) => c.plans[scenario]);
      if (subset.length)
        (groups[key] ??= {})[scenario] = {
          ...summarize(subset),
          codingStack: plans.reduce((n, p) => n + p.codingStack, 0),
          reservedHours: plans.reduce((n, p) => n + p.reservedHours, 0),
          limited: plans.filter((p) => p.row.limited).length,
        };
    }
  }
  const { edition, publication, publishedAt } = examples;
  const html = page({
    cases,
    groups,
    periods,
    edition,
    publication,
    publishedAt,
    cohort,
  });
  await writeFile(join(dir, basename(out)), html, { flag: "wx" });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  if (args.includes("--help")) console.log(usage);
  else
    try {
      const corpus = JSON.parse(
        await readFile(
          new URL("../../tests/planning/study-examples.json", import.meta.url),
          "utf8",
        ),
      );
      await renderComparison(args, corpus);
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
}

function page(model) {
  const hash = (s) =>
    "'sha256-" + createHash("sha256").update(s).digest("base64") + "'";
  const script = ("(" + browser.toString() + ")();").replaceAll("\r\n", "\n");
  const css = styles().replaceAll("\r\n", "\n");
  const payload = JSON.stringify(model).replace(
    /[<>&\u2028\u2029]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
  return (
    '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="referrer" content="no-referrer">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; style-src " +
    hash(css) +
    "; script-src " +
    hash(script) +
    '">' +
    "<title>蛙O！· 八学期排课对照</title><style>" +
    css +
    "</style></head>" +
    '<body><header></header><main></main><dialog aria-labelledby="course-heading"></dialog>' +
    '<div class="sr" role="status"></div><noscript>请启用浏览器内置脚本以查看离线报告。 Enable JavaScript to view this local report.</noscript>' +
    '<script id="data" type="application/json">' +
    payload +
    "</script><script>" +
    script +
    "</script></body></html>"
  );
}

// This function is serialized into the offline document. Build DOM nodes
// using text content even for catalog excerpts and scenario descriptions.
function browser() {
  const by = (id) => document.getElementById(id);
  const data = JSON.parse(by("data").textContent);
  let zh = true,
    cohort = data.cohort,
    scenario = "default",
    item = data.cases[0],
    view = "schedule",
    query = "",
    only = false;
  const t = (cn, en) => (zh ? cn : en);
  const sum = (n) => n.reduce((a, b) => a + b, 0);
  const number = (n) => Number(n.toFixed(2)).toString();
  const diff = (n) => (n > 0 ? "+" : "") + number(n);
  const label = (term) =>
    term
      ? t(
          "20" + term.slice(1, 3) + (term[3] === "8" ? " 秋" : " 春"),
          (term[3] === "8" ? "AU " : "SP ") + "20" + term.slice(1, 3),
        )
      : "—";
  const period = (n) =>
    n ? t("第 " + n + " 学期", "Term " + n) : t("未排入", "Absent");
  const group = (k) =>
    ({
      all: t("全部专业", "All programs"),
      development: t("开发组", "Development"),
      holdout: t("保留组", "Holdout"),
    })[k];
  const mode = (k) =>
    ({
      default: t("默认排课", "Default"),
      math: t("分散数学与统计", "Space math & statistics"),
      light: t("每学期 14 学分上限", "14-credit cap"),
      gentle: t("定量课放缓", "Gentler quantitative pace"),
      coding: t("编程课放缓", "Gentler coding pace"),
      confident: t("定量课更有把握", "Quantitative confidence"),
    })[k];
  const note = (k) =>
    ({
      default: t(
        "每学期最多 18 学分，未指定需分散的学科。",
        "Up to 18 credits per term. No subjects singled out for spacing.",
      ),
      math: t(
        "每学期最多 18 学分，MATH 和 STAT 合计至多一门。",
        "Up to 18 credits and one MATH or STAT course in total per term.",
      ),
      light: t(
        "每学期最多 14 学分，MATH、STAT、PHYSICS 合计至多一门。",
        "Up to 14 credits and one course across MATH, STAT and PHYSICS per term.",
      ),
      gentle: t(
        "每学期最多 18 学分。尽量分散定量课，未限制门数。",
        "Up to 18 credits. Favor spacing quantitative work without a course-count cap.",
      ),
      coding: t(
        "每学期最多 18 学分。尽量分散编程课，未限制门数。",
        "Up to 18 credits. Favor spacing coding work without a course-count cap.",
      ),
      confident: t(
        "每学期最多 18 学分。降低定量课在负荷评估中的权重，先修要求不变。",
        "Up to 18 credits. Quantitative work carries less weight in the workload estimate. Prerequisites still apply.",
      ),
    })[k];
  const programs = () =>
    data.cases.filter((c) => cohort === "all" || c.sample === cohort);
  const plan = () => item.plans[scenario];
  const models = Object.keys(item.plans);
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, val] of Object.entries(attrs)) {
      if (typeof val === "function") node.addEventListener(key, val);
      else if (val !== undefined) node.setAttribute(key, String(val));
    }
    for (const child of children.flat(Infinity)) {
      if (child !== undefined && child !== null && child !== false)
        node.append(child instanceof Node ? child : String(child));
    }
    return node;
  }
  const div = (cls, ...items) => el("div", { class: cls }, ...items);
  const text = (cls, ...items) => el("span", { class: cls }, ...items);
  const para = (...items) => el("p", {}, ...items);
  const muted = (...items) => text("muted", ...items);
  const bold = (...items) => el("strong", {}, ...items);
  const button = (id, click, ...content) =>
    el("button", { type: "button", id, click }, ...content);
  const fold = (name, children, open = false) =>
    el(
      "details",
      { open: open ? "" : undefined },
      el("summary", {}, name),
      children,
    );
  const list = (items) =>
    el(
      "ul",
      {},
      items.map((x) => el("li", {}, x)),
    );
  function select(id, name, choices, value, change) {
    const box = el(
      "select",
      { id, class: "d-select", change: (e) => change(e.target.value) },
      choices.map(([key, s]) => el("option", { value: key }, s)),
    );
    box.value = String(value);
    return el("label", { class: id + " control" }, text("muted", name), box);
  }
  function table(headers, rows) {
    return el(
      "table",
      { class: "d-table" },
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          headers.map((h) => el("th", { scope: "col" }, h)),
        ),
      ),
      el(
        "tbody",
        {},
        rows.map((row) =>
          el(
            "tr",
            {},
            row.map((value, i) =>
              i ? el("td", {}, value) : el("th", { scope: "row" }, value),
            ),
          ),
        ),
      ),
    );
  }

  function selectProgram(id) {
    item = data.cases.find((c) => c.id === Number(id));
    render();
    window.scrollTo(0, 0);
  }
  function filterPrograms() {
    const q = query.trim().toLocaleLowerCase();
    const matches = programs().filter((c) =>
      [c.code, c.title, c.trackZh, c.track].some((s) =>
        s?.toLocaleLowerCase().includes(q),
      ),
    );
    const box = by("list");
    box.replaceChildren(
      ...matches.map((c) =>
        el(
          "button",
          {
            id: "program-" + c.id,
            type: "button",
            "aria-current": c === item ? "true" : undefined,
            click: () => selectProgram(c.id),
          },
          bold(c.title),
          muted(c.code, " · ", group(c.sample)),
        ),
      ),
    );
    if (!matches.length)
      box.append(
        para(t("没有匹配的专业。", "No matching programs.")),
        button(
          "clear",
          () => {
            query = "";
            by("search").value = "";
            filterPrograms();
            by("search").focus();
          },
          t("清空搜索", "Clear search"),
        ),
      );
    const active = by("program-" + item.id);
    if (active)
      box.scrollTop = Math.max(0, active.offsetTop - box.clientHeight / 3);
  }

  function navigation() {
    const title = t("八学期排课对照", "Eight-term plan comparison");
    document.documentElement.lang = t("zh-CN", "en");
    document.title = title + " · WahO!";
    document.querySelector("header").replaceChildren(
      div(
        "wrap bar",
        el(
          "a",
          { class: "skip", href: "#selected" },
          t("跳到课表", "Skip to comparison"),
        ),
        text("brand", t("蛙O！", "WahO!")),
        el("h1", {}, title),
        button(
          "lang",
          () => {
            zh = !zh;
            render();
          },
          t("English", "中文"),
        ),
      ),
    );
    const scopes = Object.keys(data.groups).map((k) => [
      k,
      group(k) + " (" + data.groups[k].default.programs + ")",
    ]);
    return div(
      "controls",
      scopes.length === 1
        ? bold(scopes[0][1])
        : select("cohort", t("样本", "Sample"), scopes, cohort, (next) => {
            cohort = next;
            query = "";
            if (!programs().includes(item)) item = programs()[0];
            render();
          }),
      select(
        "program",
        t("专业", "Program"),
        programs().map((c) => [c.id, c.title + " · " + c.code]),
        item.id,
        selectProgram,
      ),
      models.length > 1 &&
        select(
          "scenario",
          t("算法情景", "Scenario"),
          models.map((m) => [m, mode(m)]),
          scenario,
          (next) => {
            scenario = next;
            render();
          },
        ),
      text("mode-note", note(scenario)),
    );
  }

  function comparison(scope) {
    const entire = scope === "sample";
    const values = (m) => {
      const p = item.plans[m];
      const s = entire ? data.groups[cohort][m] : p.row;
      return [
        entire ? s.stacked : s.stack,
        entire ? s.codingStack : p.codingStack,
        s.onTime,
        entire ? s.credits : s.actual,
        s.deficit,
        s.gaps,
      ];
    };
    const names = [
      t("定量叠课", "Quant extras"),
      t("CSE 叠课", "CSE extras"),
      t("按时", "On time"),
      t("计划学分", "Credits"),
      t("学分缺口", "Shortfall"),
      t("排课缺口", "Gaps"),
    ];
    const base = values("default");
    const rows = models.map((m) => [
      text(m === scenario ? "selected-mode" : "", mode(m)),
      ...values(m).map((value, i) => {
        const delta = value - base[i];
        return div(
          "comparison-value",
          el(
            "span",
            { class: "mobile-label", "aria-hidden": "true" },
            names[i],
          ),
          number(value),
          delta !== 0 &&
            text(
              "change " +
                (i === 3
                  ? "muted"
                  : (i === 2 ? delta > 0 : delta < 0)
                    ? "ok"
                    : "warn"),
              "(" + diff(delta) + ")",
            ),
        );
      }),
    ]);
    return div("comparison", table([t("情景", "Scenario"), ...names], rows));
  }

  function stackNote() {
    return para(
      t(
        "叠课统计每学期同类课程超过一门的部分。例如同学期有 3 门定量课，计 2 门次。定量口径固定为 MATH、STAT、STATISTICS、PHYSICS、BUSOBA。编程只按 CSE 课号比较。",
        "Stacking counts extra courses after the first in each term. Three quantitative courses count as two extras. Quantitative uses MATH, STAT, STATISTICS, PHYSICS and BUSOBA. CSE codes are a proxy for coding.",
      ),
    );
  }

  function comparisonNotes() {
    return [
      para(
        t(
          "带符号的数字表示与默认排课的差值。按时统计按期排入的里程碑。学分缺口按参考最低学分计算。排课缺口只统计求解器未解决的排课事项，学位要求与选课资格另行核实。",
          "Signed numbers show changes from Default. On time counts milestones. Shortfalls use the reference credit floor. Gaps count unresolved scheduling items only. Degree requirements and enrollment eligibility need separate review.",
        ),
      ),
      stackNote(),
      para(
        t(
          "节奏偏好还会参考课程名称或标签。结果反映排课取舍，不能据此判断能力、成绩或毕业概率。",
          "Pace preferences also use titles or tags. Results illustrate scheduling tradeoffs and cannot establish ability, grades or graduation odds.",
        ),
      ),
    ];
  }

  function groupOverview() {
    const s = data.groups[cohort][scenario];
    const metrics = [
      [
        t("里程碑按时排入", "Milestones on time"),
        s.onTime + " / " + s.milestones,
      ],
      [
        t("严格按序的课程对", "Pairs in strict order"),
        s.comparable - s.reversed + " / " + s.pairs,
      ],
      [
        t("达到参考最低学分", "At reference credit floor"),
        s.atFloor + " / " + s.programs,
      ],
      [
        t("学期负荷平均绝对差", "Mean absolute workload difference per term"),
        s.averageLoadError,
      ],
      [
        t("有排课或学位缺口的专业", "Programs with schedule or degree gaps"),
        s.issues + " / " + s.programs,
      ],
      [t("定量叠课门次", "Extra quantitative courses"), s.stacked],
      [t("合计学分缺口", "Total credit shortfall"), s.deficit],
      [t("另行预留的实习负荷", "Reserved practicum hours"), s.reservedHours],
      [
        t("搜索受限的专业", "Programs with bounded searches"),
        s.limited + " / " + s.programs,
      ],
      [t("学期负荷超限次数", "Terms over workload limit"), s.over],
    ];
    return fold(
      t(
        "本组概览 · " + s.programs + " 个专业，" + s.terms + " 个学期",
        "Sample overview · " + s.programs + " programs, " + s.terms + " terms",
      ),
      [
        table([group(cohort), mode(scenario)], metrics),
        models.length > 1 &&
          fold(
            t("比较本组全部情景", "Compare scenarios for this sample"),
            comparison("sample"),
          ),
        models.length === 1 && stackNote(),
        para(
          t(
            "一项里程碑指一门课及参考最晚学期。顺序对要求前一门课严格早于后一门课。分母包含未排入的课程。实习预留只计入负荷。学分是计划值，不能据此计算毕业率。",
            "Each milestone sets a latest target term for one course. Pairs require the first course strictly earlier. Denominators include missing courses. Practicum reserves count toward workload only. Planned credits do not predict graduation rates.",
          ),
        ),
      ],
      true,
    );
  }

  function sources() {
    const urls = item.sources.map((link) => {
      const u = new URL(link);
      const program =
        u.hostname === "degreeplanner.osu.edu" && u.searchParams.get("id");
      return el(
        "a",
        { href: link, target: "_blank", rel: "noopener noreferrer" },
        link === item.targetSource &&
          bold(t("算法目标依据 · ", "Solver target source · ")),
        u.hostname + u.pathname + (program ? "?id=" + program : ""),
      );
    });
    return [
      groupOverview(),
      models.length > 1 &&
        fold(
          t("本专业的情景对比", "Compare scenarios for this program"),
          [
            comparison("program"),
            ...comparisonNotes(),
            fold(
              t("各情景的设置", "Scenario settings"),
              models.map((m) => para(bold(mode(m) + " · "), note(m))),
            ),
          ],
          true,
        ),
      el(
        "h3",
        {},
        t("AI 参考方案的样本假设", "Assumptions for the AI reference"),
      ),
      para(t(item.assumptionsZh, item.assumptions)),
      para(
        bold(
          t(
            item.verified ? "算法目标 " : "算法估算目标 ",
            item.verified ? "Solver target " : "Estimated target ",
          ) +
            item.target +
            t(" 学分 · ", " credits · "),
        ),
        t(item.targetNotesZh, item.targetNotes),
      ),
      para(
        t(
          "求解器接收结构化方向、语言选择和情景偏好，不读取参考课表、课程顺序或里程碑。公开资料用于核对规则，AI 参考方案由独立模型设计。",
          "The solver receives track, language and scenario settings. The independent AI plan, course order and milestone dates are withheld. Public sources document the underlying requirements.",
        ),
      ),
      el(
        "h3",
        {},
        t(
          "官方资料 · 打开链接需要联网",
          "Official sources · internet required to open links",
        ),
      ),
      urls.length
        ? list(urls)
        : para(t("本样本未列出可核验链接。", "No vetted links listed.")),
      para(
        muted(
          item.college,
          " · ",
          item.degree,
          " · ",
          t("专业与版本 ", "Program and version "),
          item.id,
          " / ",
          item.version,
          " · ",
          data.edition,
          " · ",
          data.publishedAt.slice(0, 10),
          " UTC · ",
          data.publication,
        ),
      ),
    ];
  }

  function workloadNote(p) {
    if (!p.reservedHours) return false;
    return para(
      text(
        "warn",
        t(
          "另预留 " +
            p.reservedHours +
            " 个实习负荷单位，合计负荷 " +
            number(p.row.actual + p.reservedHours) +
            "。实习学分待批准，尚未计入计划学分和目标进度。",
          p.reservedHours +
            " practicum hours are reserved separately, for a workload of " +
            number(p.row.actual + p.reservedHours) +
            ". Approval is pending. Reserved hours do not count toward credits or the target.",
        ),
      ),
    );
  }
  function overview() {
    const p = plan(),
      r = p.row;
    const stat = (name, value, caption) =>
      div(
        "d-stat",
        text("d-stat-title", name),
        bold(value),
        text("d-stat-desc", caption),
      );
    const base = item.plans.default;
    const goal =
      t(
        item.verified ? "算法目标 " : "算法估算目标 ",
        item.verified ? "Solver target " : "Estimated target ",
      ) + item.target;
    return [
      el("h2", { id: "selected", tabindex: "-1" }, item.title),
      div(
        "identity",
        item.code,
        " · ",
        item.versionLabel,
        " · ",
        group(item.sample),
        " · Columbus",
      ),
      para(t(item.trackZh, item.track)),
      div(
        "d-stats",
        stat(t("算法学分", "Solver credits"), number(r.actual), goal),
        stat(
          t("相同课号", "Shared codes"),
          r.overlap + " / " + r.referenceCourses,
          t("按参考课号计", "Of AI course codes"),
        ),
        stat(
          t("按时排入", "On time"),
          r.onTime + " / " + r.milestones,
          t("里程碑", "Milestones"),
        ),
        stat(
          t("严格按序", "In order"),
          r.comparable - r.reversed.length + " / " + r.pairs,
          t("参考课程对", "Reference pairs"),
        ),
      ),
      models.length > 1 &&
        scenario !== "default" &&
        div(
          "scenario-change",
          bold(t("相较默认排课", "Change from Default")),
          text(
            "",
            t("定量叠课 ", "Quantitative extras "),
            diff(r.stack - base.row.stack),
          ),
          text(
            "",
            t("CSE 叠课 ", "CSE extras "),
            diff(p.codingStack - base.codingStack),
          ),
          text(
            "",
            t("按时里程碑 ", "On-time milestones "),
            diff(r.onTime - base.row.onTime),
          ),
          text(
            "",
            t("参考学分缺口 ", "Credit shortfall "),
            diff(r.deficit - base.row.deficit),
          ),
          text(
            "",
            t("排课缺口 ", "Scheduling gaps "),
            diff(r.gaps - base.row.gaps),
          ),
        ),
      r.target !== item.target &&
        para(
          text(
            "warn",
            t(
              "参考最低 " +
                r.target +
                " 学分，算法目标 " +
                item.target +
                " 学分。学分缺口按参考最低值计算。",
              "The reference floor is " +
                r.target +
                " credits. The solver targets " +
                item.target +
                ". Shortfalls use the reference floor.",
            ),
          ),
        ),
      !p.loads.length &&
        para(
          text(
            "warn",
            t(
              "搜索已达上限，未生成课表。此样本仍计入比较，空白学期不代表未开课。",
              "No schedule was generated within the search limit. This case stays in the comparison. Blank terms do not indicate course availability.",
            ),
          ),
        ),
      p.blocked &&
        para(
          text(
            "warn",
            t(
              "报告标有冲突或在受限学期排入课程。请先核查冲突，再解读结果。",
              "The report flags a conflict or places courses in a blocked term. Review the conflict before interpreting these results.",
            ),
          ),
        ),
      (r.duplicate || !r.reconcile || r.over > 0) &&
        para(
          text(
            "warn",
            t(
              "学分、课号重复或负荷检查有异常，需核查结果。",
              "Review totals, duplicate codes or credit limits before interpreting this result.",
            ),
          ),
        ),
    ];
  }

  function placements() {
    const ref = item.terms.map((codes, i) =>
      codes.map((code, j) => ({
        code,
        at: i + 1,
        credits: item.units[i][j],
        placeholder: code.startsWith("@"),
      })),
    );
    const expected = new Map(
      ref
        .flat()
        .filter((c) => !c.placeholder)
        .map((c) => [c.code, c]),
    );
    const actual = new Map(plan().picks.map((c) => [c.code, c]));
    return { ref, expected, actual };
  }
  const courseName = (c) =>
    c.placeholder ? c.code.slice(1).replace(/\|[^|]*$/, "") : c.code;
  function inspect(c, reference, algorithm) {
    const dialog = document.querySelector("dialog");
    const describe = (entry) =>
      entry
        ? label(data.periods[entry.at - 1]) +
          " · " +
          number(entry.credits) +
          t(" 学分", " credits")
        : t("未排入", "Absent");
    dialog.replaceChildren(
      el("h2", { id: "course-heading" }, courseName(c)),
      table(
        [t("方案", "Plan"), t("学期与学分", "Term and credits")],
        [
          [t("AI 参考", "AI reference"), describe(reference)],
          [t("算法", "Solver"), describe(algorithm)],
        ],
      ),
      ...[
        c.placeholder &&
          para(
            t(
              "参考方案中的占位项目。只计算学分，不参与课号匹配。",
              "Reference placeholder. Included in credits, excluded from course matching.",
            ),
          ),
        algorithm &&
          para(
            !algorithm.observedTerm
              ? t(
                  "报告未记录来源学期，请核对开课记录及学分。",
                  "The source term is missing. Check availability and credits in the catalog.",
                )
              : algorithm.projected
                ? t(
                    "同季预测。依据 " +
                      label(algorithm.observedTerm) +
                      " 的开课记录估算，后续开课和可得学分均待核实。",
                    "Seasonal forecast from " +
                      label(algorithm.observedTerm) +
                      ". Future availability and credits require confirmation.",
                  )
                : t(
                    "报告依据当期目录。实际班次、选课资格及学分仍需确认。",
                    "The report cites the same term. Check sections, enrollment eligibility and credits.",
                  ),
          ),
        algorithm?.conditional &&
          para(
            t(
              "有条件的选项，需要确认适用性。",
              "Conditional suggestion. Confirm that it applies.",
            ),
          ),
        algorithm?.prerequisites?.length > 0 &&
          para(
            bold(
              t("关联先修或同修课 · ", "Prerequisite or concurrent courses · "),
            ),
            algorithm.prerequisites.join(", "),
          ),
        algorithm?.review?.length > 0 &&
          el(
            "h3",
            {},
            t("待核条件 · 目录原文", "Catalog conditions to review"),
          ),
        algorithm?.review?.length > 0 && list(algorithm.review),
      ].filter(Boolean),
      button("close", () => dialog.close(), t("关闭", "Close")),
    );
    dialog.showModal();
  }

  function schedule() {
    const p = plan();
    const { ref, actual, expected } = placements();
    const maximum = Math.max(18, ...p.loads, ...item.units.map(sum));
    const proposal = p.picks.filter((c) => c.projected);
    const row = (c, isRef) => {
      const a = isRef ? c : expected.get(c.code);
      const b = isRef ? actual.get(c.code) : c;
      const other = isRef ? b : a;
      const same = other && other.at === c.at && other.credits === c.credits;
      if (only && same) return null;
      const state = c.placeholder
        ? t("占位", "Placeholder")
        : !other
          ? t("仅此方案", "Unique")
          : other.at !== c.at
            ? isRef
              ? t("算法第 " + other.at + " 学期", "Solver T" + other.at)
              : t("参考第 " + other.at + " 学期", "AI T" + other.at)
            : !same
              ? t("学分不同", "Credits differ")
              : "";
      return el(
        "button",
        { class: "course", type: "button", click: () => inspect(c, a, b) },
        text("code", courseName(c)),
        text(other ? "changed" : "unique", state),
        text("credits", c.projected ? "≈ " : "", number(c.credits)),
      );
    };
    const side = (i, isRef, entries) => {
      const hours = isRef ? sum(item.units[i]) : p.loads[i];
      const reserve = !isRef && p.field[i];
      const rows = entries.map((c) => row(c, isRef)).filter(Boolean);
      const name = isRef ? t("AI 参考", "AI reference") : t("算法", "Solver");
      return div(
        isRef ? "side ref" : "side algo",
        div(
          "term-head",
          bold(name),
          bold(
            hours == null ? "—" : number(hours),
            text("unit", t(" 学分", " cr")),
          ),
        ),
        el("meter", {
          min: 0,
          max: maximum,
          value: hours ?? 0,
          "aria-hidden": "true",
        }),
        rows.length
          ? rows
          : !reserve &&
              para(
                muted(
                  entries.length
                    ? t("本侧无差异", "No differences")
                    : t("未排课", "No courses"),
                ),
              ),
        reserve &&
          div(
            "reserve",
            bold(reserve.code),
            text(
              "",
              t(
                "另预留 " +
                  reserve.hours +
                  " · 总负荷 " +
                  number(hours + reserve.hours),
                reserve.hours +
                  " reserved · " +
                  number(hours + reserve.hours) +
                  " total load",
              ),
            ),
            text(
              "",
              t(
                "与 " + reserve.seminar + " 同修，批准前不计学分。",
                "Paired with " +
                  reserve.seminar +
                  ". Credits pending approval.",
              ),
            ),
          ),
      );
    };
    const aiTotal = sum(item.units.flat());
    return [
      div(
        "totals",
        text(
          "",
          t("AI 参考 ", "AI reference "),
          bold(number(aiTotal)),
          " · ",
          t("算法 ", "Solver "),
          bold(number(p.row.actual)),
          " · ",
          t("相差 ", "Δ "),
          bold(diff(p.row.actual - aiTotal)),
        ),
        el(
          "label",
          { class: "toggle" },
          el("input", {
            id: "only",
            type: "checkbox",
            checked: only ? "" : undefined,
            change: (e) => {
              only = e.target.checked;
              updatePanel("only");
            },
          }),
          t("只看差异", "Differences only"),
        ),
      ),
      workloadNote(p),
      para(
        muted(
          t(
            "点课号查看条件。≈ 表示学分估算，共 " +
              proposal.length +
              " 门。筛选不改变学分合计。",
            "Select a course for conditions. ≈ marks " +
              proposal.length +
              " credit estimates. Filtering preserves totals.",
          ),
        ),
      ),
      data.periods.map((term, i) => {
        const hours = p.loads[i];
        const delta = hours == null ? "—" : diff(hours - sum(item.units[i]));
        const planned = p.picks.filter((c) => c.at === i + 1);
        const forecast = planned.some((c) => c.projected && c.observedTerm);
        // Pair each occurrence at most once. Repeated and unpaired courses
        // stay visible after the common rows, in their original order.
        const extra = [...planned],
          shared = [],
          unique = [],
          aligned = [];
        for (const c of ref[i]) {
          const at = extra.findIndex((x) => x.code === c.code);
          if (at === -1) unique.push(c);
          else {
            shared.push(c);
            aligned.push(extra.splice(at, 1)[0]);
          }
        }
        return el(
          "section",
          { class: "semester", "aria-labelledby": "semester-" + i },
          div(
            "time",
            el("h3", { id: "semester-" + i }, label(term)),
            muted(period(i + 1)),
            text("delta", t("学分差 ", "Credit Δ "), delta),
            forecast && text("forecast", t("同季预测", "Forecast")),
          ),
          side(i, true, [...shared, ...unique]),
          side(i, false, [...aligned, ...extra]),
        );
      }),
    ];
  }

  function differences() {
    const { expected, actual } = placements();
    const r = plan().row;
    const missing = [...expected.keys()].filter((code) => !actual.has(code));
    const added = [...actual.keys()].filter((code) => !expected.has(code));
    const moved = [...expected.values()].filter(
      (c) => actual.has(c.code) && actual.get(c.code).at !== c.at,
    );
    const count = (name, array) => name + " (" + array.length + ")";
    const names = (items) =>
      items.length ? para(items.join(" · ")) : para(t("无", "None"));
    const codeMsgs = item.milestones.map(([code, due]) => {
      const at = actual.get(code)?.at;
      return [
        code,
        period(due),
        period(at),
        at && at <= due
          ? text("ok", t("按时", "On time"))
          : text("warn", at ? t("较晚", "Late") : t("未排入", "Absent")),
      ];
    });
    const edges = item.edges.map(([a, b]) => {
      const first = actual.get(a)?.at,
        second = actual.get(b)?.at;
      const status =
        !first || !second
          ? muted(t("缺课程", "Incomplete"))
          : first < second
            ? text("ok", t("按序", "In order"))
            : text(
                "warn",
                first === second
                  ? t("同期", "Same term")
                  : t("倒序", "Reversed"),
              );
      return [a + " → " + b, (first ?? "—") + " → " + (second ?? "—"), status];
    });
    return [
      para(
        t(
          "共同课号中有 " +
            r.nearby +
            " 门安排在同一学期或相邻学期。课号按完整编号匹配，替代课和占位项需另行核实。",
          r.nearby +
            " shared courses are within one term. Codes must match exactly. Substitutions and placeholders require separate review.",
        ),
      ),
      fold(
        count(t("仅 AI 参考", "AI reference only"), missing),
        names(missing),
      ),
      fold(count(t("仅算法", "Solver only"), added), names(added)),
      fold(
        count(t("学期有变化", "Moved courses"), moved),
        table(
          [t("课号", "Course"), t("参考", "AI"), t("算法", "Solver")],
          moved.map((c) => [
            c.code,
            period(c.at),
            period(actual.get(c.code).at),
          ]),
        ),
      ),
      el("h3", {}, t("里程碑", "Milestones")),
      para(
        t(
          "目标为参考方案设定的最晚学期。排入 " +
            r.met +
            " 门，按时 " +
            r.onTime +
            " 门。",
          "Targets mark the latest term in the benchmark. " +
            r.met +
            " placed, " +
            r.onTime +
            " on time.",
        ),
      ),
      codeMsgs.length
        ? table(
            [
              t("课程", "Course"),
              t("目标", "Due"),
              t("算法", "Solver"),
              t("结果", "Result"),
            ],
            codeMsgs,
          )
        : para(t("未设置里程碑。", "No milestones.")),
      el("h3", {}, t("参考顺序", "Reference order")),
      para(
        t(
          "两门课均排入的有 " +
            r.comparable +
            " 对。同期与倒序均不计为严格按序。这些顺序用于比较，不代表学校先修规定。",
          r.comparable +
            " pairs have both courses placed. Same-term and reversed pairs fail strict order. These are benchmark sequences, not official prerequisite rules.",
        ),
      ),
      edges.length
        ? table(
            [
              t("课程对", "Course pair"),
              t("算法学期", "Solver terms"),
              t("顺序", "Order"),
            ],
            edges,
          )
        : para(t("未设置课程对。", "No reference pairs.")),
    ];
  }

  function issues() {
    const p = plan(),
      r = p.row;
    const areas = {
      survey: t("学院入学课", "College survey"),
      embedded: t("专业内的通识反思", "Reflection in the major"),
      S1: t("通识入门", "GE launch"),
      S2: t("通识反思", "GE reflection"),
      CIV: t("公民素养", "Civic literacy"),
      F1: t("写作与信息素养", "Writing and information literacy"),
      F2: t("数学与定量推理", "Math and quantitative reasoning"),
      F3: t("文学、视觉与表演艺术", "Literary, visual and performing arts"),
      F4: t("历史与文化", "History and culture"),
      F5: t("自然科学", "Natural science"),
      F6: t("社会与行为科学", "Social and behavioral sciences"),
      F7: t("种族、族裔与性别多样性", "Race, ethnicity and gender diversity"),
      F8: t("外语", "World language"),
      T1: t(
        "多元公正世界中的公民身份",
        "Citizenship for a diverse and just world",
      ),
      choice: t("自选主题", "Second theme"),
      BA: t("文学学士额外基础课", "Additional BA foundation"),
    };
    const labels = {
      manual: t("人工核实", "Manual review"),
      prior: t("先修条件", "Prior requirements"),
      unavailable: t("未能排入", "Unavailable"),
      practicum: t("实习待批准", "Practicum approval"),
      distribution: t("选课分配要求", "Distribution requirement"),
      standing: t("年级要求", "Standing"),
      capacity: t("学期容量", "Term capacity"),
      duplicate: t("重复使用", "Potential reuse"),
      limit: t("搜索上限", "Search limit"),
      condition: t("条件", "Condition"),
      check: t("另行核对", "Check"),
      optional: t("可选", "Optional"),
      partial: t("部分满足", "Partial"),
      review: t("待核", "Review"),
      missing: t("缺项", "Missing"),
    };
    const distributionLabel = ({ actual, target, metric, comparison }) => {
      const unit =
        metric === "credits" ? t(" 学分", " credits") : t(" 门", " courses");
      const bound =
        {
          at_most: t("最多 ", "at most "),
          at_least: t("至少 ", "at least "),
          exactly: t("须为 ", "exactly "),
        }[comparison] ?? t("目标 ", "target ");
      return (
        " · " + number(actual) + unit + " · " + bound + number(target) + unit
      );
    };
    const issueList = (items) =>
      items.length
        ? list(
            items.map((i) => [
              bold(labels[i.kind] ?? i.kind),
              " · ",
              i.title,
              i.detail && " · " + i.detail,
              i.distribution && distributionLabel(i.distribution),
            ]),
          )
        : para(t("没有列出的项目。", "No items listed."));
    const conditional = p.picks.filter((c) => c.review.length || c.conditional);
    const { expected } = placements();
    return [
      el("h3", {}, t("学分与缺口", "Credits and gaps")),
      para(
        t(
          "本页列出算法标记的事项。排课缺口为零时，仍需核实成绩、GPA、专业准入、具体班次和名额。",
          "This page lists solver flags. Even with zero scheduling gaps, check grades, GPA, program admission, sections and seats.",
        ),
      ),
      workloadNote(p),
      para(
        t(
          "参考最低学分 " +
            r.target +
            "，算法安排 " +
            r.actual +
            (r.deficit
              ? "，尚差 " + r.deficit + " 学分"
              : "，已达到参考学分数") +
            "。总数含同季预测，实际获得学分仍需核实。",
          "Reference floor of " +
            r.target +
            " credits. The solver places " +
            r.actual +
            (r.deficit
              ? ", leaving a shortfall of " + r.deficit
              : " and meets that floor") +
            ". Totals include seasonal forecasts. Earned credits require confirmation.",
        ),
      ),
      r.limited &&
        para(
          text(
            "warn",
            t(
              "搜索范围受限，可能存在其他可行排法。",
              "The search was bounded. Other feasible plans may exist.",
            ),
          ),
        ),
      fold(
        t("未解的排课事项", "Scheduling gaps") + " (" + p.gaps.length + ")",
        issueList(p.gaps),
        true,
      ),
      fold(
        t("需核查的学位要求", "Degree items to check") +
          " (" +
          p.degree.length +
          ")",
        p.degree.length
          ? list(
              p.degree.map((d) => [
                bold(areas[d.key] ?? d.key),
                " · ",
                labels[d.state],
                d.codes?.length ? " · " + d.codes.join(", ") : "",
              ]),
            )
          : para(
              t(
                "未列出缺项，仍需学校审核。",
                "No listed gaps. Official review still applies.",
              ),
            ),
        true,
      ),
      fold(
        t("附带条件的课程", "Conditional or flagged courses") +
          " (" +
          conditional.length +
          ")",
        div(
          "review-list",
          conditional.map((c) =>
            button(
              undefined,
              () => inspect(c, expected.get(c.code), c),
              c.code,
            ),
          ),
        ),
      ),
      fold(
        t("其他核查与可选规则", "Other checks and optional rules") +
          " (" +
          p.checks.length +
          ")",
        issueList(p.checks),
      ),
    ];
  }

  function updatePanel(focus) {
    const tabs = by("tabs");
    tabs.replaceChildren(
      ...[
        ["schedule", t("课表", "Schedule")],
        ["differences", t("差异与顺序", "Differences")],
        ["issues", t("待核事项", "Review")],
        ["sources", t("说明与来源", "Sources")],
      ].map(([id, name]) =>
        el(
          "button",
          {
            id,
            type: "button",
            "aria-pressed": view === id,
            "aria-controls": "panel",
            click: () => {
              const pinned = tabs.getBoundingClientRect().top <= 1;
              view = id;
              updatePanel(id);
              if (pinned) tabs.scrollIntoView({ block: "start" });
            },
          },
          name,
        ),
      ),
    );
    const panel = by("panel");
    panel.setAttribute("aria-labelledby", view);
    const views = { schedule, differences, issues, sources };
    panel.replaceChildren(...views[view]().flat().filter(Boolean));
    if (focus) by(focus)?.focus({ preventScroll: true });
  }

  function render() {
    const focus = document.activeElement?.id;
    const title = t(
      "两份课表均为模拟。课程要求与毕业资格以学校审核为准。",
      "Both plans are simulations. The university determines graduation eligibility.",
    );
    const controls = navigation();
    const search = el("input", {
      id: "search",
      type: "search",
      value: query,
      placeholder: t("查找专业或方向", "Find a program or track"),
      "aria-label": t("查找专业或方向", "Find a program or track"),
      input: (e) => {
        query = e.target.value;
        filterPrograms();
      },
    });
    const side = el(
      "aside",
      {},
      el(
        "label",
        { class: "search" },
        el("span", { class: "lens", "aria-hidden": true }),
        search,
      ),
      el("nav", { id: "list", "aria-label": t("专业列表", "Programs") }),
    );
    const article = el(
      "article",
      {},
      ...overview(),
      div(
        "tab-row",
        el("div", {
          id: "tabs",
          role: "group",
          "aria-label": t("对照内容", "Comparison view"),
        }),
      ),
      el("section", { id: "panel" }),
    );
    document
      .querySelector("main")
      .replaceChildren(
        div(
          "wrap",
          controls,
          div("intro", title),
          div("workspace", side, article),
        ),
      );
    filterPrograms();
    updatePanel(focus);
    document.querySelector('[role="status"]').textContent =
      item.title + " · " + mode(scenario);
  }
  render();
}

function styles() {
  return `
:root{
  --ink:#282331;--muted:#615a64;--line:#ded8d1;--paper:#fffdf9;--canvas:#faf8f3;
  --plum:#241f2e;--accent:#ba0c2f;--soft:#fbece7;--green:#1c674d;--ochre:#884309;
  font:400 16px/1.625 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans SC","Microsoft YaHei",Arial,sans-serif;
  color:var(--ink);background:var(--canvas);font-variant-numeric:tabular-nums;
  accent-color:var(--accent);scrollbar-color:#a79da3 transparent;
}
*{box-sizing:border-box;min-width:0}
body,h1,h2,h3,p,ul{margin:0}
body{font-size:.875rem;line-height:1.57;overflow-wrap:anywhere}
::selection{color:var(--ink);background:#ffd2cb}
a{color:var(--accent);text-underline-offset:3px}
button,input,select{font:inherit;color:inherit;min-height:44px;border-radius:8px;background:var(--paper);border:1px solid var(--line);padding:8px 12px}
button,select,summary,input[type=checkbox]{cursor:pointer}
button{font-weight:600}
button:hover,select:hover{background:var(--soft)}
button:active{color:var(--accent)}
button:disabled{cursor:default;opacity:.6}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
header :focus-visible{outline-color:#ffd2cb}
h1,h2,h3,strong{font-weight:600}
h1{font-size:1.25rem;line-height:1.4}
h2{font-size:1.75rem;line-height:1.28;letter-spacing:-.02em;text-wrap:balance}
h3{font-size:1rem;line-height:1.5;margin:24px 0 8px}
p{margin:8px 0}
ul{padding-left:20px}
li{margin-bottom:8px}
.muted,.identity,.mode-note,.d-stat-title,.d-stat-desc,.intro,.unit{color:var(--muted);font-weight:400}
.muted,.identity,.d-stat-title,.d-stat-desc,.unit,.mode-note{font-size:.8125rem;line-height:1.4}
.sr,.skip:not(:focus){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.skip:focus{color:white}
.wrap{width:min(1240px,100% - 64px);margin-inline:auto}
header{color:#fffdf9;background:var(--plum)}
.bar,.controls,.totals,.term-head,.search,.toggle,.review-list{display:flex;align-items:center;gap:12px}
.bar{min-height:68px}
.brand{font-weight:700;font-size:1.25rem;letter-spacing:-.025em;padding-right:16px;border-right:1px solid #776f7d}
.brand,#lang{flex-shrink:0;white-space:nowrap}
#lang{margin-left:auto;background:transparent;border-color:#817988;min-width:80px}
#lang:hover{background:#453b50}
.controls{margin:24px 0 8px;gap:24px;flex-wrap:wrap}
.control{display:flex;align-items:center;gap:8px}
.control>span{flex-shrink:0}
.program{display:none}
.mode-note{flex:1 1 230px}
.intro{margin-bottom:24px}
.workspace{display:grid;grid-template-columns:260px minmax(0,1fr);gap:40px;align-items:start;padding-bottom:60px}
aside{position:sticky;top:16px;display:flex;flex-direction:column;gap:12px;max-height:calc(100dvh - 32px)}
.search{background:var(--paper);border:1px solid #968b95;border-radius:8px;gap:4px;padding-left:12px}
.search:focus-within{outline:3px solid var(--accent);outline-offset:2px}
.lens{position:relative;border:2px solid var(--muted);width:14px;height:14px;border-radius:50%;margin:0 4px 3px 0;flex-shrink:0}
.lens::after{content:"";position:absolute;right:-7px;bottom:-4px;width:8px;height:2px;background:var(--muted);transform:rotate(45deg)}
#search{width:100%;border:0;padding-left:4px;caret-color:var(--accent);outline:0}
#search::placeholder{color:var(--muted)}
#list{position:relative;overflow:auto;scrollbar-width:thin;padding-right:4px}
#list button{display:flex;width:100%;flex-direction:column;gap:4px;text-align:left;border:0;background:transparent;padding:12px}
#list button:hover,#list button[aria-current]{background:var(--soft);color:var(--accent)}
#list button:focus-visible,.course:focus-visible{outline-offset:-3px}
#list button[aria-current] strong{font-weight:700}
#selected:focus{outline:none}
.identity{margin-top:4px}
article>p{font-size:1rem}
details{padding:0;max-width:100%}
summary{color:var(--accent);font-weight:600;min-height:44px;padding:10px 0}
summary:hover{text-decoration:underline;text-underline-offset:4px}
details[open]{padding-bottom:12px}
details p,dialog li{max-width:74ch}
details p{font-size:1rem;line-height:1.625}
.d-stats{display:grid;grid-template-columns:repeat(4,1fr);margin:12px 0 16px;padding:16px 0;border-block:1px solid var(--line)}
.d-stat{display:grid;align-content:start;gap:4px;padding-inline:16px;border-inline-start:1px solid var(--line)}
.d-stat:first-child{padding-left:0;border:0}
.d-stat strong{font-size:1.25rem;line-height:1.4}
.scenario-change{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px;margin:-4px 0 12px}
.scenario-change strong,.selected-mode{color:var(--accent)}
.scenario-change span{white-space:nowrap}
.comparison th:first-child{width:22%}
.comparison :is(th,td){padding:10px 8px}
.comparison-value{display:flex;gap:2px 6px;flex-wrap:wrap;align-items:baseline}
.comparison-value .change{font-size:.8125rem}
.mobile-label{display:none}
.reserve{display:grid;gap:2px;padding:8px 4px 8px 10px;border-inline-start:3px solid var(--ochre);background:#faf0e2;color:var(--ochre);font-size:.8125rem;margin-top:8px}
.tab-row{border-bottom:1px solid var(--line);margin-top:12px;background:var(--canvas);position:sticky;top:0;z-index:1}
#panel,#panel :is(button,input,summary,a){scroll-margin-top:64px}
#tabs{display:flex;gap:24px}
#tabs button{font-weight:600;background:none;border:0;border-bottom:3px solid transparent;border-radius:0;padding:8px 4px}
#tabs button:hover,#tabs button[aria-pressed=true]{color:var(--accent);border-color:var(--accent)}
#panel{padding-top:12px}
#panel>details{border-bottom:1px solid var(--line)}
#panel[aria-labelledby=sources]>p{font-size:1rem;line-height:1.625;max-width:74ch}
#panel>h3:first-child{margin-top:4px}
#panel>.totals+p{margin-top:0}
.totals,.term-head{justify-content:space-between;flex-wrap:wrap}
.toggle{gap:8px;cursor:pointer;min-height:44px}
.toggle input{margin:0;min-height:0;width:18px;height:18px}
.semester{display:grid;grid-template-columns:108px 1fr 1fr;align-items:start;padding:20px 0;border-bottom:1px solid var(--line);break-inside:avoid}
.time{display:grid;gap:4px;padding:0 8px 0 0}
.time h3{margin:0}
.delta,.forecast{font-size:.8125rem}
.forecast,.warn{color:var(--ochre)}
.side{padding-right:16px}
.side+.side{border-left:1px solid var(--line);padding-inline:16px 0}
.term-head{gap:4px;color:var(--muted)}
.term-head strong:last-child{color:var(--ink);font-size:1rem}
.algo .term-head strong:first-child{color:var(--accent)}
meter{display:block;width:100%;height:6px;margin:8px 0 12px;appearance:none;border:none;background:#ece6de;border-radius:2px;--bar:#70637b}
.algo meter{--bar:var(--accent)}
meter::-webkit-meter-bar{border:0;background:#ece6de;border-radius:2px}
meter::-webkit-meter-optimum-value{background:var(--bar);border-radius:2px}
meter::-moz-meter-bar{background:var(--bar);border-radius:2px}
.course{display:grid;align-items:center;text-align:left;grid-template-columns:1fr auto 52px;width:100%;padding:6px 4px;min-height:40px;gap:4px;border:0;background:transparent;font-size:.875rem}
.course:hover{background:var(--soft)}
.course:hover .code{text-decoration:underline;text-underline-offset:3px}
.changed,.unique,.credits{font-size:.8125rem;font-weight:400;text-align:right}
.changed{color:var(--green)}
.unique{color:var(--muted)}
.credits{font-weight:600}
table{border-collapse:collapse;width:100%;text-align:left;line-height:1.5;margin-bottom:16px}
th,td{padding:12px;border-bottom:1px solid var(--line);overflow-wrap:anywhere;vertical-align:top}
th{font-weight:600}
thead th{background:#eee9e4;color:#4d4654}
tbody th{font-weight:500}
.ok{color:var(--green)}
.review-list{flex-wrap:wrap;gap:8px}
dialog{color:var(--ink);background:var(--paper);padding:24px;border:0;border-radius:16px;width:min(560px,100% - 32px);max-height:85dvh;overflow:auto}
dialog::backdrop{background:rgb(36 31 46 / 52%)}
dialog h2{font-size:1.25rem;margin-bottom:16px}
#close{display:block;color:white;background:var(--accent);margin:20px 0 0 auto;min-width:100px;border:0}
#close:hover{background:#95102b}
@media(prefers-reduced-motion:no-preference){button{transition:background-color 120ms,color 120ms}}
@media(max-width:1040px){
  .wrap{width:calc(100% - 40px)}
  .workspace{grid-template-columns:216px 1fr;gap:24px}
  .semester{grid-template-columns:1fr 1fr}
  .time{display:flex;align-items:baseline;grid-column:1/-1;gap:12px;margin-bottom:12px;flex-wrap:wrap}
  .side{padding:0 12px 0 0}
  .side+.side{padding-left:12px}
  .course{grid-template-columns:1fr 44px;gap:0}
  .credits{grid-area:1/2}
  .changed,.unique{grid-column:1/-1;text-align:left}
}
@media(max-width:820px){
  aside{display:none}
  .workspace{display:block}
  .controls{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px}
  .control{display:grid;gap:4px}
  select{width:100%}
  .program{display:grid;grid-column:1/-1;grid-row:1}
  .mode-note{grid-column:1/-1}
  .course{min-height:48px}
}
@media(max-width:950px){
  .comparison thead{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
  .comparison tbody tr{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 8px;padding:12px 0;border-bottom:1px solid var(--line)}
  .comparison th:first-child{width:auto;grid-column:1/-1}
  .comparison :is(td,th){border:0;padding:0}
  .mobile-label{display:block;width:100%;font-size:.8125rem;color:var(--muted)}
}
@media(max-width:560px){
  .wrap{width:calc(100% - 32px)}
  .bar{gap:12px;min-height:60px}
  h1,.brand{font-size:1rem}
  h2{font-size:1.5rem}
  .brand{padding-right:8px}
  #lang{min-width:0;padding:8px}
  .d-stats{grid-template-columns:1fr 1fr;gap:8px 0;padding:12px 0;margin:8px 0}
  .d-stat:nth-child(odd){padding-left:0;border:0}
  .d-stat{padding-right:4px;gap:0}
  button,select{font-size:.875rem}
  .totals{gap:4px}
  .scenario-change{display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;font-size:.8125rem}
  .scenario-change strong{grid-column:1/-1}
  .scenario-change span{white-space:normal}
  .side{padding-right:8px}
  .side+.side{padding-left:8px}
  .unit{display:none}
  .course{padding:8px 2px;grid-template-columns:1fr auto;font-size:.875rem;align-items:baseline;column-gap:4px}
  .credits{white-space:nowrap}
  .changed,.unique{font-size:.8125rem}
  th,td{padding:8px 4px;font-size:.8125rem}
  #tabs{gap:12px;justify-content:space-between}
  #tabs button{padding:8px 0}
  .time{gap:4px 12px}
  dialog{padding:16px}
}
@media(max-width:370px){
  .controls{display:flex;flex-wrap:wrap;gap:8px}
  .control{grid-template-columns:auto minmax(0,1fr);align-items:center;width:100%;gap:8px}
  .bar{gap:8px}
  h1{font-size:.875rem}
  .term-head{font-size:.8125rem}
  #tabs{gap:8px}
  #tabs button{font-size:.8125rem}
}
@media print{
  header,aside,.control,.toggle,.tab-row,dialog{display:none}
  .workspace{display:block}
  .wrap{width:100%}
  .semester{break-inside:avoid}
}
`;
}
