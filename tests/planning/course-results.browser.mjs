import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { emptyPlan, PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { course, section } from "../user-data/fixtures.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.PLANNING_TEST_BASE_URL ?? "http://localhost:3000",
);
const out = resolve(
  process.env.PLANNING_SCREENSHOT_DIR ?? ".cache/result-browser",
);
await mkdir(out, { recursive: true });
let plan = emptyPlan(),
  n = 0;
for (const number of ["1111", "2222", "3333", "4444", "5555", "6666"])
  plan = addPlanningCourse(
    plan,
    { subject: "CSE", number },
    "Spring2027",
    () => "grade-" + ++n,
  );
const courses = plan.semesters[0].courses;
courses[3].userStatus = "withdrawn-w";
courses[4].userStatus = "registered";
courses[5].personalResult = { term: "Spring2027", grade: "B+" };
plan.documents.push({
  ...plan.documents[0],
  source: "expanded-audit",
  auditMode: "official",
  id: "report",
});
plan.semesters.push({
  ...plan.semesters[0],
  documentId: "report",
  courses: [
    {
      ...courses[5],
      documentId: "report",
      personalResult: undefined,
      id: "posted",
      status: "completed",
      credits: 3,
      bdpGrade: "A",
    },
  ],
});
plan.semesters.push({
  documentId: "report",
  term: null,
  reportedCredits: null,
  courses: [
    {
      ...courses[0],
      documentId: "report",
      id: "unplaced",
      status: "in-progress",
      subject: "FDSCTE",
      number: "1140",
      credits: 2,
      session: "2",
    },
  ],
});
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, height, locale] of [
    [1440, 900, "en"],
    [390, 844, "zh"],
    [1180, 810, "zh"],
    [320, 740, "en"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
      hasTouch: width < 500,
    });
    const errors = [];
    const t = (en, zh) => (locale === "en" ? en : zh);
    await context.addInitScript(
      ({ key, plan, locale }) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        if (!localStorage.getItem(key))
          localStorage.setItem(key, JSON.stringify(plan));
      },
      { key: PLAN_STORAGE_KEY, plan, locale },
    );
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== base.origin || url.pathname.startsWith("/_vercel"))
        return route.abort();
      if (url.pathname === "/api/catalog/course") {
        const number = url.searchParams.get("catalog");
        if (number === "1111") await new Promise((r) => setTimeout(r, 950));
        return route.fulfill({
          json: {
            course: {
              ...course,
              id: `1272-${url.searchParams.get("subject")}-${number}-COL`,
              subject: url.searchParams.get("subject"),
              term: "Spring 2027",
              termCode: "1272",
              campusCode: "COL",
              catalogNumber: number,
              title: "Applied computation and interdisciplinary programming",
              creditsMin: 3,
              creditsMax: 3,
              sections: [
                {
                  ...section,
                  termCode: "1272",
                  campusCode: "COL",
                  session: "Regular Academic Term",
                },
              ],
            },
          },
        });
      }
      if (url.pathname.startsWith("/api/")) {
        if (/personalResult|bdpGrade/.test(req.postData() ?? ""))
          errors.push("private upload");
        return route.fulfill({ status: 503, json: { error: "isolated" } });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(new URL("/planning", base).href, {
      timeout: 90000,
      waitUntil: "domcontentloaded",
    });
    const term = page.getByRole("region", {
      name: t("Spring 2027", "2027 春季"),
      exact: true,
    });
    const card = (i) =>
      term.locator('[data-planned-id="' + courses[i].id + '"]');
    const grade = (scope = card(0)) => scope.locator("[data-final-grade]");
    const select = async (field, value) => {
      await field.click();
      await page.getByRole("option", { name: value, exact: true }).click();
    };
    const screenshot = async (state) => {
      await page.screenshot({
        path: resolve(out, "grades-" + state + "-" + width + ".png"),
      });
    };
    await card(0)
      .waitFor({ timeout: 30000 })
      .catch(async (e) => {
        console.error(
          errors.slice(0, 3),
          (await page.locator("body").innerText()).slice(0, 500),
        );
        throw e;
      });
    const unplaced = page.locator('[data-planned-id="unplaced"]');
    const hidden = page.getByRole("combobox", {
      name: t("Restore hidden courses", "恢复已隐藏课程"),
    });
    await unplaced
      .getByRole("button", {
        name: t("Hide from To arrange", "从待安排隐藏") + " FDSCTE 1140",
      })
      .click();
    await hidden.waitFor();
    await page.waitForFunction(
      (key) =>
        JSON.parse(
          localStorage.getItem(key),
        ).schedule.hiddenUnassignedIds?.includes("unplaced"),
      PLAN_STORAGE_KEY,
    );
    await page.reload();
    await hidden.waitFor();
    assert.equal(await unplaced.count(), 0);
    await select(hidden, "FDSCTE 1140");
    await unplaced.waitFor();
    await card(0).locator("[data-finish-course]").press("Enter");
    await select(grade(), "A-");
    await term.locator("[data-term-results]").click();
    const dialog = page.getByRole("dialog");
    const apply = dialog.locator("[data-apply-results]");
    assert.equal(await dialog.getByRole("checkbox").count(), 3);
    await select(grade(dialog).first(), "E");
    await dialog
      .getByRole("button", { name: t("Deselect all", "取消全选"), exact: true })
      .click();
    assert.equal(await apply.isDisabled(), true);
    await dialog
      .getByRole("button", { name: t("Select all", "全选"), exact: true })
      .click();
    assert.equal(await grade(dialog).first().innerText(), "E");
    await screenshot("edit");
    assert.equal(
      await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      true,
    );
    await apply.click();
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(
      (key) =>
        JSON.parse(localStorage.getItem(key)).semesters[0].courses[1]
          .personalResult?.grade === "E",
      PLAN_STORAGE_KEY,
    );
    await page.waitForFunction((key) => {
      const courses = JSON.parse(localStorage.getItem(key)).semesters[0]
        .courses;
      return [0, 2, 4].every((i) => courses[i].personalResult?.hours === 3);
    }, PLAN_STORAGE_KEY);
    await page.reload();
    await grade().waitFor();
    assert.match(await grade().innerText(), /A-/);
    assert.match(await term.locator("header").first().innerText(), /12/);
    assert.equal(await card(1).getAttribute("data-status"), "failed");
    assert.equal(await card(2).getAttribute("data-status"), "completed");
    assert.equal(await card(3).locator("[data-final-grade]").count(), 0);
    assert.equal(await card(4).getAttribute("data-status"), "completed");
    assert.match(await card(5).innerText(), /BDP.*A/);
    assert.match(await card(5).innerText(), /B\+/);
    await term.evaluate((e) => e.scrollIntoView({ block: "start" }));
    await card(0)
      .getByRole("button", { name: "CSE 1111", exact: true })
      .focus();
    assert.equal(
      await term.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      true,
    );
    await card(0)
      .getByText(t("Regular", "常规学期"), { exact: true })
      .waitFor();
    await screenshot("saved");
    assert.ok((await grade().boundingBox()).height <= 32);
    assert.doesNotMatch(
      await card(0).innerText(),
      /Regular Academic Term|(?:^|\n)\s*·/,
    );
    await card(0)
      .getByRole("button", { name: "CSE 1111", exact: true })
      .click();
    const workspace = page.locator(
      ".course-detail-panel, .course-detail-drawer",
    );
    const heading = workspace.locator(".course-detail-header");
    await heading.locator(".dw-identity-facts").waitFor();
    await workspace.locator("[data-class-number]").first().waitFor();
    assert.match(await heading.innerText(), /CSE 1111/);
    assert.equal(
      await heading.locator("[data-analytics-action=course_favorite]").count(),
      1,
    );
    const add = heading.getByRole("button", {
      name: t("Add to selected semester", "加入所选学期"),
    });
    assert.ok((await add.boundingBox()).height <= 36);
    assert.equal(await add.isDisabled(), true);
    assert.equal(await workspace.locator(".dw-main-tab").count(), 3);
    assert.equal(
      await workspace.evaluate((el) =>
        [
          el,
          el.querySelector(".course-details"),
          el.querySelector(".course-detail-header"),
        ].every(
          (n) =>
            n.scrollWidth <= n.clientWidth + 1 &&
            n.getBoundingClientRect().right <= innerWidth + 1,
        ),
      ),
      true,
    );
    await screenshot("details");
    await heading
      .getByRole("button", { name: t("Close", "关闭"), exact: true })
      .click();
    await workspace.waitFor({ state: "hidden" });
    await card(0).locator("[data-clear-result]").click();
    await dialog
      .getByRole("button", {
        name: t("Undo completion", "撤销结课"),
        exact: true,
      })
      .click();
    await card(0).locator("[data-finish-course]").waitFor();
    assert.equal(await card(1).getAttribute("data-status"), "failed");
    assert.deepEqual(errors, []);
    console.log("PASS", width, locale);
    await context.close();
  }
} finally {
  await browser.close();
}
