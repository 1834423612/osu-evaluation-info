import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  planSchema,
} from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { setCourseResults } from "../../src/lib/planning/record-results.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const origin = localOrigin(process.argv[2]);
const out = process.env.LIST_SCREENSHOTS;
if (out) mkdirSync(out, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
let seq = 0;
const id = () => "local-" + ++seq;
let mine = addPlanningCourse(
  emptyPlan(),
  { subject: "GENED", number: "1201" },
  "Spring2027",
  id,
);
mine = addPlanningCourse(
  mine,
  { subject: "CSE", number: "9999" },
  "Spring2027",
  id,
);
mine = addPlanningCourse(
  mine,
  { subject: "ACCTMIS", number: "2200" },
  "Autumn2026",
  id,
);
const course = mine.semesters
  .flatMap((s) => s.courses)
  .find((c) => c.subject === "ACCTMIS");
mine = setCourseResults(mine, "Autumn2026", [{ id: course.id, grade: "A" }]);
const plan = planSchema.parse(mine);

try {
  for (const [width, locale] of [
    [320, "en"],
    [390, "zh"],
    [1280, "en"],
    [1280, "zh"],
  ]) {
    const phone = width < 600;
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await isolate(context, origin, "guest", locale, new Set());
    await context.route(origin + "/api/pathways*", (r) => r.continue());
    await context.addInitScript(
      ({ key, value }) => localStorage.setItem(key, value),
      { key: PLAN_STORAGE_KEY, value: JSON.stringify(plan) },
    );
    const page = await context.newPage();
    page.setDefaultTimeout(8500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const t = (en, zh) => (locale === "en" ? en : zh);
    const capture = async (name, root) => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        name + " overflow at " + width,
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (out)
        await page.screenshot({
          path: out + "/" + locale + "-" + width + "-" + name + ".png",
          animations: "disabled",
        });
    };
    await page.goto(
      origin + "/lists/pathways/FINANCE-BS?variant=standard&compare=statistics",
      { timeout: 30000, waitUntil: "domcontentloaded" },
    );
    const url = page.url();
    const diff = page.locator("#plan-differences");
    await diff.getByText("STAT 1430.01", { exact: true }).waitFor();
    await diff.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("changes", diff);
    const tab = diff.getByRole("tab", { name: /^Moved|^跨学期/ });
    await tab.focus();
    await page.keyboard.press("ArrowRight");
    await diff
      .getByText(/Moved out|移出/)
      .first()
      .waitFor();
    await capture("changes-terms", diff);
    const trigger = page.getByRole("button", {
      name: t("Compare with my plan", "与我的规划对比"),
    });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", {
      name: t("Compare with my plan", "与我的规划对比"),
    });
    await dialog
      .locator('[data-comparison-status="completed"]')
      .first()
      .waitFor();
    await capture("all", dialog);
    await dialog.getByRole("tab", { name: /^Moved|^跨学期/ }).click();
    const row = dialog
      .locator("[data-moved]")
      .filter({ hasText: "GENED 1201" });
    await row.waitFor();
    const labels = await row.innerText();
    assert.match(labels, /Autumn 2026|2026 秋季/);
    assert.match(labels, /Spring 2027|2027 春季/);
    await capture("moved", dialog);
    await dialog.getByRole("button", { name: /Missing|还缺/ }).click();
    await dialog
      .locator('[data-comparison-status="missing"]')
      .first()
      .waitFor();
    assert.equal(await dialog.getByText(/GENED 1201/).count(), 0);
    await dialog.getByRole("tab", { name: /Only mine|仅我的规划/ }).click();
    await dialog.getByText("CSE 9999", { exact: true }).waitFor();
    await dialog.getByRole("tab", { name: /By term|按学期/ }).click();
    await dialog
      .getByText(/Moved in|移入/)
      .first()
      .waitFor();
    await capture("personal-terms", dialog);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(
      (el) => el === document.activeElement,
      await trigger.elementHandle(),
    );
    assert.equal(page.url(), url);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(locale, width, "private comparison passed");
  }
} finally {
  await browser.close();
}
