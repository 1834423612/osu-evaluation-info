import assert from "node:assert/strict";
import { isolate, fixtureResponse } from "../ui-review/fixtures.mjs";
import { course as sample } from "../ui-review/catalog-fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
import { officialEndpointPlan } from "../../src/lib/catalog/official-endpoints.ts";
import { PREVIEW_SEAT_TTL } from "../../src/lib/catalog/availability-cache.ts";

const origin = localOrigin(
  process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000",
);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const course = {
  ...sample,
  sectionsPartial: false,
  sections: [{ ...sample.sections[0], courseOfferingNumber: "1" }],
};
const key = "course-atlas:section-availability:v1";
try {
  const context = await browser.newContext();
  await isolate(context, origin, "home", "en", new Set());
  const page = await context.newPage();
  const catalog = fixtureResponse(new URL("/api/catalog", origin), "home").json;
  await page.route(origin + "/api/catalog/search?**", (r) =>
    r.fulfill({
      json: {
        ...catalog,
        courses: [course],
        totalCourses: 1,
        sourceMode: "index",
        searchInfo: {
          engine: "fixture",
          kind: "course",
          query: "MATH 1151",
          complete: true,
          suggestions: [],
        },
      },
    }),
  );
  await page.route(origin + "/api/catalog/course?**", (r) =>
    r.fulfill({ json: { course, sourceMode: "mirror" } }),
  );
  await page.route(origin + "/api/catalog/availability", (r) =>
    r.fulfill({ json: officialEndpointPlan("availability") }),
  );
  let requests = 0;
  await page.route("https://content.osu.edu/v2/classes/availability?**", (r) =>
    r.fulfill({
      json: {
        status: "success",
        data: {
          availability: {
            isOpen: true,
            enrollmentStatus: "Open",
            availableSeats: ++requests,
          },
        },
      },
    }),
  );
  const result = page.locator(".course-card").first();
  const countInStorage = (value) =>
    page.waitForFunction(
      ({ key, value }) =>
        Object.values(JSON.parse(localStorage.getItem(key) ?? "{}")).some(
          (s) => s.availableSeats === value,
        ),
      { key, value },
    );
  await page.goto(
    origin +
      "/?q=MATH+1151&term=" +
      course.termCode +
      "&filters=1&searchMode=index",
  );
  await result.scrollIntoViewIfNeeded();
  await countInStorage(1);
  await page.reload();
  await result.scrollIntoViewIfNeeded();
  // A colored seat cell is rendered only after the store publishes the cached verified result.
  const seat = result.locator("[data-seat-distribution] > span").first();
  await page.waitForFunction(() => {
    const cell = document.querySelector(
      ".course-card [data-seat-distribution] > span",
    );
    return (
      cell &&
      !/unknown/i.test(
        cell.getAttribute("data-seat-tone") ??
          cell.getAttribute("title") ??
          "unknown",
      )
    );
  });
  assert.equal(requests, 1);
  await result.getByRole("button", { name: /View sections/i }).click();
  await countInStorage(2);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.reload();
  await result.scrollIntoViewIfNeeded();
  await seat.waitFor();
  await page.evaluate(
    ({ key, ttl }) => {
      const entries = JSON.parse(localStorage.getItem(key));
      for (const entry of Object.values(entries))
        entry.fetchedAt = new Date(Date.now() - ttl - 1000).toISOString();
      localStorage.setItem(key, JSON.stringify(entries));
    },
    { key, ttl: PREVIEW_SEAT_TTL },
  );
  await page.reload();
  await result.scrollIntoViewIfNeeded();
  await countInStorage(3);
  assert.equal(requests, 3);
  console.log(
    "Seat requests: first preview 1, reload 0, details 1, expired preview 1.",
  );
} finally {
  await browser.close();
}
