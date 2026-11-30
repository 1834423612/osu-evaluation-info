import assert from "node:assert/strict";
import { isolate, fixtureResponse } from "../ui-review/fixtures.mjs";
import { course } from "../ui-review/catalog-fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
import { officialEndpointPlan } from "../../src/lib/catalog/official-endpoints.ts";
import { COURSE_ROSTER_TTL } from "../../src/lib/catalog/course-roster-store.ts";

const origin = localOrigin(
  process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000",
);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const key = "course-atlas:course-roster:v1";
const catalog = fixtureResponse(new URL("/api/catalog", origin), "home").json;

try {
  for (const entry of ["exact search", "saved", "missing course ID"]) {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await isolate(
      context,
      origin,
      entry === "saved" ? "saved" : "home",
      "en",
      new Set(),
    );
    const page = await context.newPage();
    let lookups = 0;
    let scoreReads = 0;
    const partial = {
      ...course,
      sections: course.sections.slice(0, 1),
      sectionsPartial: true,
    };
    if (entry === "missing course ID") delete partial.courseId;
    await page.route(origin + "/api/catalog/search?**", (route) =>
      route.fulfill({
        json: {
          ...catalog,
          sourceMode: "index",
          courses: [partial],
          totalCourses: 1,
          searchInfo: {
            engine: "fixture",
            kind: entry === "exact search" ? "course" : "keyword",
            query: entry === "exact search" ? "MATH 1151" : "Calculus",
            complete: true,
            suggestions: [],
          },
        },
      }),
    );
    // Exercise OSU's public response format on the saved page and the mirror fallback on search.
    if (entry === "saved") {
      const plan = officialEndpointPlan("course");
      await page.route(origin + "/api/catalog/course", (route) =>
        route.fulfill({ json: plan }),
      );
      await page.route(plan.endpoints.terms, (route) =>
        route.fulfill({
          json: {
            data: {
              data: [
                { classSearch: "Y", strm: course.termCode, descr: course.term },
              ],
            },
          },
        }),
      );
      await page.route(plan.endpoints.search + "?**", (route) => {
        const weekdays = [
          "monday",
          "tuesday",
          "wednesday",
          "thursday",
          "friday",
          "saturday",
          "sunday",
        ];
        const sections = course.sections.map((section) => ({
          ...section,
          meetings: section.meetings.map((meeting) => ({
            ...meeting,
            buildingDescription: meeting.location,
            ...Object.fromEntries(
              meeting.days.map((day) => [weekdays[day], true]),
            ),
            instructors: section.instructors.map((i) => ({
              displayName: i.name,
              email: i.email,
            })),
          })),
        }));
        return route.fulfill({
          json: {
            data: {
              courses: [
                {
                  course: { ...course, title: "Roster revision " + ++lookups },
                  sections,
                },
              ],
              totalPages: 1,
              totalItems: 1,
            },
          },
        });
      });
    }
    await page.route(origin + "/api/catalog/course?**", (route) => {
      assert.notEqual(
        entry,
        "saved",
        "the direct official fixture does not need mirror fallback",
      );
      assert.equal(
        new URL(route.request().url()).searchParams.get("mode"),
        "snapshot",
      );
      return route.fulfill({
        json: {
          course: { ...course, title: "Roster revision " + ++lookups },
          sourceMode: "mirror",
        },
      });
    });
    await page.route(origin + "/api/evaluations", (route) => {
      scoreReads++;
      return route.fulfill({
        json: { summaries: { [course.id]: course.evaluation } },
      });
    });
    const card = page.locator(".course-card").first();
    const revision = (n) =>
      card.getByRole("heading", { name: "Roster revision " + n });
    const present = async (n) => {
      await card.scrollIntoViewIfNeeded();
      await revision(n).waitFor();
    };
    const check = async (n) => {
      await page.waitForFunction(
        ({ key, n }) =>
          Object.values(JSON.parse(localStorage.getItem(key) ?? "{}")).some(
            (x) => x.course.title === "Roster revision " + n,
          ),
        { key, n },
      );
      assert.equal(lookups, n, entry);
    };
    const path =
      entry === "saved"
        ? "/saved"
        : "/?filters=1&searchMode=index&term=" +
          course.termCode +
          "&q=" +
          (entry === "exact search" ? "MATH+1151" : "Calculus");
    await page.goto(origin + path);
    await present(1);
    await check(1);
    const scoresBefore = scoreReads;
    await page.reload();
    await present(1);
    // Wait for the independent ratings request on the restored course before checking zero roster reads.
    await page.waitForFunction(() =>
      document
        .querySelector(".course-card .rating-trigger")
        ?.textContent.includes("4.4"),
    );
    assert(scoreReads > scoresBefore, entry);
    assert.equal(lookups, 1, entry);
    const sectionCount = await card
      .locator("[data-seat-distribution] > span")
      .count();
    assert.equal(sectionCount, course.sections.length);
    const stored = await page.evaluate(
      (key) => Object.values(JSON.parse(localStorage.getItem(key)))[0],
      key,
    );
    assert.deepEqual(
      stored.course.sections[0].meetings,
      course.sections[0].meetings,
    );
    assert.equal(stored.course.evaluation, undefined);
    assert.equal(stored.source.mode, entry === "saved" ? "official" : "mirror");

    for (const [index, control] of [
      /Show historical course evaluations/i,
      /^Syllabus$/i,
      /View sections/i,
    ].entries()) {
      await card.getByRole("button", { name: control }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      await check(index + 2);
      if (index === 0) {
        await dialog.getByRole("tab", { name: /Class sections/i }).click();
        await dialog.getByRole("tab", { name: /Syllabus/i }).click();
        assert.equal(lookups, 2);
      }
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await present(index + 2);
    }
    await page.reload();
    await present(4);
    await check(4);
    await page.evaluate(
      ({ key, ttl }) => {
        const entries = JSON.parse(localStorage.getItem(key));
        for (const record of Object.values(entries))
          record.fetchedAt = new Date(Date.now() - ttl - 1).toISOString();
        localStorage.setItem(key, JSON.stringify(entries));
      },
      { key, ttl: COURSE_ROSTER_TTL },
    );
    await page.reload();
    await present(5);
    await check(5);
    console.log(
      entry +
        ": first preview 1, reload 0, each detail entry 1, tab switches 0, reload after detail 0, expired preview 1.",
    );
    await context.close();
  }
} finally {
  await browser.close();
}
