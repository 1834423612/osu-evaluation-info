import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join, resolve, relative } from "node:path";
import { localOrigin } from "../ui-review/routes.mjs";

export async function runHistoryScreens(name, run) {
  const origin = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3000");
  const dir = process.env.HISTORY_SCREENSHOT_DIR;
  assert(
    dir && relative(process.cwd(), resolve(dir)).startsWith(".."),
    "Set HISTORY_SCREENSHOT_DIR outside the repository.",
  );
  await mkdir(dir, { recursive: true });
  const { chromium } = await import(
    process.env.PLAYWRIGHT_MODULE ?? "playwright"
  );
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  });
  try {
    for (const locale of ["en", "zh"]) {
      for (const width of [1360, 375]) {
        const t = (en, zh) => (locale === "zh" ? zh : en);
        const context = await browser.newContext({
          viewport: { width, height: width < 600 ? 844 : 960 },
          locale: t("en-US", "zh-CN"),
          hasTouch: width < 600,
          reducedMotion: "reduce",
          serviceWorkers: "block",
        });
        const suffix = name + "-" + locale + "-" + width;
        const errors = [];
        await context.addInitScript((lang) => {
          localStorage.setItem("course-atlas:locale:v1", lang);
          localStorage.setItem("course-atlas:translation-guide:v1", "done");
        }, locale);
        // Verify destination URLs without sending browsing or planner data to third parties.
        await context.route("**/*", (route) => {
          const req = route.request(),
            url = new URL(req.url());
          if (url.origin !== origin) {
            if (req.isNavigationRequest())
              return route.fulfill({
                status: 200,
                contentType: "text/plain",
                body: "External navigation intercepted in test",
              });
            return route.abort();
          }
          if (
            url.pathname.startsWith("/_vercel") ||
            url.pathname.startsWith("/api/analytics")
          )
            return route.abort();
          if (req.method() !== "GET" && url.pathname !== "/api/catalog/history")
            return route.abort();
          return route.continue();
        });
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date("2026-12-15T16:00:00Z"));
        page.setDefaultTimeout(20000);
        // Runtime syntax errors in a dev-server chunk may have no JS stack.
        // Record its source path and position without logging request parameters.
        await page.addInitScript(() => {
          window.addEventListener("error", (event) => {
            if (event.filename && event.message)
              console.debug(
                "history-script-error",
                event.filename.split(/[?#]/)[0],
                event.lineno,
                event.colno,
              );
          });
        });
        page.on("console", (msg) => {
          if (msg.text().startsWith("history-script-error"))
            console.error(suffix, msg.text());
        });
        page.on("pageerror", (err) => errors.push(err.stack || err.message));
        const capture = async (label) => {
          const overflow = await page.evaluate(() =>
            [
              document.documentElement,
              ...document.querySelectorAll(
                "[data-scroll-panel],.detail-tabs,[data-offering-history]",
              ),
            ].map((n) => n.scrollWidth - n.clientWidth),
          );
          assert(
            overflow.every((n) => n <= 1),
            label + " overflow " + overflow.join(" / "),
          );
          await page.screenshot({
            path: join(dir, suffix + "-" + label + ".png"),
            animations: "disabled",
          });
        };
        async function choose(label, value) {
          const trigger = page.getByRole("combobox", {
            name: label,
            exact: true,
          });
          await trigger.click();
          await page.locator('[data-choice-value="' + value + '"]').click();
        }
        try {
          await run({ page, context, origin, width, t, capture, choose });
          assert.deepEqual(errors, []);
          console.log("PASS", suffix);
        } catch (e) {
          await page
            .screenshot({
              path: join(dir, suffix + "-error.png"),
              animations: "disabled",
            })
            .catch((captureError) => {
              // Preserve the original failing assertion if Chromium itself stalls.
              console.error(
                "Failure screenshot unavailable",
                suffix,
                captureError.message,
              );
            });
          console.error("FAIL", suffix, errors);
          throw e;
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}
