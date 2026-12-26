import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { studyReviewScenario as scenario } from "../../scripts/dev-db/scenarios.mjs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { studySourceUrl } from "../../src/lib/planning/study-source-url.ts";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(
  process.env.PLANNING_TEST_BASE_URL ??
    process.env.BASE_URL ??
    "http://127.0.0.1:3220",
);
const out = process.env.PLANNING_TEST_OUTPUT;
if (out) await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [locale, width] of [
    ["zh", 390],
    ["en", 1440],
    ["en", 320],
  ]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const page = await context.newPage(),
      errors = [],
      unexpected = [];
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date("2026-12-15T16:00:00Z"));
    await page.addInitScript((lang) => {
      localStorage.setItem("course-atlas:locale:v1", lang);
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
      window.advisorWrites = [];
      Object.defineProperty(navigator, "clipboard", {
        value: {
          async writeText(value) {
            if (window.denyClipboard) throw Error("PRIVATE_ERROR");
            window.advisorWrites.push(value);
          },
        },
      });
    }, locale);
    await context.route("**/*", (route) => {
      const r = route.request(),
        url = new URL(r.url());
      if (
        url.origin !== base ||
        r.method() !== "GET" ||
        url.pathname.startsWith("/_vercel")
      ) {
        unexpected.push(r.method() + " " + r.resourceType());
        return route.abort();
      }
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
    try {
      await page.goto(base + "/planning", {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button(t("Balance semesters", "多学期排课")).click();
      await page
        .getByPlaceholder(/Information Systems, INFOSYS/)
        .fill(scenario.code);
      await page.locator("#ref-program-" + scenario.program).click();
      await button(t("Preview schedule", "生成排课预览")).click();
      await page.locator('[data-study-tab="checks"]').click({ timeout: 60000 });
      const panel = page.locator("[data-study-explanation]");
      await panel.waitFor({ timeout: 60000 });
      // Automatic probes append scenario questions after the base schedule.
      // Exercise clipboard retries on the same, settled list.
      await page.locator('[data-risk-state="ready"]').waitFor();
      const before = await page.evaluate(
        (k) => localStorage.getItem(k),
        PLAN_STORAGE_KEY,
      );
      unexpected.length = 0;
      const trigger = panel.locator("summary").first();
      await panel.evaluate((el) =>
        el.scrollIntoView({ block: "start", behavior: "instant" }),
      );
      assert.ok(
        await trigger.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(
              box.left + box.width / 2,
              box.top + box.height / 2,
            ),
          );
        }),
      );
      await trigger.press("Enter");
      const box = panel.locator("[data-advisor-questions]"),
        copy = panel.locator("[data-advisor-copy]"),
        status = panel.locator("[data-advisor-status]");
      await copy.waitFor();
      await box.waitFor();
      assert.ok(await panel.locator('[data-advisor-code="event"]').count());
      assert.equal((await page.evaluate(() => window.advisorWrites)).length, 0);
      const q = await box.inputValue();
      assert.match(q, locale === "zh" ? /？/ : /\?/);
      assert.doesNotMatch(q, /https?:|@|PRIVATE|DEV-INFO|GPA/);
      await copy.press("Enter");
      await panel.locator('[data-copy-state="copied"]').waitFor();
      assert.deepEqual(await page.evaluate(() => window.advisorWrites), [q]);
      const urls = await panel
        .locator("a")
        .evaluateAll((links) => links.map((a) => a.href));
      assert.ok(
        urls.length && urls.every((url) => studySourceUrl(url) === url),
      );
      assert.ok((await panel.locator("[data-advisor-pair]").count()) > 0);
      await page.evaluate(() => {
        window.denyClipboard = true;
      });
      await copy.press("Space");
      await panel.locator('[data-copy-state="failed"]').waitFor();
      assert.ok(
        await box.evaluate(
          (el) =>
            el === document.activeElement &&
            el.selectionStart === 0 &&
            el.selectionEnd === el.value.length,
        ),
      );
      assert.doesNotMatch(await status.innerText(), /PRIVATE/);
      assert.ok(
        await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      if (out) await page.screenshot({ path: out + "/copy-" + width + ".png" });
      await page.evaluate(() => {
        window.denyClipboard = false;
      });
      await copy.press("Enter");
      await panel.locator('[data-copy-state="copied"]').waitFor();
      assert.deepEqual(await page.evaluate(() => window.advisorWrites), [q, q]);
      await trigger.press("Enter");
      await box.waitFor({ state: "detached" });
      assert.equal(await box.count(), 0);
      assert.equal(
        await page.evaluate((k) => localStorage.getItem(k), PLAN_STORAGE_KEY),
        before,
      );
      assert.deepEqual(unexpected, []);
      assert.deepEqual(errors, []);
      console.log(
        "Verified local copy, denied access, keyboard fallback, retry and closure",
        locale,
        width,
      );
    } catch (e) {
      if (out)
        await page.screenshot({ path: out + "/failure-" + width + ".png" });
      console.log(errors, (await page.locator("body").innerText()).slice(-700));
      throw e;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
