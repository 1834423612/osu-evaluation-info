// Exercise the local development catalog with an empty, anonymous browser.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";

import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  planSchema,
} from "../../src/lib/planning/model.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
function pairedAudits() {
  const plan = emptyPlan();
  plan.documents.push({
    id: "doc",
    source: "standard-audit",
    auditMode: "official",
    pdfOrigin: "export",
    catalogTerm: null,
  });
  for (const [index, [code, title]] of [
    ["INFOSYS-BS", "Information Systems"],
    ["ACCTING-MN", "Accounting minor"],
    ["ACCTING-M2", "Second major Accounting"],
    ["ACTSCI-PR", "Actuarial Science"],
  ].entries()) {
    const id = "item-" + index;
    plan.programs.push({
      id,
      documentId: "doc",
      code,
      title,
      declaration: index === 0 ? "declared" : "undeclared",
      appliedVersion: null,
      catalogTerm: null,
      remainingCredits: null,
    });
    plan.requirements.push({
      id: "requirement-" + index,
      documentId: "doc",
      programId: id,
      parentId: null,
      title: "Requirement " + index,
      kind: "courses",
      minimumCourses: 1,
      minimumCredits: null,
      alternatives: [{ subject: "TEST", number: "1111" }],
      page: 1,
    });
  }
  return planSchema.parse(
    createScenario(plan, "Second plan", "second", structuredClone(plan)),
  );
}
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
    const directory = page.locator("[data-program-search]");
    await directory.waitFor();
    assert.equal(await directory.inputValue(), "");
    await page.locator("[data-program-results] button").first().waitFor();
    await capture("directory");
    await directory.fill("INFOSYS-BS");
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
    const challenge = page.locator('[data-subject-search="challenge"]');
    const interests = page.locator('[data-subject-search="interest"]');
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
    for (const field of ["challenge", "interests"]) {
      const more = page.locator('[data-study-browse="' + field + '"]');
      assert.match(
        await more.innerText(),
        /\d+ (?:more subjects|个更多学科|更多学科)/i,
      );
      assert(
        await more.evaluate((el) =>
          el.previousElementSibling?.hasAttribute("data-study-quick"),
        ),
      );
    }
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
    await pace.click();
    await page.locator("[data-study-saved]").waitFor();
    await page.reload({ waitUntil: "domcontentloaded" });
    await preview.waitFor();
    assert.equal(await limit.inputValue(), "17.5");
    assert.equal(await challenge.isVisible(), true);
    assert.equal(await chip("MATH").count(), 1);
    assert.equal(await chip("COMM").count(), 1);
    await preview.click();
    await page.locator('[data-study-tab="terms"]').waitFor({ timeout: 60000 });
    await page.locator("[data-settings-expand]").waitFor();
    assert(await page.locator("[data-study-itinerary]").isVisible());
    assert(!(await preview.isVisible()));
    await page.locator("[data-settings-expand]").press("Enter");
    await preview.waitFor();
    assert.equal(await limit.inputValue(), "17.5");
    assert.equal(await challenge.isVisible(), true);
    // Seed a synthetic pair of BDP reports locally. Both have the same IDs to
    // expose any account-wide rather than plan-specific selection.
    await page.evaluate(
      ({ key, plan }) => localStorage.setItem(key, JSON.stringify(plan)),
      { key: PLAN_STORAGE_KEY, plan: pairedAudits() },
    );
    await page.goto(base + "/planning?planView=map&progressView=mine", {
      waitUntil: "domcontentloaded",
    });
    const selectedProgram = page.getByRole("combobox", {
      name: t("Program", "专业或项目"),
      exact: true,
    });
    const switchPlan = async (id, title) => {
      const trigger = page
        .locator("[data-plan-library] [aria-label]:visible")
        .filter({ hasText: /My academic plan|我的学业规划|Second plan/ })
        .first();
      await trigger.click();
      if (width < 600)
        await page
          .getByRole("menuitemradio", { name: title, exact: true })
          .click();
      else await page.locator('[data-choice-value="' + id + '"]').click();
      await page
        .locator("[data-plan-library] [aria-label]:visible")
        .filter({ hasText: title })
        .first()
        .waitFor();
    };
    const programName = t("Program", "专业或项目");
    const home = t("My academic plan", "我的学业规划");
    await selectedProgram.waitFor();
    const original = await selectedProgram.innerText();
    await choose(programName, "item-1");
    const picked = await selectedProgram.innerText();
    assert.notEqual(picked, original);
    await switchPlan("second", "Second plan");
    assert.equal(await selectedProgram.innerText(), original);
    await choose(programName, "item-2");
    const another = await selectedProgram.innerText();
    assert.notEqual(another, picked);
    await switchPlan("__primary__", home);
    assert.equal(await selectedProgram.innerText(), picked);
    await page.reload({ waitUntil: "domcontentloaded" });
    await selectedProgram.waitFor();
    assert.equal(await selectedProgram.innerText(), picked);
    await switchPlan("second", "Second plan");
    assert.equal(await selectedProgram.innerText(), another);
    await page
      .getByRole("button", {
        name: t("Plan by major", "按专业排课"),
        exact: true,
      })
      .click();
    await directory.waitFor();
    assert.equal(await directory.inputValue(), "");
    const list = page.locator("[data-program-results] button");
    const pins = await list.evaluateAll((nodes) =>
      nodes
        .slice(0, 4)
        .map((n) => [n.dataset.programType, n.dataset.programPin]),
    );
    assert.deepEqual(pins[0], ["major", "declared"]);
    assert.deepEqual(pins.slice(1).sort(), [
      ["minor", "intended"],
      ["pre_major", "intended"],
      ["secondary_major", "intended"],
    ]);
    await directory.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("priorities");
    await directory.fill("ACCTING-MN");
    await page.locator("#ref-program-2225").waitFor();
    await page.locator("#ref-program-918").waitFor({ state: "detached" });
    await directory.fill("");
    await page.locator("#ref-program-918").waitFor();

    assert.deepEqual(errors, []);
    console.log("Study settings", width, locale, "OK");
    await context.close();
  }
} finally {
  await browser.close();
}
