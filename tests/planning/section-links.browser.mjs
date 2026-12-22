import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import {
  PLAN_STORAGE_KEY,
  planSchema,
  emptyPlan,
} from "../../src/lib/planning/model.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
import {
  timetableUrl,
  sectionRoster,
} from "../../src/lib/planning/section-links.ts";
import { registeredCourses } from "../../src/lib/calendar/timetable.ts";
import { normalizeSectionAvailability } from "../../src/lib/catalog/section-availability.ts";
import { officialEndpointPlan } from "../../src/lib/catalog/official-endpoints.ts";
import { course, section } from "../user-data/fixtures.mjs";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(process.argv[2]);
const out = process.env.SECTION_SCREENSHOTS;
if (out) mkdirSync(out, { recursive: true });
const term = "Autumn2026",
  code = "MATH 1151";
const roster = {
  ...course,
  sections: ["51001", "51002"].map((classNumber, i) => ({
    ...section,
    id: "s" + i,
    classNumber,
    courseOfferingNumber: "1",
    campusCode: "COL",
    termCode: "1268",
    section: i ? "0020" : "0010",
    meetings: [
      {
        ...section.meetings[0],
        days: i ? [1, 3] : [0, 2],
        startTime: i ? "11:00" : "09:00",
        endTime: i ? "11:50" : "09:50",
        startDate: "2026-08-31",
        endDate: "2026-12-10",
      },
    ],
  })),
};
function fixture(status) {
  return planSchema.parse({
    ...emptyPlan(),
    semesters: [
      {
        term,
        reportedCredits: null,
        campus: "COL",
        courses: [
          {
            id: "row",
            kind: "course",
            subject: "MATH",
            number: "1151",
            title: "Calculus I",
            credits: 5,
            evidenceRole: "observation",
            status,
            page: 1,
          },
        ],
      },
    ],
  });
}
const workspace = createScenario(
  fixture("in-progress"),
  "Independent evening semester with electives",
  "night",
  fixture("planned"),
);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale, alternate] of [
    [1280, "en", false],
    [390, "zh", true],
    [320, "en", true],
    [1280, "zh", false],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 870 },
      isMobile: width < 600,
      hasTouch: width < 600,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await isolate(context, origin, "guest", locale, new Set());
    await context.addInitScript(
      ({ key, value }) => {
        if (!sessionStorage.getItem("section-fixture")) {
          localStorage.setItem(key, value);
          sessionStorage.setItem("section-fixture", "1");
        }
      },
      { key: PLAN_STORAGE_KEY, value: JSON.stringify(workspace) },
    );
    await context.route(origin + "/api/catalog/course*", (r) =>
      r.fulfill({ json: { course: roster } }),
    );
    await context.route(origin + "/api/calendar/academic*", (r) =>
      r.fulfill({ json: { days: [] } }),
    );
    await context.route(origin + "/api/catalog/availability*", (r) =>
      r.fulfill({
        json: new URL(r.request().url()).search
          ? {
              availability: normalizeSectionAvailability({
                status: "success",
                data: {
                  availability: {
                    isOpen: true,
                    enrollmentStatus: "Open",
                    enrollmentCapacity: 30,
                    enrollmentTotal: 20,
                    availableSeats: 10,
                    waitlistCapacity: 0,
                    waitlistTotal: 0,
                  },
                },
              }),
            }
          : officialEndpointPlan("availability"),
      }),
    );
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(14500);
    const t = (a, b) => (locale === "zh" ? b : a);
    const scope = alternate ? workspace.scenarios[0] : undefined;
    const source = scope?.plan ?? workspace;
    const url = timetableUrl(
      term,
      scope,
      alternate,
      sectionRoster(source, term).get(code),
    );
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + " page overflow",
      );
      for (const el of await page
        .locator('[role="dialog"]:visible,[data-plan-section]:visible')
        .all())
        assert.ok(
          await el.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
          name + " panel overflow",
        );
      if (out)
        await page.screenshot({
          path: out + "/" + locale + "-" + width + "-" + name + ".png",
          animations: "disabled",
        });
    };
    const read = () =>
      page.evaluate(
        (k) => JSON.parse(localStorage.getItem(k)),
        PLAN_STORAGE_KEY,
      );
    const check = async (n) => {
      await page.waitForFunction(
        ({ alternate, term, code, key, n }) => {
          const p = JSON.parse(localStorage.getItem(key));
          return (
            (alternate ? p.scenarios[0].plan : p).schedule.sectionChoices?.[
              term
            ]?.[code]?.[0] === n
          );
        },
        { alternate, term, code, key: PLAN_STORAGE_KEY, n },
      );
      const p = await read(),
        other = alternate ? p : p.scenarios[0].plan;
      assert.equal(other.schedule.sectionChoices, undefined);
      const active = alternate ? p.scenarios[0].plan : p;
      assert.deepEqual(active.semesters, source.semesters);
      assert.equal(registeredCourses(active, term).length, alternate ? 0 : 1);
      assert.equal(active.schedule.calendars, undefined);
    };
    const apply = async (n) => {
      const dialog = page.getByRole("dialog", { name: /MATH 1151/ });
      await dialog.getByRole("button", { name: new RegExp("#" + n) }).click();
      await dialog
        .getByRole("button", {
          name: /Save to (?:main|this) plan|保存到主规划|保存到此方案/,
        })
        .click();
      await dialog.waitFor({ state: "hidden" });
      await check(n);
    };
    try {
      await page.goto(origin + url, {
        waitUntil: "domcontentloaded",
        timeout: 50000,
      });
      await apply("51001");
      await page.goto(
        origin + "/planning?term=" + term + (alternate ? "&plan=night" : ""),
        { waitUntil: "domcontentloaded", timeout: 50000 },
      );
      const row = page.locator('[data-plan-section="MATH 1151"]');
      await row.filter({ hasText: /0010.*#51001/ }).waitFor();
      await row.scrollIntoViewIfNeeded();
      await shot("board");
      await row.getByRole("button").press("Enter");
      await apply("51002");
      await row.filter({ hasText: /0020.*#51002/ }).waitFor();
      const termLink = page.locator('[data-term-timetable="' + term + '"]');
      const param = new URL(await termLink.getAttribute("href"), origin)
        .searchParams;
      assert.equal(param.get("plan"), alternate ? "night" : null);
      assert.equal(param.get("mode"), alternate ? "preview" : "registered");
      await page
        .locator("#planning-term-" + term)
        .getByRole("button", {
          name: t("Simulate schedule", "模拟排课"),
          exact: true,
        })
        .click();
      const d = page.getByRole("dialog", {
        name: t("Schedule simulation", "模拟排课"),
        exact: true,
      });
      await d
        .getByText(/#51002/)
        .first()
        .waitFor();
      const run = d.locator(
        '[data-analytics-action="planning_simulation_run"]',
      );
      await run.click();
      await d.locator("[data-timetable-current]").waitFor();
      if (width < 850)
        await d
          .getByRole("radio", {
            name: t("Sections & preferences", "班次与偏好"),
          })
          .click();
      const pick = d.getByRole("combobox", { name: "MATH 1151 Lecture" });
      assert.match(await pick.innerText(), /0020/);
      await pick.click();
      await page.getByRole("option").filter({ hasText: /^0010/ }).click();
      await d.locator("[data-trial-sections]").waitFor();
      await check("51002");
      await run.click();
      await d.locator("[data-sync-sections]").waitFor();
      await shot("trial");
      await d.locator("[data-sync-sections]").click();
      const confirm = page.locator("[data-apply-sections]");
      await confirm.waitFor();
      await shot("confirm");
      await page
        .getByRole("dialog", { name: t("Apply to timetable", "套用到课表") })
        .getByRole("button", { name: t("Cancel", "取消") })
        .click();
      await check("51002");
      await d.locator("[data-sync-sections]").click();
      await confirm.click();
      await check("51001");
      await d.locator("[data-timetable-current]").waitFor();
      await d
        .getByRole("button", { name: t("Close", "关闭"), exact: true })
        .last()
        .click();
      await d.waitFor({ state: "hidden" });
      await row.filter({ hasText: /0010.*#51001/ }).waitFor();
      await termLink.click();
      await page.locator('[data-meeting="MATH 1151"]').first().waitFor();
      await check("51001");
      assert.deepEqual(errors, []);
      console.log(
        "Timetable to planner to simulation and back",
        width,
        locale,
        alternate ? "preview" : "registered",
        "ok",
      );
    } catch (e) {
      console.error(
        (await page.locator("body").innerText()).slice(-1450),
        errors,
      );
      if (out) await page.screenshot({ path: out + "/failure.png" });
      throw e;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
