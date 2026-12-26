import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { studyExportV2Schema } from "../../src/lib/planning/study-export-schema.ts";
import { localizedTermCode } from "../../src/lib/i18n.ts";
import { createStudyPdf } from "../../src/lib/planning/study-pdf.ts";

const url = "https://classes.osu.edu/";
const fisher =
  "https://fisher.osu.edu/undergraduate/admissions/current-buckeyes";
export function pdfFixture(locale = "en", sizes = [5], issues = 0) {
  let id = 0;
  const terms = sizes.map((count, index) => {
    const term = String(
      1270 + Math.floor(index / 2) * 10 + (index % 2 ? 8 : 2),
    );
    const homeCampus = index < 2 ? "MNS" : "COL";
    const courses = Array.from({ length: count }, () => {
      const code = "CSE " + (2100 + id++);
      return {
        id: "c" + id,
        code,
        title:
          locale === "zh"
            ? "软件设计与实践 · Software Components"
            : "Software Components & Design",
        source: "suggested",
        origin: "suggested",
        campus: homeCampus,
        observedTerm: term,
        credits: 1.5,
        estimatedHours: null,
        needsReview: id <= issues,
        sourceId: "s" + (index + 1),
        reviewIds: id <= issues ? ["r" + id] : [],
        evidenceLevel: "known_hours",
      };
    });
    return {
      term,
      label: localizedTermCode(term, locale),
      homeCampus,
      published: true,
      blocked: false,
      knownCredits: count * 1.5,
      reservedHours: 0,
      totalLoad: count * 1.5,
      courses,
    };
  });
  const findings = terms.flatMap((t) =>
    t.courses
      .filter((c) => c.needsReview)
      .map((c) => ({
        id: c.reviewIds[0],
        code: "rule_conflict",
        severity: "review",
        action: "ask_advisor",
        sourceIds: [c.sourceId],
        courses: [c.code],
        terms: [t.term],
      })),
  );
  return studyExportV2Schema.parse({
    schema: "waho.study-plan.v2",
    locale,
    program: {
      code: "INFO-BS",
      title: locale === "zh" ? "信息系统与商业分析" : "Information Systems",
      career: "UGRD",
      version: "AU2026",
    },
    terms,
    termCreditLimit: 18,
    degreeTarget: { credits: 120, basis: "program" },
    sources: terms.map((t, i) => ({
      id: "s" + (i + 1),
      kind: "catalog",
      campus: t.homeCampus,
      term: t.term,
      url,
    })),
    review: {
      blockedByExisting: false,
      limited: false,
      gaps: 0,
      checks: issues,
      coverage: "covered",
      certainty: "conditional",
      apply: "acknowledge",
      targetTerm: terms.at(-1).term,
      witnessEndTerm: terms.at(-1).term,
      flaggedCourses: issues,
      distinctIssues: findings.length,
      search: {
        scope: "degree",
        result: "feasible",
        proof: "witness",
        optimal: false,
        outputTruncated: false,
        limitedBy: [],
      },
    },
    entryGuidance: issues
      ? [
          {
            title:
              locale === "zh" ? "商学院首学期手续" : "First semester in Fisher",
            detail:
              locale === "zh"
                ? "选修 BUSADM 1200 或参加线下研讨会。"
                : "Take BUSADM 1200 or attend the workshop.",
            source: fisher,
          },
        ]
      : [],
    findings,
    risks: [],
    assumptions: [],
  });
}
function localFont(t) {
  t.mock.method(globalThis, "fetch", async (path) => {
    assert.equal(path, "/fonts/noto-sans-sc-regular.woff2");
    return new Response(
      readFileSync("public/fonts/noto-sans-sc-regular.woff2"),
    );
  });
}
async function parse(doc) {
  const blob = await createStudyPdf(doc);
  assert.equal(blob.type, "application/pdf");
  const data = new Uint8Array(await blob.arrayBuffer());
  const task = getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: false,
  });
  try {
    const pdf = await task.promise,
      pages = [],
      links = [];
    const metadata = await pdf.getMetadata();
    const rows = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      assert.deepEqual(page.view, [0, 0, 612, 792]);
      const items = (await page.getTextContent()).items.filter(
        (i) => "str" in i && i.str.trim(),
      );
      pages.push(items.map((i) => i.str).join(" "));
      assert.match(pages.at(-1).replaceAll(" ", ""), /osu-course\.kjch\.net/);
      for (const i of items.filter(
        (i) =>
          Math.abs(i.transform[4] - 41) < 0.05 &&
          /^[A-Z][A-Z& ]{1,11} \d{4}/.test(i.str),
      )) {
        assert.ok(i.width <= 104, [i.str, i.width].join("/"));
        const row = items.filter(
          (s) => Math.abs(s.transform[5] - i.transform[5]) < 2,
        );
        rows.push({
          page: p,
          code: i.str,
          content: row.map((s) => s.str).join(" "),
        });
      }
      links.push(...(await page.getAnnotations()));
      for (const it of items) {
        const x = it.transform[4],
          y = it.transform[5];
        assert.ok(
          x >= 18 && x + it.width <= 594 && y > 16 && y < 778,
          [p, x, y, it.str].join("/"),
        );
      }
      assert.ok(items.length > 5);
    }
    const courses = doc.terms.flatMap((t) => t.courses);
    for (const { dest } of links) {
      if (!dest) continue;
      const target =
        typeof dest === "string" ? await pdf.getDestination(dest) : dest;
      assert.ok(target?.length, "internal links need a real target");
      const n = await pdf.getPageIndex(target[0]);
      assert.match(pages[n], /Planning notes|规划须知/);
    }
    assert.deepEqual(
      rows.map((r) => r.code),
      courses.map((c) => c.code),
    );
    for (const [i, c] of courses.entries()) {
      assert.doesNotMatch(
        rows[i].content,
        /known_hours|estimated_hours|unknown|evidence|证据|来源|catalog|目录/i,
      );
      const status = {
        suggested: /Suggested|本次建议/,
        existing: /Existing|已有安排/,
        practicum: /Practicum|实习预留/,
      }[c.source];
      assert.match(rows[i].content, status);
      const hours = c.credits ?? c.estimatedHours;
      assert.ok(
        rows[i].content.includes(hours === null ? "—" : String(hours)),
        rows[i].content,
      );
    }
    return { pages, rows, links, text: pages.join("\n"), metadata };
  } finally {
    await task.destroy();
  }
}
test("the local Chinese font fails closed, can retry and never fetches private data", async (t) => {
  const doc = pdfFixture("zh"),
    cancel = new AbortController();
  cancel.abort();
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (path, init) => {
    calls++;
    assert.equal(path, "/fonts/noto-sans-sc-regular.woff2");
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    return calls === 1
      ? new Response("offline", { status: 503 })
      : new Response(readFileSync("public/fonts/noto-sans-sc-regular.woff2"));
  });
  await assert.rejects(createStudyPdf(doc, cancel.signal), {
    name: "AbortError",
  });
  assert.equal(calls, 0);
  await assert.rejects(createStudyPdf(doc));
  const { pages, text, links } = await parse(doc);
  assert.equal(calls, 2);
  assert.equal(pages.length, 1);
  assert.match(text, /春季/);
  assert.match(text, /信息系统/);
  assert.equal(
    links.length,
    0,
    "the schedule needs no source appendix or catalog URLs",
  );
  assert.doesNotMatch(text, /复核清单/);
});
for (const locale of ["en", "zh"]) {
  test(
    "starts a fresh page when the next term fits only in part in " + locale,
    async (t) => {
      localFont(t);
      const sample = pdfFixture(locale, [12, 10]);
      sample.terms[1].courses[0].code = "WWWWWWWWWWWW 9999.99H";
      const { rows, pages } = await parse(studyExportV2Schema.parse(sample));
      assert.equal(pages.length, 2);
      assert.ok(rows.slice(0, 12).every((r) => r.page === 1));
      assert.ok(rows.slice(12).every((r) => r.page === 2));
      assert.ok(pages[1].includes(sample.terms[1].label));
      assert.doesNotMatch(pages[1], /续|continued/);
    },
  );
  test(
    "native text, exact hours, merged checks and verified links across seven terms in " +
      locale,
    async (t) => {
      localFont(t);
      const doc = pdfFixture(locale, Array(7).fill(5), 23);
      doc.findings[0].action = "inspect";
      doc.entryGuidance.push({
        title: "Check advising",
        detail: "Ask the advisor.",
        source: "https://login.osu.edu/?token=SENTINEL",
      });
      doc.private = "SENTINEL";
      doc.terms[0].courses[0].private = "SENTINEL";
      const { pages, text, links, metadata } = await parse(doc);
      assert.ok(pages.length >= 2 && pages.length <= 5);
      assert.match(text, /AU2026/);
      assert.match(text, /1\.5/);
      assert.doesNotMatch(
        text,
        /known_hours|estimated_hours|Evidence & source|证据与来源|classes\.osu\.edu/,
      );
      const coursePages = new Set(
        doc.terms
          .flatMap((t) => t.courses)
          .map((c) => pages.findIndex((p) => p.includes(c.code))),
      );
      const guidancePage = pages.findIndex((p) => p.includes("BUSADM 1200"));
      assert.ok(
        guidancePage > Math.max(...coursePages),
        "advising guidance must start on a separate page",
      );
      assert.match(
        pages[guidancePage],
        locale === "zh" ? /规划须知/ : /Planning notes/,
      );
      assert.equal(
        text.match(/Two rules disagree|核对适用的规则版本/g)?.length,
        1,
      );
      assert.match(
        text,
        locale === "zh" ? /查看课程详情/ : /Inspect course details/,
      );
      assert.match(text, locale === "zh" ? /请顾问确认/ : /Ask an advisor/);
      assert.equal(text.match(/BUSADM 1200/g)?.length, 1);
      assert.ok(links.some((l) => l.url === fisher));
      assert.ok(links.some((l) => l.dest));
      assert.doesNotMatch(
        JSON.stringify([text, metadata, links]),
        /SENTINEL|login\.osu\.edu/,
      );
      for (const t of doc.terms) {
        assert.ok(
          pages.some((p) => t.courses.every((c) => p.includes(c.code))),
          t.term,
        );
      }
      let previous = -1;
      for (const code of doc.terms.flatMap((t) =>
        t.courses.map((c) => c.code),
      )) {
        assert.ok(text.indexOf(code) > previous, code);
        previous = text.indexOf(code);
      }
    },
  );
}
for (const locale of ["en", "zh"]) {
  test(
    "a very long term repeats its header, preserves mixed-script titles and leaves no one-row tail in " +
      locale,
    async (t) => {
      localFont(t);
      const doc = pdfFixture(locale, [83]);
      doc.terms[0].courses[3].title =
        "计算机导论 & Practice (Honors) · ".repeat(10) + "结束";
      const { pages, text } = await parse(doc);
      assert.ok(pages.length >= 3);
      assert.match(text, /结束/);
      for (const page of pages.slice(1)) {
        assert.match(page, locale === "zh" ? /续/ : /continued/);
        assert.match(page, locale === "zh" ? /课程/ : /Course/);
        assert.ok((page.match(/CSE 2\d{3}/g) ?? []).length >= 2);
      }
      assert.equal(text.match(/CSE 2\d{3}/g)?.length, 83);
    },
  );
  test(
    "forceTerm PDF identifies the requested term in " + locale,
    async (t) => {
      localFont(t);
      const doc = pdfFixture(locale, [1, 1]);
      doc.risks.push({
        course: "CSE 2100",
        term: "1272",
        destinationTerm: "1278",
        event: "forceTerm",
        outcome: "incomplete",
        affected: [],
        provenDelayTerms: null,
      });
      const { text } = await parse(doc);
      assert.match(
        text,
        locale === "zh"
          ? /CSE 2100 · 2027 春季 · 指定学期 2027 秋季/
          : /CSE 2100 · Spring 2027 · Fixed term Autumn 2027/,
      );
      assert.match(
        text,
        locale === "zh"
          ? /请问顾问[^？]*2027 秋季/
          : /For your advisor[^?]*Autumn 2027/,
      );
    },
  );
  test(
    "mixed evidence preserves the load, risk scope, footnote targets and all distinct checks in " +
      locale,
    async (t) => {
      localFont(t);
      const sample = pdfFixture(locale, [5], 3);
      const [term] = sample.terms;
      const [first, second, third] = term.courses;
      first.title = null;
      first.source = "existing";
      first.origin = "manual";
      first.locked = true;
      Object.assign(second, {
        credits: null,
        estimatedHours: 1.125,
        evidenceLevel: "estimated_hours",
        observedTerm: "1262",
        sourceId: "s2",
        history: {
          observations: [
            { term: "1242", state: "unknown" },
            { term: "1252", state: "absent" },
            { term: "1262", state: "offered" },
          ],
          known: 2,
          observed: 1,
          simulationOnly: true,
          reason: "limited",
        },
      });
      Object.assign(third, {
        credits: null,
        estimatedHours: null,
        evidenceLevel: "unknown",
      });
      term.knownCredits = 4.5;
      term.totalLoad = null;
      sample.sources.push({
        id: "s2",
        kind: "history",
        term: "1262",
        campus: term.homeCampus,
        url,
      });
      sample.findings[0].sourceIds.push("s2");
      sample.findings[1].code = "forecast_only";
      sample.findings[2].code = "hours_unknown";
      sample.risks.push({
        course: second.code,
        term: term.term,
        event: "missed",
        outcome: "incomplete",
        affected: [third.code],
        conditionalChain: true,
        provenDelayTerms: null,
      });
      sample.review.search.limitedBy = ["beam", "missing_evidence"];
      sample.assumptions = ["forecast_hours"];
      const official =
        "https://csw.osu.edu/wp-content/uploads/2024/10/BSSW-Handbook-25.pdf#page=3";
      sample.entryGuidance.push({
        title: "Handbook",
        detail: "Advising (2026) & 100%",
        source: official,
      });
      const doc = studyExportV2Schema.parse(sample);
      const { text, links } = await parse(doc);
      assert.match(text, /Two rules disagree|核对适用的规则版本/);
      assert.match(text, /Estimated from past offerings|根据历史开课记录预排/);
      assert.match(text, /Check missing credits|补充未确认的学分/);
      assert.ok(links.some((l) => l.url === official));
      assert.ok(links.filter((l) => l.dest).length >= 3);
      assert.doesNotMatch(
        text,
        /1242 unknown|1252 absent|1262 offered|missed · incomplete/,
      );
      assert.match(
        text,
        /CSE 2101 · (Spring 2027 · Missed course · Unresolved|2027 春季 · 错过课程 · 尚无结论)/,
      );
      assert.match(
        text,
        locale === "zh" ? /预计总负荷 待核/ : /Projected load pending/,
      );
      assert.doesNotMatch(text, /missing_evidence|forecast_hours|\bbeam\b/);
      assert.doesNotMatch(text, /s1 MNS 1272 catalog|s2 MNS 1262 history/);
      assert.ok(!links.some((l) => l.url === url));
    },
  );
  test(
    "no appendix on a one-term plan with a precise estimated total in " +
      locale,
    async (t) => {
      localFont(t);
      const doc = pdfFixture(locale, [2]);
      const [term] = doc.terms;
      Object.assign(term.courses[0], {
        credits: null,
        estimatedHours: 1.125,
        evidenceLevel: "estimated_hours",
        history: {
          observations: ["1242", "1252", "1262"].map((term) => ({
            term,
            state: "unknown",
          })),
          known: 0,
          observed: 0,
          reason: "unavailable",
          simulationOnly: true,
        },
      });
      Object.assign(term, {
        knownCredits: 1.5,
        totalLoad: 2.625,
        published: false,
      });
      const { pages, text } = await parse(studyExportV2Schema.parse(doc));
      assert.equal(pages.length, 1);
      assert.doesNotMatch(text, /0\/0/);
      assert.doesNotMatch(text, /历史不足|No verified history|unavailable ·/);
      assert.match(text, /~1\.125/);
      assert.doesNotMatch(text, /复核清单|Review checklist/);
      assert.match(
        text,
        locale === "zh" ? /预计总负荷 2\.625/ : /Projected load 2\.625/,
      );
    },
  );
  test(
    "a single overflow row keeps a course companion in " + locale,
    async (t) => {
      localFont(t);
      const doc = pdfFixture(locale, [locale === "zh" ? 40 : 45]);
      const { rows, pages } = await parse(doc);
      assert.ok(rows.filter((row) => row.page === pages.length).length >= 2);
      assert.match(pages.at(-1), locale === "zh" ? /续/ : /continued/);
    },
  );
}
