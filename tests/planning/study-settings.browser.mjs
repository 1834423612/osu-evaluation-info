// Exercise the local development catalog with an empty, anonymous browser.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";

const base = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3000");
const output = process.env.PLANNING_REFERENCE_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale] of [
    [320, "en"],
    [390, "zh"],
    [1360, "zh"],
    [1440, "en"],
  ]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width, height: width < 400 ? 780 : 960 },
      locale: t("en-US", "zh-CN"),
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await context.addInitScript((loc) => {
      localStorage.setItem("course-atlas:locale:v1", loc);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    }, locale);
    await context.route("**/*", (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (
        url.origin !== base ||
        request.method() !== "GET" ||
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
      if (
        url.pathname.startsWith("/api/") &&
        url.pathname !== "/api/planning/reference"
      )
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(new Date("2026-12-15T16:00:00Z"));
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const capture = async (name) => {
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name + " overflow",
      );
      if (output)
        await page.screenshot({
          path:
            output + "/settings-" + width + "-" + locale + "-" + name + ".png",
          animations: "disabled",
        });
    };
    const choose = async (name, value) => {
      await page.getByRole("combobox", { name, exact: true }).click();
      await page.locator('[data-choice-value="' + value + '"]').click();
    };
    await page.goto(base + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page
      .getByRole("button", {
        name: t("Balance semesters", "多学期排课"),
        exact: true,
      })
      .click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill("INFOSYS-BS");
    await page.locator("#ref-program-918").click();
    const preview = page.getByRole("button", {
      name: t("Preview schedule", "生成排课预览"),
      exact: true,
    });
    await preview.waitFor();
    const credits = page
      .locator("summary")
      .filter({ hasText: /Credits and exceptions|学分与特殊情况/ });
    const pace = page
      .locator("summary")
      .filter({ hasText: /Workload and interests|偏科、学习负担/ });
    const earned = page.getByRole("spinbutton", {
      name: /Total earned before|开始排课前已获得/,
    });
    const target = page.getByRole("spinbutton", {
      name: /Graduation credit target|毕业学分目标/,
    });
    const limit = page.getByRole("spinbutton", {
      name: /Credits per term, max|每学期学分上限/,
    });
    const challenge = page.getByPlaceholder("MATH 1151, STAT");
    const interests = page.getByPlaceholder("COMM, PSYCH");
    const recover = async (input, saveAs) => {
      const id = await input.getAttribute("id");
      assert.ok(id);
      assert.equal(await input.getAttribute("aria-invalid"), "true");
      const link = page.locator('button[aria-controls="' + id + '"]');
      await link.focus();
      await link.press("Enter");
      assert.ok(await input.isVisible());
      assert.ok(await input.evaluate((el) => document.activeElement === el));
      await capture(saveAs);
    };
    await credits.click();
    await earned.fill("1001");
    await target.fill("0.5");
    await credits.click();
    assert.ok(await preview.isDisabled());
    await capture("credit-errors");
    await recover(page.locator('input[max="999"]'), "earned");
    await earned.fill("16");
    await credits.click();
    assert.ok(await preview.isDisabled());
    await recover(page.locator('input[max="300"]'), "target");
    await target.fill("");
    await target.press("e");
    assert.ok(await target.evaluate((e) => e.validity.badInput));
    await credits.click();
    assert.ok(await preview.isDisabled());
    await recover(page.locator('input[max="300"]'), "incomplete");
    await target.fill("125");
    await credits.click();
    await limit.fill("14.25");
    await recover(limit, "limit");
    await limit.fill("17.5");
    await pace.click();
    const chip = (code) => page.locator('[data-study-chip="' + code + '"]');
    const quick = (code) => page.locator('[data-study-quick="' + code + '"]');
    await quick("MATH").first().click();
    assert.equal(await chip("MATH").count(), 1);
    await challenge.fill("MATH");
    await challenge.press("Enter");
    assert.equal(await page.locator("[data-study-chip]").count(), 1);
    await challenge.fill(t("statistics", "统计"));
    await page
      .getByRole("option", { name: /^STAT (?:Statistics|统计学)$/ })
      .waitFor();
    assert.equal(await chip("MATH").count(), 1);
    await capture("subject-lookup");
    await challenge.press("ArrowDown");
    await challenge.press("Enter");
    assert.equal(await chip("STAT").count(), 1);
    assert.equal(await chip("MATH").count(), 1);
    await interests.fill(t("psychology", "心理"));
    await page.getByRole("option", { name: /^PSYCH\b/ }).click();
    assert.equal(await chip("PSYCH").count(), 1);
    await interests.fill("STAT");
    assert.ok(await preview.isDisabled());
    await interests.fill("");
    assert.ok(await preview.isEnabled());
    await challenge.fill("CSE 122");
    await page.getByRole("option", { name: /^CSE 1223/ }).click();
    await chip("CSE 1223").waitFor();
    await capture("chosen-subjects");
    for (const choice of ["CSE 1223", "MATH", "STAT", "PSYCH"])
      await chip(choice).click();
    await challenge.fill("MATH 11");
    await interests.fill("COMM 1100");
    await pace.click();
    assert.ok(await preview.isDisabled());
    await recover(challenge, "challenge");
    await challenge.fill("MATH，STAT");
    await pace.click();
    await recover(interests, "interests");
    await interests.fill("COMM, PSYCH");
    await pace.click();
    assert.ok(await preview.isEnabled());
    await choose(t("First term at Ohio State", "入学学期"), "1268");
    await choose(t("Starting campus", "开始排课时的校区"), "MNS");
    const move = t("Move to Columbus", "从何时转到主校");
    await choose(move, "1272");
    const origin = page.getByRole("combobox", {
      name: t("Campus before the move", "转校前的校区"),
      exact: true,
    });
    assert.ok(await origin.isVisible());
    const approved = page.getByRole("checkbox", {
      name: /My campus change has been approved|我已获准转到主校/,
    });
    await approved.check();
    await page
      .locator("summary")
      .filter({
        hasText:
          /Also consider individual regional courses|允许在分校修个别课程/,
      })
      .click();
    await page.getByRole("checkbox", { name: /Mansfield|曼斯菲尔德/ }).check();
    await choose(t("Start planning in", "开始排课"), "1278");
    assert.match(await origin.innerText(), /Mansfield|曼斯菲尔德/);
    assert.match(
      await page.getByRole("combobox", { name: move, exact: true }).innerText(),
      t(/Autumn 2027/, /2027 秋季/),
    );
    assert.ok(!(await approved.isChecked()));
    const status = page
      .locator("form [role=status]")
      .filter({ hasText: /Columbus|主校/ })
      .first();
    await status.waitFor();
    const notice = await status.innerText();
    assert.match(notice, /Autumn 2027|2027 秋季/);
    assert.match(notice, /earned|已获/iu);
    assert.match(notice, /approv|许可|批准|获准/i);
    assert.match(notice, /regional|跨校/i);
    await status.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await capture("route");
    await credits.click();
    assert.equal(await earned.inputValue(), "");
    assert.equal(await target.inputValue(), "");
    await credits.click();
    await choose(move, "1288");
    assert.ok(!(await origin.isVisible()));
    await approved.check();
    await choose(t("Target graduation", "预计毕业"), "1282");
    assert.match(
      await page.getByRole("combobox", { name: move, exact: true }).innerText(),
      /Stay here through graduation|一直留在该校区/,
    );
    const removed = page
      .locator("form [role=status]")
      .filter({ hasText: /Move date cleared|转校学期已清空/ });
    await removed.waitFor();
    assert.match(await removed.innerText(), /approv|许可|批准|获准/i);
    await removed.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await capture("shortened");
    assert.ok(await preview.isEnabled());
    assert.deepEqual(errors, []);
    console.log("Study settings", width, locale, "OK");
    await context.close();
  }
} finally {
  await browser.close();
}
