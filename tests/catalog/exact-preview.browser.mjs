import assert from "node:assert/strict";
import { isolate, fixtureResponse } from "../ui-review/fixtures.mjs";
import { course } from "../ui-review/catalog-fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(
  process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000",
);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const partial = {
  ...course,
  sections: course.sections.slice(0, 1),
  sectionsPartial: true,
};
const catalog = fixtureResponse(new URL("/api/catalog", origin), "home").json;

try {
  for (const [query, kind, total, expected] of [
    ["q=MATH+1151", "course", 1, course.sections.length],
    ["q=MATH+1151&component=Lecture", "course", 1, 1],
    ["q=Calculus", "keyword", 2, 1],
  ]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await isolate(context, origin, "home", "en", new Set());
    const page = await context.newPage();
    let snapshots = 0;
    await page.route(`${origin}/api/catalog/search?**`, (route) =>
      route.fulfill({
        json: {
          ...catalog,
          sourceMode: "index",
          courses: [partial],
          totalCourses: total,
          searchInfo: {
            engine: "fixture",
            kind,
            query: "MATH 1151",
            complete: true,
            suggestions: [],
          },
        },
      }),
    );
    await page.route(`${origin}/api/catalog/course?**`, (route) => {
      if (
        new URL(route.request().url()).searchParams.get("mode") === "snapshot"
      ) {
        snapshots++;
        return route.fulfill({ json: { course, sourceMode: "mirror" } });
      }
      return route.fallback();
    });
    await page.goto(
      `${origin}/?filters=1&searchMode=index&term=${course.termCode}&${query}`,
    );
    const card = page.locator(".course-card").first();
    await card.scrollIntoViewIfNeeded();
    await page.waitForFunction(
      (count) =>
        document.querySelectorAll(
          ".course-card [data-seat-distribution] > span",
        ).length === count,
      expected,
    );
    await card.getByRole("button", { name: /View sections/i }).waitFor();
    assert.equal(snapshots, expected === 1 ? 0 : 1, query);
    assert.equal(await page.getByRole("dialog").count(), 0);
    if (query.includes("component=")) {
      await card.getByRole("button", { name: /View sections/i }).click();
      await page.getByRole("dialog").waitFor();
      await page.waitForFunction((key) => Boolean(localStorage.getItem(key)), "course-atlas:course-roster:v1");
      assert.equal(snapshots, 1, "details fetch the complete roster");
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(await card.locator("[data-seat-distribution] > span").count(), 1, "return to the matching sections");
    }
    await context.close();
  }
  // An exact course's complete section list can contain dozens of distinct times and rooms.
  const source = course.sections[0];
  course.sections = Array.from({ length: 74 }, (_, index) => ({
    ...source,
    id: `group-${index + 1}`,
    section: String(index + 1).padStart(3, "0"),
    classNumber: String(15000 + index),
    meetings: [{ ...source.meetings[0], location: `Room ${index + 1}` }],
  }));
  for (const [width, locale] of [
    [320, "zh"],
    [1440, "en"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 810 },
      hasTouch: width < 640,
      isMobile: width < 640,
    });
    await isolate(context, origin, "home", locale, new Set());
    const page = await context.newPage();
    await page.goto(origin);
    const schedule = page.locator(".course-card .preview-schedule").first();
    const disclosure = schedule.getByRole("button", {
      name: width < 640 ? "+73 个安排" : "+72 arrangements",
      exact: true,
    });
    await disclosure.focus();
    await page.keyboard.press("Enter");
    const window = schedule.locator("[data-schedule-window]");
    await window.waitFor();
    assert.equal(await window.locator("li[data-summary-section]").count(), 6);
    assert((await window.boundingBox()).height <= 0.44 * 810 + 1);
    const next = schedule.getByRole("button", {
      name: locale === "zh" ? "下一页" : "Next",
      exact: true,
    });
    const previous = schedule.getByRole("button", {
      name: locale === "zh" ? "上一页" : "Previous",
      exact: true,
    });
    assert(await previous.isDisabled());
    await next.click();
    assert(
      await window.locator('[data-summary-section="group-7"]').isVisible(),
    );
    const range = schedule.getByRole("combobox");
    await range.click();
    await page.getByRole("option", { name: "73–74 / 74" }).click();
    assert(
      await window.locator('[data-summary-section="group-74"]').isVisible(),
    );
    assert.equal(await window.locator("li[data-summary-section]").count(), 2);
    assert(await next.isDisabled());
    await previous.focus();
    await page.keyboard.press("Enter");
    assert.match(await range.innerText(), /67–72 \/ 74/);
    await window.locator("li[data-summary-section]").first().click();
    assert.equal(await page.getByRole("dialog").count(), 0);
    await schedule
      .getByRole("button", {
        name: locale === "zh" ? "收起安排" : "Show fewer",
      })
      .click();
    await disclosure.click();
    assert.match(await range.innerText(), /1–6 \/ 74/);
    await context.close();
  }
  console.log(
    "Exact search expands a partial roster. Filtered and broad results keep their returned sections.",
  );
} finally {
  await browser.close();
}
