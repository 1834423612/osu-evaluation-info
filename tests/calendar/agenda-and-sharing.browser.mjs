import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { emptyPlan, PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import {
  addPlanningCourse,
  currentSemester,
} from "../../src/lib/planning/workspace.ts";
import { calendarSchema } from "../../src/lib/calendar/model.ts";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.CALENDAR_TEST_BASE_URL ?? "http://localhost:3000",
);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
const out = resolve(
  process.env.CALENDAR_SCREENSHOT_DIR ?? ".cache/calendar-browser",
);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const shareIds = {
  valid: "dc1b6c84-1f67-44ef-a22f-dd4311c86f01",
  expired: "dc1b6c84-1f67-44ef-a22f-dd4311c86f02",
  empty: "dc1b6c84-1f67-44ef-a22f-dd4311c86f03",
};
const title =
  "Integrated design studio: final presentation " +
  "with supporting materials ".repeat(5) +
  "A".repeat(75);
const calendar = calendarSchema.parse({
  id: "studio",
  title: "Studio schedule",
  kind: "personal",
  includeAcademic: false,
  updatedAt: "2027-01-01",
  events: [
    {
      id: "presentation",
      title,
      start: "2027-01-12T15:00:00Z",
      end: "2027-01-12T16:00:00Z",
      category: "class",
      allDay: false,
      location: "Room " + "N".repeat(60),
    },
  ],
});
let plan = emptyPlan();
plan = addPlanningCourse(
  plan,
  { subject: "CSE", number: "2221" },
  currentSemester(),
  () => "current",
);
plan = addPlanningCourse(
  plan,
  { subject: "MATH", number: "1151" },
  "Autumn2023",
  () => "previous",
);
plan.schedule.calendars = [calendar];
try {
  for (const locale of ["en", "zh"]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    const t = (en, zh) => (locale === "zh" ? zh : en);
    await context.addInitScript(
      ({ key, plan, locale, shareIds }) => {
        localStorage.setItem(key, JSON.stringify(plan));
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        for (const id of Object.values(shareIds))
          sessionStorage.setItem(
            "course-atlas:capability:calendar:" + id,
            "X".repeat(43),
          );
      },
      { key: PLAN_STORAGE_KEY, plan, locale, shareIds },
    );
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (url.pathname === "/api/calendar/public") {
        const id = url.searchParams.get("id");
        return id === shareIds.expired
          ? route.fulfill({ status: 404, json: {} })
          : route.fulfill({
              json: {
                calendars: [
                  id === shareIds.empty
                    ? { ...calendar, events: [] }
                    : calendar,
                ],
                author: { nickname: "Fixture" },
              },
            });
      }
      if (url.pathname === "/api/calendar/academic")
        return route.fulfill({ json: { days: [], fetchedAt: "2027-01-01" } });
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const page = await context.newPage();
    const capture = (name) =>
      page.screenshot({
        path: resolve(out, name + "-" + locale + "-390.png"),
        animations: "disabled",
      });
    await page.goto(new URL("/planning", base).href);
    const course = page
      .getByRole("button", { name: "CSE 2221", exact: true })
      .first();
    await course.waitFor();
    const courseBox = await course.boundingBox();
    await capture("current-semester");
    assert.ok(
      courseBox && courseBox.y < 844,
      "current semester course should be visible initially: " +
        JSON.stringify(courseBox),
    );
    await page.goto(new URL("/calendar", base).href);
    const select = page.getByRole("combobox", {
      name: t("Calendar view", "日历视图"),
    });
    await select.click();
    await page.getByRole("option", { name: t("Agenda", "日程清单") }).click();
    const row = page.getByRole("button", {
      name: new RegExp("^Integrated design studio"),
    });
    await row.waitFor();
    const geometry = await row.evaluate((node) => ({
      w: node.getBoundingClientRect().width,
      container: node.parentElement.clientWidth,
      h: node.getBoundingClientRect().height,
      wrap: getComputedStyle(node).whiteSpace,
    }));
    await capture("long-agenda");
    assert.ok(
      geometry.w <= geometry.container + 1 &&
        geometry.h > 60 &&
        geometry.wrap === "normal",
      JSON.stringify(geometry),
    );
    await row.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: title }).waitFor();
    await page.keyboard.press("Escape");
    assert.ok(await row.evaluate((node) => node === document.activeElement));
    for (const id of ["missing", "expired", "empty", "valid"]) {
      await page.goto(
        new URL(
          "/calendar/shared" + (id === "missing" ? "" : "?id=" + shareIds[id]),
          base,
        ).href,
      );
      if (id === "missing" || id === "expired") {
        const link = page.getByRole("link", {
          name: t("Go to my calendar", "返回我的日历"),
        });
        await link.waitFor();
        assert.equal(await link.getAttribute("href"), "/calendar");
        assert.equal(
          await page
            .getByRole("button", { name: t("Next week", "下一周") })
            .count(),
          0,
        );
        await capture("shared-" + id);
      } else if (id === "empty") {
        await page
          .getByText(
            t("These calendars have no events.", "这些日历中还没有日程。"),
          )
          .waitFor();
      } else {
        const source = page.getByRole("checkbox", { name: /Studio schedule/ });
        await source.waitFor();
        assert.equal(await source.isChecked(), true);
        await source.click();
        assert.equal(await source.isChecked(), false);
        await source.click();
        await capture("shared-valid");
      }
    }
    for (const status of [403, 404]) {
      await page.route("**/api/planning/shares/read", (route) =>
        route.fulfill({ status, json: { error: "unavailable" } }),
      );
      await page.goto(
        new URL("/planning/share/" + shareIds.expired, base).href,
      );
      await page
        .getByRole("alert")
        .filter({ hasText: t("This link expired", "链接已过期") })
        .waitFor();
      const recovery = page.getByRole("link", {
        name: t("Go to my semester plan", "返回我的学期规划"),
      });
      assert.equal(await recovery.getAttribute("href"), "/planning");
      await capture("shared-plan-" + status);
    }
    console.log(locale, { courseY: courseBox.y, agenda: geometry });
    await context.close();
  }
} finally {
  await browser.close();
}
