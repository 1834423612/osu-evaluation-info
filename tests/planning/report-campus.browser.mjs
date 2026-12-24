import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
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
    resolve(tmpdir(), "planning-report-campus"),
);
await mkdir(out, { recursive: true });
const sample = (campus) => ({
  name: "private-name.pdf",
  mimeType: "application/pdf",
  buffer: syntheticPdf([
    "Student Plan",
    "Student Name: Synthetic Private",
    ...(campus ? ["Level: Undergrad Campus: Mansfield"] : []),
    "Autumn 2026",
    "CSE 1223 3h Registered",
    "Spring 2027",
    "Campus: Newark",
    "TEST 1234 3h Planned",
  ]),
});
const browser = await chromium.launch({ headless: true });
try {
  for (const [locale, width, profile] of [
    ["en", 1380, true],
    ["zh", 390, true],
    ["zh", 320, false],
    ["en", 320, false],
  ]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width, height: 850 },
      hasTouch: width < 500,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const errors = [];
    await context.addInitScript(
      ({ locale }) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        Object.defineProperty(navigator, "doNotTrack", {
          value: "1",
          configurable: true,
        });
      },
      { locale },
    );
    await context.route("**/*", (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (
        /private-name|Synthetic Private|bdpGrade|profileCampus/i.test(
          req.url() + (req.postData() ?? ""),
        )
      )
        errors.push("Private field exposed");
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
    page.setDefaultTimeout(6500);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(new URL("/planning", base).href, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const importReport = async () => {
      await page
        .getByRole("button", { name: t("Reports", "导入与报告"), exact: true })
        .click({ timeout: 30000 });
      await page
        .locator('input[type=file][accept=".pdf"]')
        .setInputFiles(sample(profile));
    };
    const prompt = page.locator("[data-review-campuses]");
    const capture = async (label, scope) => {
      await scope.evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      assert.ok(
        await scope.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "horizontal overflow",
      );
      await page.screenshot({
        path: resolve(out, [label, width, locale].join("-") + ".png"),
      });
    };
    await importReport();
    await prompt.waitFor();
    const termCampus = (term) =>
      page.locator('[data-board-campus="' + term + '"]');
    await termCampus("Autumn2026").waitFor();
    assert.match(
      await termCampus("Autumn2026").innerText(),
      profile ? /Mansfield|曼斯菲尔德/ : /Choose|待选/,
    );
    assert.match(await termCampus("Spring2027").innerText(), /Newark|纽瓦克/);
    await capture("board", prompt);
    if (!profile) {
      assert.doesNotMatch(
        await termCampus("Autumn2026").innerText(),
        /Columbus|哥伦布/,
      );
      const pending = termCampus("Autumn2027").getByRole("combobox");
      await pending.click();
      await page.getByRole("option", { name: /Columbus/i }).click();
      assert.match(await pending.innerText(), /Columbus|哥伦布/);
    }
    await prompt.getByRole("button").press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await capture("review", dialog);
    const bulk = dialog.getByRole("combobox", {
      name: t("Campus for multiple terms", "批量设置校区"),
    });
    await bulk.click();
    await page.getByRole("option", { name: /Lima/i }).click();
    await dialog
      .getByRole("button", { name: t("Fill unconfirmed", "填入未确认学期") })
      .click();
    const spring = dialog.getByRole("combobox", {
      name: /Spring 2027|2027 春季/,
    });
    assert.match(await spring.innerText(), /Newark|纽瓦克/);
    await spring.click();
    await page.getByRole("option", { name: /Columbus/i }).click();
    await dialog
      .getByRole("button", { name: t("Confirm campuses", "确认校区") })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(
      (key) =>
        JSON.parse(localStorage.getItem(key))?.schedule?.campuses
          ?.Spring2027 === "COL",
      PLAN_STORAGE_KEY,
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await termCampus("Autumn2026").waitFor();
    assert.match(await termCampus("Autumn2026").innerText(), /Lima|利马/);
    assert.match(await termCampus("Spring2027").innerText(), /Columbus|哥伦布/);
    if (!profile)
      assert.match(
        await termCampus("Autumn2027").innerText(),
        /Columbus|哥伦布/,
      );
    assert.deepEqual(errors, []);
    await context.close();
    console.log("PASS", locale, width, profile);
  }
} finally {
  await browser.close();
}
