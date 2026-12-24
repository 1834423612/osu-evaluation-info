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
const misaligned = [];
try {
  for (const [width, locale] of [
    [320, "en"],
    [320, "zh"],
    [390, "zh"],
    [390, "en"],
    [768, "en"],
    [1360, "zh"],
    [1440, "en"],
    [1536, "zh"],
  ]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width, height: width < 400 ? 780 : 960 },
      hasTouch: width < 500,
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
    const nav = page.locator("[data-progress-navigation]").getByRole("group");
    const region = page.getByRole("region", {
      name: t("Program requirements", "专业与项目要求"),
    });
    const measure = async (state, content) => {
      await page.evaluate(() => document.fonts.ready);
      const bounds = await nav.boundingBox();
      const card = await content.boundingBox();
      assert.ok(bounds && card, state + " is not visible");
      const left = card.x - bounds.x;
      const right = bounds.x + bounds.width - card.x - card.width;
      if (Math.abs(left) > 1 || Math.abs(right) > 1)
        misaligned.push({ width, locale, state, left, right });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        state + " page overflow at " + width,
      );
      if (output && (state === "search" || state === "settings")) {
        // Show the navigation below both sticky bars on mobile.
        await nav.evaluate((n) => {
          n.scrollIntoView({ block: "start", behavior: "instant" });
          window.scrollBy({ top: -70, behavior: "instant" });
        });
        await page.screenshot({
          path:
            output + "/width-" + width + "-" + locale + "-" + state + ".png",
          animations: "disabled",
        });
      }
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
    const search = page.getByPlaceholder(/Information Systems, INFOSYS/);
    await search.fill("INFOSYS-BS");
    const entry = region.locator("#ref-program-918");
    await entry.waitFor();
    await measure("library", region);
    await measure(
      "results",
      region
        .locator(":scope > div")
        .filter({ has: page.locator("#ref-program-918") }),
    );
    await measure(
      "search",
      region.locator(":scope > div").filter({ has: search }),
    );
    if (width < 500) await entry.tap();
    else await entry.press("Enter");
    const preview = page.getByRole("button", {
      name: t("Preview schedule", "生成排课预览"),
      exact: true,
    });
    await preview.waitFor();
    await measure("detail", region.locator("header"));
    await measure("settings", region.locator("form").filter({ has: preview }));
    assert.deepEqual(errors, []);
    console.log("Checked study width", width, locale);
    await context.close();
  }
  assert.deepEqual(
    misaligned,
    [],
    "Panel edges must align with progress navigation",
  );
} finally {
  await browser.close();
}
