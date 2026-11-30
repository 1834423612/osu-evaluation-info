import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { course } from "../ui-review/catalog-fixtures.mjs";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const output = process.env.SECTION_DETAILS_OUTPUT ?? ".cache/section-details";
await mkdir(output, { recursive: true });
// Both the search and the detail fixture return this course object in this test process.
const first = course.sections[0];
first.instructors = [
  {
    name: "Alexandria Montgomery-Langford",
    email: "montgomery.1@example.test",
  },
  { name: "Jordan Lee", email: "lee.2@example.test" },
];
first.meetings[0].location =
  "Mathematics and Interdisciplinary Sciences Building, Room 124";
const measurements = [];
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const width of [320, 390, 768, 1440]) {
    for (const locale of ["en", "zh"]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      await isolate(context, origin, "home", locale, new Set());
      const page = await context.newPage();
      await page.goto(origin);
      await page
        .locator(".course-card [data-analytics-action=course_open]")
        .first()
        .click();
      const dialog = page.getByRole("dialog");
      const section = dialog.locator(
        `[data-class-number="${first.classNumber}"]`,
      );
      await section.scrollIntoViewIfNeeded();
      const geometry = await section.evaluate((el) => {
        const boxes = [...el.querySelectorAll(".week-strip > span")].map(
          (day) => day.getBoundingClientRect(),
        );
        const strip = el.querySelector(".week-strip");
        const cells = [...strip.children];
        const location = el.querySelector("[title^=Mathematics]");
        return {
          count: boxes.length,
          weekdays: cells.map((day) => day.textContent),
          activeDays: cells.flatMap((day, i) =>
            day.dataset.active === "true" ? [i] : [],
          ),
          continuous: cells
            .slice(1)
            .every(
              (day, i) =>
                Math.abs(
                  day.getBoundingClientRect().left -
                    cells[i].getBoundingClientRect().right,
                ) < 1,
            ),
          equalWidths:
            Math.max(...boxes.map((b) => b.width)) -
              Math.min(...boxes.map((b) => b.width)) <
            1,
          activeColors: [
            getComputedStyle(cells[0]).backgroundColor,
            getComputedStyle(cells[0]).color,
          ],
          passive:
            strip.getAttribute("role") === "img" &&
            strip.tabIndex === -1 &&
            !strip.querySelector("button, a, input, [tabindex]"),
          dayHeight: boxes[0].height,
          maxDayWidth: Math.max(...boxes.map((rect) => rect.width)),
          rowHeight: el.getBoundingClientRect().height,
          locationFits: location.scrollWidth <= location.clientWidth + 1,
          overflow: el.scrollWidth - el.clientWidth,
        };
      });
      assert.equal(geometry.count, 14);
      assert.deepEqual(
        geometry.weekdays,
        locale === "en"
          ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
          : [..."一二三四五六日"],
      );
      assert.deepEqual(geometry.activeDays, [0, 2]);
      assert.deepEqual(geometry.activeColors, [
        "rgb(32, 32, 36)",
        "rgb(255, 255, 255)",
      ]);
      assert(
        geometry.equalWidths && geometry.continuous && geometry.passive,
        JSON.stringify(geometry),
      );
      assert(
        geometry.dayHeight <= 20 && geometry.maxDayWidth <= 27,
        JSON.stringify(geometry),
      );
      assert(
        geometry.locationFits && geometry.overflow <= 1,
        JSON.stringify(geometry),
      );
      assert.deepEqual(
        await section.locator(".meeting-time").allTextContents(),
        ["09:00 – 10:00", "10:00 – 10:55"],
      );
      assert.deepEqual(
        await section
          .locator(".week-strip")
          .evaluateAll((groups) =>
            groups.map((group) => group.getAttribute("aria-label")),
          ),
        locale === "en"
          ? ["Monday, Wednesday", "Friday"]
          : ["星期一、星期三", "星期五"],
      );
      assert.equal(
        await section.locator("[data-directory-identity]").count(),
        2,
      );
      await section.screenshot({
        path: join(output, `${locale}-${width}.png`),
      });
      const details = section.getByRole("button", {
        name: locale === "en" ? /^Expand .* details$/ : /^展开.*详情$/,
      });
      await details.click();
      await section
        .getByRole("button", {
          name: locale === "en" ? /^Collapse .* details$/ : /^收起.*详情$/,
        })
        .click();
      await section.locator("[data-section-availability] button").click();
      await dialog
        .locator("[data-section-filter-disclosure] > summary")
        .click();
      const days = dialog
        .getByRole("group", {
          name: locale === "en" ? "Meeting days" : "上课日期",
          exact: true,
        })
        .locator("[data-slot=toggle-group-item]");
      await days.nth(0).click();
      await days.nth(1).click();
      assert.equal(await days.nth(0).getAttribute("aria-pressed"), "true");
      assert.equal(await days.nth(1).getAttribute("aria-pressed"), "true");
      await days.nth(1).focus();
      await page.keyboard.press("ArrowLeft");
      await days.nth(0).locator(":scope:focus").waitFor();
      await dialog
        .getByRole("button", {
          name: locale === "en" ? /Clear filters/ : /清除筛选/,
        })
        .click();
      assert.equal(await days.nth(0).getAttribute("aria-pressed"), "false");
      measurements.push({ width, locale, ...geometry });
      await context.close();
    }
  }
  await writeFile(
    join(output, "geometry.json"),
    JSON.stringify(measurements, null, 2),
  );
  console.log(
    measurements.length,
    "section layouts passed with multiple meetings, co-instructors, seat refresh and keyboard filtering",
  );
} finally {
  await browser.close();
}
