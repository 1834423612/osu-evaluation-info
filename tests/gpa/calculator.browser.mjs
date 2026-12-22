import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  planSchema,
} from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { setCourseResults } from "../../src/lib/planning/record-results.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(process.argv[2]);
const out = process.env.GPA_SCREENSHOTS;
if (out) mkdirSync(out, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
let seq = 0;
const id = () => "gpa-" + ++seq;
let plan = emptyPlan();
for (const [subject, number, term, grade] of [
  ["ACCTMIS", "2200", "Autumn2026", "A"],
  ["BUSMGT", "2320", "Spring2027", "B"],
  ["GENED", "1201", "Spring2027"],
]) {
  plan = addPlanningCourse(plan, { subject, number }, term, id);
  if (grade) {
    const c = plan.semesters
      .flatMap((s) => s.courses)
      .find((c) => c.subject === subject);
    c.title =
      subject === "ACCTMIS"
        ? "Introduction to Accounting and Financial Reporting in the Modern Business Enterprise"
        : "Decision Sciences";
    plan = setCourseResults(plan, term, [{ id: c.id, grade, hours: 3 }]);
  }
}
plan = planSchema.parse({
  ...plan,
  semesters: [
    ...plan.semesters,
    {
      term: "Autumn2026",
      creditOrigin: "institutional",
      reportedCredits: null,
      courses: [
        {
          subject: "HISTORY",
          number: "1151",
          title: "American History (AP)",
          credits: 5,
          kind: "course",
          evidenceRole: "observation",
          status: "completed",
          bdpGrade: "A",
          id: id(),
          page: null,
        },
        {
          subject: "CHEM",
          number: "1210",
          title: "IB credit",
          credits: 5,
          kind: "course",
          evidenceRole: "observation",
          status: "planned",
          id: id(),
          page: null,
        },
      ],
    },
    {
      term: null,
      creditOrigin: "transfer",
      reportedCredits: 3,
      courses: [
        {
          subject: "MATH",
          number: "1151",
          credits: 3,
          kind: "course",
          evidenceRole: "observation",
          status: "completed",
          bdpGrade: "KA",
          id: id(),
          page: null,
        },
      ],
    },
  ],
});
plan = createScenario(plan, "An alternate plan with a very long name", id());
const alt = plan.scenarios[0].id;
try {
  for (const [width, locale] of [
    [320, "en"],
    [390, "zh"],
    [1280, "en"],
    [1280, "zh"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
      isMobile: width < 600,
      hasTouch: width < 600,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await isolate(context, origin, "guest", locale, new Set());
    await context.addInitScript(
      ({ key, value }) => localStorage.setItem(key, value),
      { key: PLAN_STORAGE_KEY, value: JSON.stringify(plan) },
    );
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const t = (en, zh) => (locale === "en" ? en : zh);
    const main = page.locator("main");
    const tab = (en, zh) =>
      main.getByRole("tab", { name: t(en, zh), exact: true });
    const field = (en, zh) =>
      main.getByRole("textbox", { name: t(en, zh), exact: true });
    async function capture(name) {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await main.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        name + " overflow " + locale + width,
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + " page overflow " + locale + width,
      );
      if (out)
        await page.screenshot({
          path: out + "/" + locale + "-" + width + "-" + name + ".png",
          animations: "disabled",
          fullPage: true,
        });
    }
    const go = (path) =>
      page.goto(origin + path, {
        waitUntil: "domcontentloaded",
        timeout: 40000,
      });
    await go("/gpa");
    const summary = main.locator("[data-gpa-summary]");
    await summary.getByText("3.500").waitFor();
    assert.deepEqual(await summary.locator("dd").allTextContents(), [
      "3.500",
      "6",
      "14",
    ]);
    assert.deepEqual(
      await main.locator("[data-earned-breakdown] strong").allTextContents(),
      ["6", "3", "5"],
    );
    const awards = main.locator("[data-credit-awards]");
    await awards.getByText("HISTORY 1151", { exact: true }).waitFor();
    await awards.getByText("MATH 1151", { exact: true }).waitFor();
    assert.equal(await awards.getByText("A", { exact: true }).count(), 0);
    assert.equal(
      await main
        .locator("[data-grade-term]")
        .getByText(/HISTORY 1151|MATH 1151|CHEM 1210/)
        .count(),
      0,
    );
    const scale = main.locator("[data-grade-scale]");
    assert.equal(await scale.locator("tbody tr").count(), 12);
    assert.match(
      await scale.locator("tbody tr").first().innerText(),
      /4\.0.*93/,
    );
    await main.getByText(/92\.50%.*A−/).waitFor();
    await main.getByText(/92\.50%.*93%/).waitFor();
    assert.equal(await main.locator('a[href*="comm.osu.edu/"]').count(), 2);
    assert.equal(await main.locator("[data-grade-term]").count(), 2);
    assert.equal(await main.getAttribute("data-telemetry-private"), "true");
    assert.ok(await main.evaluate((el) => el.classList.contains("rr-block")));
    assert.match(
      await main.locator('[data-grade-term="Autumn2026"] footer').innerText(),
      /4\.000/,
    );
    await capture("record");
    if (width < 600) {
      const quickLink = main.getByRole("button", {
        name: t("Grading scale and rounding", "查看分数线与进位规则"),
      });
      await quickLink.focus();
      await page.keyboard.press("Enter");
      assert.equal(
        await page.evaluate(() => document.activeElement.id),
        "gpa-grade-scale",
      );
      assert.equal(new URL(page.url()).hash, "");
    }
    await tab("Grades", "已有成绩").focus();
    await page.keyboard.press("ArrowRight");
    const courseGrade = main.getByRole("combobox", {
      name: t("Course 1 grade", "课程 1 成绩"),
    });
    await courseGrade.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("option", { name: "A", exact: true }).click();
    const result = main.locator("[data-trial-result]");
    await result.getByText("3.667").waitFor();
    await main
      .getByRole("combobox", { name: t("Add from plan", "从规划添加") })
      .click();
    assert.equal(
      await page
        .getByRole("option", { name: /CHEM 1210|HISTORY 1151|MATH 1151/ })
        .count(),
      0,
    );
    await page.getByRole("option", { name: /GENED 1201/ }).click();
    await field("GENED 1201 hours", "GENED 1201 学分").fill("1");
    await main
      .getByRole("combobox", { name: t("GENED 1201 grade", "GENED 1201 成绩") })
      .click();
    await page.getByRole("option", { name: "B+", exact: true }).click();
    await result.getByText("3.825").waitFor();
    await capture("trial");
    await tab("GPA goal", "目标反推").click();
    const target = field("Target GPA", "目标 GPA"),
      load = field("GPA hours per term", "平均每学期 GPA 学分"),
      prior = field("Starting GPA", "起始 GPA"),
      hours = field("Prior GPA hours", "已有 GPA 学分");
    await target.fill("4");
    await prior.fill("3.9");
    await hours.fill("16");
    const projected = main.locator("[data-goal-result]");
    await projected.getByText(t("Above 4.000", "超过 4.000")).waitFor();
    await capture("limit");
    await target.fill("3.75");
    await load.fill("12");
    await prior.fill("3.5");
    await hours.fill("12");
    await main
      .getByRole("button", { name: t("Increase Semesters", "增加学期数") })
      .click();
    await projected.getByText("3.875").waitFor();
    await projected.getByText("3.833").waitFor();
    await capture("goal");
    await load.fill("0");
    await projected.waitFor({ state: "hidden" });
    await load.fill("12");
    await tab("What if", "学期模拟").click();
    await result.getByText("3.825").waitFor();
    await summary.getByText("3.500").waitFor();
    assert.equal(
      await page.evaluate((key) => localStorage.getItem(key), PLAN_STORAGE_KEY),
      JSON.stringify(plan),
    );
    assert.deepEqual(
      await page.evaluate(() =>
        JSON.parse(localStorage.getItem("course-atlas:gpa:goal:v1:guest")),
      ),
      { target: "3.75", load: "12" },
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await tab("GPA goal", "目标反推").click();
    assert.equal(await target.inputValue(), "3.75");
    assert.equal(await hours.inputValue(), "6");
    await main.getByRole("button", { name: t("Reset", "重置") }).click();
    assert.equal(await load.inputValue(), "15");
    await go("/gpa#plan=" + alt);
    await main
      .getByRole("button", { name: t("Try grades", "模拟成绩") })
      .waitFor();
    assert.deepEqual(await summary.locator("dd").allTextContents(), [
      "—",
      "0",
      "0",
    ]);
    await capture("empty");
    await main.getByRole("combobox", { name: t("Plan", "规划方案") }).click();
    await page
      .getByRole("option", { name: t("My main plan", "我的主规划") })
      .click();
    await summary.getByText("3.500").waitFor();
    await go("/planning");
    const link = main.locator("[data-planning-gpa]");
    await link.filter({ hasText: "3.500" }).waitFor();
    assert.equal(await link.getAttribute("href"), "/gpa");
    await main
      .locator("[data-semester-gpa]")
      .filter({ hasText: "3.000" })
      .waitFor();
    await main
      .locator("[data-semester-gpa]")
      .filter({ hasText: "4.000" })
      .waitFor();
    assert.equal(
      await main
        .locator("#planning-term-Autumn2026")
        .getByText(/HISTORY 1151|CHEM 1210/)
        .count(),
      0,
    );
    await capture("planning");
    await link.click();
    await summary.getByText("3.500").waitFor();
    assert.equal(new URL(page.url()).pathname, "/gpa");
    assert.deepEqual(errors, []);
    console.log("GPA", width, locale, "ok");
    await context.close();
  }
  // Signed-in sessions must not fall back to a guest's GPA or preferences.
  for (const synced of [false, true]) {
    const context = await browser.newContext({ serviceWorkers: "block" });
    await isolate(context, origin, "account", "en", new Set());
    await context.addInitScript(
      ({ key, plan, synced }) => {
        localStorage.setItem(key, JSON.stringify(plan));
        localStorage.setItem(
          "course-atlas:gpa:goal:v1:guest",
          JSON.stringify({ target: "3.99", load: "17" }),
        );
        if (synced) {
          plan.semesters = plan.semesters.filter(
            (s) => s.term === "Spring2027",
          );
          plan.schedule.placements = [];
          localStorage.setItem(
            key + ":account:review-user",
            JSON.stringify({ plan, base: plan, version: 1 }),
          );
        }
      },
      { key: PLAN_STORAGE_KEY, plan, synced },
    );
    const page = await context.newPage();
    await page.goto(origin + "/gpa", { waitUntil: "domcontentloaded" });
    const summary = page.locator("[data-gpa-summary]");
    await summary.getByText(synced ? "3.000" : "—", { exact: true }).waitFor();
    assert.deepEqual(
      await summary.locator("dd").allTextContents(),
      synced ? ["3.000", "3", "3"] : ["—", "0", "0"],
    );
    await page.getByRole("tab", { name: "GPA goal" }).click();
    assert.equal(
      await page.getByRole("textbox", { name: "Target GPA" }).inputValue(),
      "3.5",
    );
    await context.close();
  }
  console.log("GPA account isolation ok");
} finally {
  await browser.close();
}
