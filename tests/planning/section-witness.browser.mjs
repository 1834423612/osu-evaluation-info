import assert from "node:assert/strict";
import { localOrigin } from "../ui-review/routes.mjs";
import { course, section } from "../user-data/fixtures.mjs";
import {
  emptyPlan,
  planSchema,
  PLAN_STORAGE_KEY,
} from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(
  process.env.PLANNING_TEST_BASE_URL ?? "http://127.0.0.1:3000",
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const term = "Spring2027";
let plan = emptyPlan();
const sentinel = "private-synthetic-49";
for (const number of ["1111", "2222", "3333"])
  plan = addPlanningCourse(
    plan,
    { subject: "TEST", number },
    term,
    () => sentinel + number,
  );
const build = (number, days) => ({
  ...course,
  id: "c" + number,
  courseId: number,
  subject: "TEST",
  catalogNumber: number,
  termCode: "1272",
  term: "Spring 2027",
  sections: days.map((day, i) => ({
    ...section,
    id: number + i,
    classNumber: number + (i + 1),
    section: "S" + (i + 1),
    termCode: "1272",
    meetings: [
      {
        ...section.meetings[0],
        days: [day],
        startDate: "2027-01-11",
        endDate: "2027-04-26",
      },
    ],
  })),
});
const items = [
  build("1111", [...Array(48).fill(0), 1]),
  build("2222", [0]),
  build("3333", [2, 3]),
];
try {
  for (const [width, locale] of [
    [1360, "en"],
    [390, "zh"],
  ]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await context.addInitScript(
      ([key, plan, locale]) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        if (!localStorage.getItem(key))
          localStorage.setItem(key, JSON.stringify(plan));
      },
      [PLAN_STORAGE_KEY, plan, locale],
    );
    const leaks = [];
    let unposted = false;
    await context.route("**/*", (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (
        [req.url(), req.postData(), req.headers().referer].some((v) =>
          v?.includes(sentinel),
        )
      )
        leaks.push(url.pathname);
      if (url.origin !== base || url.pathname.startsWith("/_vercel"))
        return route.abort();
      if (url.pathname === "/api/catalog/course") {
        const item = structuredClone(
          items.find(
            (c) => c.catalogNumber === url.searchParams.get("catalog"),
          ),
        );
        if (unposted && item?.catalogNumber === "2222") {
          item.sections[0].instructionMode = "Distance Learning";
          item.sections[0].meetings = [];
        }
        return route.fulfill({ json: { course: item } });
      }
      if (url.pathname === "/api/calendar/academic")
        return route.fulfill({ json: { days: [] } });
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({ status: 503, json: { error: "offline" } });
      return route.continue();
    });
    const page = await context.newPage();
    const button = (name) => page.getByRole("button", { name, exact: true });
    const open = async () => {
      await page.goto(new URL("/planning", base).href, {
        waitUntil: "domcontentloaded",
      });
      await page
        .getByRole("region", {
          name: t("Spring 2027", "2027 春季"),
          exact: true,
        })
        .getByRole("button", {
          name: t("Simulate schedule", "模拟排课"),
          exact: true,
        })
        .click();
    };
    await open();
    const run = button(t("Fetch sections & simulate", "获取班次并模拟排课"));
    const save = button(t("Save this schedule group", "保存这组课表"));
    const settings = async () => {
      if (width < 850)
        await page
          .getByRole("radio", {
            name: t("Sections & preferences", "班次与偏好"),
          })
          .click();
    };
    const first = page.getByText(t("Schedule 1 / 2", "方案 1 / 2"), {
      exact: true,
    });
    await run.click();
    await first.waitFor();
    const details = page.locator("[data-simulation-details-trigger]");
    await details.click();
    await page
      .getByText(locale === "zh" ? /计算周均值/ : /Weekly average over/)
      .waitFor();
    const campusDates = page.getByText(
      t("Campus dates and daily span", "到校日期与每日在校跨度"),
      { exact: false },
    );
    await campusDates.click();
    await page
      .getByRole("listitem")
      .filter({ hasText: "2027-01-11" })
      .first()
      .waitFor();
    await page.keyboard.press("Escape");
    await page
      .locator("[data-simulation-event]")
      .filter({ hasText: "TEST 1111" })
      .first()
      .waitFor({ state: "attached" });
    await settings();
    const pin = page.getByRole("combobox", { name: "TEST 1111 Lecture" });
    await pin.click();
    await page.getByRole("option").filter({ hasText: /^S1 ·/ }).click();
    await run.click();
    const conflict = page.locator('[data-conflict-kind="overlap"]').first();
    await conflict.waitFor();
    assert.match(await conflict.innerText(), /2027-01-11/);
    assert.ok(await save.isDisabled());
    await settings();
    await button(t("Use automatic sections", "全部自动选择")).click();
    await run.click();
    await first.waitFor();
    await button(t("Next timetable", "下一种时间表")).click();
    await save.click();
    await page.waitForFunction(
      (key) =>
        JSON.parse(localStorage.getItem(key)).schedule.calendars?.length === 1,
      PLAN_STORAGE_KEY,
    );
    const saved = async () =>
      planSchema.parse(
        await page.evaluate(
          (key) => JSON.parse(localStorage.getItem(key)),
          PLAN_STORAGE_KEY,
        ),
      );
    const original = await saved();
    assert.ok(
      original.schedule.calendars[0].events.some(
        (e) => e.title === "TEST 1111" && e.description.includes("S49"),
      ),
    );
    assert.ok(
      original.schedule.calendars[0].events.some(
        (e) => e.title === "TEST 3333" && e.description.includes("S2"),
      ),
    );
    assert.doesNotMatch(
      JSON.stringify(original),
      /limitedBy|diagnosticFallback|peakFrontier/,
    );
    unposted = true;
    await open();
    await run.click();
    await page
      .getByText(t("Times need checking", "上课时间待核对"), { exact: true })
      .waitFor();
    assert.ok(await save.isDisabled());
    assert.deepEqual(
      (await saved()).schedule.calendars,
      original.schedule.calendars,
    );
    assert.deepEqual(leaks, []);
    console.log(
      width,
      locale,
      "witness 49, lock, release, save, reopen and DL review passed",
    );
    await context.close();
  }
} finally {
  await browser.close();
}
