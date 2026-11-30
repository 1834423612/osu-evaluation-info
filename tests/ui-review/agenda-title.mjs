import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { date, isolate, seedData } from "./fixtures.mjs";
import { localOrigin } from "./routes.mjs";
const [url, dir] = process.argv.slice(2),
  origin = localOrigin(url);
await mkdir(dir);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const title =
  "Integrated design studio: final presentation " +
  "with supporting materials ".repeat(5) +
  "A".repeat(75);
const results = [];
try {
  for (const width of [390, 1440])
    for (const locale of ["en", "zh"]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        serviceWorkers: "block",
        timezoneId: "America/New_York",
        locale: "en-US",
        reducedMotion: "reduce",
      });
      try {
        await isolate(context, origin, "calendar", locale, new Set());
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date(date));
        await page.goto(origin + "/legal/terms");
        const { planValue, planKey } = seedData(locale, "calendar"),
          plan = JSON.parse(planValue);
        plan.schedule.calendars[0].events[0].title = title;
        await page.evaluate(
          ([k, val]) => localStorage.setItem(k, val),
          [planKey, JSON.stringify(plan)],
        );
        await page.goto(origin + "/calendar");
        await page.getByText("Study group", { exact: false }).first().waitFor();
        await page
          .getByRole("combobox", {
            name: locale === "en" ? "Calendar view" : "日历视图",
          })
          .click();
        await page
          .getByRole("option", {
            name: locale === "en" ? "Agenda" : "日程清单",
            exact: true,
          })
          .click();
        const row = page.getByRole("button", {
          name: /^Integrated design studio/,
        });
        const measurements = await row.locator("strong").evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const rect = el.getBoundingClientRect();
          const lines = [...range.getClientRects()];
          return {
            text: el.innerText,
            lineCount: lines.length,
            width: +rect.width.toFixed(1),
            height: +rect.height.toFixed(1),
            overrun: Math.max(
              0,
              ...lines.map((x) =>
                Math.max(
                  rect.left - x.left,
                  x.right - rect.right,
                  rect.top - x.top,
                  x.bottom - rect.bottom,
                ),
              ),
            ),
          };
        });
        assert.equal(measurements.text, title);
        assert.ok(measurements.overrun <= 1, JSON.stringify(measurements));
        await row.screenshot({
          path: join(dir, "agenda-" + locale + "-" + width + ".png"),
        });
        await row.focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog", { name: title, exact: true });
        await dialog.waitFor();
        await page.keyboard.press("Escape");
        await row.locator(":scope:focus").waitFor();
        results.push({
          viewportWidth: width,
          locale,
          revision: process.env.REVIEW_REVISION,
          ...measurements,
          keyboardOpenedFullTitle: true,
          focusReturned: true,
        });
      } finally {
        await context.close();
      }
    }
} finally {
  await browser.close();
  await writeFile(join(dir, "results.json"), JSON.stringify(results, null, 2));
}
