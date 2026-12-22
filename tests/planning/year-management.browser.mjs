import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { parsePlanLines } from "../../src/lib/planning/parser.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(process.argv[2]);
const out = process.env.YEAR_SCREENSHOTS;
if (out) mkdirSync(out, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const imported = parsePlanLines(
  [
    "Student Plan",
    "Spring 2026",
    "ESCI 1030 Earth Science (Spring '26) 3h A",
    "Autumn 2026",
    "MATH 1151 Calculus 5h Registered",
  ].map((text) => ({ text, page: 1 })),
  "student-plan",
).plan;
let seq = 0;
const plan = addPlanningCourse(
  imported,
  { subject: "CSE", number: "2221" },
  "Autumn2027",
  () => "yr-" + ++seq,
);
plan.schedule.terms.push("Autumn2028", "Spring2029");
plan.schemaVersion = 6;
try {
  for (const [width, locale] of [
    [320, "en"],
    [390, "zh"],
    [1280, "en"],
    [1280, "zh"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      isMobile: width < 600,
      hasTouch: width < 600,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await isolate(context, origin, "guest", locale, new Set());
    await context.addInitScript(
      ({ key, value }) => {
        if (!sessionStorage.getItem("seed-year")) {
          localStorage.setItem(key, value);
          sessionStorage.setItem("seed-year", "1");
        }
      },
      { key: PLAN_STORAGE_KEY, value: JSON.stringify(plan) },
    );
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const year = (year) => page.locator('[data-remove-year="' + year + '"]');
    const dialog = page.getByRole("dialog");
    const confirm = page.locator("[data-confirm-remove-year]");
    async function capture(name) {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + " page overflow",
      );
      if (await dialog.isVisible())
        assert.ok(
          await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          name + " modal overflow",
        );
      if (out)
        await page.screenshot({
          path: out + "/" + locale + "-" + width + "-" + name + ".png",
          animations: "disabled",
        });
    }
    await page.goto(origin + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 40000,
    });
    const gpa = page
      .locator("[data-planning-gpa]")
      .filter({ hasText: "4.000" });
    await gpa.waitFor();
    await year(2025).click();
    await dialog.getByText("ESCI 1030", { exact: true }).waitFor();
    await capture("dialog");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await year(2025).click();
    await confirm.click();
    await year(2025).waitFor({ state: "detached" });
    await gpa.waitFor();
    await year(2028).click();
    await confirm.click();
    await year(2028).waitFor({ state: "detached" });
    await year(2027).click();
    await dialog.getByRole("checkbox").click();
    await capture("draft");
    await confirm.click();
    await year(2027).waitFor({ state: "detached" });
    await page.waitForFunction(
      (key) =>
        Object.keys(
          JSON.parse(localStorage.getItem(key)).schedule.removedYears ?? {},
        ).length === 3,
      PLAN_STORAGE_KEY,
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await year(2026).waitFor();
    await page.locator("[data-restore-year]").waitFor();
    for (const n of [2025, 2027, 2028]) assert.equal(await year(n).count(), 0);
    await page
      .locator("#planning-term-unassigned")
      .getByText("CSE 2221", { exact: true })
      .first()
      .waitFor();
    await gpa.waitFor();
    await page.locator("[data-restore-year]").click();
    await page.getByRole("option", { name: /2025/ }).click();
    await year(2025).waitFor();
    await page
      .locator("#planning-term-Spring2026")
      .getByText("ESCI 1030", { exact: true })
      .first()
      .waitFor();
    await capture("restored");
    const add = page.getByRole("button", {
      name: /Add academic year|添加学年/,
    });
    await add.click();
    await year(2027).waitFor();
    await add.click();
    await year(2028).waitFor();
    assert.deepEqual(errors, []);
    console.log("Academic years", locale, width, "ok");
    await context.close();
  }
} finally {
  await browser.close();
}
