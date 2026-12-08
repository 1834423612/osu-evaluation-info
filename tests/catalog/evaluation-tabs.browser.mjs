import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { course, syllabusResponse } from "../ui-review/catalog-fixtures.mjs";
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
  // Reserve scrollbar space as in browsers with classic Windows scrollbars.
  ignoreDefaultArgs: ["--hide-scrollbars"],
  args: ["--disable-features=OverlayScrollbar"],
});
const measurements = [];
course.attributes = ["General Education", "Quantitative reasoning"];

try {
  for (const width of [320, 390, 600, 768, 1024, 1440]) {
    for (const locale of ["zh", "en"]) {
      const ctx = await browser.newContext({
        viewport: { width, height: width <= 600 ? 844 : 900 },
        reducedMotion: "reduce",
      });
      await isolate(ctx, origin, "home", locale, new Set());
      if (width <= 600)
        await ctx.route("**/api/syllabus?**", (route) => {
          const resource = new URL(route.request().url()).searchParams.get(
            "resource",
          );
          const body = syllabusResponse(resource);
          if (resource === "document")
            body.data.components = [
              "Schedule",
              "Assessment",
              "Readings",
              "Materials",
            ].map((title, i) => ({
              id: "section-" + i,
              type: "content",
              order: i,
              locale: "en",
              html: "<h2>" + title + "</h2><p>Sample syllabus excerpt.</p>",
            }));
          return route.fulfill({ json: body });
        });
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
      const detailSpacing = await dialog
        .locator(".attribute-list")
        .evaluate((el) => ({
          above:
            el.getBoundingClientRect().top -
            el.previousElementSibling.getBoundingClientRect().bottom,
          listBorder: getComputedStyle(
            el
              .closest("[role=region]")
              .querySelector("ul:has([data-class-number])"),
          ).borderTopWidth,
        }));
      assert(
        detailSpacing.above >= 8 && detailSpacing.listBorder === "0px",
        JSON.stringify(detailSpacing),
      );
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
          name: locale === "zh" ? /整门课程汇总/ : /Course summary/,
        })
        .waitFor();
      for (const topic of ["sei", "ssle", "scoring"]) {
        assert(
          await dialog.locator(`[data-reference-info="${topic}"]`).isVisible(),
        );
      }
      await sources.scrollIntoViewIfNeeded();
      const layout = await dialog.evaluate((root) => {
        const row = root
          .querySelector(".detail-tabs-row")
          .getBoundingClientRect();
        const navigation = root.querySelector(".detail-tabs");
        const tabs = [...navigation.querySelectorAll("[role=tab]")].map((n) =>
          n.getBoundingClientRect(),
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
          evaluationPadding: [
            getComputedStyle(stack).paddingLeft,
            getComputedStyle(stack).paddingRight,
          ],
          navigationOverflowX: navigation.scrollWidth - navigation.clientWidth,
          navigationOverflowY:
            navigation.scrollHeight - navigation.clientHeight,
          navigationRows: new Set(tabs.map((b) => Math.round(b.top))).size,
          navigationHeight: Math.max(...tabs.map((b) => b.height)),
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
      measurements.push({ width, locale, ...layout, ...detailSpacing });
      if ([390, 1440].includes(width))
        await dialog.screenshot({
          path: join(output, `ratings-${locale}-${width}.png`),
        });
      await official.focus();
      await page.keyboard.press("ArrowRight");
      const rmp = sources.getByRole("tab", { name: /RMP/ });
      await rmp.locator(":scope[aria-selected=true]").waitFor();
      await rmp.press("ArrowLeft");
      await official.locator(":scope[aria-selected=true]").waitFor();
      if (width <= 600) {
        await navigation
          .getByRole("tab", {
            name: locale === "zh" ? "教学大纲" : "Syllabus",
            exact: true,
          })
          .click();
        const highlights = dialog.getByRole("tablist", {
          name: locale === "zh" ? "大纲重点" : "Syllabus highlights",
        });
        await highlights.waitFor();
        const items = highlights.getByRole("tab");
        assert.equal(await items.count(), 4);
        for (const scale of [1, 2]) {
          await page.evaluate((scale) => {
            document.documentElement.style.fontSize = scale * 100 + "%";
          }, scale);
          assert(
            await dialog
              .locator(".course-details")
              .evaluate((el) => el.clientHeight >= innerHeight * 0.35),
            "course content remains usable beneath the enlarged drawer header",
          );
          await items.first().focus();
          for (let i = 0; i < 4; i++) {
            if (i) await page.keyboard.press("ArrowRight");
            const item = items.nth(i);
            await item.locator(":scope[aria-selected=true]").waitFor();
            assert(
              await item.evaluate((el) => {
                const list = el.parentElement,
                  box = el.getBoundingClientRect(),
                  outer = list.getBoundingClientRect();
                return (
                  box.right > outer.left &&
                  box.left < outer.right &&
                  Math.abs(
                    box.top -
                      list.firstElementChild.getBoundingClientRect().top,
                  ) < 1
                );
              }),
              "four syllabus tabs remain reachable in one row",
            );
          }
          await highlights.screenshot({
            path: join(output, `highlights-${locale}-${width}-${scale}x.png`),
          });
        }
      }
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
    assert.deepEqual(
      row.evaluationPadding,
      ["0px", "0px"],
      JSON.stringify(row),
    );
    assert(row.tallestChoice >= 44, JSON.stringify(row));
    assert.equal(row.navigationRows, 1, JSON.stringify(row));
    assert.equal(row.navigationOverflowX, 0, JSON.stringify(row));
    assert.equal(row.navigationOverflowY, 0, JSON.stringify(row));
    if (row.width <= 600) {
      assert(
        row.navigationHeight >= 44 && row.navigationHeight <= 52,
        JSON.stringify(row),
      );
    }
  }
  console.log(
    `${measurements.length} bilingual tab layouts passed containment, centered navigation, hit targets and keyboard selection.`,
  );
} finally {
  await browser.close();
}
