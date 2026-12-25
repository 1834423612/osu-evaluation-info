// Only settings survive. Re-entry runs a fresh worker and never restores consent.
import {
  emptyPlan,
  planSchema,
  PLAN_STORAGE_KEY,
} from "../../src/lib/planning/model.ts";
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
const seed = emptyPlan();
seed.schedule.terms = ["Spring2027"];
seed.schedule.campuses = { Spring2027: "COL" };
seed.schedule.sectionChoices = { Spring2027: { "TEST 1234": ["stored-id"] } };
const original = planSchema.parse(seed);
try {
  for (const [width, locale] of [
    [390, "zh"],
    [1360, "en"],
  ]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width, height: width < 400 ? 780 : 960 },
      hasTouch: width < 500,
      locale: t("en-US", "zh-CN"),
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await context.addInitScript(
      ([loc, key, plan]) => {
        if (localStorage.getItem(key) === null)
          localStorage.setItem(key, JSON.stringify(plan));
        localStorage.setItem("course-atlas:locale:v1", loc);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
      },
      [locale, PLAN_STORAGE_KEY, original],
    );
    let knowledgeReads = 0;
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
      if (url.pathname === "/api/planning/knowledge") {
        knowledgeReads++;
        assert.deepEqual([...url.searchParams.keys()].sort(), [
          "campus",
          "career",
          "population",
          "program",
          "requirementTerm",
          "term",
          "track",
          "version",
        ]);
        assert.equal(request.headers()["referer"], undefined);
        return route.fulfill({ status: 503, json: { status: "unavailable" } });
      }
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
    const jobs = [];
    // Count solver inputs, without inspecting or retaining any payload.
    await page.exposeFunction("recordStudySolve", () => jobs.push("solve"));
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...rest) {
        if (message?.tree?.version?.treeId && message.options && message.plan)
          void window.recordStudySolve();
        return post.call(this, message, ...rest);
      };
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const campus = page.getByRole("combobox", {
      name: t("Starting campus", "开始排课时的校区"),
      exact: true,
    });
    const warning = page.locator(
      '[data-study-route-warning] [data-study-term="1272"]',
    );
    const route = warning.locator('[data-study-use="route"]');
    const board = warning.locator('[data-study-use="board"]');
    const preview = button(t("Preview schedule", "生成排课预览"));
    const jumps = page.getByRole("group", {
      name: t("Jump to a semester", "跳转到学期"),
    });
    const drafts = page.locator("[data-study-save-summary]");
    const ack = page.getByRole("checkbox", { name: /I reviewed|我已查看限制/ });
    const unchanged = async () => {
      const stored = await page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)),
        PLAN_STORAGE_KEY,
      );
      assert.deepEqual(stored, original, "Preview changed the source board");
    };
    await page.goto(
      base + (locale === "en" ? "/planning?term=Spring2027" : "/planning"),
      {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      },
    );
    await button(t("Balance semesters", "多学期排课")).click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill("INFOSYS-BS");
    await page.locator("#ref-program-918").click();
    await preview.waitFor();
    assert.match(await campus.innerText(), /Columbus|哥伦布/);
    for (const [site, name] of [
      ["LMA", t("Lima", "利马")],
      ["MRN", t("Marion", "马里恩")],
      ["NWK", t("Newark", "纽瓦克")],
      ["WST", t("Wooster", "伍斯特")],
      ["MNS", t("Mansfield", "曼斯菲尔德")],
    ]) {
      await campus.click();
      await page.locator('[data-choice-value="' + site + '"]').click();
      await warning.waitFor();
      assert.ok((await campus.innerText()).includes(name));
      assert.match(await board.innerText(), /Columbus|哥伦布/);
      assert.ok((await route.innerText()).includes(name));
      assert.ok(await preview.isDisabled());
    }
    await board.click();
    assert.equal(await board.getAttribute("aria-pressed"), "true");
    assert.ok(await preview.isEnabled());
    await route.click();
    assert.equal(await route.getAttribute("aria-pressed"), "true");
    await page
      .locator("summary")
      .filter({ hasText: /偏科、学习负担|Workload and interests/ })
      .click();
    await page.locator('[data-study-browse="interests"]').click();
    const filter = page.locator("[data-study-subject-filter]");
    await filter.waitFor();
    assert.ok((await page.locator("[data-study-subject]").count()) >= 242);
    await filter.fill("心理");
    const psych = page.locator('[data-study-subject="PSYCH"]');
    await psych.click();
    await filter.fill("数学");
    const math = page.locator('[data-study-subject="MATH"]');
    await math.click();
    assert.equal(await math.getAttribute("aria-pressed"), "true");
    await math.click();
    await filter.fill("PSYCH");
    assert.equal(await psych.getAttribute("aria-pressed"), "true");
    await psych.click();
    await page.locator("[data-study-browse-done]").click();
    await preview.click();
    await jumps.waitFor({ timeout: 60000 });
    const labels = await jumps.innerText();
    assert.ok(labels.length);
    await page.locator("[data-study-saved]").waitFor();
    assert.equal(jobs.length, 1);
    const timing = page.getByRole("button", { name: /Course timing|课程时机/ });
    await timing.focus();
    await timing.press("Enter");
    const sheet = page.getByRole("dialog", {
      name: t("Course timing", "课程时机"),
    });
    const compare = sheet.locator("[data-study-defer]").first();
    await compare.waitFor();
    await compare.press("Enter");
    await sheet
      .locator("[data-study-timing-result]")
      .waitFor({ timeout: 45000 });
    assert.equal(
      await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      true,
    );
    if (output)
      await page.screenshot({
        path: output + "/timing-" + width + ".png",
        animations: "disabled",
      });
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
    await page.waitForFunction(() =>
      document.activeElement?.innerText?.match(/Course timing|课程时机/),
    );
    assert.equal(jobs.length, 1, "Timing check should not replace the preview");
    await drafts.waitFor();
    const remembered = await page.evaluate(
      () =>
        Object.entries(localStorage).find(([k]) =>
          k.startsWith("course-atlas:study-settings:v2:"),
        )?.[1],
    );
    assert.ok(remembered);
    assert.doesNotMatch(
      remembered,
      /"preview"|"picks"|"budget"|"acknowledge"|"semesters"/,
    );
    await ack.check();
    await unchanged();
    const restored = async (state) => {
      await page.locator("[data-study-restored]").waitFor({ timeout: 30000 });
      assert.equal(await jumps.innerText(), labels);
      assert.equal(await route.getAttribute("aria-pressed"), "true");
      assert.match(await campus.innerText(), /Mansfield|曼斯菲尔德/);
      assert.ok(await drafts.isVisible());
      assert.ok(!(await ack.isChecked()));
      assert.equal(
        jobs.length,
        state === "reload" ? 2 : 3,
        "A fresh solve is required on every return",
      );
      await unchanged();
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await route.evaluate((el) => el.scrollIntoView({ block: "center" }));
      if (output)
        await page.screenshot({
          path: output + "/recovery-" + width + "-" + state + ".png",
          animations: "disabled",
        });
      assert.deepEqual(errors, []);
    };
    await page.reload({ waitUntil: "domcontentloaded" });
    await restored("reload");
    await ack.check();
    const views = page.getByRole("navigation", {
      name: t("Planning views", "规划视图"),
    });
    await views
      .getByRole("button", { name: t("Plans", "学期规划"), exact: true })
      .click();
    await page.locator("[data-resume-study]").click();
    await restored("return");
    assert.equal(knowledgeReads, 0);
    if (locale === "zh") {
      await ack.check();
      await page.getByRole("button", { name: /新建方案并加入/ }).click();
      await page.waitForFunction(
        (key) => JSON.parse(localStorage.getItem(key))?.scenarios?.length === 1,
        PLAN_STORAGE_KEY,
        { timeout: 30000 },
      );
      const { scenarios, ...main } = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        PLAN_STORAGE_KEY,
      );
      assert.deepEqual(main, original);
      assert.equal(scenarios[0].plan.schedule.campuses.Spring2027, "MNS");
      assert.equal(
        scenarios[0].plan.schedule.sectionChoices?.Spring2027,
        undefined,
      );
    } else {
      const sequence = page.getByRole("checkbox", {
        name: /Use reviewed course order/,
      });
      assert.ok(!(await sequence.isChecked()));
      await sequence.check();
      const notice = page.locator("[data-study-sequence]");
      await notice.waitFor({ timeout: 60000 });
      assert.match(await notice.innerText(), /missing or conflicting/);
      assert.equal(knowledgeReads, 1);
      assert.equal(await jumps.innerText(), labels);
      await unchanged();
      assert.equal(
        jobs.length,
        4,
        "Editing the preference recalculates automatically",
      );
      await button("Reset settings").click();
      assert.equal(
        await page.evaluate(() =>
          Object.keys(localStorage).some((k) =>
            k.startsWith("course-atlas:study-settings:v2:"),
          ),
        ),
        false,
      );
      await jumps.waitFor({ state: "detached" });
      await views.getByRole("button", { name: "Plans", exact: true }).click();
      await button("Balance semesters").waitFor();
      assert.equal(await page.locator("[data-resume-study]").count(), 0);
      await unchanged();
    }
    assert.deepEqual(errors, []);
    console.log("PASS study preview recovery", width, locale);
    await context.close();
  }
} finally {
  await browser.close();
}
