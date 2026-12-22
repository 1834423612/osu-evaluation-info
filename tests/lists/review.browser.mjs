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
      await page
        .getByText(t("Semester list", "学期课单"), { exact: true })
        .click();
      await page
        .getByRole("combobox", { name: t("Semester", "学期"), exact: true })
        .fill("Autumn 2026");
      await shot("editor");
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
      await button(t("Show notes", "显示批注")).click();
      await page.getByText("Read chapter 1", { exact: true }).waitFor();
      await page
        .getByRole("combobox", { name: t("Catalog semester", "查课学期") })
        .click();
      await page
        .getByRole("option", { name: /Spring|春季/ })
        .first()
        .click();
      const details = button(t("Details", "详情")).first();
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
      assert.ok(await discuss.evaluate((e) => document.activeElement === e));
      await catalogLink.press("Escape");
      await coursePanel.waitFor({ state: "hidden" });
      assert.ok(await details.evaluate((e) => document.activeElement === e));
      await page.getByText("Read chapter 1", { exact: true }).waitFor();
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
        "Later",
        "1152",
        t("Only me", "仅自己"),
        t("Spring 2027", "2027 春季"),
      ])
        assert.ok(previewText.includes(label), label + " " + previewText);
      assert.ok(!previewText.includes("Private version message"));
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
