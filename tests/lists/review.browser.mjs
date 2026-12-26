import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
import { domainSQL } from "../../src/lib/user-data/namespace.ts";
import {
  readList,
  mutateList,
  browseLists,
} from "../../src/lib/lists/store.ts";
import { listHistory } from "../../src/lib/lists/history.ts";
import {
  mutationSchema,
  historySchema,
  browseSchema,
} from "../../src/lib/lists/model.ts";

const origin = localOrigin(process.argv[2]);
const output = process.env.LIST_SCREENSHOTS;
if (output) mkdirSync(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const db = new PGlite();
process.env.USER_DATA_SCHEMA = "list_review";
try {
  await db.exec(
    "CREATE SCHEMA list_review;" +
      ["20261211_lists", "20261213_list_history", "20261213_list_trash"]
        .map((name) =>
          domainSQL(readFileSync("db/migrations/" + name + ".sql", "utf8")),
        )
        .join("\n"),
  );
  const as = (user, input) =>
    db.transaction((tx) =>
      mutateList(tx, user, mutationSchema.parse(input), async () => {}),
    );
  const me = "review-user";
  for (const [width, locale] of [
    [1280, "en"],
    [390, "zh"],
    [320, "en"],
  ]) {
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const context = await browser.newContext({
      viewport: { width, height: 850 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    await isolate(context, origin, "account", locale, new Set());
    await context.route(origin + "/api/pathways*", (r) => r.continue());
    await context.route(origin + "/api/pathways/**", (r) => r.continue());
    const group = randomUUID(),
      item = randomUUID();
    const content = (note) => ({
      title: t("First year electives", "大一选修课指南"),
      description: t(
        "Courses to explore before declaring a major.",
        "确定专业前值得尝试的课程。",
      ),
      major: "CSE",
      term: "",
      year: "1",
      session: "",
      career: "",
      cover: {
        kind: "icon",
        icon: "lucide:book-open",
        background: "#5e385e",
        color: "#fffdf8",
      },
      groups: [
        {
          id: group,
          title: t("Foundations", "基础课程"),
          items: [
            {
              id: item,
              subject: "MATH",
              catalogNumber: "1151",
              title: "Calculus I",
              term: "1268",
              classNumber: "12345",
              campus: "COL",
              score: 4,
              note,
            },
          ],
        },
      ],
    });
    const base = {
      visibility: "public",
      author: "River",
      content: content("Read first"),
    };
    const { id } = await as(me, { ...base, action: "create" });
    const fork = await as("other", { action: "fork", id, version: 1 });
    await as(me, {
      ...base,
      action: "edit",
      id,
      version: 1,
      content: content("Read chapter 1"),
    });
    await as("other", {
      ...base,
      action: "edit",
      id: fork.id,
      version: 1,
      author: "Alex",
      content: content("Practice with a friend"),
    });
    await as("other", {
      action: "propose",
      id: fork.id,
      version: 2,
      message: "Group study notes",
    });
    const errors = [];
    await context.route("**/api/lists*", async (route) => {
      const req = route.request();
      const params = Object.fromEntries(new URL(req.url()).searchParams);
      try {
        const json =
          req.method() === "POST"
            ? await as(me, req.postDataJSON())
            : params.history
              ? await listHistory(db, me, historySchema.parse(params))
              : params.id
                ? await readList(db, me, params.id)
                : await browseLists(db, me, browseSchema.parse(params));
        await route.fulfill({ json });
      } catch (err) {
        if (err.message === "conflict")
          return route.fulfill({ status: 409, json: { error: "conflict" } });
        errors.push(String(err));
        await route.fulfill({ status: 500, json: { error: "unavailable" } });
      }
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("dialog", (d) => d.accept());
    page.setDefaultTimeout(12000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const expectPreference = async (key, value) => {
      assert.equal(new URL(page.url()).searchParams.get(key), value);
      assert.equal(
        await page.evaluate(
          (name) => localStorage.getItem("course-atlas:view:" + name + ":v1"),
          key,
        ),
        value,
      );
    };
    const comparePlan = () => button(t("Compare & save", "对比与另存"));
    // Radix dispatches the return-focus event on the next task after unmount.
    // Keep the exact original trigger, including when more than one Details button exists.
    const expectReturnFocus = async (opener) => {
      await page.waitForFunction(
        (element) => element.isConnected && document.activeElement === element,
        opener,
        { timeout: 2000 },
      );
    };
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "layout " + width + " " + name,
      );
      if (output)
        await page.screenshot({
          path: output + "/" + width + "-" + name + ".png",
          fullPage: false,
        });
    };
    try {
      await page.goto(origin + "/lists?create=1");
      const author = page.getByLabel(t("Display name", "署名"), {
        exact: true,
      });
      assert.equal(await author.inputValue(), "Alex Morgan");
      await page.getByText(t("Single term", "单学期"), { exact: true }).click();
      await page
        .getByRole("combobox", { name: t("Semester", "学期"), exact: true })
        .fill("Autumn 2026");
      await shot("editor");
      await page.goto(origin + "/lists?create=1");
      await page.getByText(t("Single term", "单学期"), { exact: true }).click();
      await page
        .getByRole("radio", {
          name: t("Multi-term", "分学期编排"),
          exact: true,
        })
        .press("Enter");
      assert.equal(
        await page
          .getByLabel(t("List title", "课单标题"), { exact: true })
          .inputValue(),
        t("My semester plan", "我的学期规划"),
      );
      await button(t("Remove version", "删除版本")).locator("svg").waitFor();
      const studio = page.locator("[data-study-editor]");
      const term = studio.getByLabel(t("Editing term", "编排学期"), {
        exact: true,
      });
      await term.click();
      await page.locator('[role="option"][data-choice-value="1268"]').click();
      const field = studio.getByRole("searchbox");
      const find = (value) => field.fill(value);
      const choice = (code) =>
        studio.locator('[data-study-hit="' + code + '"]');
      const add = (code) => button(t("Add ", "添加 ") + code);
      const title = "Calculus with Applications to Business and Life Sciences";
      let offline = true;
      await context.route(origin + "/api/catalog/search?*", async (route) => {
        if (offline)
          return route.fulfill({ status: 503, json: { error: "offline" } });
        const params = new URL(route.request().url()).searchParams;
        const q = params.get("q");
        const next = q === "River Pearson";
        const course = {
          id: "find-" + (next ? "2" : "1"),
          subject: next ? "STAT" : "MATH",
          catalogNumber: next ? "4193" : "1151",
          title: next ? "Individual Studies" : title,
          campusCode: "col",
          termCode: params.get("term") || "1268",
          creditsMin: next ? 1 : 5,
          creditsMax: next ? 4 : 5,
          attributes: next
            ? []
            : ["GEN Foundation: Mathematical and Quantitative Reasoning"],
          sections: [{ instructors: [{ name: "River Pearson", email: null }] }],
        };
        return route.fulfill({
          json: {
            sourceMode: "index",
            courses: ["MATH 1151", "Calculus", "River Pearson"].includes(q)
              ? [course]
              : [],
          },
        });
      });
      await context.route(origin + "/api/evaluations", async (route) => {
        const { courses } = route.request().postDataJSON();
        return route.fulfill({
          json: {
            summaries: Object.fromEntries(
              courses.map((c) => [
                c.id,
                {
                  status: "available",
                  metrics: [
                    {
                      instrument: "SSLE",
                      score: 4.1,
                      responseCount: 30,
                      lastTerm: "1258",
                    },
                    {
                      instrument: "SEI",
                      score: 3.8,
                      responseCount: 120,
                      lastTerm: "1248",
                    },
                  ],
                },
              ]),
            ),
          },
        });
      });
      await context.route(origin + "/api/rmp/summaries", async (route) => {
        const { courses } = route.request().postDataJSON();
        return route.fulfill({
          json: {
            summaries: Object.fromEntries(
              courses.map((c) => [
                c.id,
                {
                  status: "available",
                  identityBasis: "verified",
                  difficulty: 3.7,
                  tags: [],
                },
              ]),
            ),
          },
        });
      });
      await find("Calculus");
      await studio.getByRole("button", { name: t("Retry", "重试") }).waitFor();
      offline = false;
      await studio.getByRole("button", { name: t("Retry", "重试") }).click();
      await choice("MATH 1151").getByText(title, { exact: true }).waitFor();
      await find("math1151");
      await field.press("Enter");
      const calc = choice("MATH 1151");
      await calc.getByText(/RMP .*3\.7/).waitFor();
      assert.match(await calc.innerText(), /GE · F2/);
      assert.match(await calc.innerText(), /SSLE 4\.1/);
      assert.match(await calc.innerText(), /SEI 3\.8/);
      await studio.evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      await shot("study-search");
      await field.press("ArrowDown");
      assert.ok(
        await add("MATH 1151").evaluate((el) => document.activeElement === el),
      );
      await page.keyboard.press("Enter");
      assert.ok(await field.evaluate((el) => document.activeElement === el));
      assert.match(
        await studio.locator("[data-study-hours]").innerText(),
        /^5 /,
      );
      await find("math1151");
      await calc.waitFor();
      assert.equal(await add("MATH 1151").count(), 0);
      await field.press("Escape");
      assert.equal(await field.inputValue(), "");
      await button(t("Next semester", "下一学期")).click();
      await find("River Pearson");
      await choice("STAT 4193").getByText("River Pearson").waitFor();
      const variable = studio.getByLabel(
        t("STAT 4193 credits", "STAT 4193 学分"),
      );
      assert.ok(await add("STAT 4193").isDisabled());
      await variable.fill("6");
      assert.ok(await add("STAT 4193").isDisabled());
      await variable.fill("2");
      await add("STAT 4193").click();
      await studio
        .locator('[data-list-section="1272"]')
        .getByText("STAT 4193", { exact: true })
        .waitFor();
      await studio.evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      await shot("study-blank");
      const layout = studio.getByLabel(t("Reader layout", "读者版式"), {
        exact: true,
      });
      await layout.click();
      await page.locator('[role=option][data-choice-value="sections"]').click();
      await button(t("Preview", "预览")).click();
      await page
        .getByRole("dialog")
        .locator('[data-list-section="1268"]')
        .waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await layout.click();
      await page.locator('[role=option][data-choice-value="plan"]').click();
      const visibleSections = async (root) =>
        root
          .locator("[data-list-section]")
          .evaluateAll((nodes) => nodes.map((el) => el.dataset.listSection));
      assert.deepEqual(await visibleSections(studio), ["1268", "1272"]);
      assert.equal(
        await studio
          .locator("[data-active-semester]")
          .getAttribute("data-list-section"),
        "1272",
      );
      const shift = async (to) => {
        await button(t("Move semester", "整学期改期")).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("combobox").click();
        await page
          .locator('[role=option][data-choice-value="' + to + '"]')
          .click();
        await dialog
          .getByRole("button", { name: /Move 1 courses?|移动 1 门课/ })
          .click();
        await dialog.waitFor({ state: "hidden" });
        assert.deepEqual(await visibleSections(studio), ["1268", to]);
      };
      await shift("1274");
      await shift("1272");
      await button(t("Add semester", "添加学期")).click();
      assert.equal(
        await studio
          .locator("[data-active-semester]")
          .getAttribute("data-list-section"),
        "1278",
      );
      await studio.locator("[data-study-rail] button").first().click();
      await button(t("Edit MATH 1151", "编辑 MATH 1151")).click();
      await studio
        .getByLabel("MATH 1151 " + t("Note", "批注"), { exact: true })
        .fill("Start here");
      await button(t("Preview", "预览")).click();
      const plannedPreview = page.getByRole("dialog");
      await plannedPreview
        .locator("[data-pathway-preview] #overview")
        .waitFor();
      await plannedPreview.getByText("Start here").waitFor();
      assert.ok(!(await plannedPreview.innerText()).includes("PLAN ·"));
      await shot("semester-preview");
      await plannedPreview
        .getByRole("button", { name: t("Sections & notes", "分区与批注") })
        .click();
      assert.deepEqual(await visibleSections(plannedPreview), ["1268", "1272"]);
      await expectPreference("listReader", "sections");
      assert.equal(
        await plannedPreview.getByText("MATH 1151", { exact: true }).count(),
        1,
      );
      assert.equal(
        await plannedPreview
          .getByText(/No groups yet|暂无分区|No courses yet|暂无课程/)
          .count(),
        0,
      );
      await shot("study-preview");
      await page.keyboard.press("Escape");
      await plannedPreview.waitFor({ state: "hidden" });
      await button(t("Save list", "保存课单")).click();
      await page.locator("[data-study-reader]").waitFor();
      await page.reload();
      await page.locator("[data-study-reader]").waitFor();
      const storedStudy = await readList(
        db,
        me,
        new URL(page.url()).pathname.split("/").at(-1),
      );
      assert.equal(storedStudy.content.study.presentation, "plan");
      const savedCourses = storedStudy.content.study.versions[0].courses;
      assert.deepEqual(
        savedCourses.map((c) => [c.code, c.hours, c.period]),
        [
          ["MATH 1151", 5, "1268"],
          ["STAT 4193", 2, "1272"],
        ],
      );
      assert.equal(savedCourses[0].title, title);
      assert.deepEqual(savedCourses[0].areas, ["F2"]);
      assert.doesNotMatch(JSON.stringify(savedCourses), /Pearson|SSLE|3\.7/);
      assert.equal(savedCourses[0].note, "Start here");
      // The preview selection survives saving and reopening, while the
      // author's default presentation remains unchanged in the database.
      await comparePlan().waitFor();
      assert.deepEqual(await visibleSections(page), ["1268", "1272"]);
      await comparePlan().click();
      await expectPreference("listReader", "plan");
      await page.reload();
      await page.locator("[data-study-tools] #overview").waitFor();
      await button(t("Sections & notes", "分区与批注")).click();
      await expectPreference("listReader", "sections");
      assert.deepEqual(await visibleSections(page), ["1268", "1272"]);

      // A pre-existing mixed list stays readable and editable without copying
      // the scheduled rows into the regular groups or dropping annotations.
      const mixed = content("Carry me");
      mixed.study = structuredClone(storedStudy.content.study);
      delete mixed.study.presentation;
      mixed.study.versions[0].courses = [savedCourses[1]];
      const mixedRow = await as(me, {
        ...base,
        action: "create",
        content: mixed,
      });
      await page.goto(origin + "/lists/" + mixedRow.id);
      const published = page.locator("[data-study-reader]");
      await published.waitFor();
      assert.equal((await readList(db, me, mixedRow.id)).itemCount, 2);
      assert.deepEqual(await visibleSections(published), ["1272", "custom"]);
      await button(t("Show notes", "显示批注")).click();
      await expectPreference("listNotes", "visible");
      await published.getByText("Carry me").waitFor();
      const filter = published.getByLabel(t("Search this list", "课单内搜索"), {
        exact: true,
      });
      await filter.fill("4193");
      assert.deepEqual(await visibleSections(published), ["1272"]);
      await filter.fill("");
      await published
        .locator('[data-list-section="1272"]')
        .getByRole("button", { name: t("Details", "详情") })
        .click();
      await page
        .getByRole("dialog")
        .getByText("Individual Studies", { exact: true })
        .waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await published.evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      await shot("study-mixed-reader");
      await button(t("Edit list", "编辑课单")).click();
      await studio.waitFor();
      assert.deepEqual(await visibleSections(studio), ["1272", "custom"]);
      const moveCourse = studio.getByLabel(t("Move from group", "从分区移入"), {
        exact: true,
      });
      await moveCourse.click();
      await page
        .locator('[role="option"][data-choice-value="' + item + '"]')
        .click();
      await choice("MATH 1151").waitFor();
      assert.equal(
        await studio.locator('[data-list-section="custom"] li').count(),
        1,
      );
      await field.press("Escape");
      assert.equal(
        await studio.locator('[data-list-section="custom"] li').count(),
        1,
      );
      await studio
        .locator('[data-list-section="custom"]')
        .getByLabel(t("Move MATH 1151 to group", "移动 MATH 1151 至分区"), {
          exact: true,
        })
        .click();
      await page.locator('[role="option"][data-choice-value="1272"]').click();
      await add("MATH 1151").click();
      const scheduled = studio.locator('[data-list-section="1272"]');
      const carried = scheduled.getByLabel("MATH 1151 " + t("Note", "批注"), {
        exact: true,
      });
      assert.equal(await carried.inputValue(), "Carry me");
      assert.equal(
        await studio.locator('[data-list-section="custom"] li').count(),
        0,
      );
      await scheduled.evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      await shot("study-mixed-editor");
      await button(t("Publish list", "发布课单")).click();
      await published
        .locator('[data-list-section="1272"]')
        .getByText("MATH 1151", { exact: true })
        .waitFor();
      assert.deepEqual(await visibleSections(published), ["1272"]);
      const persisted = await readList(db, me, mixedRow.id);
      assert.equal(persisted.content.groups[0].items.length, 0);
      const moved = persisted.content.study.versions[0].courses[1];
      assert.equal(moved.note, "Carry me");
      assert.equal(moved.score, 4);
      assert.equal(moved.origin.classNumber, "12345");
      const sortCourses = page.getByRole("combobox", {
        name: t("Sort courses", "课程排序"),
        exact: true,
      });
      const courseRows = published.locator('[data-list-section="1272"] li h3');
      assert.deepEqual(await courseRows.allTextContents(), [
        "STAT 4193",
        "MATH 1151",
      ]);
      await sortCourses.click();
      await page.locator('[role=option][data-choice-value="code"]').click();
      await expectPreference("listOrder", "code");
      assert.deepEqual(await courseRows.allTextContents(), [
        "MATH 1151",
        "STAT 4193",
      ]);
      await page.reload();
      await published.getByText("Carry me", { exact: true }).waitFor();
      assert.deepEqual(await courseRows.allTextContents(), [
        "MATH 1151",
        "STAT 4193",
      ]);
      assert.equal(await sortCourses.innerText(), t("Course code", "课程代码"));
      await button(t("Edit list", "编辑课单")).click();
      await studio
        .getByLabel(t("Move MATH 1151 to group", "移动 MATH 1151 至分区"), {
          exact: true,
        })
        .click();
      await page
        .locator('[role="option"][data-choice-value="' + group + '"]')
        .click();
      await studio
        .locator('[data-list-section="custom"]')
        .getByLabel("MATH 1151 " + t("Note", "批注"), { exact: true })
        .waitFor();
      await button(t("Publish list", "发布课单")).click();
      await published
        .locator('[data-list-section="custom"]')
        .getByText("MATH 1151", { exact: true })
        .waitFor();
      assert.deepEqual(await visibleSections(published), ["1272", "custom"]);
      const restored = (await readList(db, me, mixedRow.id)).content.groups[0]
        .items[0];
      const { placement, ...entry } = restored;
      assert.deepEqual(entry, mixed.groups[0].items[0]);
      assert.equal(placement.hours, 5);
      await context.unroute(origin + "/api/catalog/search?*");
      await context.unroute(origin + "/api/evaluations");
      await context.unroute(origin + "/api/rmp/summaries");
      await page.goto(origin + "/lists?create=1");
      await page.getByRole("button", { name: /Change cover|更换封面/ }).click();
      const color = page.getByRole("textbox", {
        name: /^Icon color|^图标颜色/,
      });
      const applyCover = button(t("Use cover", "使用封面"));
      await color.fill("#fea");
      assert.ok(await applyCover.isDisabled());
      await color.fill("#feaa13");
      assert.ok(await applyCover.isEnabled());
      await applyCover.click();
      await button(t("Use a major template", "使用专业模板")).click();
      await page
        .getByLabel(t("Major template", "专业模板"), { exact: true })
        .click();
      await page.locator('[role=option][data-choice-value="PSYCH-BS"]').click();
      await button(t("Import versions", "导入版本")).click();
      const versions = page.getByLabel(t("Edit version", "编辑版本"), {
        exact: true,
      });
      await versions.waitFor();
      await versions.click();
      const n = await page.getByRole("option").count();
      await page.keyboard.press("Escape");
      assert.ok(n > 1);
      assert.equal((await visibleSections(studio)).length, 1);
      await button(t("Show all semesters", "展开全部学期")).click();
      assert.equal((await visibleSections(studio)).length, 8);
      await button(t("Focus on one term", "只看当前学期")).click();
      await button(t("Shared settings", "共用信息")).click();
      await studio.getByText(/41 matched|匹配 41 门/).waitFor();
      await studio.locator("[data-study-completion]").scrollIntoViewIfNeeded();
      await shot("study-complete");
      await button(t("Use reference values", "按参考版本校准")).click();
      await button(t("Confirm replacement", "确认校准")).click();
      await button(t("Undo changes", "撤销补全")).click();
      await button(t("Schedule", "课程安排")).click();
      await button(t("Duplicate", "复制版本")).click();
      await button(t("Version & checks", "版本与要求")).click();
      await page
        .getByLabel(t("Version name", "版本名称"), { exact: true })
        .fill("My study variant");
      await button(t("Schedule", "课程安排")).click();
      await versions.scrollIntoViewIfNeeded();
      await shot("study-editor");
      await button(t("Save list", "保存课单")).click();
      await page.locator("[data-study-reader]").waitFor();
      await page.reload();
      const authored = page.locator("[data-study-reader]");
      await comparePlan().waitFor();
      assert.ok((await visibleSections(authored)).length > 1);
      await comparePlan().click();
      await expectPreference("listReader", "plan");
      await authored.locator("[data-study-tools] #overview").waitFor();
      await authored
        .locator("[data-study-tools] #overview")
        .scrollIntoViewIfNeeded();
      await shot("study-overview");
      await button(t("Sections & notes", "分区与批注")).click();
      await authored.waitFor();
      assert.equal(
        await authored
          .locator(
            "[role=group][aria-labelledby=versions-heading] button[data-variant]",
          )
          .count(),
        n + 1,
      );
      await authored
        .locator(
          "[role=group][aria-labelledby=versions-heading] button[data-variant]",
        )
        .last()
        .click();
      await authored
        .getByRole("heading", { name: "My study variant" })
        .waitFor();
      assert.ok(!page.url().includes("variant="));
      await shot("study-reader");
      await button(t("Compare & save", "对比与另存")).click();
      await authored
        .locator("[data-study-tools]")
        .getByRole("heading", { name: "My study variant" })
        .waitFor();
      assert.equal(await authored.locator("[data-list-section]").count(), 0);
      await button(t("Sections & notes", "分区与批注")).click();
      await authored
        .getByRole("heading", { name: "My study variant" })
        .waitFor();
      assert.ok((await authored.locator("[data-list-section]").count()) > 1);
      await page.goto(origin + "/lists/" + id);
      const review = button(t("Review proposal", "查看提议"));
      await review.waitFor();
      await shot("queue");
      await review.click();
      const apply = button(t("Merge changes", "合并改动"));
      await apply.waitFor();
      assert.ok(await apply.isDisabled());
      await page
        .getByText(t("Common original", "共同原文"), { exact: true })
        .click();
      await page.getByText("Read first", { exact: true }).waitFor();
      await shot("merge");
      await page.getByText("Practice with a friend", { exact: true }).click();
      // A second tab replaces the proposal while the first is reviewing it.
      await as("other", { action: "withdraw", id: fork.id, version: 3 });
      await as("other", {
        action: "propose",
        id: fork.id,
        version: 4,
        message: "Revised submission",
      });
      await apply.click();
      const latest = button(t("Return to latest list", "返回最新课单"));
      await latest.waitFor();
      assert.ok(await apply.isDisabled());
      assert.equal((await readList(db, me, id)).version, 2);
      await latest.click();
      await page.getByText("Revised submission", { exact: true }).waitFor();
      await review.click();
      await apply.waitFor();
      assert.ok(await apply.isDisabled());
      await page.getByText("Practice with a friend", { exact: true }).click();
      await apply.click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      await review.waitFor({ state: "hidden" });
      assert.equal(
        (await readList(db, me, id)).content.groups[0].items[0].note,
        "Practice with a friend",
      );
      await button(t("History", "历史")).click();
      const compare = button(t("Compare", "比较") + " v2");
      await compare.waitFor();
      await shot("history");
      await compare.click();
      const restore = button(t("Restore", "恢复") + " v2");
      await restore.waitFor();
      await page.getByRole("dialog").getByText("Read chapter 1").waitFor();
      await shot("restore");
      await restore.click();
      await page.locator("[data-confirm-accept]").click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(
        (await readList(db, me, id)).content.groups[0].items[0].note,
        "Read chapter 1",
      );
      const chapter = page.getByText("Read chapter 1", { exact: true });
      const hideNotes = button(t("Hide notes", "隐藏批注"));
      const showNotes = button(t("Show notes", "显示批注"));
      await chapter.waitFor();
      assert.equal(await hideNotes.getAttribute("aria-pressed"), "true");
      assert.equal(await sortCourses.innerText(), t("Course code", "课程代码"));
      await hideNotes.click();
      await expectPreference("listNotes", "hidden");
      await chapter.waitFor({ state: "hidden" });
      await page.reload();
      await showNotes.waitFor();
      assert.equal(await showNotes.getAttribute("aria-pressed"), "false");
      assert.equal(await chapter.count(), 0);
      await showNotes.click();
      await expectPreference("listNotes", "visible");
      await chapter.waitFor();
      // Reopen without any URL preferences. A restored note is still visible,
      // and an explicitly selected sort remains independent of the semester.
      const cleanList = origin + "/lists/" + id;
      await page.goto(cleanList);
      await chapter.waitFor();
      assert.equal(await hideNotes.getAttribute("aria-pressed"), "true");
      assert.equal(await sortCourses.innerText(), t("Course code", "课程代码"));
      const readerTerm = page.getByRole("combobox", {
        name: t("Catalog semester", "查课学期"),
      });
      const originalTerms = t("Original terms", "原始学期");
      assert.equal(await readerTerm.innerText(), originalTerms);
      await readerTerm.click();
      await page
        .getByRole("option", { name: /Spring|春季/ })
        .first()
        .click();
      assert.match(await readerTerm.innerText(), /Spring|春季/);
      assert.equal(page.url(), cleanList);
      const details = button(t("Details", "详情")).first();
      const detailOpener = await details.elementHandle();
      await details.press("Enter");
      const coursePanel = page.getByRole("dialog", {
        name: "MATH 1151",
        exact: true,
      });
      await coursePanel.getByText("Read chapter 1", { exact: true }).waitFor();
      await coursePanel.getByText("Calculus I", { exact: true }).waitFor();
      const catalogLink = coursePanel.getByRole("link", {
        name: t("Search selected term", "查询所选学期"),
      });
      const url = await catalogLink.getAttribute("href");
      assert.ok(!url.includes("focusSection") && url.includes("term="));
      await shot("detail");
      const discuss = coursePanel.getByRole("button", {
        name: /Community discussion · MATH 1151|站内讨论 · MATH 1151/,
      });
      const discussionOpener = await discuss.elementHandle();
      await discuss.press("Enter");
      const discussion = page.getByRole("dialog", {
        name: t("Community discussion", "站内讨论"),
        exact: true,
      });
      await discussion.waitFor();
      await shot("course-discussion");
      await page.keyboard.press("Escape");
      await discussion.waitFor({ state: "hidden" });
      await coursePanel.waitFor();
      await expectReturnFocus(discussionOpener);
      await catalogLink.press("Escape");
      await coursePanel.waitFor({ state: "hidden" });
      await expectReturnFocus(detailOpener);
      await page.getByText("Read chapter 1", { exact: true }).waitFor();
      await page.reload();
      await chapter.waitFor();
      assert.equal(await readerTerm.innerText(), originalTerms);
      assert.equal(await sortCourses.innerText(), t("Course code", "课程代码"));
      assert.equal(await hideNotes.getAttribute("aria-pressed"), "true");
      await shot("reading-preferences");
      const original = await as("other", { action: "create", ...base });
      const branch = await as(me, {
        action: "fork",
        id: original.id,
        version: 1,
        author: "Alex Morgan",
      });
      await as(me, {
        action: "edit",
        id: branch.id,
        version: 1,
        ...base,
        content: content("Discuss before lab"),
        forkMode: "contribution",
      });
      await page.goto(origin + "/lists/" + branch.id);
      await button(t("Propose changes", "提交改进")).click();
      await page.getByRole("dialog").getByRole("textbox").fill("A study tip");
      const send = button(t("Send proposal", "发送提议"));
      await page
        .getByRole("dialog")
        .getByText(/MATH 1151/)
        .first()
        .click();
      await shot("proposal");
      await send.click();
      await button(t("Withdraw proposal", "撤回提议")).click();
      await button(t("Propose changes", "提交改进")).waitFor();
      await button(t("Detach as private list", "脱离并转为私有")).click();
      await page.locator("[data-confirm-accept]").click();
      await button(t("Detach as private list", "脱离并转为私有")).waitFor({
        state: "hidden",
      });
      assert.equal((await readList(db, me, branch.id)).visibility, "private");
      await context.route("**/api/account/institution*", (route) =>
        route.fulfill({
          json: {
            profile: {
              show_nickname: false,
              show_name: true,
              display_name: "Private real name",
            },
          },
        }),
      );
      await page.goto(origin + "/lists?create=1");
      assert.equal(await author.inputValue(), "");
      await page.goto(origin + "/lists/" + original.id);
      await button(t("Make private copy", "创建私有副本")).click();
      await page.waitForURL(
        (url) =>
          url.pathname.startsWith("/lists/") &&
          !url.pathname.endsWith(original.id),
      );
      const privateCopy = await readList(
        db,
        me,
        new URL(page.url()).pathname.split("/").at(-1),
      );
      assert.equal(privateCopy.author, null);
      const checkContent = content("Initial note");
      checkContent.term = "Spring 2027";
      checkContent.description = [
        checkContent.description,
        ...Array.from({ length: 6 }, (_, i) => "- Reading week " + (i + 1)),
        "Final week",
      ].join("\n");
      const first = checkContent.groups[0].items[0];
      checkContent.groups[0].items.push(
        { ...first, id: randomUUID(), note: "", term: "1268" },
        {
          ...first,
          id: randomUUID(),
          catalogNumber: "1152",
          title: "Calculus II",
          term: "1272",
        },
      );
      checkContent.groups.push({ id: randomUUID(), title: "Later", items: [] });
      const draftList = await as(me, {
        ...base,
        action: "create",
        content: checkContent,
        visibility: "private",
      });
      await page.goto(origin + "/lists/" + draftList.id);
      const fullDescription = button(t("Full description", "完整简介"));
      await fullDescription.press("Enter");
      const introduction = page.getByRole("dialog");
      await introduction.getByText("Final week", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await introduction.waitFor({ state: "hidden" });
      assert.ok(
        await fullDescription.evaluate((e) => document.activeElement === e),
      );
      await page.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: {
            writeText: async (value) => {
              window.__codes = value;
            },
          },
        }),
      );
      await button(
        t("Copy codes", "复制课号") + " · " + checkContent.groups[0].title,
      ).click();
      assert.equal(
        await page.evaluate(() => window.__codes),
        "MATH 1151\nMATH 1152",
      );

      const search = page.getByLabel(t("Search this list", "课单内搜索"), {
        exact: true,
      });
      await search.fill("1152");
      await page.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: undefined,
        }),
      );
      await button(
        t("Copy codes", "复制课号") + " · " + checkContent.groups[0].title,
      ).click();
      const manual = page.getByRole("dialog").getByRole("textbox");
      assert.equal(await manual.inputValue(), "MATH 1152");
      await page.keyboard.press("Escape");
      await manual.waitFor({ state: "hidden" });
      await search.fill("");
      await shot("courses");
      await button(t("Edit list", "编辑课单")).click();

      const reviewButton = button(t("Preview", "预览"));
      await reviewButton.waitFor();
      const note = page
        .getByLabel("MATH 1151 " + t("Note", "批注"), { exact: true })
        .nth(1);
      const checks = page.getByRole("button", {
        name: /^Suggestions|^整理建议/,
      });
      await checks.click();
      await page.getByText(/No recommendation yet|尚未填写推荐理由/).waitFor();
      await shot("checks");
      assert.ok(
        await page
          .locator("#list-draft-checks")
          .evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight + 2),
      );

      await page.getByRole("button", { name: /Empty group|空分区/ }).click();
      assert.equal(
        await page.evaluate(() => document.activeElement.value),
        "Later",
      );
      await page.getByRole("button", { name: /Repeated|已重复/ }).click();
      assert.ok(await note.evaluate((e) => document.activeElement === e));
      await note.fill("New comment only in draft");
      await shot("edit-courses");
      const versionField = page.getByPlaceholder(
        t("Optional summary for your history", "选填，记录本次改动"),
      );
      await versionField.fill("Private version message");
      const writes = [];
      page.on("request", (req) => {
        if (
          req.method() === "POST" &&
          new URL(req.url()).pathname === "/api/lists"
        )
          writes.push(req.url());
      });
      await reviewButton.click();
      const preview = page.getByRole("dialog");
      await preview.getByText("New comment only in draft").waitFor();
      const previewText = await preview.innerText();
      for (const label of [
        "Calculus I",
        "River",
        "1152",
        t("Only me", "仅自己"),
        t("Spring 2027", "2027 春季"),
      ])
        assert.ok(previewText.includes(label), label + " " + previewText);
      assert.ok(!previewText.includes("Private version message"));
      assert.ok(!previewText.includes("Later"));
      assert.deepEqual(await visibleSections(preview), ["custom"]);
      assert.equal(await preview.getByRole("link").count(), 0);
      await shot("reader-preview");
      await page.keyboard.press("Escape");
      await preview.waitFor({ state: "hidden" });
      assert.deepEqual(writes, []);
      assert.equal(await note.inputValue(), "New comment only in draft");
      assert.equal((await readList(db, me, draftList.id)).version, 1);
      await button(t("Save list", "保存课单")).click();
      await button(t("Edit list", "编辑课单")).waitFor();
      assert.equal(
        (await readList(db, me, draftList.id)).content.groups[0].items[1].note,
        "New comment only in draft",
      );
      assert.equal(
        (await readList(db, me, draftList.id)).content.groups[1].title,
        "Later",
      );
      assert.deepEqual(await visibleSections(page), ["custom"]);
      assert.deepEqual(errors, []);
      console.log("List collaboration passed", locale, width);
    } catch (err) {
      console.error(errors, await page.locator("body").innerText());
      throw err;
    } finally {
      await context.close();
    }
  }
} finally {
  await db.close();
  await browser.close();
}
