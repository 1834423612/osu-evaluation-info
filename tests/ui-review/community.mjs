import assert from "node:assert/strict";
import { answerConfirmation } from "./confirmation.mjs";
import { isolate, date } from "./fixtures.mjs";
import { localOrigin } from "./routes.mjs";
import { mutationSchema } from "../../src/lib/community/model.ts";

const origin = localOrigin(process.argv[2]);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const id = "244a730a-a155-4cc9-a0b6-28a090678dbc";
const zero = { up: 0, down: 0, mine: 0 };
try {
  for (const [locale, width] of [
    ["zh", 390],
    ["en", 320],
    ["en", 1280],
  ]) {
    const zh = locale === "zh";
    const context = await browser.newContext({
      viewport: { width, height: 820 },
      isMobile: width < 640,
      hasTouch: width < 640,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await isolate(context, origin, "admin-users", locale, new Set());
    const postingAccounts = [];
    const writes = [],
      errors = [];
    let votes = { ...zero },
      hidden = false,
      access = "guest";
    const unsafe = "<b>Raw text</b>";
    const item = {
      id,
      body: unsafe,
      tag: "note",
      mine: false,
      votes: zero,
      createdAt: date,
    };
    const items = [item];
    await context.route("**/api/community*", async (route) => {
      const request = route.request();
      if (request.method() === "GET")
        return route.fulfill({
          json: {
            access,
            votes,
            total: items.length,
            items,
            next: null,
            terms: ["1272", "1268"],
          },
        });
      const input = mutationSchema.parse(request.postDataJSON());
      writes.push(input);
      if (input.action === "comment")
        postingAccounts.push(request.headers()["x-waho-account"]);
      if (input.action === "vote") {
        votes = {
          up: Number(input.value === 1),
          down: Number(input.value === -1),
          mine: input.value,
        };
        return route.fulfill({ json: { votes } });
      }
      if (input.action === "comment")
        items.unshift({
          ...item,
          id: "344a730a-a155-4cc9-a0b6-28a090678dbc",
          body: input.body,
          tag: input.tag,
          termCode: input.termCode,
          mine: true,
        });
      return route.fulfill({ json: { ok: true } });
    });
    await context.route("**/api/admin/community*", async (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        const input = request.postDataJSON();
        writes.push(input);
        hidden = input.hidden;
        return route.fulfill({ json: { ok: true } });
      }
      const query = new URL(request.url()).searchParams;
      const second = {
        ...item,
        id: "8f54f101-3295-4360-8d7d-65e488c92879",
        tag: "caution",
        target: { kind: "section", id: "1272:41123" },
        accountId: "test-second-account",
        hidden: false,
        reason: null,
        body: "Check the exam schedule.",
      };
      if (query.get("cursor") === "page-two")
        return route.fulfill({
          json: {
            items: [
              {
                ...second,
                accountId: "third-person",
                target: { kind: "course", id: "MATH:1151:COL" },
              },
            ],
            next: null,
          },
        });
      return route.fulfill({
        json: {
          items: [
            {
              ...item,
              target: { kind: "course", id: "CSE:2221:COL" },
              hidden,
              accountId: "test-moderation-author",
              reason: hidden ? "Community report" : null,
            },
            ...(query.has("id") ? [] : [second]),
          ],
          next: query.has("id") ? null : "page-two",
        },
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/rmp/123", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const strip = page.locator('[data-community="rmp-review"]').first();
    await strip.scrollIntoViewIfNeeded();
    const official = strip.getByRole("group", {
      name: zh
        ? "RMP 原站反馈（只读）"
        : "Feedback recorded on RMP (read only)",
    });
    assert.match(await official.innerText(), zh ? /只读/ : /Read only/);
    assert.match(
      await official.innerText(),
      zh ? /赞.*踩/s : /Upvotes.*Downvotes/s,
    );
    assert.match(await strip.innerText(), zh ? /反馈/ : /Feedback/);
    assert.equal(await official.locator("button,a,input").count(), 0);
    const original = await official.innerText();
    const up = strip.getByRole("button", { name: zh ? /^点赞/ : /^Upvote/ });
    await up.click();
    await strip
      .getByRole("button", { name: zh ? /取消点赞/ : /Undo upvote/ })
      .waitFor();
    await strip
      .getByRole("button", { name: zh ? /^点踩/ : /^Downvote/ })
      .click();
    await strip
      .getByRole("button", { name: zh ? /取消点踩/ : /Undo downvote/ })
      .click();
    await up.waitFor();
    assert.deepEqual(
      writes.map((input) => input.value),
      [1, -1, 0],
    );
    assert.equal(new Set(writes.map((input) => input.device)).size, 1);
    assert.equal(await official.innerText(), original);
    const launch = strip.getByRole("button", {
      name: zh ? /站内讨论/ : /Community discussion/,
    });
    await launch.click();
    const dialog = page.getByRole("dialog").last();
    await dialog.getByRole("link", { name: zh ? "登录" : "Sign in" }).waitFor();
    assert.equal(await dialog.locator("textarea").count(), 0);
    assert.equal(await dialog.getByText(unsafe, { exact: true }).count(), 1);
    assert.equal(await dialog.locator("b").count(), 0);
    await dialog
      .getByRole("button", { name: zh ? "关闭" : "Close", exact: true })
      .click();
    access = "publish";
    await launch.click();
    await dialog
      .getByText(zh ? "避雷" : "Heads-up", { exact: true })
      .first()
      .click();
    const input = dialog.locator("textarea");
    const intentTops = await dialog
      .locator('[data-slot="toggle-group-item"]')
      .evaluateAll((items) => items.map((item) => item.offsetTop));
    assert.equal(intentTops.length, 3);
    assert.equal(new Set(intentTops).size, 1, "all intents stay on one row");
    assert.ok(
      await dialog.evaluate((el) => {
        const head = el.querySelector("h2");
        const editor = el.querySelector("form");
        return (
          Math.abs(
            head.getBoundingClientRect().left -
              editor.getBoundingClientRect().left,
          ) <= 1
        );
      }),
      "the editor aligns with the discussion title",
    );
    const termControl = dialog.getByRole("combobox", {
      name: zh ? "适用学期" : "Applies to",
    });
    assert.equal(await termControl.innerText(), zh ? "不限学期" : "All terms");
    await termControl.click();
    await page
      .getByRole("option", { name: zh ? "2026 秋季" : "Autumn 2026" })
      .click();
    await input.fill("Labs every week");
    await page.keyboard.press("Escape");
    await answerConfirmation(page, "cancel", /unsaved|尚未保存/);
    assert.equal(await input.inputValue(), "Labs every week");
    await dialog
      .getByRole("button", { name: zh ? "发布评论" : "Post comment" })
      .click();
    await dialog.getByText("Labs every week", { exact: true }).waitFor();
    assert.equal(writes.at(-1).tag, "caution");
    assert.equal(writes.at(-1).termCode, "1268");
    assert.equal(
      await dialog.locator('[data-comment-term="1268"]').innerText(),
      zh ? "2026 秋季" : "Autumn 2026",
    );
    assert.equal(await termControl.innerText(), zh ? "不限学期" : "All terms");
    assert.deepEqual(postingAccounts, ["review-user"]);
    assert.equal(await input.inputValue(), "");
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await dialog
      .getByRole("button", { name: zh ? "举报评价" : "Report comment" })
      .last()
      .click();
    await page
      .getByRole("dialog", { name: zh ? "网站反馈" : "Site feedback" })
      .locator("textarea")
      .first()
      .waitFor();
    await page
      .getByRole("dialog", { name: zh ? "网站反馈" : "Site feedback" })
      .getByRole("button", { name: zh ? "关闭" : "Close", exact: true })
      .click();
    await input.fill("Previous account draft");
    await page.route("**/api/auth/get-session*", (route) =>
      route.fulfill({
        json: {
          user: {
            id: "other-account",
            name: "Second",
            email: "other@example.test",
            emailVerified: true,
            createdAt: date,
            updatedAt: date,
          },
          session: {
            id: "other-session",
            userId: "other-account",
            createdAt: date,
            updatedAt: date,
            expiresAt: "2030-01-01T00:00:00Z",
          },
        },
      }),
    );
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await dialog.waitFor({ state: "hidden" });
    await launch.click();
    assert.equal(await input.inputValue(), "");
    assert.deepEqual(postingAccounts, ["review-user"]);
    await page.unroute("**/api/auth/get-session*");
    await page.goto(origin + "/admin/community?id=" + id, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    await page.getByText(/test-moderation-author/).waitFor();
    await page
      .getByRole("button", { name: zh ? "隐藏" : "Hide", exact: true })
      .click();
    await dialog.locator("textarea").fill("Community report");
    await dialog
      .getByRole("button", { name: zh ? "隐藏" : "Hide", exact: true })
      .click();
    await page
      .getByRole("button", { name: zh ? "恢复显示" : "Restore", exact: true })
      .waitFor();
    assert.deepEqual(writes.at(-1), {
      id,
      hidden: true,
      reason: "Community report",
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    // Open a second row on a keyboard, then check bidirectional pagination.
    await page
      .getByRole("button", { name: zh ? "最新" : "Latest", exact: true })
      .click();
    const secondRow = page.getByRole("button", { name: /1272:41123/ });
    await secondRow.press("Enter");
    await page.getByText("test-second-account", { exact: true }).waitFor();
    if (width < 768)
      assert.equal(await secondRow.getAttribute("aria-expanded"), "true");
    else assert.equal(await secondRow.getAttribute("aria-current"), "true");
    await page
      .getByRole("button", { name: zh ? "更早的评论" : "Older comments" })
      .click();
    await page.getByText("third-person", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: zh ? "较新评论" : "Newer", exact: true })
      .click();
    await secondRow.waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(locale, width, "community passed");
  }
} finally {
  await browser.close();
}
