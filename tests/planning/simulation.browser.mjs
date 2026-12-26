import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import {
  emptyPlan,
  planSchema,
  PLAN_STORAGE_KEY,
} from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { easternMinutes } from "../../src/lib/calendar/week.ts";
import { normalizeSectionAvailability } from "../../src/lib/catalog/section-availability.ts";
import { officialEndpointPlan } from "../../src/lib/catalog/official-endpoints.ts";
import { course, section } from "../user-data/fixtures.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.PLANNING_TEST_BASE_URL ?? "http://localhost:3000",
);
const out = resolve(
  process.env.PLANNING_SCREENSHOT_DIR ?? ".cache/simulation-browser",
);
await mkdir(out, { recursive: true });
function labelToChevron(element) {
  const label = element.querySelector('[data-slot="select-value"]');
  const text = document.createRange();
  text.selectNodeContents(label);
  const arrow = element.querySelector(":scope > svg:last-child");
  return (
    arrow.getBoundingClientRect().left - text.getBoundingClientRect().right
  );
}
const term = "Spring2027";
let sequence = 0;
let plan = emptyPlan();
for (const number of ["1111", "2222", "3333", "4444", "5555", "6666", "7777"])
  plan = addPlanningCourse(
    plan,
    { subject: "CSE", number },
    term,
    () => `simulation-${++sequence}`,
  );
// An imported section must not silently pin the simulation's automatic choice.
plan.semesters[0].courses[1].section = "LATE";
plan = planSchema.parse(plan);
const timed = (id, start, end, days = [0, 2]) => ({
  ...section,
  classNumber: id,
  section: id.toUpperCase(),
  courseOfferingNumber: "1",
  termCode: "1272",
  meetings: [
    {
      ...section.meetings[0],
      days,
      startTime: start,
      endTime: end,
      startDate: "2027-01-11",
      endDate: "2027-04-26",
    },
  ],
});
const thursday = timed("thursday", "08:00", "09:00", [3]);
// Three identical evening rows from the same class, as in OSU class 3862.
for (let i = 0; i < 3; i++)
  thursday.meetings.push({
    ...thursday.meetings[0],
    days: [2],
    startTime: "7:15 pm",
    endTime: "9:00 pm",
    location: null,
  });
const catalog = [
  ["5555", [thursday]],
  ["6666", [timed("friday", "08:00", "09:00", [4])]],
  ["7777", [timed("midday", "12:00", "12:35", [3])]],
  ["1111", [timed("fixed", "09:00", "10:00")]],
  ["2222", [timed("near", "10:10", "11:00"), timed("late", "12:00", "13:00")]],
  [
    "3333",
    [
      {
        ...section,
        classNumber: "online",
        section: "online",
        courseOfferingNumber: "1",
        termCode: "1272",
        instructionMode: "Asynchronous online",
        meetings: [],
      },
    ],
  ],
  [
    "4444",
    [
      {
        ...timed("session2", "17:00", "18:00"),
        session: "Session 2",
        meetings: [
          {
            ...section.meetings[0],
            days: [4],
            startTime: "17:00",
            endTime: "18:00",
            startDate: "2027-03-01",
            endDate: "2027-04-26",
          },
        ],
      },
      // Keep the added component on a separate day so Near/Late ranking stays unchanged.
      { ...timed("lab", "14:00", "15:00", [1]), component: "Laboratory" },
    ],
  ],
].map(([number, sections]) => ({
  ...course,
  id: `1272-CSE-${number}-COL`,
  subject: "CSE",
  subjectName: "Computer Science and Engineering",
  catalogNumber: number,
  courseId: number,
  title: `Course ${number} with a long, readable title`,
  termCode: "1272",
  term: "Spring 2027",
  sections,
}));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, height, locale] of [
    [1440, 900, "en"],
    [768, 1024, "en"],
    [390, 844, "zh"],
    [320, 740, "en"],
  ]) {
    console.log(`simulation ${width}px ${locale}: loading isolated workspace`);
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
      hasTouch: width <= 600,
    });
    const errors = [];
    const consoleErrors = [];
    const workerUrls = [],
      failedAssets = [];
    let availabilityRound = 0;
    const availabilityReads = [];
    let unavailableMetadata = width === 1440;
    const courseReads = [];
    await context.addInitScript(
      ({ plan, key, locale }) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        if (!localStorage.getItem("simulation-qa-seeded")) {
          localStorage.setItem(key, JSON.stringify(plan));
          localStorage.setItem("simulation-qa-seeded", "1");
        }
      },
      { plan, key: PLAN_STORAGE_KEY, locale },
    );
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      // The local sandbox serves normalized availability directly. The browser
      // transport discovers the official endpoint using the same path without a query.
      const sandboxRead =
        url.origin === base.origin &&
        url.pathname === "/api/catalog/availability" &&
        url.searchParams.has("classSection");
      if (
        sandboxRead ||
        url.href.startsWith("https://content.osu.edu/v2/classes/availability?")
      ) {
        await new Promise((resolve) => setTimeout(resolve, 90));
        const selected = url.searchParams.get("classSection");
        availabilityReads.push({ round: availabilityRound, section: selected });
        if (availabilityRound === 1 && selected === "LATE")
          return route.fulfill({
            status: 503,
            json: { error: "Live read failed" },
          });
        const full = availabilityRound === 1 && selected === "FIXED";
        const waitlist =
          (availabilityRound === 1 && selected === "online") ||
          (availabilityRound === 3 && ["NEAR", "LATE"].includes(selected)) ||
          (availabilityRound === 4 && selected === "NEAR");
        const payload = {
          status: "success",
          data: {
            availability: {
              isOpen: !full && !waitlist,
              enrollmentStatus: waitlist
                ? "Wait List"
                : full
                  ? "Closed"
                  : "Open",
              enrollmentCapacity: 30,
              enrollmentTotal: full || waitlist ? 30 : 22,
              availableSeats: full || waitlist ? 0 : 8,
              waitlistCapacity: 10,
              waitlistTotal: !waitlist
                ? 0
                : selected === "LATE"
                  ? 1
                  : selected === "NEAR"
                    ? 7
                    : 3,
            },
          },
        };
        return route.fulfill({
          json: sandboxRead
            ? { availability: normalizeSectionAvailability(payload) }
            : payload,
        });
      }
      if (url.origin !== base.origin || url.pathname.startsWith("/_vercel"))
        return route.abort();
      if (url.pathname === "/api/catalog/course") {
        const number = url.searchParams.get("catalog");
        if (number) courseReads.push(number);
        if (unavailableMetadata && number === "4444")
          return route.fulfill({
            status: 503,
            json: { error: "Course metadata temporarily unavailable" },
          });
        return route.fulfill({
          json: { course: catalog.find((c) => c.catalogNumber === number) },
        });
      }
      if (url.pathname === "/api/catalog/availability")
        return route.fulfill({ json: officialEndpointPlan("availability") });
      if (url.pathname === "/api/calendar/academic")
        return route.fulfill({ json: { days: [] } });
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({
          status: 503,
          json: { error: "Isolated simulation fixture" },
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("worker", (worker) => workerUrls.push(worker.url()));
    page.on("requestfailed", (request) => {
      if (request.url().includes("/_next/"))
        failedAssets.push({
          url: request.url(),
          failure: request.failure()?.errorText,
        });
    });
    const t = (en, zh) => (locale === "zh" ? zh : en);
    await page.goto(new URL("/planning", base).href, {
      waitUntil: "domcontentloaded",
      timeout: 90_000,
    });
    console.log(`simulation ${width}px: loaded planning page`);
    await page
      .locator('[data-analytics-area="planning_board"]')
      .getByRole("button", { name: "CSE 2222", exact: true })
      .first()
      .waitFor();
    const semester = page.getByRole("region", {
      name: t("Spring 2027", "2027 春季"),
      exact: true,
    });
    const campus = semester.getByRole("combobox", {
      name: new RegExp(t("campus", "校区"), "i"),
    });
    const campusWidth = await campus.evaluate((element) => ({
      trigger: element.getBoundingClientRect().width,
      row: element.parentElement.getBoundingClientRect().width,
    }));
    assert.ok(
      Math.abs(campusWidth.row - campusWidth.trigger) <= 1,
      `whole campus field accepts interaction: ${JSON.stringify(campusWidth)}`,
    );
    const campusGap = await campus.evaluate(labelToChevron);
    assert.ok(
      campusGap >= 0 && campusGap <= 9,
      `campus text and disclosure are adjacent: ${campusGap}px`,
    );
    await semester
      .getByRole("button", {
        name: t("Simulate schedule", "模拟排课"),
        exact: true,
      })
      .click({ timeout: 20_000 })
      .catch(async (error) => {
        await page.screenshot({
          path: resolve(out, `planning-failure-${width}.png`),
        });
        console.error(
          (await page.locator("body").innerText()).slice(-6000),
          errors,
        );
        throw error;
      });
    const dialog = page.getByRole("dialog").filter({
      has: page.getByRole("heading", {
        name: t("Schedule simulation", "模拟排课"),
        exact: true,
      }),
    });
    const run = dialog.getByRole("button", {
      name: t("Fetch sections & simulate", "获取班次并模拟排课"),
      exact: true,
    });
    await run.waitFor({ timeout: 20_000 }).catch(async (error) => {
      await page.screenshot({ path: resolve(out, `failure-${width}.png`) });
      console.error(
        (await page.locator("body").innerText()).slice(-5000),
        errors,
      );
      throw error;
    });
    assert.ok(
      await dialog.evaluate(
        (node) =>
          node.classList.contains("rr-block") &&
          node.hasAttribute("data-telemetry-private"),
      ),
      "portaled schedule content remains masked from replay",
    );
    const preview = dialog.getByRole("region", {
      name: t("Weekly timetable", "每周时间表"),
      exact: true,
    });
    const settings = dialog.getByRole("region", {
      name: t("Simulation settings", "模拟排课设置"),
    });
    assert.ok(
      (await preview.isVisible()) && (await settings.isVisible()),
      "preferences and the initial timetable summary share the same view",
    );
    for (const field of await settings.getByRole("combobox").all()) {
      if (!(await field.isVisible())) continue;
      const gap = await field.evaluate(labelToChevron);
      assert.ok(gap >= 0 && gap <= 9, `simulation choice arrow gap: ${gap}px`);
    }
    await preview.getByText("CSE 2222", { exact: true }).waitFor();
    const gap = await preview.evaluate(
      (element) =>
        element.querySelector("p").getBoundingClientRect().top -
        element.querySelector("h3").getBoundingClientRect().bottom,
    );
    assert.ok(
      gap >= 0 && gap <= 8,
      `empty timetable explanation follows its heading: ${gap}px`,
    );
    const centerDelta = await dialog
      .locator("[data-campus-label]")
      .evaluate((element) => {
        const middle = (node) => {
          const { top, height } = node.getBoundingClientRect();
          return top + height / 2;
        };
        return Math.abs(
          middle(element) - middle(element.previousElementSibling),
        );
      });
    assert.ok(
      centerDelta <= 1,
      `semester and campus are aligned: ${centerDelta}px`,
    );
    const close = dialog
      .getByRole("button", {
        name: t("Close", "关闭"),
        exact: true,
      })
      .last();
    if (width > 600)
      assert.equal(
        await close.evaluate((element) => document.activeElement === element),
        true,
        "main simulation initially focuses its Close button",
      );
    const weekday = settings.getByRole("radiogroup", {
      name: t("Day to avoid", "避开星期"),
    });
    assert.equal(
      await settings
        .locator(
          'select:visible, input[type="time"]:visible, input[type="checkbox"]:visible',
        )
        .count(),
      0,
      "preferences use the site controls",
    );
    for (const name of [
      t("Start time", "开始时间"),
      t("End time", "结束时间"),
    ]) {
      const trigger = settings.getByRole("combobox", { name, exact: true });
      assert.equal(await trigger.evaluate((node) => node.tagName), "BUTTON");
    }
    const monday = weekday.getByRole("radio", { name: t("Mon", "周一") });
    const applied = settings.getByRole("group", {
      name: t("Blocked times", "已避开时段"),
    });
    const editing = settings.getByRole("status", {
      name: t("Time being edited", "当前编辑时段"),
    });
    assert.match(
      await applied.innerText(),
      /No times blocked|尚未避开任何时段/,
    );
    assert.match(
      await editing.innerText(),
      /Mon.*12:00–13:00|周一.*12:00–13:00/,
    );
    // Roving focus moves on the next task. Keep the navigation key held
    // until Radix transfers focus and selects the next day.
    await monday.focus();
    for (const [key, name] of [
      ["ArrowRight", t("Tue", "周二")],
      ["ArrowLeft", t("Mon", "周一")],
    ]) {
      await page.keyboard.down(key);
      try {
        await weekday
          .getByRole("radio", { name, checked: true })
          .waitFor({ timeout: 3000 });
        assert.ok((await editing.innerText()).includes(name));
        assert.equal(await applied.getByRole("button").count(), 0);
      } finally {
        await page.keyboard.up(key);
      }
    }
    await page.screenshot({
      path: resolve(out, `preferences-${width}-${locale}.png`),
    });
    const block = settings.getByRole("button", {
      name: t("Block time", "避开时段"),
      exact: true,
    });
    await block.click();
    assert.match(
      await applied.innerText(),
      /Mon.*12:00–13:00|周一.*12:00–13:00/,
    );
    await weekday.getByRole("radio", { name: t("Tue", "周二") }).click();
    assert.match(
      await editing.innerText(),
      /Tue.*12:00–13:00|周二.*12:00–13:00/,
    );
    assert.match(
      await applied.innerText(),
      /Mon.*12:00–13:00|周一.*12:00–13:00/,
    );
    await page.screenshot({
      path: resolve(out, `blocked-${width}-${locale}.png`),
    });
    await monday.click();
    await settings
      .getByText(t("This time is already blocked.", "这个时段已在避开范围内。"))
      .waitFor();
    assert.ok(await block.isDisabled());
    await settings
      .getByRole("button", {
        name: t("Remove Mon 12:00–13:00", "移除 周一 12:00–13:00"),
      })
      .click();
    assert.ok(await block.isEnabled());
    const runBackground = await run.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );
    await run.hover();
    await run.evaluate(async (element) => {
      await new Promise(requestAnimationFrame);
      await Promise.all(
        element
          .getAnimations()
          .filter((animation) =>
            Number.isFinite(animation.effect?.getComputedTiming().endTime),
          )
          .map((animation) => animation.finished.catch(() => {})),
      );
    });
    const hovered = await run.evaluate((element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const channel = (value) => {
        const x = value / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      const luminance = (color) => {
        const values = color
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number)
          .map((value) =>
            color.startsWith("color(srgb") ? value * 255 : value,
          )
          .map(channel);
        return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722;
      };
      const light = luminance(style.color),
        dark = luminance(style.backgroundColor);
      return {
        background: style.backgroundColor,
        contrast:
          (Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05),
        visible:
          box.width > 0 &&
          box.height > 0 &&
          style.visibility === "visible" &&
          Number(style.opacity) > 0,
        hit: element.contains(
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          ),
        ),
      };
    });
    assert.ok(
      hovered.visible && hovered.hit && hovered.contrast >= 4.5,
      `simulate action remains visible and readable on hover: ${JSON.stringify({ runBackground, ...hovered })}`,
    );
    assert.equal(await dialog.isVisible(), true);
    await page.evaluate(() => {
      window.__simulationProgress = [];
      const record = () => {
        for (const bar of document.querySelectorAll('[role="progressbar"]')) {
          window.__simulationProgress.push({
            completed: Number(bar.getAttribute("aria-valuenow")),
            total: Number(bar.getAttribute("aria-valuemax")),
          });
        }
      };
      window.__simulationProgressObserver = new MutationObserver(record);
      window.__simulationProgressObserver.observe(document.body, {
        attributes: true,
        subtree: true,
        childList: true,
      });
    });
    await run.click();
    const options = dialog.getByRole("navigation", {
      name: t("Timetable alternatives", "可选时间表"),
    });
    await options
      .getByText(t("Schedule 1 / 2", "方案 1 / 2"), { exact: true })
      .waitFor()
      .catch(async (error) => {
        await page.screenshot({
          path: resolve(out, `simulation-result-failure-${width}.png`),
        });
        console.error(
          JSON.stringify(
            {
              dialog: await dialog.innerText(),
              errors,
              consoleErrors,
              workerUrls,
              failedAssets,
            },
            null,
            2,
          ),
        );
        throw error;
      });
    const progress = await page.evaluate(() => {
      window.__simulationProgressObserver.disconnect();
      return window.__simulationProgress;
    });
    assert.ok(
      progress.some((p) => p.completed > 0 && p.completed < p.total),
      "live progress changes before all sections complete",
    );
    if (unavailableMetadata) {
      assert.match(
        await dialog.innerText(),
        /This semester's sections are unavailable for.*CSE 4444/,
      );
      assert.equal(await dialog.getByLabel(/CSE 4444.*17:00–18:00/).count(), 0);
      const failedReads = courseReads.filter(
        (number) => number === "4444",
      ).length;
      const successfulReads = courseReads.filter((number) => number !== "4444");
      unavailableMetadata = false;
      availabilityReads.length = 0;
      await run.click();
      await dialog.getByLabel(/CSE 4444.*17:00–18:00/).waitFor();
      assert.ok(
        courseReads.filter((number) => number === "4444").length > failedReads,
        "a second run retries failed course metadata in the same semester scope",
      );
      assert.deepEqual(
        courseReads.filter((number) => number !== "4444"),
        successfulReads,
        "successful course metadata stays cached while failed courses retry",
      );
      await options
        .getByText(t("Schedule 1 / 2", "方案 1 / 2"), { exact: true })
        .waitFor();
    }
    await close.focus();
    await page.keyboard.press("ArrowRight");
    await options
      .getByText(t("Schedule 2 / 2", "方案 2 / 2"), { exact: true })
      .waitFor();
    await close.focus();
    await page.keyboard.press("ArrowLeft");
    await options
      .getByText(t("Schedule 1 / 2", "方案 1 / 2"), { exact: true })
      .waitFor();
    assert.deepEqual(
      availabilityReads
        .filter((read) => read.round === 0)
        .map((read) => read.section)
        .sort(),
      [
        "FIXED",
        "FRIDAY",
        "LAB",
        "LATE",
        "MIDDAY",
        "NEAR",
        "SESSION2",
        "THURSDAY",
        "online",
      ],
      "first simulation refreshes every section including fixed and asynchronous courses",
    );
    const frame = dialog.locator("[data-simulation-timetable]");
    assert.equal(
      await frame
        .getByRole("button", { name: /CSE 5555.*19:15–21:00/ })
        .count(),
      1,
    );
    const agendaButton = frame.getByRole("button", {
      name: t("Agenda", "日程列表"),
      exact: true,
    });
    await agendaButton.click();
    const agenda = frame.getByRole("region", {
      name: t("Class agenda", "课程日程列表"),
    });
    const short = agenda.getByRole("button", { name: /CSE 7777.*12:00–12:35/ });
    assert.match(await short.innerText(), /12:00–12:35/);
    assert.match(
      await short.innerText(),
      /Course 7777 with a long, readable title/,
    );
    await short.click();
    const more = page.getByRole("dialog", {
      name: t("Selected class details", "所选课程详情"),
      exact: true,
    });
    assert.match(await more.innerText(), /12:00–12:35/);
    await page.keyboard.press("Escape");
    await more.waitFor({ state: "hidden" });
    await page.screenshot({
      path: resolve(out, `agenda-${width}-${locale}.png`),
    });
    await agendaButton.click();
    const initialFrame = await frame.evaluate((element) => [
      element.dataset.timeStart,
      element.dataset.timeEnd,
    ]);
    assert.equal(await dialog.getByLabel(/CSE 4444.*17:00–18:00/).count(), 1);
    const weekDetailsTrigger = frame.getByRole("button", {
      name: t("Teaching week details", "教学周与时间详情"),
      exact: true,
    });
    await weekDetailsTrigger.click();
    const weekDetails = page.getByRole("dialog", {
      name: t("Teaching week details", "教学周与时间详情"),
      exact: true,
    });
    assert.ok(
      await weekDetails.evaluate((node) =>
        node.matches(".rr-block[data-telemetry-private]"),
      ),
      "portaled teaching week details retain replay and analytics privacy markers",
    );
    await weekDetails
      .getByRole("radio", {
        name: t("Choose a week", "查看某一周"),
        exact: true,
      })
      .click();
    assert.equal(await dialog.getByLabel(/CSE 4444.*17:00–18:00/).count(), 0);
    await weekDetails
      .getByRole("radio", {
        name: t("All teaching weeks", "全部教学周"),
        exact: true,
      })
      .click();
    assert.equal(await dialog.getByLabel(/CSE 4444.*17:00–18:00/).count(), 1);
    await weekDetailsTrigger.click();
    await weekDetails.waitFor({ state: "hidden" });
    const lateClass = frame.getByRole("button", {
      name: /CSE 4444.*17:00–18:00/,
    });
    const earlyClass = frame.getByRole("button", {
      name: /CSE 5555.*08:00–09:00/,
    });
    const classDetails = page.getByRole("dialog", {
      name: t("Selected class details", "所选课程详情"),
      exact: true,
    });
    const dismissClass = classDetails.getByRole("button", {
      name: t("Close class details", "关闭课程详情"),
    });
    const activate = (trigger) =>
      width <= 600 ? trigger.tap() : trigger.click();
    await activate(lateClass);
    await classDetails.getByText(/CSE 4444/).waitFor();
    await activate(lateClass);
    await classDetails.waitFor({ state: "hidden", timeout: 3000 });
    await lateClass.press("Enter");
    await classDetails.waitFor();
    await lateClass.focus();
    await lateClass.press("Enter");
    await classDetails.waitFor({ state: "hidden", timeout: 3000 });
    await activate(lateClass);
    await classDetails.getByText(/CSE 4444/).waitFor();
    await activate(earlyClass);
    await classDetails.getByText(/CSE 5555/).waitFor();
    assert.equal(await classDetails.count(), 1);
    await dismissClass.press("Escape");
    await classDetails.waitFor({ state: "hidden" });
    await page.waitForFunction(
      (node) => node === document.activeElement,
      await earlyClass.elementHandle(),
    );
    await earlyClass.press("Enter");
    await classDetails.waitFor();
    await dismissClass.click();
    await page.waitForFunction(
      (node) => node === document.activeElement,
      await earlyClass.elementHandle(),
    );
    await activate(lateClass);
    await classDetails.waitFor();
    await options
      .getByText(t("Schedule 1 / 2", "方案 1 / 2"), { exact: true })
      .click();
    await classDetails.waitFor({ state: "hidden" });
    // Radix defers unmount autofocus. Check once the browser has applied its queued focus changes.
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.ok(
      await options.evaluate((node) => node === document.activeElement),
      "outside dismissal preserves focus on the schedule comparison control",
    );
    const next = options.getByRole("button", {
      name: t("Next timetable", "下一种时间表"),
    });
    await next.click();
    await options
      .getByText(t("Schedule 2 / 2", "方案 2 / 2"), { exact: true })
      .waitFor();
    assert.equal(await dialog.getByLabel(/CSE 2222.*12:00–13:00/).count(), 2);
    assert.deepEqual(
      await frame.evaluate((element) => [
        element.dataset.timeStart,
        element.dataset.timeEnd,
      ]),
      initialFrame,
    );
    if (width > 850) {
      await page.keyboard.press("ArrowLeft");
      await options.getByText("Schedule 1 / 2", { exact: true }).waitFor();
      const editable = dialog.getByRole("combobox", {
        name: "CSE 2222 Lecture",
        exact: true,
      });
      await editable.focus();
      await page.keyboard.press("ArrowRight");
      assert.equal(
        await options.getByText("Schedule 1 / 2", { exact: true }).isVisible(),
        true,
      );
      await options.focus();
      await page.keyboard.press("ArrowRight");
      await options.getByText("Schedule 2 / 2", { exact: true }).waitFor();
      assert.equal(
        await options.evaluate((element) => document.activeElement === element),
        true,
      );
    }
    const save = dialog.getByRole("button", {
      name: t("Save this schedule group", "保存这组课表"),
      exact: true,
    });
    if (width <= 600) await save.scrollIntoViewIfNeeded();
    const bounds = await save.boundingBox();
    assert.ok(
      bounds &&
        bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.y + bounds.height <= height,
      `save actions must remain visible at ${width}px`,
    );
    const layout = await dialog.evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
      body:
        element.querySelector('[data-analytics-area="planning_simulation"]')
          .parentElement.scrollHeight -
        element.querySelector('[data-analytics-area="planning_simulation"]')
          .parentElement.clientHeight,
    }));
    assert.ok(
      layout.scroll <= layout.client + 1,
      `dialog overflows at ${width}px`,
    );
    assert.ok(
      width <= 600 || layout.body <= 2,
      `outer dialog unexpectedly scrolls ${layout.body}px at ${width}px`,
    );
    const grid = dialog.getByLabel(t("Week at a glance", "一周课程概览"), {
      exact: true,
    });
    if (width <= 600) {
      const legend = dialog.getByLabel(t("Course colors", "课程颜色"));
      assert.equal(await legend.locator(":scope > span").count(), 7);
      assert.ok(
        await legend.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return [...node.children].every((item) => {
            const rect = item.getBoundingClientRect();
            return (
              rect.width >= 65 &&
              rect.left >= box.left &&
              rect.right <= box.right + 1
            );
          });
        }),
        "all seven course labels fit without horizontal clipping",
      );
      assert.ok(
        (await grid.boundingBox()).height >= 400,
        "mobile grid retains a readable hourly scale",
      );
      const first = grid.locator("[data-simulation-event]").first();
      assert.ok(
        await first
          .locator("strong")
          .evaluate(
            (node) =>
              node.innerText.includes("CSE") &&
              node.scrollHeight <= node.clientHeight + 1,
          ),
        "compact class blocks retain the subject and number",
      );
      await first.click();
      const details = page.getByRole("dialog", {
        name: t("Selected class details", "所选课程详情"),
      });
      assert.ok(
        await details.evaluate((node) =>
          node.matches(".rr-block[data-telemetry-private]"),
        ),
        "portaled class details retain replay and analytics privacy markers",
      );
      await page.waitForFunction(
        (node) => {
          const box = node.getBoundingClientRect();
          return box.height > 0 && box.top >= 0 && box.bottom <= innerHeight;
        },
        await details.elementHandle(),
      );
      await details
        .getByRole("button", { name: t("Close class details", "关闭课程详情") })
        .click();
      await grid.scrollIntoViewIfNeeded();
    }
    const fitted = await grid.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const ticks = [...element.querySelectorAll("[data-axis-tick]")]
        .filter((node) => getComputedStyle(node).display !== "none")
        .map((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return {
            ...range.getBoundingClientRect().toJSON(),
            fontSize: getComputedStyle(node).fontSize,
          };
        });
      return {
        scroll: element.scrollHeight - element.clientHeight,
        axisLabelsFit:
          ticks.length >= (innerWidth <= 600 ? 8 : 2) &&
          ticks.every(
            (tick) =>
              tick.fontSize === "13px" &&
              tick.left >= bounds.left &&
              tick.right <= bounds.right &&
              tick.top >= bounds.top &&
              tick.bottom <= bounds.bottom + 1,
          ),
        axisLabelsSeparated: ticks.every(
          (tick, index) => index === 0 || ticks[index - 1].bottom <= tick.top,
        ),
        lastTimeVisible: (() => {
          const range = document.createRange();
          range.selectNodeContents(element.querySelector('[data-edge="last"]'));
          const label = range.getBoundingClientRect();
          return label.top >= bounds.top && label.bottom <= bounds.bottom + 1;
        })(),
        visible: [...element.querySelectorAll("button")].every((button) => {
          const block = button.getBoundingClientRect();
          return block.top >= bounds.top && block.bottom <= bounds.bottom + 1;
        }),
        parentScroll:
          element.closest("[data-simulation-timetable]").parentElement
            .scrollHeight -
          element.closest("[data-simulation-timetable]").parentElement
            .clientHeight,
      };
    });
    assert.ok(
      fitted.visible &&
        fitted.axisLabelsFit &&
        fitted.axisLabelsSeparated &&
        fitted.lastTimeVisible &&
        fitted.scroll <= 1 &&
        fitted.parentScroll <= 1,
      `whole timetable must fit at ${width}px: ${JSON.stringify(fitted)}`,
    );
    await checkEventLabels(grid);
    if (width === 1440) {
      const detail = await frame
        .locator('button[data-availability="open"]')
        .first()
        .evaluate((button) => ({
          time: getComputedStyle(
            button.querySelector("[data-simulation-event-time]"),
          ).display,
          fits: (() => {
            const range = document.createRange();
            range.selectNodeContents(
              button.querySelector("[data-simulation-event-time]"),
            );
            const text = range.getBoundingClientRect();
            const bounds = button.getBoundingClientRect();
            return (
              text.top >= bounds.top &&
              text.bottom <= bounds.bottom + 1 &&
              text.left >= bounds.left &&
              text.right <= bounds.right + 1
            );
          })(),
          width: button.clientWidth,
          height: button.clientHeight,
        }));
      assert.notEqual(
        detail.time,
        "none",
        `desktop event keeps exact time: ${JSON.stringify(detail)}`,
      );
      assert.ok(
        detail.fits,
        "desktop exact-time text must fit inside its event",
      );
    }
    const colors = await dialog
      .locator('[aria-label="Week at a glance"], [aria-label="一周课程概览"]')
      .locator("button")
      .evaluateAll((elements) => [
        ...new Set(
          elements.map((element) => getComputedStyle(element).backgroundColor),
        ),
      ]);
    assert.ok(
      colors.length >= 2,
      "different courses must have distinct colors",
    );
    await page.screenshot({
      path: resolve(out, `simulation-${width}-${locale}.png`),
    });
    await save.click();
    await page.waitForFunction(
      (key) =>
        !!JSON.parse(localStorage.getItem(key) || "null")?.schedule.calendars
          ?.length,
      PLAN_STORAGE_KEY,
    );
    const stored = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      PLAN_STORAGE_KEY,
    );
    assert.equal(
      stored.schedule.calendars[0].events.filter(
        (event) =>
          event.title === "CSE 5555" && easternMinutes(event.start) === 1155,
      ).length,
      15,
    );
    assert.ok(
      stored.schedule.calendars[0].events.some(
        (event) =>
          event.title.includes("CSE 2222") &&
          easternMinutes(event.start) === 720,
      ),
    );
    await dialog
      .getByText(t("Schedule group saved", "课表组已保存"), { exact: true })
      .waitFor();
    await save.click();
    const replaceDialog = page.getByRole("dialog", {
      name: t("Replace this schedule?", "替换已保存的课表？"),
    });
    await replaceDialog
      .getByRole("button", { name: t("Cancel", "取消"), exact: true })
      .click();
    await replaceDialog.waitFor({ state: "hidden" });
    assert.deepEqual(
      await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).schedule.calendars,
        PLAN_STORAGE_KEY,
      ),
      stored.schedule.calendars,
    );
    if (width <= 850)
      await dialog
        .getByRole("radio", {
          name: t("Sections & preferences", "班次与偏好"),
          exact: true,
        })
        .click();
    const select = dialog.getByRole("combobox", {
      name: "CSE 2222 Lecture",
      exact: true,
    });
    assert.match(await select.innerText(), /Automatic|自动/);
    await select.click();
    await page
      .getByRole("option")
      .filter({ hasText: /^LATE ·/ })
      .click();
    availabilityRound = 1;
    await run.click();
    await options
      .getByText(t("Schedule 1 / 1", "方案 1 / 1"), { exact: true })
      .waitFor();
    assert.equal(await next.isDisabled(), true);
    assert.equal(
      await save.isDisabled(),
      true,
      "a diagnostic containing a closed section and an unverified pin cannot be saved",
    );
    await dialog
      .getByText(t("Preview only", "仅供排查"), { exact: true })
      .waitFor();
    assert.deepEqual(
      availabilityReads
        .filter((read) => read.round === 1)
        .map((read) => read.section)
        .sort(),
      [
        "FIXED",
        "FRIDAY",
        "LAB",
        "LATE",
        "MIDDAY",
        "NEAR",
        "SESSION2",
        "THURSDAY",
        "online",
      ],
      "each run refreshes all sections and every selected component",
    );
    assert.equal(
      (await frame.locator('[data-availability="full"]').count()) >= 1,
      true,
      "full fixed sections are visibly marked on the timetable",
    );
    assert.equal(
      (await frame.locator('[data-availability="waitlist"]').count()) >= 1,
      true,
      "asynchronous waitlisted sections stay visible in the timetable legend",
    );
    assert.equal(
      (await frame.locator('[data-availability="unknown"]').count()) >= 1,
      true,
      "failed reads replace previously open seats with unknown",
    );
    await weekDetailsTrigger.click();
    await weekDetails.waitFor();
    assert.match(
      await weekDetails.innerText(),
      /Waitlist available · 0 seats · 3\/10|可候补 · 余位 0 · 3\/10/,
    );
    await weekDetailsTrigger.click();
    await weekDetails.waitFor({ state: "hidden" });
    if (width <= 850)
      await dialog
        .getByRole("radio", {
          name: t("Sections & preferences", "班次与偏好"),
          exact: true,
        })
        .click();
    await dialog
      .getByRole("button", {
        name: t("Use automatic sections", "全部自动选择"),
        exact: true,
      })
      .click();
    assert.match(await select.innerText(), /Automatic|自动/);
    // A shorter line must win even though the early class has a smaller gap.
    // Switching a candidate must not trigger more availability requests or
    // silently write either schedule into the existing plan.
    availabilityRound = 3;
    await run.click();
    const compare = dialog.getByRole("radiogroup", {
      name: t("Compare schedules", "方案对比"),
      exact: true,
    });
    const queue = dialog
      .locator("details")
      .filter({ hasText: t("OSU waitlist rules", "OSU 候补规则") });
    await queue
      .locator("summary")
      .filter({ hasText: t("1 waiting", "候补 1 人") })
      .waitFor();
    assert.equal(await dialog.getByLabel(/CSE 2222.*12:00–13:00/).count(), 2);
    assert.equal(await compare.getByRole("radio").count(), 2);
    await queue.locator("summary").click();
    const rules = queue.getByRole("link");
    assert.equal(
      await rules.getAttribute("href"),
      "https://registrar.osu.edu/student-hub/course-enrollment-information/waitlist/",
    );
    assert.equal(await rules.getAttribute("target"), "_blank");
    assert.match(await queue.innerText(), /No seat guaranteed|不保证入选/);
    await page.screenshot({
      path: resolve(out, "smart-queue-" + width + "-" + locale + ".png"),
    });
    await queue.locator("summary").click();
    const switches = compare.getByRole("radio");
    await switches.nth(1).click();
    await queue
      .locator("summary")
      .filter({ hasText: t("7 waiting", "候补 7 人") })
      .waitFor();
    assert.equal(await dialog.getByLabel(/CSE 2222.*10:10–11:00/).count(), 2);
    await switches.nth(1).focus();
    await page.keyboard.down("ArrowLeft");
    try {
      await queue
        .locator("summary")
        .filter({ hasText: t("1 waiting", "候补 1 人") })
        .waitFor({ timeout: 3000 });
    } finally {
      await page.keyboard.up("ArrowLeft");
    }
    assert.equal(availabilityReads.filter((r) => r.round === 3).length, 9);
    assert.deepEqual(
      await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)).schedule.calendars,
        PLAN_STORAGE_KEY,
      ),
      stored.schedule.calendars,
    );
    if (width <= 850)
      await dialog
        .getByRole("radio", {
          name: t("Sections & preferences", "班次与偏好"),
          exact: true,
        })
        .click();
    availabilityRound = 4;
    await run.click();
    await options
      .getByText(t("Schedule 1 / 1", "方案 1 / 1"), { exact: true })
      .waitFor();
    assert.equal(
      await queue.count(),
      0,
      "one open schedule removes unnecessary waitlists",
    );
    assert.equal(await dialog.getByLabel(/CSE 2222.*12:00–13:00/).count(), 2);
    if (width <= 850)
      await dialog
        .getByRole("radio", {
          name: t("Sections & preferences", "班次与偏好"),
          exact: true,
        })
        .click();
    availabilityRound = 2;
    await run.click();
    await options
      .getByText(t("Schedule 1 / 2", "方案 1 / 2"), { exact: true })
      .waitFor();
    await dialog
      .getByRole("combobox", {
        name: t("Save destination", "课表保存位置"),
        exact: true,
      })
      .click();
    await page
      .getByRole("option", {
        name: t("Save as a new group", "保存为新的课表组"),
        exact: true,
      })
      .click();
    await save.click();
    await page.waitForFunction(
      (key) =>
        JSON.parse(localStorage.getItem(key)).schedule.calendars?.length === 2,
      PLAN_STORAGE_KEY,
    );
    if (width <= 850)
      await dialog
        .getByRole("radio", {
          name: t("Sections & preferences", "班次与偏好"),
          exact: true,
        })
        .click();
    const savedGroups = dialog
      .getByRole("heading", {
        name: t("Saved schedule groups", "已保存课表组"),
        exact: true,
      })
      .locator("..");
    const retainedOptions = dialog.getByRole("navigation", {
      name: t("Timetable alternatives", "可选时间表"),
      includeHidden: true,
    });
    const mainCandidate = await retainedOptions.textContent();
    await savedGroups.getByRole("button").first().click();
    const savedOptions = page.getByRole("navigation", {
      name: t("Saved schedule alternatives", "已保存课表切换"),
      exact: true,
    });
    await savedOptions
      .getByText(t("Saved schedule 1 / 2", "已保存课表 1 / 2"), { exact: true })
      .waitFor();
    const savedDialog = page.getByRole("dialog").filter({ has: savedOptions });
    // Drawer focus moves after mount. Arrow keys belong to the focused dialog.
    await page.waitForFunction(
      (node) => node.contains(document.activeElement),
      await savedDialog.elementHandle(),
    );
    const savedWeek = savedDialog.locator('[data-fit="true"]');
    const savedScale = await savedWeek.evaluate((element) =>
      element.style.getPropertyValue("--hour-count"),
    );
    await page.keyboard.press("ArrowRight");
    await savedOptions
      .getByText(t("Saved schedule 2 / 2", "已保存课表 2 / 2"), { exact: true })
      .waitFor();
    const savedLayout = await savedWeek.evaluate((element) => ({
      scroll: element.scrollHeight - element.clientHeight,
      bottom: element.getBoundingClientRect().bottom,
    }));
    assert.ok(
      savedLayout.scroll <= 2 && savedLayout.bottom <= height,
      `saved timetable must fit at ${width}px: ${JSON.stringify(savedLayout)}`,
    );
    assert.equal(
      await savedWeek.evaluate((element) =>
        element.style.getPropertyValue("--hour-count"),
      ),
      savedScale,
    );
    await page.screenshot({
      path: resolve(out, `saved-simulation-${width}-${locale}.png`),
    });
    await savedDialog
      .getByRole("button", { name: t("Close", "关闭"), exact: true })
      .last()
      .click();
    assert.equal(
      await retainedOptions.textContent(),
      mainCandidate,
      "saved-preview arrow keys cannot also move the underlying main simulation",
    );
    // The fixed Monday section is full AND conflicts with a blocked day.
    // Its Wednesday meeting still has the seat warning, but no time conflict.
    availabilityRound = 1;
    await settings
      .getByRole("button", { name: /Time preferences|时间偏好/ })
      .click();
    await settings
      .getByRole("button", { name: t("Block day", "避开全天"), exact: true })
      .click();
    await run.click();
    const issue = dialog
      .locator('[data-conflict-kind="blocked"]')
      .filter({ hasText: "CSE 1111" })
      .first();
    await issue.waitFor();
    assert.match(await issue.innerText(), /09:00–10:00/);
    if (width <= 600) {
      // Re-running from a scrolled settings pane should not hide the first conflict.
      await page.waitForFunction(
        (row) => {
          const rect = row.getBoundingClientRect();
          return row.contains(
            document.elementFromPoint(rect.left + 4, rect.top + 4),
          );
        },
        await issue.elementHandle(),
        { timeout: 3000 },
      );
    }
    const fullMeetings = frame.locator(
      '[data-simulation-event][data-availability="full"]',
    );
    assert.equal(await fullMeetings.count(), 2);
    const collision = fullMeetings.locator("[data-event-conflict]").first();
    assert.equal(
      await fullMeetings.locator("[data-event-conflict]").count(),
      1,
    );
    await collision.waitFor();
    const simultaneous = fullMeetings.and(
      frame.locator('[data-conflict="true"]'),
    );
    assert.match(
      await simultaneous.getAttribute("aria-label"),
      /Blocked time|避开时段/i,
    );
    assert.match(await simultaneous.getAttribute("aria-label"), /Full|已满/);
    assert.ok(await save.isDisabled());
    await checkEventLabels(grid);
    await page.screenshot({
      path: resolve(out, `simultaneous-${width}-${locale}.png`),
    });
    await simultaneous.press("Enter");
    await classDetails.waitFor();
    assert.match(await classDetails.innerText(), /Blocked time|避开时段/i);
    assert.match(await classDetails.innerText(), /Full|已满/);
    await dismissClass.press("Escape");
    await issue.getByRole("button", { name: /CSE 1111/ }).click();
    await page.waitForFunction(
      (node) => node === document.activeElement,
      await settings
        .getByRole("combobox", { name: "CSE 1111 Lecture" })
        .elementHandle(),
    );
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      `simulation ${width}px ${locale}: automatic choices, cycling, pin/release, saved candidate and layout passed`,
    );
  }
} finally {
  await browser.close();
}

async function checkEventLabels(grid) {
  const failures = await grid
    .locator("[data-simulation-event]")
    .evaluateAll((buttons) => {
      const errors = [];
      for (const button of buttons) {
        const box = button.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        if (box.width >= 100 && box.height >= 11 && !button.innerText.trim())
          errors.push(["missing label", box.width, box.height]);
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!node.textContent.trim()) continue;
          range.selectNodeContents(node);
          for (const text of range.getClientRects()) {
            if (
              text.width &&
              text.height &&
              (text.left < box.left - 1 ||
                text.right > box.right + 1 ||
                text.top < box.top - 1 ||
                text.bottom > box.bottom + 1)
            )
              errors.push([
                node.textContent,
                box.width,
                box.height,
                text.width,
                text.height,
              ]);
          }
        }
      }
      return errors;
    });
  assert.deepEqual(
    failures,
    [],
    "short and narrow event labels must stay inside their period",
  );
}
