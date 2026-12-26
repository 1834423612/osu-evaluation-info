// Run against the local release02 dev catalog. Use anonymous browser storage only.
import assert from "node:assert/strict";
import {
  studyTab,
  readStudyTerms,
  findStudyItem,
  expandSettings,
} from "./study-pages.mjs";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  planSchema,
} from "../../src/lib/planning/model.ts";

const base = localOrigin(
  process.env.PLANNING_TEST_BASE_URL ??
    process.env.BASE_URL ??
    "http://127.0.0.1:3000",
);
const output = process.env.PLANNING_REFERENCE_OUTPUT;
if (output) await mkdir(output, { recursive: true });

function syntheticPlan(withSelection) {
  const plan = emptyPlan();
  plan.catalogTerm = "Autumn 2026";
  plan.schedule.terms = ["Autumn2026", "Spring2027"];
  plan.schedule.campuses = { Autumn2026: "MNS", Spring2027: "MNS" };
  const row = (id, subject, number, credits, status) => ({
    id,
    subject,
    number,
    credits,
    status,
    page: null,
    kind: "course",
    evidenceRole: "observation",
  });
  plan.semesters = [
    {
      term: "Autumn2026",
      campus: "MNS",
      reportedCredits: 1,
      courses: [row("survey", "EXP", "1100.02", 1, "in-progress")],
    },
    // Neither exam nor undated transfer credit can settle the 30-credit check.
    {
      term: null,
      creditOrigin: "exam",
      reportedCredits: 6,
      courses: [row("exam", "TEST", "1001", 6, "completed")],
    },
    {
      term: null,
      creditOrigin: "transfer",
      reportedCredits: 3,
      courses: [row("transfer", "TEST", "1002", 3, "completed")],
    },
  ];
  if (withSelection)
    plan.semesters.push({
      term: "Spring2027",
      campus: "MNS",
      reportedCredits: 3,
      courses: [row("chosen", "CSE", "3241", 3, "planned")],
    });
  return planSchema.parse(plan);
}

async function run(browser, width, locale, withSelection) {
  const t = (en, zh) => (locale === "zh" ? zh : en);
  const context = await browser.newContext({
    viewport: { width, height: width < 500 ? 820 : 960 },
    reducedMotion: "reduce",
    locale: t("en-US", "zh-CN"),
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  const seed = syntheticPlan(withSelection);
  const errors = [],
    reads = [];
  const privateFields =
    /PRIVATEPACE|PRIVATEGOAL|"(sensitive|heavyLimit|interests|pace)":/;
  const read = async () => {
    const raw = await page.evaluate(
      (k) => localStorage.getItem(k),
      PLAN_STORAGE_KEY,
    );
    // Parsing first would hide unexpected fields stripped by the schema.
    assert.doesNotMatch(raw, privateFields);
    const stored = JSON.parse(raw);
    assert.deepEqual(planSchema.parse(stored), stored);
    return stored;
  };
  const capture = async (name, focus) => {
    await focus.evaluate((node) =>
      node.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name + " overflow",
    );
    if (output)
      await page.screenshot({
        path:
          output + "/regional-" + width + "-" + locale + "-" + name + ".png",
        animations: "disabled",
      });
  };
  const button = (name) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  const box = (name) => page.getByRole("combobox", { name, exact: true });
  const checkbox = (name) =>
    page.getByRole("checkbox", { name, exact: typeof name === "string" });
  const summary = (area, hasText) =>
    area.locator("summary").filter({ hasText });
  const assertChoice = async (name, value) =>
    assert.equal((await box(name).innerText()).trim(), value, name);
  const entry = t("First term at Ohio State", "入学学期");
  const start = t("Start planning in", "开始排课");
  const campus = t("Starting campus", "开始排课时的校区");
  const move = t("Move to Columbus", "从何时转到主校");
  const regional = t(
    "Also consider individual regional courses",
    "允许在分校修个别课程",
  );
  const allowFrom = t("Allow regional courses from", "从此学期起允许跨校修课");
  const approved = t("My campus change has been approved", "我已获准转到主校");
  const home = t("Mansfield", "曼斯菲尔德"),
    main = t("Columbus", "哥伦布");
  const spring = t("Spring 2027", "2027 春季"),
    autumn = t("Autumn 2027", "2027 秋季");
  const progress = button(t("Progress", "学业进度"));
  const preview = button(t("Preview schedule", "生成排课预览"));
  const review = page.getByRole("region", {
    name: t("Campus review", "校区可行性检查"),
  });
  const jumps = page.getByRole("group", {
    name: t("Jump to a semester", "跳转到学期"),
  });
  const include = page.locator("[data-study-save-summary]");
  const ack = checkbox(/I reviewed|我已查看限制/);
  const save = button(/Create plan with|新建方案并加入/);
  function assertCatalogSince(index) {
    for (const view of ["catalog", "workload"]) {
      const campuses = reads
        .slice(index)
        .filter((r) => r.view === view)
        .map((r) => r.campus);
      assert.deepEqual(new Set(campuses), new Set(["COL", "MNS"]), view);
    }
  }
  async function generate() {
    const index = reads.length;
    await preview.click();
    await jumps.waitFor({ timeout: 60000 });
    assert.equal(await jumps.getByRole("button").count(), 7);
    assertCatalogSince(index);
    await studyTab(page, "campus");
    await review.waitFor();
  }
  async function assertRoute() {
    await assertChoice(entry, t("Autumn 2026", "2026 秋季"));
    await assertChoice(start, spring);
    await assertChoice(
      t("Target graduation", "预计毕业"),
      t("Spring 2030", "2030 春季"),
    );
    await assertChoice(campus, home);
  }
  try {
    page.setDefaultTimeout(18000);
    await page.clock.setFixedTime(new Date("2026-12-15T16:00:00Z"));
    page.on("pageerror", (e) => errors.push(e.message));
    await context.addInitScript(
      ([key, plan, lang]) => {
        localStorage.setItem("course-atlas:locale:v1", lang);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        if (localStorage.getItem(key) === null)
          localStorage.setItem(key, JSON.stringify(plan));
      },
      [PLAN_STORAGE_KEY, seed, locale],
    );
    await context.route("**/*", (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (
        /PRIVATEPACE|PRIVATEGOAL/.test(url.search) ||
        /PRIVATEPACE|PRIVATEGOAL/.test(req.postData() ?? "")
      )
        errors.push("Preview preferences in request");
      if (
        url.origin !== base ||
        req.method() !== "GET" ||
        path.startsWith("/_vercel")
      )
        return route.abort();
      if (path === "/api/auth/get-session")
        return route.fulfill({ json: null });
      if (path === "/api/account/access")
        return route.fulfill({
          json: {
            admin: false,
            accountId: null,
            development: false,
            expiresAt: null,
          },
        });
      if (path === "/api/planning/reference") {
        reads.push({
          view: url.searchParams.get("view"),
          campus: url.searchParams.get("campus"),
        });
        if (/sensitive|heavyLimit|interests/i.test(url.search))
          errors.push("Preview preferences in reference request");
      } else if (path.startsWith("/api/") && path !== "/api/catalog/course")
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    await page.goto(base + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 80000,
    });
    await progress.click();
    await page
      .getByPlaceholder(/Information Systems, INFOSYS/)
      .fill("INFOSYS-BS");
    await page.locator("#ref-program-918").click();
    await preview.waitFor();
    await assertRoute();
    await assertChoice(
      move,
      t("Stay here through graduation", "一直留在该校区"),
    );
    assert.equal(await summary(page, regional).count(), 0);
    await generate();

    // Staying in Mansfield uses Columbus only to explain missing options.
    const campuses = await readStudyTerms(page, (term) =>
      term.getByRole("heading", { level: 4, name: new RegExp(home) }).count(),
    );
    assert.deepEqual(campuses, Array(7).fill(1));
    await studyTab(page, "campus");
    await review
      .getByRole("heading", {
        name:
          home + " · " + t("Columbus coursework required", "须到哥伦布修课"),
      })
      .waitFor();
    const pending = t("Requirements to check", "待核对的课程要求");
    await summary(review, pending).click();
    const options = review.getByRole("list", { name: pending });
    const colOnly = options
      .getByRole("listitem")
      .filter({ hasText: "CSE 3241" })
      .first();
    await colOnly.waitFor();
    const elsewhere = t(
      "Match only with another campus",
      "仅在加入其他校区后找到",
    );
    assert.ok((await colOnly.innerText()).includes(elsewhere));
    assert.ok((await colOnly.innerText()).includes(main + " · " + spring));
    await capture("stay", colOnly);
    if (withSelection) {
      const issues = t("Course issues", "需核对的选课");
      await summary(review, issues).click();
      const existing = review
        .getByRole("list", { name: issues })
        .getByRole("listitem")
        .filter({ hasText: "CSE 3241" });
      await existing.waitFor();
      const details = await existing.innerText();
      assert.ok(details.includes(spring + " · " + home));
      assert.ok(details.includes(elsewhere));
      assert.ok(details.includes(main + " · " + spring));
      await capture("selected", existing);
    }
    await studyTab(page, "save");
    await include.waitFor();
    await ack.check();
    assert.ok(await save.isEnabled());
    await expandSettings(page);
    await box(move).click();
    await page.locator('[data-choice-value="1278"]').click();
    await jumps.waitFor({ state: "detached" });
    for (const old of [review, ack, save]) assert.equal(await old.count(), 0);
    assert.deepEqual(await read(), seed);

    // Columbus becomes home in AU27. Mansfield is allowed again only by opt-in.
    await assertChoice(move, autumn);
    assert.equal(await checkbox(approved).isChecked(), false);
    await summary(page, regional).click();
    const extra = checkbox(home);
    assert.equal(await extra.isChecked(), false);
    await extra.check();
    await assertChoice(allowFrom, autumn);
    const workload = summary(page, /Workload and interests|偏科、学习负担/);
    await workload.click();
    const challenge = page.getByPlaceholder("MATH 1151, STAT");
    await challenge.fill("MATH, STAT, ACCTMIS, BUSOBA, CSE, PRIVATEPACE");
    const interests = page.getByPlaceholder("COMM, PSYCH");
    await interests.fill("PRIVATEGOAL");
    const limits = page.getByRole("radiogroup", {
      name: /Challenging course limit|每学期吃力课程上限/,
    });
    await limits.getByRole("radio", { name: "1", exact: true }).click();
    await generate();
    const courseEvidence = page.locator("[data-course-evidence]").first();
    await findStudyItem(page, courseEvidence);
    assert.ok((await courseEvidence.count()) > 0);
    await courseEvidence.press("Enter");
    const evidencePanel = page.getByRole("dialog", {
      name: /Course conditions|课程条件/,
    });
    await evidencePanel.getByText(/Catalog basis|目录依据/).waitFor();
    const rules = (await evidencePanel.innerText())
      .split("\n")
      .filter((line) => line.startsWith("Prereq:"));
    assert.equal(new Set(rules).size, rules.length);
    await capture("course-evidence", evidencePanel);
    await page.keyboard.press("Escape");
    await evidencePanel.waitFor({ state: "hidden" });
    assert.ok(
      await courseEvidence.evaluate((el) => document.activeElement === el),
    );
    await studyTab(page, "save");
    assert.equal(await ack.isChecked(), false);
    assert.ok(await include.isVisible());
    await studyTab(page, "campus");
    await review
      .getByRole("heading", {
        name: main + " · " + t("Degree listed", "列有该学位"),
      })
      .waitFor();
    const routeText = await review.innerText();
    assert.ok(routeText.includes(spring + " · " + home));
    assert.ok(
      routeText.includes(
        autumn +
          " – " +
          t("Spring 2030", "2030 春季") +
          " · " +
          main +
          " + " +
          home,
      ),
    );
    assert.match(routeText, /GPA.*2\.0/);
    assert.match(routeText, /AP.*College Credit Plus/);
    assert.match(routeText, /exam credits excluded 6|已排除考试学分 6/);
    assert.match(routeText, /transfer credits to verify 3|转入学分待核 3/);
    await studyTab(page, "checks");
    const notice = page.locator("[data-transfer-note]");
    const transfer = await notice.innerText();
    const amount = Number(transfer.match(/([\d.]+) \/ 30/)?.[1]);
    assert.ok(amount > 0 && amount < 30, transfer);
    assert.match(transfer, /stay in draft|暂存为草稿/);
    assert.ok(routeText.includes("= " + amount + " / 30"));
    const check = button(t("Check eligibility", "查看转校条件"));
    const campusTarget = await check.getAttribute("aria-controls");
    await check.press("Enter");
    await page.waitForFunction(
      (id) => document.activeElement?.id === id,
      campusTarget,
    );
    assert.equal(
      await page.evaluate(() => document.activeElement.id),
      campusTarget,
    );
    await capture(
      "move",
      review.getByText(/exam credits excluded|已排除考试学分/),
    );

    // Comparing locally must neither refetch catalogs nor authorize saving a different preview.
    await studyTab(page, "save");
    await include.waitFor();
    await ack.check();
    await studyTab(page, "checks");
    const before = reads.length;
    await button(t("Compare without the cap", "不设门数上限会怎样？")).click();
    const comparison = page.locator("[data-study-comparison]");
    const table = comparison.getByRole("table");
    await table.waitFor({ timeout: 60000 });
    const metric = async (name) =>
      (
        await table
          .getByRole("row", { name })
          .getByRole("cell")
          .allTextContents()
      ).map(Number);
    const [capped, uncapped] = await metric(/Most in a term|单学期最多/);
    assert.equal(capped, 1);
    assert.ok(uncapped > capped);
    const [, suggested] = await metric(/New suggestions|新建议课程/);
    await comparison.locator("summary").click();
    await comparison.locator("details").getByRole("listitem").first().waitFor();
    await capture("comparison", table);
    assert.deepEqual(await read(), seed);
    await button(
      t("Use preview without the cap", "取消门数上限，切换预览"),
    ).click();
    await button(t("Compare a typical pace", "对比常规安排")).waitFor();
    await expandSettings(page);
    await studyTab(page, "save");
    assert.equal(
      await limits
        .getByRole("radio", { name: t("No cap", "不限") })
        .isChecked(),
      true,
    );
    assert.ok(await include.isVisible());
    assert.equal(await ack.isChecked(), false);
    assertCatalogSince(before);
    assert.deepEqual(await read(), seed);

    await include.waitFor();
    assert.ok(await save.isDisabled());
    await ack.check();
    assert.ok(await save.isEnabled());
    assert.equal(Number((await save.innerText()).match(/\d+/)?.[0]), suggested);
    const saveStart = reads.length;
    await save.click();
    await page.waitForFunction(
      (k) => JSON.parse(localStorage.getItem(k))?.scenarios?.length === 1,
      PLAN_STORAGE_KEY,
      { timeout: 40000 },
    );
    assertCatalogSince(saveStart);
    const stored = await read();
    const { scenarios, ...original } = stored;
    assert.deepEqual(original, seed);
    const draft = scenarios[0].plan;
    assert.equal(draft.schemaVersion, seed.schemaVersion);
    const goal = draft.programs.find(
      (p) => p.reference?.programId === 918,
    )?.studyGoal;
    assert.equal(goal.entry, "1268");
    assert.equal(goal.start, "1272");
    assert.equal(goal.graduation, "1302");
    assert.equal(goal.campus, "MNS");
    assert.equal(goal.move, "1278");
    assert.equal(goal.campusApproved, false);
    assert.deepEqual(goal.regional, ["MNS"]);
    assert.equal(goal.regionalFrom, "1278");
    const oldIds = new Set(
      seed.semesters.flatMap((s) => s.courses.map((c) => c.id)),
    );
    const additions = draft.semesters
      .flatMap((s) => s.courses)
      .filter((c) => !oldIds.has(c.id));
    assert.equal(additions.length, suggested);
    assert.ok(additions.every((c) => c.status === "planned"));
    const tentative = additions.filter((c) => c.studySuggestion);
    assert.ok(tentative.length > 0);
    assert.ok(
      tentative.every(
        (c) =>
          c.credits === null &&
          !draft.allocations.some((a) => a.courseId === c.id),
      ),
    );
    assert.equal(draft.schedule.campuses.Spring2027, "MNS");
    assert.equal(draft.schedule.campuses.Autumn2027, "COL");
    for (const period of draft.semesters) {
      if (
        !period.term ||
        period.term === "Autumn2026" ||
        period.term === "Spring2027"
      )
        continue;
      assert.equal(draft.schedule.campuses[period.term], "COL");
      assert.ok(
        period.courses.every((c) => c.studySuggestion && c.credits === null),
      );
    }

    await progress.click();
    const saved = page.locator("[data-saved-degree]");
    const recheck = reads.length;
    await saved
      .getByRole("button", {
        name: t("Check degree requirements", "核对毕业要求"),
      })
      .click();
    await saved.locator("[data-degree-checklist]").waitFor({ timeout: 60000 });
    assertCatalogSince(recheck);
    assert.ok(
      (await saved.innerText()).includes(
        spring + " · " + home + " · " + autumn + " · " + main,
      ),
    );
    await capture(
      "rechecked",
      saved.getByRole("button", { name: t("Check again", "重新核对") }),
    );
    await button(t("Plan remaining courses", "排剩下的课")).click();
    await preview.or(page.locator("[data-settings-expand]")).waitFor();
    await expandSettings(page);
    await preview.waitFor();
    await assertRoute();
    await assertChoice(move, autumn);
    await summary(page, regional).click();
    assert.ok(await extra.isChecked());
    await assertChoice(allowFrom, autumn);
    await workload.click();
    assert.equal(await challenge.inputValue(), "");
    assert.equal(await interests.inputValue(), "");
    assert.deepEqual(await read(), stored);
    assert.deepEqual(errors, []);
    console.log(
      "OK",
      locale,
      width,
      withSelection ? "selected course" : "open spring",
      amount + "/30 before move",
      suggested,
      "suggestions",
      tentative.length,
      "tentative",
    );
  } catch (error) {
    if (output)
      await page
        .screenshot({
          path: output + "/regional-" + width + "-" + locale + "-failure.png",
        })
        .catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale, withSelection] of [
    [1440, "en", false],
    [390, "zh", true],
    [320, "en", true],
    [1360, "zh", false],
  ])
    await run(browser, width, locale, withSelection);
} finally {
  await browser.close();
}
