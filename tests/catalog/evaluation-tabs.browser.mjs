import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const output = process.env.EVALUATION_TABS_OUTPUT ?? ".cache/evaluation-tabs";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const measurements = [];

try {
  for (const width of [320, 390, 600, 768, 1024, 1440]) {
    for (const locale of ["zh", "en"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width <= 600 ? 844 : 900 },
        reducedMotion: "reduce",
      });
      await isolate(ctx, origin, "home", locale, new Set());
      const page = await ctx.newPage();
      await page.goto(origin + "/");
      await page
        .locator(".course-card [data-analytics-action=course_open]")
        .first()
        .click();
      const dialog = page.getByRole("dialog");
      const navigation = dialog.getByRole("tablist", {
        name: locale === "zh" ? "课程详情" : "Course details",
        exact: true,
      });
      const ratings = navigation.getByRole("tab", {
        name: locale === "zh" ? "教学评价与趋势" : "Evaluations & trends",
      });
      await ratings.click();
      const sources = dialog.getByRole("tablist", {
        name: locale === "zh" ? "评价来源" : "Evaluation source",
        exact: true,
      });
      const official = sources.getByRole("tab", { name: /OSU/ });
      await official.waitFor();
      await dialog
        .getByRole("heading", {
          name: locale === "zh" ? /学生教学评价/ : /Student evaluations/,
        })
        .waitFor();
      await sources.scrollIntoViewIfNeeded();
      const layout = await dialog.evaluate((root) => {
        const row = root
          .querySelector(".detail-tabs-row")
          .getBoundingClientRect();
        const tabs = [...root.querySelectorAll(".detail-tabs [role=tab]")].map(
          (n) => n.getBoundingClientRect(),
        );
        const stack = root.querySelector(".rating-source-tabs");
        const picker = stack
          .querySelector("[role=tablist]")
          .getBoundingClientRect();
        const choices = [
          ...stack.querySelectorAll("[role=tablist] > [role=tab]"),
        ].map((n) => n.getBoundingClientRect());
        const panel = stack
          .querySelector(":scope > [role=tabpanel][data-state=active]")
          .getBoundingClientRect();
        return {
          centerOffset:
            (Math.min(...tabs.map((b) => b.left)) +
              Math.max(...tabs.map((b) => b.right)) -
              row.left -
              row.right) /
            2,
          listHeight: picker.height,
          tallestChoice: Math.max(...choices.map((b) => b.height)),
          topSpill: picker.top - Math.min(...choices.map((b) => b.top)),
          bottomSpill:
            Math.max(...choices.map((b) => b.bottom)) - picker.bottom,
          clearance: panel.top - Math.max(...choices.map((b) => b.bottom)),
          outside: choices.some(
            (b) => b.left < row.left - 1 || b.right > row.right + 1,
          ),
          navInside: tabs.every(
            (b) => b.left >= row.left - 1 && b.right <= row.right + 1,
          ),
        };
      });
      measurements.push({ width, locale, ...layout });
      if ([390, 1440].includes(width))
        await dialog.screenshot({
          path: join(output, `ratings-${locale}-${width}.png`),
        });
      await official.focus();
      await page.keyboard.press("ArrowRight");
      const rmp = sources.getByRole("tab", { name: /RMP/ });
      await rmp.locator(":scope[aria-selected=true]").waitFor();
      await page.keyboard.press("ArrowLeft");
      await official.locator(":scope[aria-selected=true]").waitFor();
      await ctx.close();
    }
  }
  await writeFile(
    join(output, "geometry.json"),
    JSON.stringify(measurements, null, 2),
  );
  for (const row of measurements) {
    assert(
      Math.abs(row.centerOffset) <= 1 && row.navInside,
      JSON.stringify(row),
    );
    assert(
      row.topSpill <= 1 &&
        row.bottomSpill <= 1 &&
        row.clearance >= 0 &&
        !row.outside,
      JSON.stringify(row),
    );
    assert(row.tallestChoice >= 44, JSON.stringify(row));
  }
  console.log(
    `${measurements.length} bilingual tab layouts passed containment, centered navigation, hit targets and keyboard selection.`,
  );
} finally {
  await browser.close();
}
