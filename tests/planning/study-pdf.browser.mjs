// Standalone synthetic browser suite and real-file assertions shared with release02.
import {
  emptyPlan,
  planSchema,
  PLAN_STORAGE_KEY,
} from "../../src/lib/planning/model.ts";
import { record } from "./reference-fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
import { studyReviewScenario as scenario } from "../../scripts/dev-db/scenarios.mjs";
import assert from "node:assert/strict";
import { parseStudyExport } from "../../src/lib/planning/study-export-schema.ts";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { studySourceUrl } from "../../src/lib/planning/study-source-url.ts";

import { localizedTermCode } from "../../src/lib/i18n.ts";
import { reasons } from "../../src/lib/planning/study-finding-copy.ts";

const forbidden =
  /stored-id|private-render-error|private-student-case|private-title-case|private-note-case|private-font-error|course-atlas:private|clinical-record-key|@private\.invalid/i;
export function leaked(payload) {
  let data = typeof payload === "string" ? payload : JSON.stringify(payload);
  for (let i = 0; i < 4; i++) {
    if (forbidden.test(data)) return true;
    const next = data.replace(/%([0-9a-f]{2})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
    if (next === data) return false;
    data = next;
  }
  return forbidden.test(data);
}
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const compact = (s) => s.replace(/\s+/g, "");
const pdfPage = (modal, n) =>
  modal.locator('[data-study-pdf-page="' + n + '"]');

export async function watchStudyExports(page, base, locale) {
  let fonts = 0;
  const errors = [];
  await page.route(base + "/fonts/noto-sans-sc-regular.woff2", (route) => {
    const req = route.request();
    if (["fetch", "xhr"].includes(req.resourceType())) {
      fonts++;
      if (fonts === 1 && locale === "zh")
        return route.fulfill({ status: 503, body: "private-font-error" });
    }
    return route.fallback();
  });
  function track(req) {
    const url = new URL(req.url());
    if (
      leaked([req.url(), req.headers(), req.postData()]) ||
      (url.origin !== base && !["data:", "blob:"].includes(url.protocol))
    )
      errors.push(req.method() + " " + url.origin);
  }
  page.on("request", track);
  await page.evaluate(() => {
    const data = (window.pdfProbe = { pdf: [], active: [], created: 0 });
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function (...args) {
      const result = await read.apply(this, args);
      if (this.type.startsWith("application/pdf")) {
        const hash = await crypto.subtle.digest("SHA-256", result);
        data.pdf.push(
          Array.from(new Uint8Array(hash), (b) =>
            b.toString(16).padStart(2, "0"),
          ).join(""),
        );
      }
      return result;
    };
    const create = URL.createObjectURL.bind(URL),
      release = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (value) => {
      const url = create(value);
      if (
        value instanceof Blob &&
        /^(application\/pdf|application\/json|image\/png)/.test(value.type)
      ) {
        data.created++;
        data.active.push(url);
      }
      return url;
    };
    URL.revokeObjectURL = (url) => {
      data.active = data.active.filter((value) => value !== url);
      return release(url);
    };
    // Observe the real scheduled cleanup callbacks without waiting a full
    // minute per download. No application deadline or Worker timer is touched.
    const timer = window.setTimeout;
    window.setTimeout = function (handler, ms, ...args) {
      return timer.call(
        window,
        handler,
        ms === 60000 &&
          typeof handler === "function" &&
          String(handler).includes("revokeObjectURL")
          ? 0
          : ms,
        ...args,
      );
    };
  });
  return {
    fonts: () => fonts,
    async stop() {
      page.off("request", track);
      assert.deepEqual(errors, [], "Study export leaked request data");
      await page.waitForFunction(() => !window.pdfProbe.active.length);
      const trace = await page.evaluate(() => window.pdfProbe);
      assert.ok(trace.created >= 4);
      assert.equal(
        trace.pdf.length,
        1,
        "Only the displayed PDF may be generated for repeated downloads",
      );
      console.log("PASS export privacy and resource cleanup", locale, {
        fonts,
        created: trace.created,
      });
    },
  };
}

export async function checkStudyPng(file, modal) {
  const bytes = await readFile(await file.path());
  assert.deepEqual(
    [...bytes.subarray(0, 8)],
    [137, 80, 78, 71, 13, 10, 26, 10],
  );
  assert.equal(bytes.readUInt32BE(16), 2200);
  assert.equal(bytes.readUInt32BE(20), 1700);
  const image = await modal
    .locator("img")
    .first()
    .evaluate((el) => el.currentSrc);
  assert.ok(image.startsWith("data:image/png;base64,"));
  assert.deepEqual(bytes, Buffer.from(image.split(",")[1], "base64"));
}

async function validateLinks(pdf, links, guidance) {
  let local = 0;
  const official = new Set();
  for (const item of links) {
    if (item.url) {
      assert.equal(studySourceUrl(item.url), item.url);
      const target = new URL(item.url);
      assert.equal(target.protocol, "https:");
      assert.ok(
        target.hostname === "osu.edu" || target.hostname.endsWith(".osu.edu"),
      );
      assert.equal(target.username + target.password + target.search, "");
      official.add(item.url);
    } else if (item.dest) {
      const dest =
        typeof item.dest === "string"
          ? await pdf.getDestination(item.dest)
          : item.dest;
      assert.ok(dest?.length, "A document link is dangling");
      const index =
        typeof dest[0] === "number" ? dest[0] : await pdf.getPageIndex(dest[0]);
      assert.ok(index >= 0 && index < pdf.numPages);
      local++;
    } else assert.fail("Unexpected link in the plan");
  }
  assert.ok(local > 0, "No document navigation");
  assert.deepEqual(
    official,
    new Set(guidance.map((g) => g.source)),
    "only registered college guidance links may appear",
  );
  return official;
}

function courseRows(lines, doc) {
  const excerpt = lines.map((l) => l.str).join(" ");
  const normalized = compact(excerpt);
  assert.ok(normalized.includes(compact(doc.program.version)));
  assert.ok(normalized.includes(doc.locale === "zh" ? "春季" : "Spring"));
  assert.match(normalized, /1\.5/);
  const expected = doc.terms.flatMap((t) =>
    t.courses.map((c) => ({ ...c, term: t.term })),
  );
  assert.ok(expected.some((c) => (c.credits ?? c.estimatedHours) === 1.5));
  // Locate actual semester headings, skipping the running footer and route
  // summary. A duplicate code mentioned in an action is not a course row.
  const headings = lines.flatMap((l, index) => {
    if (l.y < 34 || l.y > 750 || Math.abs(l.x - 36) > 0.5) return [];
    const term = doc.terms.find((t) => compact(l.str) === compact(t.label));
    return term ? [{ index, term }] : [];
  });
  assert.deepEqual(
    headings.map((h) => h.term.term),
    doc.terms.map((t) => t.term),
  );
  const appendix = lines.findIndex(
    (l, i) =>
      i > headings.at(-1).index &&
      compact(l.str) === (doc.locale === "zh" ? "规划须知" : "Planningnotes"),
  );
  assert.ok(appendix > headings.at(-1).index, "Missing full review appendix");
  assert(
    lines[appendix].page > lines[headings.at(-1).index].page,
    "advising notes must start on a fresh sheet",
  );
  assert.doesNotMatch(
    lines
      .slice(0, appendix)
      .map((l) => l.str)
      .join(" "),
    /known_hours|estimated_hours|Evidence & source|证据与来源|https?:\/\//,
  );
  const findings = compact(
    lines
      .slice(appendix)
      .map((l) => l.str)
      .join(" "),
  );
  const groups = Map.groupBy(doc.findings, (item) =>
    [item.code, item.severity].join("/"),
  );
  for (const group of groups.values()) {
    const title = reasons[group[0].code][doc.locale === "zh" ? 2 : 1];
    assert(findings.includes(compact(title)), "Missing finding " + title);
    for (const item of group) {
      for (const code of item.courses)
        assert(
          findings.includes(compact(code)),
          "Missing affected course " + code,
        );
      for (const term of item.terms)
        assert(
          findings.includes(compact(localizedTermCode(term, doc.locale))),
          "Missing affected term " + term,
        );
    }
  }
  for (const risk of doc.risks) {
    const event = {
      missed: ["Missed course", "错过课程"],
      excludeTerm: ["Term excluded", "排除学期"],
      forceTerm: ["Fixed term", "指定学期"],
      lostOffering: ["Offering cancelled", "取消开课"],
      admissionDelayed: ["Admission delayed", "录取推迟"],
      removePin: ["Lock removed", "取消锁定"],
    }[risk.event][doc.locale === "zh" ? 1 : 0];
    assert.ok(
      findings.includes(
        compact(
          [risk.course, localizedTermCode(risk.term, doc.locale), event].join(
            "·",
          ),
        ),
      ),
    );
    const outcome = {
      incomplete: ["Unresolved", "尚无结论"],
      witness_on_time: ["On-time option found", "找到按时完成的方案"],
      witness_later: ["Later option found", "找到较晚完成的方案"],
      proved_no_in_horizon: ["No option within this window", "规划期内无解"],
      not_applicable: ["Does not apply", "不适用"],
    }[risk.outcome][doc.locale === "zh" ? 1 : 0];
    assert(
      findings.includes(compact(outcome)),
      "Missing scenario result " + outcome,
    );
  }
  for (const [n, { index, term }] of headings.entries()) {
    const block = lines.slice(index, headings[n + 1]?.index ?? appendix);
    const rows = block.filter(
      (l) => Math.abs(l.x - 41) < 0.5 && /^[A-Z].*\s+\d/.test(l.str),
    );
    assert.deepEqual(
      rows.map((r) => r.str),
      term.courses.map((c) => c.code),
      term.label + " course order or multiplicity mismatch",
    );
    for (const [i, line] of rows.entries()) {
      const row = block.filter(
        (l) => l.page === line.page && Math.abs(l.y - line.y) < 2,
      );
      const c = term.courses[i];
      const cells = (min, max) =>
        compact(
          row
            .filter((l) => l.x >= min && l.x < max)
            .map((l) => l.str)
            .join(" "),
        );
      assert.equal(cells(350, 406), c.campus, c.code + " campus mismatch");
      const credits =
        c.credits !== null
          ? String(c.credits)
          : c.estimatedHours !== null
            ? "~" + c.estimatedHours
            : "—";
      assert.equal(cells(406, 464), credits, c.code + " hours mismatch");
      assert.equal(
        cells(464, 600),
        compact(
          {
            existing: ["Existing", "已有安排"],
            suggested: ["Suggested", "本次建议"],
            practicum: ["Practicum", "实习预留"],
          }[c.source][doc.locale === "zh" ? 1 : 0],
        ) + (c.needsReview ? "*" : ""),
        c.code + " status mismatch",
      );
    }
  }
  console.log("PASS schedule and checklist", doc.locale, {
    terms: doc.terms.length,
    courses: expected.length,
    checks: doc.findings.length,
  });
}

export async function checkStudyPdf({
  file,
  repeated,
  page,
  modal,
  doc,
  output,
  t,
}) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const bytes = await readFile(await file.path());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.deepEqual(await readFile(await repeated.path()), bytes);
  assert.ok(
    file
      .suggestedFilename()
      .includes(doc.terms[0].term + "-" + doc.terms.at(-1).term),
  );
  assert.deepEqual(
    await page.evaluate(() => window.pdfProbe.pdf),
    [digest(bytes)],
    "Downloaded bytes changed after preview",
  );
  const task = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
  });
  const lines = [],
    links = [];
  try {
    const pdf = await task.promise;
    const meta = await pdf.getMetadata();
    assert.equal(leaked([meta.info, meta.metadata?.getRaw()]), false);
    assert.ok(pdf.numPages > 1);
    for (let n = 1; n <= pdf.numPages; n++) {
      if (n > 1)
        await modal
          .getByRole("button", { name: t("Next page", "下一页"), exact: true })
          .press("Enter");
      const preview = pdfPage(modal, n);
      await preview.waitFor();
      assert.ok(
        await preview.evaluate(
          (el) => el.clientWidth > 0 && el.clientHeight > 0,
        ),
      );
      assert.ok(
        await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      if (output)
        await preview.screenshot({
          path: output + "/preview-" + n + ".png",
          animations: "disabled",
        });
      const sheet = await pdf.getPage(n),
        view = sheet.getViewport({ scale: 1 });
      const text = await sheet.getTextContent(),
        annotations = await sheet.getAnnotations();
      assert.equal(leaked([text.items, annotations]), false);
      const items = text.items.filter((i) => i.str?.trim());
      assert.ok(items.length > 3, "The saved PDF requires native text");
      assert.match(
        compact(items.map((i) => i.str).join("")),
        /osu-course\.kjch\.net/,
      );
      for (const item of items) {
        const [x, y] = item.transform.slice(4);
        assert.ok(
          x >= -1 &&
            x + item.width <= view.width + 1 &&
            y > 0 &&
            y < view.height,
          "Text outside page " + n,
        );
        lines.push({ page: n, str: item.str, x, y });
      }
      links.push(...annotations.filter((a) => a.subtype === "Link"));
      if (output) {
        const viewport = sheet.getViewport({ scale: 1.5 });
        const target = pdf.canvasFactory.create(
          Math.ceil(viewport.width),
          Math.ceil(viewport.height),
        );
        try {
          await sheet.render({
            canvas: target.canvas,
            canvasContext: target.context,
            viewport,
          }).promise;
          await writeFile(
            output + "/download-" + n + ".png",
            target.canvas.toBuffer("image/png"),
          );
        } finally {
          pdf.canvasFactory.destroy(target);
        }
      }
      sheet.cleanup();
    }
    if (output)
      await writeFile(
        output + "/extracted.json",
        JSON.stringify({ lines, links, info: meta.info }, null, 2),
      );
    const sources = await validateLinks(pdf, links, doc.entryGuidance);
    for (const { source } of doc.entryGuidance)
      if (source)
        assert.ok(sources.has(source), "Missing advising source " + source);
    courseRows(lines, doc);
    // "11.5" contains "1.5". A substring-only check would miss this.
    const changed = lines.map((row) =>
      row.x >= 406 && row.x < 464 && /^~?1\.5$/.test(row.str)
        ? { ...row, str: row.str.replace("1.5", "11.5") }
        : row,
    );
    assert.throws(() => courseRows(changed, doc), /hours mismatch/);
    console.log("PASS native PDF", doc.locale, {
      pages: pdf.numPages,
      links: links.length,
      bytes: bytes.length,
    });
  } finally {
    await task.destroy();
  }
}

export async function exerciseStudyExport({
  page,
  base,
  locale,
  width,
  output,
  t,
  release02 = false,
}) {
  const folder = output ? output + "/" + locale + "-" + width : undefined;
  if (folder) await mkdir(folder, { recursive: true });
  const audit = await watchStudyExports(page, base, locale);
  const downloads = [];
  page.on("download", (file) => downloads.push(file));
  const leaks = [];
  const track = (request) => {
    if (
      /stored-id|stored%2did/i.test(
        request.url() + " " + (request.postData() ?? ""),
      )
    )
      leaks.push(request.method());
  };
  page.on("request", track);
  // Fail only the planner's first sheet. Neither JSON version depends on
  // canvas, and the PDF must remain usable after a PNG failure.
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toDataURL;
    window.exportSheets = 0;
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      if (
        this.width === 2200 &&
        this.height === 1700 &&
        ++window.exportSheets === 1
      )
        throw Error("private-render-error");
      return original.apply(this, args);
    };
  });

  await page.locator("[data-study-export]").click();
  const exportModal = page.getByRole("dialog", {
    name: t("Export preview", "导出预览"),
  });
  const detailed = t("Detailed v2", "详细版 v2");
  const compatible = t("Compatible v1", "兼容版 v1");
  const visibleJson = () => exportModal.locator("pre").textContent();
  const download = async (format, count) => {
    const save = exportModal.getByRole("button", {
      name: t("Download ", "下载 ") + format,
    });
    await save.waitFor();
    assert.equal(downloads.length, count);
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      save.click(),
    ]);
    assert.ok(file.suggestedFilename().endsWith("." + format.toLowerCase()));
    assert.match(file.suggestedFilename(), /_\d{14}\.(png|json|pdf)$/);
    assert.equal(await file.failure(), null);
    if (folder)
      await file.saveAs(folder + "/" + count + "-" + file.suggestedFilename());
    return file;
  };
  const checkJson = async (version, count) => {
    const visible = await visibleJson();
    const doc = parseStudyExport(JSON.parse(visible));
    assert.equal(doc.schema, "waho.study-plan." + version);
    assert.ok(doc.terms.length > 0);
    assert.doesNotMatch(visible, /stored-id|private-render-error/);
    assert.equal(leaked(visible), false);
    const selected = await exportModal.locator("pre").evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      const value = sel.toString();
      sel.removeAllRanges();
      return value;
    });
    assert.equal(selected, visible, "Copied text must match the JSON file");
    const file = await download("JSON", count);
    assert.equal(doc.website, "osu-course.kjch.net");
    assert.match(
      file.suggestedFilename(),
      new RegExp(
        "^WahO-Study-Plan-" +
          doc.terms[0].term +
          "-" +
          doc.terms.at(-1).term +
          "-" +
          version +
          "_\\d{14}\\.json$",
      ),
    );
    const bytes = await readFile(await file.path());
    assert.deepEqual(bytes, Buffer.from(visible));
    assert.deepEqual(parseStudyExport(JSON.parse(bytes.toString("utf8"))), doc);
    return doc;
  };
  assert.equal(
    await exportModal
      .getByRole("radio", { name: "PDF", exact: true })
      .getAttribute("aria-checked"),
    "true",
  );
  if (locale === "zh")
    await exportModal.locator("[data-pdf-retry]").waitFor({ timeout: 60000 });
  else await pdfPage(exportModal, 1).waitFor({ timeout: 90000 });
  const beforeJson = await page.evaluate(() => window.pdfProbe.pdf);
  const fontsBeforeJson = audit.fonts();
  await exportModal.getByText("JSON", { exact: true }).click();
  await exportModal.getByText(detailed, { exact: true }).waitFor();
  const v2 = await checkJson("v2", 0);
  if (!release02)
    assert.ok(v2.risks.length > 0, "Reopening must include new results");
  await exportModal.getByText(compatible, { exact: true }).click();
  const v1 = await checkJson("v1", 1);
  assert.deepEqual(
    v1.terms.map((t) =>
      t.courses.map((c) => [c.code, c.campus, c.credits, c.estimatedHours]),
    ),
    v2.terms.map((t) =>
      t.courses.map((c) => [c.code, c.campus, c.credits, c.estimatedHours]),
    ),
  );
  assert.equal(await page.evaluate(() => window.exportSheets), 0);
  assert.equal(audit.fonts(), fontsBeforeJson);
  assert.deepEqual(await page.evaluate(() => window.pdfProbe.pdf), beforeJson);
  await exportModal.getByText(detailed, { exact: true }).click();
  await exportModal.getByText("PNG", { exact: true }).click();
  const retry = exportModal.getByRole("button", {
    name: t("Retry preview", "重新生成预览"),
  });
  await retry.waitFor();
  assert.ok(
    await exportModal
      .getByRole("button", { name: t("Download PNG", "下载 PNG") })
      .isDisabled(),
  );
  await exportModal.getByText("JSON", { exact: true }).click();
  assert.deepEqual(await checkJson("v2", 2), v2);

  const view = (format) =>
    exportModal.getByText(format, { exact: true }).click();
  await view("PDF");
  if (locale === "zh") {
    const btn = exportModal.locator("[data-pdf-retry]");
    await btn.waitFor({ timeout: 60000 });
    assert.ok(
      await exportModal
        .getByRole("button", { name: "下载 PDF", exact: true })
        .isDisabled(),
    );
    assert.equal(audit.fonts(), 1);
    assert.equal(leaked(await exportModal.innerText()), false);
    if (folder) await page.screenshot({ path: folder + "/font-failure.png" });
    await btn.press("Enter");
  }
  await pdfPage(exportModal, 1).waitFor({ timeout: 90000 });
  if (locale === "zh") assert.equal(audit.fonts(), 2);
  const file = await download("PDF", 3),
    repeated = await download("PDF", 4);
  await checkStudyPdf({
    file,
    repeated,
    page,
    modal: exportModal,
    doc: v2,
    output: folder,
    t,
  });
  await view("PNG");
  await retry.click();
  await exportModal.locator("img").first().waitFor();
  const png = await download("PNG", 5);
  await checkStudyPng(png, exportModal);
  for (let i = 0; i < 20; i++) await view(["PDF", "PNG", "JSON"][i % 3]);
  await view("JSON");
  assert.deepEqual(parseStudyExport(JSON.parse(await visibleJson())), v2);
  assert.equal(downloads.length, 6);
  page.off("request", track);
  assert.deepEqual(leaks, []);
  await page.keyboard.press("Escape");
  await exportModal.waitFor({ state: "hidden" });

  await audit.stop();
  console.log("PASS formats + 20 switches", locale, width, downloads.length);
  return JSON.stringify(v2, null, 2);
}

// Hold one actual PDF byte read at the boundary between PDF creation and
// rendering. Neither a format change nor closing the dialog may publish it.
async function checkCancellation(page, t, json) {
  const modal = page.getByRole("dialog", {
    name: t("Export preview", "导出预览"),
  });
  const open = page.locator("[data-study-export]");
  for (const close of [false, true]) {
    await page.evaluate(() => {
      const read = Blob.prototype.arrayBuffer;
      window.pdfRace = null;
      Blob.prototype.arrayBuffer = async function (...args) {
        if (this.type !== "application/pdf") return read.apply(this, args);
        Blob.prototype.arrayBuffer = read;
        const bytes = await read.apply(this, args);
        await new Promise((resolve) => (window.pdfRace = resolve));
        return bytes;
      };
    });
    await open.press("Enter");
    assert.equal(
      await modal
        .getByRole("radio", { name: "PDF", exact: true })
        .getAttribute("aria-checked"),
      "true",
    );
    await page.waitForFunction(() => typeof window.pdfRace === "function");
    assert.ok(
      await modal
        .getByRole("button", { name: t("Download PDF", "下载 PDF") })
        .isDisabled(),
    );
    if (close) {
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "hidden" });
    } else await modal.getByText("JSON", { exact: true }).click();
    await page.evaluate(async () => {
      window.pdfRace();
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
    });
    if (close) {
      await open.press("Enter");
      // The view survives dismissal, the cancelled renderer must not.
      assert.equal(
        await modal
          .getByText("PDF", { exact: true })
          .getAttribute("data-state"),
        "on",
      );
      await modal.getByText("JSON", { exact: true }).click();
    }
    assert.equal(await modal.locator("pre").textContent(), json);
    assert.equal(
      await modal.locator("[data-study-pdf-page],[data-pdf-retry]").count(),
      0,
    );
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
  }
  console.log("PASS cancel and close in-flight PDF");
}

// Track only this dialog's nodes: the surrounding Next dev client can retain
// other detached elements. Never hold a handle to a closed modal in Node.
async function repeatedPreviews(page, t, output) {
  const modal = page.getByRole("dialog", {
    name: t("Export preview", "导出预览"),
  });
  const open = page.locator("[data-study-export]");
  const cdp = await page.context().newCDPSession(page);
  const traces = [];
  try {
    const started = await page.evaluate(() => {
      window.pdfProbe.previews = [];
      return window.pdfProbe.pdf.length;
    });
    const workers = page.workers().length;
    for (let cycle = 1; cycle <= 20; cycle++) {
      await open.press("Enter");
      const pdfChoice = modal.getByRole("radio", { name: "PDF", exact: true });
      if (cycle === 1) await pdfChoice.press("Enter");
      assert.equal(await pdfChoice.getAttribute("aria-checked"), "true");
      await pdfPage(modal, 1).waitFor();
      await modal.evaluate((node) => {
        window.pdfProbe.previews.push([
          new WeakRef(node),
          new WeakRef(node.querySelector("img")),
        ]);
      });
      await page.keyboard.press("Escape");
      await modal.waitFor({ state: "detached" });
      if (cycle % 5) continue;
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await cdp.send("HeapProfiler.collectGarbage");
      const counters = await cdp.send("Memory.getDOMCounters");
      const sample = await page.evaluate(() => {
        const { previews, active, pdf } = window.pdfProbe;
        const retained = previews.flatMap((pair, i) =>
          pair.some((ref) => ref.deref()) ? [i + 1] : [],
        );
        return { retained, urls: active.length, pdfReads: pdf.length };
      });
      const trace = {
        cycle,
        ...counters,
        ...sample,
        workers: page.workers().length,
      };
      traces.push(trace);
      console.log("Preview lifecycle", JSON.stringify(trace));
      if (output)
        await writeFile(
          output + "/preview-lifecycle.json",
          JSON.stringify(traces, null, 2),
        );
      assert.equal(trace.pdfReads, started + cycle);
      assert.equal(trace.urls, 0);
      assert.ok(trace.workers <= workers, "PDF workers left running");
      assert.ok(
        trace.retained.every((n) => n > cycle - 2),
        "Old previews have accumulated",
      );
    }
    console.log("PASS 20 open/close cycles");
  } finally {
    await cdp.detach();
  }
}

async function checkFullSchedule(page, locale, t, output, width) {
  const modal = page.getByRole("dialog", {
    name: t("Export preview", "导出预览"),
  });
  const changed = locale === "zh" ? "en" : "zh";
  const choose = (format) =>
    modal.getByRole("radio", { name: format, exact: true }).click();
  const download = async (format) => {
    const save = modal.getByRole("button", {
      name: t("Download ", "下载 ") + format,
    });
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      save.click(),
    ]);
    assert.equal(await file.failure(), null);
    assert.ok(file.suggestedFilename().endsWith("." + format.toLowerCase()));
    assert.match(file.suggestedFilename(), /_\d{14}\.(png|pdf|json)$/);
    return file;
  };
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  for (const [index, selector] of [
    "[data-study-export]",
    "[data-semester-export]",
  ].entries()) {
    const trigger = page.locator(selector);
    if (await trigger.evaluate((el) => !!el.closest("[inert]"))) {
      await page.locator("[data-toolbar-switch]").press("Enter");
      await page
        .locator("[data-plan-slide]:not([inert]) " + selector)
        .waitFor();
    }
    assert.equal(
      await trigger.getAttribute("aria-label"),
      index
        ? t("Export saved schedule", "导出已排课表")
        : t("Export recommendations", "导出推荐课表"),
    );
    await trigger.press("Enter");
    await modal.waitFor();
    assert.equal(
      await modal
        .getByRole("radio", { name: "PDF", exact: true })
        .getAttribute("aria-checked"),
      "true",
    );
    await choose("JSON");
    const scope = modal.locator("[data-export-completed]");
    assert.equal(
      await scope.isChecked(),
      false,
      "completed courses require a fresh opt-in",
    );
    const initial = await modal.locator("pre").textContent();
    assert.doesNotMatch(initial, /PAST 1110/);
    const uiLanguage = () =>
      page.evaluate(() => localStorage.getItem("course-atlas:locale:v1"));
    assert.equal(await uiLanguage(), locale);
    const language = (value) =>
      modal.locator('[data-export-language="' + value + '"]');
    if (index === 0) await language(changed).press("Enter");
    assert.equal(await language(changed).getAttribute("data-state"), "on");
    await scope.press("Space");
    assert(await scope.isChecked());
    assert.equal(await uiLanguage(), locale);
    assert.equal(
      new URL(page.url()).searchParams.get("studyLanguage"),
      changed,
    );
    const contents = await modal.locator("pre").textContent();
    const document = JSON.parse(contents);
    assert.equal(document.locale, changed);
    assert.equal(document.schema, "waho.semester-plan.v1");
    assert.equal(document.scope, "with-completed");
    assert.equal(document.website, "osu-course.kjch.net");
    const records = document.terms.flatMap((r) => r.courses);
    assert.equal(
      records.find((c) => c.code === "PAST 1110").title,
      "Public past course",
    );
    assert.deepEqual(
      records
        .filter((c) => c.code === "PAST 1110")
        .map((c) => [c.status, c.campus, c.credits]),
      [["completed", "MNS", 3]],
    );
    assert.equal(document.terms[0].label, localizedTermCode("1268", changed));
    assert.equal(document.terms[0].term, "1268");
    assert.equal(leaked(contents), false);
    assert.equal(
      await readFile(await (await download("JSON")).path(), "utf8"),
      contents,
    );
    await choose("PDF");
    await pdfPage(modal, 1).waitFor({ timeout: 90000 });
    const pdf = await download("PDF");
    const bytes = await readFile(await pdf.path());
    const hash = await page.evaluate(() => window.pdfProbe.pdf.at(-1));
    assert.equal(hash, digest(bytes));
    const task = getDocument({
      data: new Uint8Array(bytes),
      disableFontFace: true,
      useSystemFonts: false,
    });
    try {
      const file = await task.promise;
      const first = (await (await file.getPage(1)).getTextContent()).items
        .map((i) => i.str)
        .join(" ");
      assert.equal(leaked(first), false);
      assert.match(first, /Public past course/);
      assert(
        first.includes("PAST 1110") &&
          first.includes(changed === "zh" ? "已修" : "Completed"),
      );
      assert.doesNotMatch(first, /known_hours|Evidence & source|证据与来源/);
    } finally {
      await task.destroy();
    }
    if (output)
      await page.screenshot({
        path:
          output +
          "/" +
          locale +
          "-" +
          width +
          "/" +
          (index ? "semester" : "full") +
          "-preview.png",
      });
    await choose("PNG");
    await modal.locator("img").first().waitFor();
    await checkStudyPng(await download("PNG"), modal);
    assert(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await choose("JSON");
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "detached" });
    await page.locator(selector + ":focus").waitFor();
  }
  console.log(
    "PASS full history + semester files + independent language",
    locale,
    width,
  );
}

async function synthetic() {
  const { chromium } = await import(
    process.env.PLAYWRIGHT_MODULE ?? "playwright"
  );
  const base = localOrigin(
    process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3218",
  );
  const output = process.env.PLANNING_TEST_OUTPUT;
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  });
  const seed = emptyPlan();
  record({ plan: seed }, "TEST 9911", "in-progress", "Spring2027", 1.5, {
    id: "private-student-case",
    title: "private-title-case",
  });
  for (const id of ["past-a", "past-b"]) {
    record({ plan: seed }, "PAST 1110", "completed", "Autumn2026", 3, {
      id,
      title: "private-title-case",
      bdpGrade: "A",
    });
    seed.semesters.at(-1).campus = "MNS";
  }
  seed.schedule.sectionChoices = { Spring2027: { "TEST 9911": ["stored-id"] } };
  const original = planSchema.parse(seed);
  assert.ok(leaked(original), "Private markers are required");
  try {
    for (const [width, locale] of [
      [390, "en"],
      [1360, "zh"],
      [390, "zh"],
      [1360, "en"],
    ]) {
      const t = (en, zh) => (locale === "zh" ? zh : en);
      const context = await browser.newContext({
        viewport: { width, height: width < 500 ? 820 : 950 },
        locale: t("en-US", "zh-CN"),
        hasTouch: width < 500,
        reducedMotion: "reduce",
        serviceWorkers: "block",
        colorScheme: width < 500 ? "dark" : "light",
      });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      await page.clock.setFixedTime(new Date("2026-12-15T16:00:00Z"));
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(
        ([loc, key, plan]) => {
          localStorage.setItem(key, JSON.stringify(plan));
          localStorage.setItem("course-atlas:locale:v1", loc);
          localStorage.setItem("course-atlas:translation-guide:v1", "done");
          // Deliver the actual automatic result only after the first preview
          // opens. A late reply must not change data the user already reviewed.
          const send = Worker.prototype.postMessage;
          window.holdRisk = true;
          Worker.prototype.postMessage = function (message, ...args) {
            if (
              window.holdRisk &&
              message?.type === "risk" &&
              !message.request
            ) {
              const receive = this.onmessage;
              this.onmessage = (e) => {
                if (window.holdRisk)
                  window.releaseRisk = () => receive.call(this, e);
                else receive.call(this, e);
              };
            }
            return send.call(this, message, ...args);
          };
        },
        [locale, PLAN_STORAGE_KEY, original],
      );
      await context.route("**/*", async (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (
          url.origin !== base ||
          req.method() !== "GET" ||
          url.pathname.startsWith("/_vercel")
        )
          return route.abort();
        if (url.pathname === "/api/auth/get-session")
          return route.fulfill({ json: null });
        if (url.pathname === "/api/account/access")
          return route.fulfill({
            json: {
              admin: false,
              accountId: null,
              development: false,
              expiresAt: null,
            },
          });
        if (url.pathname === "/api/planning/export-titles") {
          const { term, campus } = Object.fromEntries(url.searchParams);
          assert.equal(url.searchParams.size, 2);
          assert.equal(req.headers()["cookie"], undefined);
          assert.equal(req.headers()["referer"], undefined);
          return route.fulfill({
            json: {
              campus,
              term,
              observedTerm: term,
              titles:
                term === "1268" && campus === "MNS"
                  ? [["PAST 1110", "Public past course"]]
                  : [],
            },
          });
        }
        if (url.pathname === "/api/planning/reference") {
          if (url.searchParams.get("view") === "tree") {
            // Only the academic affiliation is fictional, to exercise links.
            const response = await route.fetch();
            const json = await response.json();
            const program = (json.tree ?? json).program;
            assert.equal(program.code, scenario.code);
            program.college = "Business";
            return route.fulfill({ response, json });
          }
          return route.continue();
        }
        if (url.pathname.startsWith("/api/"))
          return route.fulfill({ status: 503, json: {} });
        return route.continue();
      });
      console.log("Synthetic study export", width, locale);
      const button = (name) => page.getByRole("button", { name, exact: true });
      await page.goto(base + "/planning", {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await button(t("Balance semesters", "多学期排课")).click();
      await page
        .getByPlaceholder(/Information Systems, INFOSYS/)
        .fill(scenario.code);
      await page.locator("#ref-program-" + scenario.program).click();
      // The historical record is in Mansfield. Resolve the spring campus
      // explicitly, leaving the original MNS record untouched in both exports.
      const campus = page.getByRole("combobox", {
        name: t("Starting campus", "开始排课时的校区"),
        exact: true,
      });
      await campus.click();
      await page.locator('[data-choice-value="COL"]').click();
      await button(t("Preview schedule", "生成排课预览")).click();
      await page.locator('[data-study-tab="checks"]').click({ timeout: 60000 });
      await page.locator("[data-study-export]").click({ timeout: 60000 });
      await page
        .getByRole("dialog")
        .getByRole("radio", { name: "JSON", exact: true })
        .click();
      const race = page.getByRole("dialog").locator("pre");
      const frozen = await race.textContent();
      assert.equal(JSON.parse(frozen).risks.length, 0);
      await page.evaluate(() => {
        window.holdRisk = false;
        window.releaseRisk?.();
      });
      await page
        .locator('[data-risk-state="ready"]')
        .waitFor({ state: "attached" });
      assert.equal(await race.textContent(), frozen);
      await page.keyboard.press("Escape");
      await race.waitFor({ state: "hidden" });
      const frozenJson = await exerciseStudyExport({
        page,
        base,
        locale,
        width,
        output,
        t,
      });
      await checkCancellation(page, t, frozenJson);
      if (width === 390 && locale === "en")
        await repeatedPreviews(page, t, output);
      await checkFullSchedule(page, locale, t, output, width);
      assert.deepEqual(errors, []);
      assert.deepEqual(
        await page.evaluate(
          (k) => JSON.parse(localStorage.getItem(k)),
          PLAN_STORAGE_KEY,
        ),
        original,
      );
      await context.close();
    }
    console.log("PASS 4/4 synthetic exports");
  } finally {
    await browser.close();
  }
}
if (import.meta.main) await synthetic();
