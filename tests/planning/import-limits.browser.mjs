import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { emptyPlan, PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { readPlanBackup } from "../../src/lib/planning/backup.ts";
import { syntheticPdf } from "./synthetic-pdf.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3000",
);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
const out = resolve(
  process.env.PLANNING_SCREENSHOT_DIR ??
    resolve(tmpdir(), "planning-import-limits"),
);
await mkdir(out, { recursive: true });
const initial = emptyPlan();
initial.documents = Array.from({ length: 39 }, (_, i) => ({
  id: "manual-" + i,
  source: "manual",
  pdfOrigin: "export",
  auditMode: "unknown",
  catalogTerm: null,
}));
const pick = (index) => ({
  name: "private-name-" + index + ".pdf",
  mimeType: "application/pdf",
  buffer:
    index === 12
      ? Buffer.from("plain text")
      : syntheticPdf([
          "Student Plan",
          "Student Name: Synthetic Private",
          ...(index === 13 ? ["Program: TEST-BA"] : []),
          "Autumn 2026",
          "Columbus",
          index === 13 ? "CSE 2123 3h Completed B+" : "CSE 1223 3h Registered",
        ]),
});
const browser = await chromium.launch({ headless: true });
try {
  for (const locale of ["en", "zh"]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width: 1380, height: 940 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const errors = [];
    await context.addInitScript(
      ({ locale, initial, key, origin }) => {
        if (location.origin !== origin || window !== window.top) return;
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        if (localStorage.getItem(key) === null)
          localStorage.setItem(key, JSON.stringify(initial));
        Object.defineProperty(navigator, "doNotTrack", {
          value: "1",
          configurable: true,
        });
      },
      { locale, initial, key: PLAN_STORAGE_KEY, origin: base.origin },
    );
    await context.route("**/*", (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (
        /private-name|Synthetic Private|bdpGrade/i.test(
          req.url() + (req.postData() ?? ""),
        )
      )
        errors.push("Exposed a private field");
      if (url.origin !== base.origin || !["GET", "HEAD"].includes(req.method()))
        return route.abort();
      if (url.pathname === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (
        url.pathname.startsWith("/api/") ||
        url.pathname.startsWith("/_vercel/")
      )
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(new URL("/planning", base).href, {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page
      .getByRole("button", { name: t("Reports", "导入与报告"), exact: true })
      .click({ timeout: 40000 });
    const pdf = page.locator('input[type=file][accept=".pdf"]');
    const panel = page.locator("[data-import-recovery]");
    const heading = panel.getByRole("heading");
    const capture = async (state) => {
      await page.evaluate(() => document.fonts.ready);
      for (const width of [1380, 390, 320]) {
        await page.setViewportSize({ width, height: 940 });
        await panel.evaluate((el) =>
          el.scrollIntoView({ block: "start", behavior: "instant" }),
        );
        assert.equal(
          await panel.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth + 1 &&
              document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          true,
          "overflow " + state + " " + width,
        );
        await page.screenshot({
          path: resolve(out, [state, width, locale].join("-") + ".png"),
        });
      }
    };
    await pdf.setInputFiles(Array.from({ length: 13 }, (_, i) => pick(i + 1)));
    await heading.waitFor();
    assert.match(await panel.innerText(), /13/);
    assert.match(await heading.innerText(), /2/);
    assert.doesNotMatch(await panel.innerText(), /private-name/);
    await capture("batch");
    await panel
      .getByRole("button", { name: t("Import in batches", "自动分批导入") })
      .press("Enter");
    const save = panel.getByRole("button", {
      name: t("Create independent plan", "新建独立方案"),
    });
    await save.waitFor({ timeout: 90_000 });
    const details = await panel.innerText();
    assert.match(details, /41/);
    assert.match(details, /40/);
    assert.match(details, /File 12|文件 12/);
    assert.match(details, /File 13|文件 13/);
    assert.match(details, /Include Programs/);
    assert.doesNotMatch(details, /private-name|Synthetic Private|B\+/);
    await capture("capacity");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      panel.getByRole("button", { name: /JSON/ }).click(),
    ]);
    const bytes = await readFile(await download.path());
    assert.doesNotMatch(
      bytes.toString(),
      /manual-|private-name|Synthetic Private/,
    );
    const backup = await readPlanBackup(
      new Blob([bytes]),
      new AbortController().signal,
    );
    assert.equal(backup.documents.length, 1);
    assert.equal(backup.semesters[0].courses[0].number, "2123");
    await save.click();
    await panel.getByRole("status").waitFor();
    await page.waitForFunction(
      (key) => JSON.parse(localStorage.getItem(key))?.scenarios?.length === 1,
      PLAN_STORAGE_KEY,
    );
    const saved = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      PLAN_STORAGE_KEY,
    );
    assert.equal(saved.documents.length, 40);
    assert.equal(saved.semesters[0].courses[0].number, "1223");
    assert.deepEqual(saved.scenarios[0].plan.semesters, backup.semesters);
    await panel
      .getByRole("button", {
        name: t("Dismiss import details", "关闭导入详情"),
      })
      .click();
    await panel.waitFor({ state: "hidden" });
    // Construct the oversized local file in-page, keeping its contents off the automation wire.
    await pdf.evaluate((input) => {
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new ArrayBuffer(20 * 1024 * 1024 + 1)], "private-name.pdf", {
          type: "application/pdf",
        }),
      );
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await heading.waitFor();
    assert.match(await panel.innerText(), /20,971,521/);
    assert.match(await panel.innerText(), /20 MB/);
    await capture("size");
    await heading.press("Escape");
    await panel.waitFor({ state: "hidden" });
    await page
      .locator('input[type=file][accept*=".json"]')
      .first()
      .evaluate((input) => {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File(
            [new ArrayBuffer(4 * 1024 * 1024 + 1)],
            "private-name.json",
            { type: "application/json" },
          ),
        );
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    await heading.waitFor();
    assert.match(await panel.innerText(), /4,194,305/);
    assert.match(await panel.innerText(), /4 MB/);
    assert.doesNotMatch(await panel.innerText(), /private-name/);
    const after = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      PLAN_STORAGE_KEY,
    );
    assert.deepEqual(after, saved);
    assert.deepEqual(errors, []);
    await context.close();
    console.log("Import recovery", locale, "passed");
  }
} finally {
  await browser.close();
}
