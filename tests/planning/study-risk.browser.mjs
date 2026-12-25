// Run against the no-dump DEV sandbox. All inputs here are synthetic.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { solveReference } from "../../src/lib/planning/reference-solver.ts";
import { studyReviewScenario as scenario } from "../../scripts/dev-db/scenarios.mjs";

const base = localOrigin(
  process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3218",
);
const out = process.env.PLANNING_TEST_OUTPUT;
if (out) await mkdir(out, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
async function exercise(width, locale, limit) {
  const t = (en, zh) => (locale === "en" ? en : zh);
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 800 : 940 },
    locale: t("en-US", "zh-CN"),
    hasTouch: width < 500,
    serviceWorkers: "block",
    reducedMotion: "reduce",
    colorScheme: locale === "en" ? "dark" : "light",
  });
  try {
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (msg) => {
      if (
        msg.type() === "error" &&
        !msg.text().includes("Failed to load resource")
      )
        errors.push(msg.text().slice(0, 200));
    });
    page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(new Date("2026-12-15T16:00:00Z"));
    // Only for the two zero-budget counterexamples, expose the same pure solver
    // with a fixed search limit. Other runs exercise the real browser Worker.
    let hasBudget = null;
    if (limit) {
      await page.exposeFunction("limitedSolve", (input) => {
        const result = solveReference(
          input,
          limit === "time" ? { deadline: 0 } : { nodes: 0 },
        );
        hasBudget = !!result.budget;
        console.log("Zero budget", limit, hasBudget, result.report.limitedBy);
        assert.ok(result.report.limitedBy.includes(limit));
        return result;
      });
    }
    await page.addInitScript(
      ([lang, bounded]) => {
        localStorage.setItem("course-atlas:locale:v1", lang);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        if (!bounded) return;
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, ...rest) {
          const input = message.input ?? message;
          if (
            input.tree?.version?.treeId &&
            input.plan &&
            input.options &&
            !message.timing
          ) {
            void window
              .limitedSolve(input)
              .then((result) =>
                this.dispatchEvent(
                  new MessageEvent("message", { data: { ok: true, result } }),
                ),
              );
            return;
          }
          return send.call(this, message, ...rest);
        };
      },
      [locale, !!limit],
    );
    let offline = width === 390 && !limit;
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (
        url.origin !== base ||
        req.method() !== "GET" ||
        path.startsWith("/_vercel")
      )
        return route.abort();
      if (path === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (path === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            accountId: null,
            development: false,
            expiresAt: null,
          },
        });
      if (path === "/api/planning/reference") {
        if (offline && url.searchParams.get("view") === "catalog")
          return route.fulfill({ status: 503, json: {} });
        // Assign a college to the synthetic major only. The actual public catalog,
        // eligibility pipeline, worker and UI are otherwise unchanged.
        if (url.searchParams.get("view") === "tree") {
          const response = await route.fetch();
          const json = await response.json();
          const program = (json.tree ?? json).program;
          assert.equal(program?.code, scenario.code);
          program.college = "Business";
          return route.fulfill({ response, json });
        }
        return route.continue();
      }
      if (path.startsWith("/api/"))
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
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
    const preview = button(t("Preview schedule", "生成排课预览"));
    await preview.waitFor();
    const custom = !limit && (width === 390 || width === 1440);
    const external = width === 768 || width === 1024;
    const campusTest = !limit && (external || width === 320 || width === 360);
    const choice = (name) => page.getByRole("combobox", { name, exact: true });
    const choose = async (name, value) => {
      await choice(name).press("Enter");
      await page.locator('[data-choice-value="' + value + '"]').click();
    };
    const entry = t("Application path", "申请身份");
    const effective = t("Specialization takes effect", "专业方向生效时间");
    const across = t("Columbus courses before the move", "转校前的主校课程");
    if (custom || campusTest) {
      assert.equal(await choice(entry).count(), 1, "No entry path selector");
      assert.equal(await choice(across).count(), 0);
      await choose(entry, external ? "external_transfer" : "current_osu");
      await choose(effective, "1288");
      if (campusTest) {
        await choose(t("Starting campus", "开始排课时的校区"), "MNS");
        assert.equal(await choice(across).count(), 0);
        await choose(t("Move to Columbus", "从何时转到主校"), "1288");
        await choose(across, "no_col");
        await page.locator('[data-visit-mode="no_col"]').waitFor();
        await choose(across, "no_travel");
        await page.locator('[data-visit-mode="no_travel"]').waitFor();
        await choose(across, "compare");
        assert.match(
          await page.locator('[data-visit-mode="compare"]').innerText(),
          /approval|批准/,
        );
        assert.equal(
          await page
            .getByRole("checkbox", {
              name: /My campus change has been approved|我已获准转到主校/,
            })
            .isChecked(),
          false,
        );
      }
    }
    const soft = page.getByRole("spinbutton", {
      name: t("Preferred credits per term", "每学期希望不超过"),
      exact: true,
    });
    if (custom) {
      const toggle = page.locator("[data-study-preference] summary");
      assert.equal(
        await toggle.count(),
        1,
        "Missing optional workload preference",
      );
      await toggle.press("Enter");
      await soft.fill("19");
      assert.equal(await soft.getAttribute("aria-invalid"), "true");
      assert.ok(await preview.isDisabled());
      await soft.fill("10");
      assert.equal(await soft.getAttribute("aria-invalid"), "false");
    }
    await preview.click();
    if (offline) {
      await page
        .getByRole("alert")
        .filter({ hasText: /catalog|目录|local search|计算/ })
        .first()
        .waitFor();
      assert.equal(await page.locator("[data-study-assessment]").count(), 0);
      offline = false;
      await preview.click();
    }
    const root = page.locator("[data-study-overview]");
    const assessment = page.locator("[data-study-assessment]");
    await (limit ? assessment : root)
      .waitFor({ timeout: 60000 })
      .catch(async (error) => {
        console.error(
          "Preview failure",
          errors,
          await page.getByRole("alert").allTextContents(),
        );
        throw error;
      });
    if (limit) assert.equal(await root.count(), Number(hasBudget));
    assert.equal(
      await assessment.count(),
      1,
      "Missing scoped assessment above the schedule",
    );
    const shot = async (label, el = assessment) => {
      await el.evaluate((e) =>
        e.scrollIntoView({ block: "start", behavior: "instant" }),
      );
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (out)
        await page.screenshot({
          path: out + "/" + locale + width + "-" + label + ".png",
          animations: "disabled",
        });
    };
    await shot(limit ?? "assessment");
    if (!limit) {
      const guidance = page.locator("[data-entry-guidance]");
      const now = guidance.locator(
        '[data-entry-group="relevantNow"] [data-entry-id]',
      );
      await now.first().waitFor();
      if (custom || campusTest) {
        assert.equal(
          await now.first().getAttribute("data-entry-id"),
          external ? "fisher-transfer" : "fisher-current",
        );
        await shot("entry", guidance);
        if (campusTest) {
          await choice(across).evaluate((e) =>
            e.scrollIntoView({ block: "center", behavior: "instant" }),
          );
          if (out)
            await page.screenshot({
              path: out + "/" + locale + width + "-campus-settings.png",
              animations: "disabled",
            });
          if (!external) {
            const campus = guidance.getByRole("button", {
              name: /Review campus and registration rules|查看校区与注册限制/,
            });
            await campus.press("Enter");
            await page.waitForFunction(() =>
              document.activeElement?.id.endsWith("campus"),
            );
            await shot("campus", page.locator("[data-campus-transfer]"));
          }
          await page.locator("[data-study-saved]").waitFor();
          await page.reload({ waitUntil: "domcontentloaded" });
          await page
            .locator("[data-study-restored]")
            .waitFor({ timeout: 60000 });
          await page.locator('[data-visit-mode="compare"]').waitFor();
          assert.match(await choice(effective).innerText(), /2028/);
          await root.waitFor();
          assert.equal(
            await now.first().getAttribute("data-entry-id"),
            external ? "fisher-transfer" : "fisher-current",
          );
        }
      } else {
        for (const id of ["entry-current_osu", "entry-external_transfer"])
          assert.equal(
            await guidance.locator('[data-entry-id="' + id + '"]').count(),
            1,
          );
      }
    }
    if (custom) {
      const excess = page.locator("[data-study-above-preference]").first();
      await excess.waitFor();
      await shot("preferred", excess.locator("xpath=ancestor::section[1]"));
      assert.match(await excess.innerText(), /over preference|超过偏好/);
      await page.locator("[data-study-saved]").waitFor();
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator("[data-study-restored]").waitFor({ timeout: 60000 });
      await excess.waitFor();
      await page.locator("[data-study-preference] summary").press("Enter");
      assert.equal(await soft.inputValue(), "10");
      assert.match(await choice(entry).innerText(), /Current|在校/);
      assert.match(await choice(effective).innerText(), /2028/);
      if (out) {
        await soft.evaluate((e) =>
          e.scrollIntoView({ block: "center", behavior: "instant" }),
        );
        await page.screenshot({
          path: out + "/" + locale + width + "-settings.png",
          animations: "disabled",
        });
      }
      assert.equal(
        await page
          .getByRole("spinbutton", {
            name: t("Credits per term, max", "每学期学分上限"),
            exact: true,
          })
          .inputValue(),
        "18",
      );
    }
    if (limit) {
      const key =
        limit === "time"
          ? t("Time limit", "时间上限")
          : t("Node limit", "节点上限");
      assert.ok((await assessment.innerText()).includes(key));
      assert.doesNotMatch(
        await assessment.innerText(),
        /No solution|无解|一定延毕/,
      );
    } else {
      const trigger = assessment.locator("[data-review-toggle]");
      await trigger.press("Enter");
      assert.equal(await trigger.getAttribute("aria-expanded"), "true");
      const center = assessment.locator("[data-review-center]");
      await center.waitFor();
      await center.locator("[data-review-critical]").press("Space");
      assert.equal(
        await center
          .locator("[data-review-critical]")
          .getAttribute("aria-pressed"),
        "true",
      );
      await center.locator("[data-review-critical]").press("Space");
      await shot("checks", center);
      const course = center.locator("[data-review-course]").first();
      const code = await course.getAttribute("data-review-course");
      await course.press("Enter");
      await page.waitForFunction(
        (code) =>
          document.activeElement?.getAttribute("data-study-course") === code,
        code,
      );
      await page.keyboard.press("Escape");
      assert.ok(await course.evaluate((e) => document.activeElement === e));
      await trigger.press("Space");
      assert.equal(await trigger.getAttribute("aria-expanded"), "false");
      const timing = assessment.locator("[data-review-timing]");
      const requested = await timing.locator("strong").innerText();
      await timing.press("Enter");
      const sheet = page.getByRole("dialog");
      await sheet.locator("[data-study-defer]").first().waitFor();
      const requestedButton = sheet
        .locator("[data-study-defer]")
        .filter({ hasText: requested });
      assert.equal(await requestedButton.count(), 1);
      await page.waitForFunction(
        (code) =>
          document.activeElement?.hasAttribute("data-study-defer") &&
          document.activeElement.innerText.includes(code),
        requested,
        { timeout: 3000 },
      );
      if (out)
        await page.screenshot({
          path: out + "/" + locale + width + "-timing.png",
          animations: "disabled",
        });
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.activeElement?.hasAttribute("data-review-timing"),
      );
      const ledger = page.locator("[data-credit-ledger]");
      await ledger.press("Enter");
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /Estimated|预估|预计/);
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.activeElement?.hasAttribute("data-credit-ledger"),
      );
    }
    assert.deepEqual(errors, []);
    console.log("PASS", width, locale, limit ?? "review and ledger");
  } finally {
    await context.close();
  }
}
try {
  console.log("Chromium", browser.version());
  for (const args of [
    [390, "en", "nodes"],
    [1440, "zh", "time"],
    [390, "zh"],
    [1440, "en"],
    [320, "en"],
    [360, "zh"],
    [768, "en"],
    [1024, "zh"],
    [1536, "en"],
  ])
    await exercise(...args);
} finally {
  await browser.close();
}
