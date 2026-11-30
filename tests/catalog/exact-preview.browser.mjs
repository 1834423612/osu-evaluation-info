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
    await context.close();
  }
  console.log(
    "Exact search expands a partial roster. Filtered and broad results keep their returned sections.",
  );
} finally {
  await browser.close();
}
