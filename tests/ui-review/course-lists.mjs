import assert from "node:assert/strict";
import { isolate, date, fixtureResponse } from "./fixtures.mjs";
import { localOrigin } from "./routes.mjs";
import { course } from "./catalog-fixtures.mjs";

const origin = localOrigin(process.argv[2]);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const id = "12345678-1234-4234-8234-123456789abc";
const sourceId = "22345678-1234-4234-8234-123456789abc";
const content = {
  title: "First year electives",
  description: "**A tip**\n<img src=bad>",
  major: "Biology",
  term: "Autumn",
  session: "",
  career: "",
  year: "1",
  cover: {
    kind: "icon",
    icon: "lucide:book-open",
    background: "#ba0c2f",
    color: "#ffffff",
  },
  groups: [
    {
      id: "32345678-1234-4234-8234-123456789abc",
      title: "Foundations",
      items: [
        {
          id: "42345678-1234-4234-8234-123456789abc",
          subject: "MATH",
          catalogNumber: "1151",
          title: "Calculus I",
          term: "1268",
          campus: "MNS",
          classNumber: "12345",
          score: 4,
          note: "Read the chapter before class.",
        },
      ],
    },
  ],
};
const [group] = content.groups;
const [item] = group.items;
const noteKey = `groups / ${group.id} / items / ${item.id} / ${item.subject} ${item.catalogNumber} / note`;
const meta = { ...content };
delete meta.description;
delete meta.groups;
const summary = {
  id,
  ...meta,
  author: "Jordan",
  followers: 7,
  itemCount: 1,
  version: 2,
  updatedAt: date,
  owned: true,
  following: false,
  visibility: "private",
  archived: false,
};
const parent = {
  ...summary,
  id: sourceId,
  version: 3,
  title: "Original list",
  owned: false,
  visibility: "public",
};
const detail = {
  ...summary,
  content,
  parent,
  hasUpdates: true,
  children: [],
  proposed: false,
  proposals: [],
};
try {
  for (const [locale, width] of [
    ["en", 1280],
    ["zh", 390],
    ["en", 320],
    ["zh", 768],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 850 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    await isolate(context, origin, "account", locale, new Set());
    const folderName =
      locale === "zh"
        ? "统计与编程入门 · 大一秋季学期专业核心课程与实验课备选清单 · 周五"
        : "Data science · Spring 2027 elective requirements · Friday";
    await context.addInitScript(
      ({ course, folderName, id }) => {
        localStorage.setItem(
          "course-atlas:saved-workspace:v1",
          JSON.stringify({
            version: 2,
            records: {
              "course-atlas:saved:v1": JSON.stringify([course]),
              "course-atlas:saved-sections:v1": null,
              "course-atlas:saved-instructors:v1": null,
              "course-atlas:saved-syllabi:v1": null,
            },
            collections: [
              {
                id,
                name: folderName,
                tags: [],
                members: ["course:" + course.id],
              },
            ],
          }),
        );
      },
      { course, folderName, id },
    );
    const shortPhone = width === 320;
    const incoming = shortPhone
      ? "Updated upstream with more context for the student who wants to build a new schedule."
      : "Updated upstream";
    const extraConflicts = shortPhone
      ? [
          {
            key: "description",
            conflict: true,
            ours: "Original course description and tips for the laboratory",
            theirs: "Updated course description for the new term",
          },
          {
            key: "major",
            conflict: true,
            ours: "Biology and life sciences",
            theirs: "Biology and chemistry",
          },
        ]
      : [];
    const writes = [];
    const accounts = [];
    let access = true,
      switched = false,
      publicList = false;
    await context.route("**/api/auth/get-session*", (route) => {
      const response = fixtureResponse(
        new URL(route.request().url()),
        "account",
      );
      return route.fulfill(
        switched
          ? {
              json: {
                user: { ...response.json.user, id: "different-account" },
                session: {
                  ...response.json.session,
                  userId: "different-account",
                },
              },
            }
          : response,
      );
    });
    await context.route("**/api/catalog/search?*", (route) =>
      route.fulfill({
        json: {
          ...fixtureResponse(new URL(route.request().url()), "account").json,
          searchInfo: {
            engine: "fixture",
            query: "Calculus",
            kind: "keyword",
            complete: true,
            suggestions: [],
          },
        },
      }),
    );
    await context.route("**/api/share-actions", (route) => {
      const request = route.request();
      assert.equal(request.method(), "POST");
      assert.deepEqual(request.postDataJSON(), {
        resource: "list",
        id,
        channel: "show-link",
      });
      return route.fulfill({ json: { ok: publicList && access && !switched } });
    });
    await context.route("**/api/lists*", (route) => {
      const req = route.request();
      if (req.method() === "GET" && (!access || switched))
        return route.fulfill({ status: 404, json: { error: "not_found" } });
      if (req.method() === "GET")
        return route.fulfill({
          json: new URL(req.url()).searchParams.has("id")
            ? publicList
              ? {
                  ...detail,
                  visibility: "public",
                  owned: false,
                  hasUpdates: false,
                  parent: null,
                }
              : detail
            : { lists: [parent], more: false },
        });
      accounts.push(req.headers()["x-waho-account"]);
      const input = req.postDataJSON();
      writes.push(input);
      if (input.action === "preview")
        return route.fulfill({
          json: {
            version: 2,
            sourceVersion: 3,
            changes: [
              {
                key: "title",
                ours: "First year electives",
                theirs: incoming,
                conflict: true,
              },
              ...extraConflicts,
              {
                key: noteKey,
                ours: item.note,
                theirs: "Take the practice test.",
                conflict: false,
              },
            ],
          },
        });
      return route.fulfill({ json: { id } });
    });
    const page = await context.newPage();

    await page.clock.setFixedTime(new Date(date));
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const checkLayout = async () =>
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        "no horizontal scrolling at " + width,
      );
    await page.goto(origin + "/lists");
    await page.getByText("Original list", { exact: true }).first().waitFor();
    await checkLayout();
    const librarySearch = page.getByRole("searchbox", {
      name: t("Search lists", "搜索课单"),
    });
    const searchBar = librarySearch.locator("xpath=..");
    const barBounds = await searchBar.boundingBox();
    assert.ok(barBounds && barBounds.height >= 44);
    for (const y of [3, barBounds.height - 3]) {
      await searchBar.click({ position: { x: 25, y } });
      assert(
        await librarySearch.evaluate((el) => el === document.activeElement),
        "search strip accepts edge clicks",
      );
      await librarySearch.blur();
    }
    if (width < 640) {
      const launcher = page.locator("[data-feedback-launcher]");
      await launcher.waitFor();
      const bounds = await launcher.boundingBox();
      assert.ok(bounds.x >= width - 33 && bounds.height >= 44);
    }
    const listLink = page.locator('main a[href="/lists/' + sourceId + '"]');
    await button(t("List view", "列表视图")).click();
    await button(t("Cover view", "封面视图")).waitFor();
    assert.ok(await listLink.isVisible());
    await checkLayout();
    await button(t("Cover view", "封面视图")).click();
    await button(t("List view", "列表视图")).waitFor();
    assert.ok(await listLink.isVisible());
    const create = button(t("New list", "新建课单"));
    const [heading, action, cover] = await Promise.all([
      page.locator("main h1").boundingBox(),
      create.boundingBox(),
      listLink.boundingBox(),
    ]);
    assert.ok(heading && action && cover);
    assert.ok(
      heading.x >= 16 && Math.abs(heading.x - cover.x) <= 1,
      "Align the list heading with the gallery gutter",
    );
    assert.ok(
      action.height >= 44 && Math.abs(action.x - heading.x) <= 1,
      "Keep the creation target aligned and touch-sized",
    );
    await create.click();
    const titleInput = page.getByLabel(t("List title", "课单标题"), {
      exact: true,
    });
    await titleInput.fill("Notes");
    const byline = page.getByLabel(t("Display name", "署名"), { exact: true });
    await byline.fill("Library owl");
    const privacy = page.getByRole("combobox", {
      name: t("Visibility", "可见范围"),
      exact: true,
    });
    await privacy.click();
    await page.getByRole("option", { name: t("Everyone", "所有人") }).click();
    await button(t("Publish list", "发布课单")).waitFor();
    await privacy.click();
    await page.getByRole("option", { name: t("Only me", "仅自己") }).click();
    const audience = page.getByRole("button", {
      name: /Audience & term|适用人群与学期/,
    });
    if (await audience.isVisible()) await audience.click();
    const major = page.getByRole("combobox", {
      name: t("Major", "专业"),
      exact: true,
    });
    await major.fill("CSE");
    await major.press("ArrowDown");
    await major.press("Enter");
    const majorName = t("Computer Science and Engineering", "计算机科学与工程");
    assert.equal(await major.inputValue(), majorName);
    await button(t("Show options for Major", "选择专业")).click();
    assert.equal(await major.getAttribute("aria-expanded"), "true");
    await major.press("Escape");
    assert.equal(
      await major.inputValue(),
      majorName,
      "returning to the suggestions keeps the selected major",
    );
    const year = page.getByRole("combobox", {
      name: t("Year", "年级"),
      exact: true,
    });
    await year.click();
    await checkLayout();
    await page
      .getByRole("option", { name: t("Year 2", "大二"), exact: true })
      .click();
    if (await audience.isVisible()) await audience.click();
    const addTopics = button(t("Add topics", "添加标签"));
    assert.equal(
      await addTopics.count(),
      1,
      "use the visible label for voice input before the first tag",
    );
    const label = t("First year", "新生指南");
    await button(label).click();
    await button(t("Edit topics", "选择标签")).click();
    const tags = page.getByRole("combobox", {
      name: t("Topic", "主题标签"),
      exact: true,
    });
    await tags.fill("AI Lab");
    await tags.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    assert.equal(await tags.inputValue(), "AI Lab");
    await tags.press("Enter");
    await button(t("Remove AI Lab", "移除AI Lab")).waitFor();
    await checkLayout();
    await button(t("Done with topics", "选好了")).click();
    await button(t("Change cover", "更换封面")).click();
    await page.getByRole("dialog").first().waitFor();
    await checkLayout();
    await button(t("Use cover", "使用封面")).click();
    await button(t("Add courses", "添加课程")).first().click();
    const picker = page.getByRole("dialog");
    await picker
      .getByText(t("Saved items", "我的收藏"), { exact: true })
      .click();
    const folder = picker.getByRole("combobox", {
      name: t("Saved folder", "收藏夹"),
    });
    await folder.click();
    const savedOption = page.getByRole("option", { name: folderName });
    await savedOption.waitFor();
    const fits = async (locator) => {
      const widthFits = await locator.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(walk.currentNode);
          for (const box of range.getClientRects()) {
            if (
              box.left < bounds.left - 1 ||
              box.right > bounds.right + 1 ||
              box.top < bounds.top - 1 ||
              box.bottom > bounds.bottom + 1
            )
              return false;
          }
        }
        return true;
      });
      assert.ok(
        widthFits,
        "The saved folder name and count stay legible at " + width + "px",
      );
      assert((await locator.innerText()).includes(folderName));
      assert((await locator.innerText()).includes("· 1"));
    };
    await fits(savedOption);
    await savedOption.click();
    await fits(folder);
    await picker
      .getByRole("button", { name: /MATH 1151/ })
      .first()
      .waitFor();
    await checkLayout();
    await picker.getByText(t("Catalog", "课程目录"), { exact: true }).click();
    await page.getByRole("dialog").getByRole("searchbox").fill("Calculus");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: t("Search", "搜索"), exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByText("Calculus I", { exact: true })
      .first()
      .waitFor();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /MATH 1151/ })
      .first()
      .click();
    await button(t("Done", "完成")).click();
    await checkLayout();
    if (width === 390) {
      const viewport = page.viewportSize();
      await page.evaluate(() =>
        window.scrollTo({ top: 0, behavior: "instant" }),
      );
      const counter = page.getByText("2/8", { exact: true }).first();
      const bounds = await counter.boundingBox();
      await page.setViewportSize({ width, height: Math.round(bounds.y + 241) });
      await page.waitForTimeout(500);
      const blocked = await counter.evaluate((node) => {
        const launcher = document
          .querySelector("[data-feedback-launcher]")
          .getBoundingClientRect();
        const r = node.getBoundingClientRect();
        return (
          r.left < launcher.right &&
          r.right > launcher.left &&
          r.top < launcher.bottom &&
          r.bottom > launcher.top
        );
      });
      assert.equal(
        blocked,
        false,
        "the dock must fit between the editor rows without covering the topic count",
      );
      await page.setViewportSize(viewport);
    }
    await button(t("Save list", "保存课单")).click();
    await page.waitForURL(origin + "/lists/" + id);
    assert.equal(writes[0].action, "create");
    assert.equal(writes[0].visibility, "private");
    assert.equal(writes[0].author, "Library owl");
    assert.equal(writes[0].content.major, majorName);
    assert.equal(writes[0].content.year, t("Year 2", "大二"));
    assert.deepEqual(writes[0].content.tags, [label, "AI Lab"]);
    assert.equal(writes[0].content.groups[0].items[0].subject, "MATH");
    await page
      .locator("main strong")
      .filter({ hasText: "A tip" })
      .first()
      .waitFor();
    assert.equal(await page.locator('main img[src="bad"]').count(), 0);
    await checkLayout();
    const openCourse = button(t("Details", "详情")).first();
    await openCourse.click({ position: { x: 20, y: 24 } });
    const coursePanel = page.getByRole("dialog", {
      name: "MATH 1151",
      exact: true,
    });
    await coursePanel
      .getByText("Read the chapter before class.", { exact: true })
      .waitFor();
    assert.equal(await coursePanel.locator("[data-community]").count(), 0);
    assert.ok(
      (
        await coursePanel
          .getByRole("link", { name: t("View section", "查看班次") })
          .getAttribute("href")
      ).includes("12345"),
    );
    await coursePanel
      .getByRole("button", { name: t("Close", "关闭"), exact: true })
      .click();
    await coursePanel.waitFor({ state: "hidden" });
    assert.ok(await openCourse.evaluate((e) => document.activeElement === e));
    if (shortPhone) await page.setViewportSize({ width, height: 660 });
    await button(t("Review updates", "查看更新")).click();
    const apply = button(t("Merge changes", "合并改动"));
    await apply.waitFor();
    assert.equal(await apply.isDisabled(), true);
    const mergeDialog = page.getByRole("dialog");
    const noteHeading = mergeDialog.getByRole("heading", { name: /MATH 1151/ });
    const noteTitle = await noteHeading.innerText();
    assert.match(
      noteTitle,
      /Foundations[\s\S]*MATH 1151[\s\S]*#12345[\s\S]*(Note|批注)/,
    );
    assert.doesNotMatch(noteTitle, / \/ |[\da-f-]{36}/i);
    assert.equal(
      await mergeDialog
        .getByRole("radiogroup", {
          name: /Foundations.*MATH 1151.*#12345.*(Note|批注)/,
        })
        .count(),
      1,
    );
    const count = 1 + extraConflicts.length;
    await page
      .getByText(t(`${count} unresolved`, `还有 ${count} 处冲突`))
      .waitFor();
    if (shortPhone) {
      const groups = page.getByRole("dialog").getByRole("radiogroup");
      await groups.first().getByRole("radio").first().focus();
      for (let i = 1; i < count; i++) {
        await page.keyboard.press("Tab");
        const radio = groups.nth(i).getByRole("radio").first();
        assert(
          await radio.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return (
              element === document.activeElement &&
              element.contains(
                document.elementFromPoint(
                  rect.x + rect.width / 2,
                  rect.y + rect.height / 2,
                ),
              )
            );
          }),
          "Keyboard focus on merge options must stay clear of the action bar",
        );
        await page.keyboard.press("Space");
      }
      assert.equal(await apply.isDisabled(), true);
    }
    await page.getByText(incoming, { exact: true }).click();
    await page.getByText(t("Ready to merge", "可合并")).waitFor();
    await checkLayout();
    await apply.click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    assert.deepEqual(writes.at(-1), {
      action: "merge",
      id,
      sourceId,
      version: 2,
      sourceVersion: 3,
      choices: shortPhone
        ? {
            title: "theirs",
            description: "ours",
            major: "ours",
            [noteKey]: "theirs",
          }
        : { title: "theirs", [noteKey]: "theirs" },
    });

    const focus = () =>
      page.evaluate(() => window.dispatchEvent(new Event("focus")));
    publicList = true;
    await focus();
    await button(t("Share", "分享")).click();
    const share = page.getByRole("dialog");
    await share.getByText(content.title, { exact: true }).waitFor();
    await checkLayout();
    await share
      .getByRole("button", { name: t("Close", "关闭"), exact: true })
      .click();
    await share.waitFor({ state: "hidden" });
    const follow = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/lists") &&
        response.request().postDataJSON()?.action === "follow",
    );
    await button(t("Save & follow", "收藏并跟随")).click();
    await follow;
    assert.equal(writes.at(-1).action, "follow");
    assert.deepEqual(new Set(accounts), new Set(["review-user"]));
    access = false;
    const unavailable = page.getByText(
      t("This list is unavailable or private.", "课单暂不可见或已设为私有。"),
      { exact: false },
    );
    await focus();
    await unavailable.first().waitFor();
    assert.equal(
      await page.getByText(content.title, { exact: true }).count(),
      0,
    );
    access = true;
    publicList = false;
    await focus();
    await button(t("Edit list", "编辑课单")).click();
    const title = page.getByLabel(t("List title", "课单标题"), { exact: true });
    await title.fill("Private draft");
    const same = page.waitForResponse((resp) =>
      resp.url().includes("/api/auth/get-session"),
    );
    await focus();
    await same;
    assert.equal(await title.inputValue(), "Private draft");
    switched = true;
    await focus();
    await unavailable.first().waitFor();
    assert.equal(await title.count(), 0);
    assert.equal(
      await page.getByText(content.title, { exact: true }).count(),
      0,
    );
    assert.deepEqual(errors, []);
    await context.close();
    console.log("Course list workflow passed", locale, width);
  }
} finally {
  await browser.close();
}
