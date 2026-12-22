import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import {
  emptyPlan,
  planSchema,
  PLAN_STORAGE_KEY,
} from "../../src/lib/planning/model.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(process.argv[2]);
const out = process.env.TIMETABLE_SCREENSHOTS;
if (out) await mkdir(out, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const term = "Autumn2026",
  code = "MATH 1151",
  draftId = "test-draft",
  title = "Separate schedule for the engineering degree";
function row(subject, number, registered = false) {
  return {
    id: "id-" + subject.toLowerCase(),
    subject,
    number,
    kind: "course",
    title: subject,
    credits: null,
    status: "planned",
    ...(registered ? { userStatus: "registered" } : {}),
    page: null,
  };
}
function makePlan(courses) {
  const plan = emptyPlan();
  plan.semesters = [{ term, campus: "COL", reportedCredits: null, courses }];
  plan.schedule.sectionChoices = { [term]: { [code]: ["10101"] } };
  return planSchema.parse(plan);
}
const mainPlan = makePlan([
  row("MATH", "1151", true),
  { ...row("PSYCH", "1100"), section: "0010" },
]);
const scenario = makePlan([
  { ...row("MATH", "1151"), section: "0010" },
  { ...row("CSE", "2111", true), section: "0010" },
]);
const workspace = createScenario(mainPlan, title, draftId, scenario);

function course(subject, catalogNumber) {
  const credits = subject === "MATH" ? 5 : 3;
  return {
    subject,
    catalogNumber,
    title: subject + " class",
    campusCode: "COL",
    termCode: "1268",
    academicCareer: "Undergraduate",
    creditsMin: subject === "CSE" ? 1 : credits,
    creditsMax: credits,
    sections: (subject === "MATH" ? ["10101", "20202"] : ["30303"]).map(
      (classNumber, i) => ({
        classNumber,
        section: i ? "0020" : "0010",
        component: "Lecture",
        instructionMode: "In Person",
        session: "Regular Academic Term",
        instructors: [],
        meetings: [
          {
            days: [subject === "MATH" ? i : 2],
            startTime: "10:00 am",
            endTime: "10:50 am",
            startDate: "2026-08-31",
            endDate: "2026-09-11",
            location: "Test room",
          },
        ],
      }),
    ),
  };
}
async function run(width, locale) {
  const t = (en, zh) => (locale === "zh" ? zh : en);
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    isMobile: width < 600,
    hasTouch: width < 600,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    await isolate(ctx, origin, "guest", locale, new Set());
    await ctx.addInitScript(
      ({ key, workspace }) => {
        if (!sessionStorage.getItem("seeded")) {
          localStorage.setItem(key, JSON.stringify(workspace));
          sessionStorage.setItem("seeded", "1");
        }
      },
      { key: PLAN_STORAGE_KEY, workspace },
    );
    const lookups = [];
    await ctx.route(origin + "/api/catalog/course*", (r) => {
      const params = new URL(r.request().url()).searchParams;
      lookups.push(params.get("subject"));
      assert.equal(params.get("term"), "1268");
      assert.equal(params.get("campus"), "col");
      assert.ok(!params.has("plan"));
      return r.fulfill({
        json: { course: course(params.get("subject"), params.get("catalog")) },
      });
    });
    await ctx.route(origin + "/api/calendar/academic*", (r) =>
      r.fulfill({ json: { days: [] } }),
    );
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(15000);
    const stored = () =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        PLAN_STORAGE_KEY,
      );
    const main = page.getByRole("main");
    const dialog = page.getByRole("dialog");
    const button = (name, scope = main) =>
      scope.getByRole("button", { name, exact: true });
    const share = button(t("Share & sync", "分享订阅"));
    const source = main.getByRole("combobox", {
      name: t("Plan source", "规划来源"),
    });
    const table = main.locator("[data-term-roster]");
    const math = table.locator('[data-term-course="MATH 1151"]');
    const cse = table.locator('[data-term-course="CSE 2111"]');
    const shot = async (suffix) => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "overflow " + suffix,
      );
      if (out)
        await page.screenshot({
          path: out + "/" + width + "-scope-" + suffix + ".png",
          animations: "disabled",
        });
    };
    await page.goto(origin + "/timetable");
    await share.waitFor();
    assert.equal(await source.innerText(), t("Main plan", "主规划"));
    assert.deepEqual(lookups, ["MATH"]);
    assert.match(await main.locator("[data-term-totals]").innerText(), /5/);
    assert.equal(await math.locator("[data-credit-source=catalog]").count(), 1);
    await button(t("Include planned", "含计划课预排")).click();
    await table.getByText("PSYCH 1100", { exact: true }).waitFor();
    assert.equal(await share.count(), 0);
    await source.click();
    await page.getByRole("option", { name: title }).click();
    await cse.waitFor();
    assert.equal(await math.getAttribute("data-registration"), "planned");
    assert.match(await cse.innerText(), /1–3/);
    assert.match(await main.locator("[data-term-totals]").innerText(), /5/);
    assert.equal(await share.count(), 0);
    assert.equal(await main.locator("[data-untimed]").count(), 0);
    assert.equal(new URL(page.url()).searchParams.get("plan"), draftId);
    assert.equal(new URL(page.url()).searchParams.get("term"), term);
    await shot("preview");
    const planLink = main.getByRole("link", {
      name: t("Semester plan", "学期规划"),
      exact: true,
    });
    const linked = new URL(await planLink.getAttribute("href"), origin);
    assert.equal(linked.searchParams.get("plan"), draftId);
    assert.equal(linked.searchParams.get("term"), term);
    await button(code + " · " + t("Select section", "选择班次")).click();
    await dialog.getByText(/20202/).first().waitFor();
    assert.match(await dialog.innerText(), /Separate schedule/);
    await shot("section");
    await dialog.getByRole("button", { name: /20202/ }).click();
    await button(t("Save to this plan", "保存到此方案"), dialog).click();
    await dialog.waitFor({ state: "hidden" });
    await math.getByText(/20202/).waitFor();
    const saved = await stored();
    assert.deepEqual(
      saved.schedule.sectionChoices,
      mainPlan.schedule.sectionChoices,
    );
    const specific = saved.scenarios[0].plan;
    assert.deepEqual(specific.schedule.sectionChoices[term][code], ["20202"]);
    assert.deepEqual(specific.semesters, scenario.semesters);
    assert.ok(!specific.schedule.calendars);
    await page.reload();
    await math.getByText(/20202/).waitFor();
    await math.scrollIntoViewIfNeeded();
    await shot("totals");
    await button(t("Registered only", "仅已注册")).click();
    await cse.waitFor();
    await page.waitForURL(
      (url) => url.searchParams.get("mode") === "registered",
    );
    await math.waitFor({ state: "hidden" });
    assert.equal(await share.count(), 0);
    await button(t("Busy times", "分享忙闲")).click();
    const url = await dialog.getByRole("link").getAttribute("href");
    assert.match(url, /\/timetable\/share#week=1\./);
    assert.doesNotMatch(url, /test-draft|MATH|CSE|Separate/);
    await page.goto(url.replace("#", "?plan=test-draft#"));
    await main.locator("[data-week-grid]").waitFor();
    assert.equal(await source.count(), 0);
    assert.equal(await share.count(), 0);
    assert.doesNotMatch(await main.innerText(), /MATH|CSE|Separate/);
    const previous = lookups.length;
    await page.goto(origin + "/timetable?plan=deleted");
    await main
      .getByRole("heading", { name: t("Plan unavailable", "方案不可用") })
      .waitFor();
    assert.equal(lookups.length, previous);
    assert.equal(await share.count(), 0);
    await button(t("View main plan", "查看主规划")).click();
    await share.waitFor();
    await math.getByText(/10101/).waitFor();
    await page.goto(
      origin +
        "/timetable?plan=" +
        draftId +
        "&term=" +
        term +
        "&course=MATH+1151&campus=COL",
    );
    await dialog.getByText(/20202/).first().waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.goto(
      origin +
        "/timetable?plan=" +
        draftId +
        "&term=" +
        term +
        "&course=CSE+2111&campus=COL",
    );
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute("data-term-course") === "CSE 2111",
    );
    assert.equal(await dialog.count(), 0);
    assert.equal(await share.count(), 0);
    assert.deepEqual(errors, []);
    console.log("Scoped timetable passed", locale, width);
  } finally {
    await ctx.close();
  }
}
try {
  for (const [width, locale] of [
    [390, "zh"],
    [1280, "en"],
    [320, "en"],
    [1024, "zh"],
  ])
    await run(width, locale);
} finally {
  await browser.close();
}
