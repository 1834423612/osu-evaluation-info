import assert from "node:assert/strict";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  localOrigin(process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000"),
);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale] of [
    [1280, "en"],
    [390, "zh"],
    [320, "en"],
  ]) {
    const context = await browser.newContext({
        viewport: { width, height: 840 },
        hasTouch: width < 600,
      }),
      sent = [];
    await context.addInitScript((locale) => {
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem(
        "course-atlas:analytics:v1",
        JSON.stringify({ enabled: false, replay: false }),
      );
    }, locale);
    await context.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== base.origin || u.pathname.startsWith("/_vercel"))
        return route.abort();
      if (u.pathname === "/api/feedback") {
        sent.push(route.request().postDataJSON());
        return route.fulfill({
          status: sent.length === 1 ? 503 : 201,
          json: { id: sent.at(-1).id },
        });
      }
      if (u.pathname.startsWith("/api/"))
        return route.fulfill({ status: 403, json: { error: "forbidden" } });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const zh = locale === "zh",
      button = (name) => page.getByRole("button", { name, exact: true });
    await page.goto(new URL("/diagnostics?code=top-secret", base).href);
    const ball = page.locator("[data-feedback-launcher]");
    await ball.waitFor();
    await page
      .getByRole("heading", {
        name: zh ? "浏览器诊断" : "Browser diagnostics",
        exact: true,
      })
      .waitFor();
    await page.waitForLoadState("networkidle");
    const position = await ball.boundingBox();
    await page.mouse.move(position.x + 20, position.y + 20);
    await page.mouse.down();
    await page.mouse.move(72, 360, { steps: 5 });
    await page.mouse.up();
    assert.ok((await ball.boundingBox()).x < 90);
    assert.equal(await page.locator("[data-feedback-editor]").count(), 0);
    await ball.click();
    await page.locator("[data-feedback-editor]").waitFor();
    const topics = page.locator("[data-feedback-editor]").getByRole("radio");
    assert.equal(await topics.count(), 5);
    const labels = await topics.evaluateAll((choices) =>
      choices.map(
        (choice) =>
          [...choice.querySelectorAll("span")].find(
            (span) => span.textContent && span.offsetHeight,
          )?.offsetHeight,
      ),
    );
    assert.ok(labels.every(Boolean), "Every topic has a visible label");
    assert.equal(
      new Set(labels).size,
      1,
      "Topic labels use the same number of lines",
    );
    await topics.first().click();
    assert.equal(await topics.first().getAttribute("aria-checked"), "true");
    await page
      .getByRole("radio", { name: zh ? "其他反馈" : "Other", exact: true })
      .click();
    await button(zh ? "关闭" : "Close").click();
    await ball.waitFor();
    assert.ok((await ball.boundingBox()).x < 90);
    await page.evaluate(() => {
      console.warn("warning: token=private-key");
      window.dispatchEvent(
        new ErrorEvent("error", {
          message: "Page broke",
        }),
      );
    });
    const preview = button(zh ? "查看报告" : "Review report");
    await preview.waitFor();
    assert.equal(sent.length, 0);
    await preview.click();
    const editor = page.locator("[data-feedback-editor]");
    await editor.waitFor();
    const attach = editor.locator("input[type=checkbox]");
    const attachmentState = editor.locator("[data-feedback-attachment]");
    assert.equal(
      await attachmentState.getAttribute("data-attached", { timeout: 3500 }),
      "false",
    );
    assert.equal(await attach.isChecked(), false);
    await editor.locator("details summary").click();
    assert.match(
      await editor.locator("details pre").textContent(),
      /Page broke/,
    );
    assert.equal(sent.length, 0);
    await editor.locator("details summary").click();
    await attach.check();
    assert.equal(await attachmentState.getAttribute("data-attached"), "true");
    if (width === 320) {
      await attach.uncheck();
      assert.equal(
        await attachmentState.getAttribute("data-attached"),
        "false",
      );
    }
    await editor.locator("textarea").first().fill("The page stopped");
    for (const [i, locator] of [
      page.locator("main h1").first(),
      page.locator("main button").first(),
    ].entries()) {
      await button(zh ? "标注元素" : "Mark an element").click();
      await page.locator("[data-feedback-picker] [role=status]").waitFor();
      await page.waitForTimeout(340);
      if (width < 600) await locator.tap();
      else await locator.click();
      await editor.waitFor();
      await editor
        .locator("textarea")
        .last()
        .fill("Annotation " + i);
    }
    assert.equal(await editor.locator("textarea").count(), 3);
    const kinds = await editor.locator("figcaption strong").allTextContents();
    assert.match(kinds[0], zh ? /页面标题/ : /Page title/);
    assert.match(kinds[1], zh ? /按钮/ : /Button/);
    assert.doesNotMatch(
      (await editor.locator("figcaption").allInnerTexts()).join(" "),
      /滚动位置|Scroll |\bh1\b/,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await button(zh ? "收起" : "Minimize").click();
    await ball.click();
    assert.equal(
      await editor.locator("textarea").first().inputValue(),
      "The page stopped",
    );
    const send = button(zh ? "提交反馈" : "Send feedback");
    await send.click();
    await editor.getByRole("alert").waitFor();
    await send.click();
    await page.locator("[data-feedback-receipt]").waitFor();
    assert.deepEqual(sent[0], sent[1]);
    assert.equal(sent[0].annotations.length, 2);
    assert.match(sent[0].annotations[0].trail, /h1:\d+/);
    assert.match(sent[0].annotations[1].trail, /button:\d+/);
    assert.doesNotMatch(
      JSON.stringify(sent),
      /private-key|top-secret|innerHTML|Browser diagnostics|浏览器诊断/,
    );
    if (width === 320) assert.ok(!sent[0].diagnostics);
    else {
      assert.ok(
        sent[0].diagnostics.logs.some((row) => row.text.includes("Page broke")),
      );
      assert.ok(!sent[0].diagnostics.umami);
    }
    await page.goto(new URL("/feedback", base).href);
    await editor.waitFor();
    assert.equal(await page.locator("main h1").count(), 1);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await editor
      .getByRole("radio", { name: zh ? "功能建议" : "Feature request" })
      .click();
    await editor.locator("textarea").first().fill("New feature");
    await editor.locator("input[type=checkbox]").waitFor();
    await editor.locator("details summary").click();
    await editor.locator("details pre").waitFor();
    assert.equal(await attachmentState.getAttribute("data-attached"), "false");
    await editor.locator("details summary").click();
    assert.equal(
      await editor.locator("input[type=checkbox]").isChecked(),
      false,
    );
    await send.click();
    await page.locator("[data-feedback-receipt]").waitFor();
    await page.evaluate((blocked) => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: blocked
          ? undefined
          : {
              writeText: async (text) => {
                window.__feedbackId = text;
              },
            },
      });
    }, width === 320);
    await button(zh ? "复制反馈编号" : "Copy reference").click();
    if (width === 320) {
      await page
        .getByText("Select the reference above to copy it manually.", {
          exact: true,
        })
        .waitFor();
    } else {
      await page
        .getByText(zh ? "编号已复制" : "Reference copied", { exact: true })
        .waitFor();
      assert.equal(await page.evaluate(() => window.__feedbackId), sent[2].id);
    }
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    assert.equal(sent.length, 3);
    assert.ok(!sent[2].diagnostics);
    assert.equal(sent[2].category, "feature");
    await context.close();
    const nested = await browser.newContext({
      viewport: { width, height: 840 },
      hasTouch: width < 600,
      reducedMotion: "reduce",
    });
    await isolate(nested, base.origin, "admin-feedback", locale, new Set());
    const app = await nested.newPage();
    app.setDefaultTimeout(12000);
    let payload, update;
    await app.route("**/api/feedback", (r) => {
      payload = r.request().postDataJSON();
      return r.fulfill({ status: 201, json: { id: payload.id } });
    });
    await app.route("**/api/admin/feedback*", (r) => {
      const summary = {
        id: payload.id,
        status: update?.status ?? "new",
        revision: update ? 1 : 0,
        created_at: new Date().toISOString(),
        summary: "Correction requested",
        category: payload.category,
        marks: payload.annotations.length,
        route: payload.route,
      };
      if (r.request().method() === "PATCH") {
        update = r.request().postDataJSON();
        return r.fulfill({ json: { ...update, revision: 1 } });
      }
      if (new URL(r.request().url()).searchParams.has("id"))
        return r.fulfill({
          json: { ...summary, payload, observed_context: null },
        });
      return r.fulfill({ json: { items: [summary], next: null } });
    });
    await app.goto(base.origin);
    await app
      .locator(".course-card [data-analytics-action=course_open]")
      .first()
      .click();
    const course = app.locator(".course-details");
    await course
      .getByRole("button", {
        name: zh ? "反馈或纠错" : "Feedback or correction",
        exact: true,
      })
      .first()
      .click();
    const panel = app.locator("[data-feedback-editor]");
    await panel.locator("textarea").first().fill("<b>Update this course</b>");
    await panel
      .getByRole("button", { name: zh ? "标注元素" : "Mark an element" })
      .click();
    await app.locator("[data-feedback-picker] [role=status]").waitFor();
    await course.locator(".dw-course-description").first().click();
    await panel.locator("textarea").nth(1).fill("This paragraph");
    await panel
      .getByRole("button", { name: zh ? "提交反馈" : "Send feedback" })
      .click();
    await app.locator("[data-feedback-receipt]").waitFor();
    assert.equal(payload.target.kind, "course");
    assert.equal(payload.category, "correction");
    assert.equal(payload.annotations.length, 1);
    assert.doesNotMatch(
      JSON.stringify(payload.annotations),
      /Limits, derivatives|Alex Morgan|@/,
    );
    await app
      .getByRole("button", { name: zh ? "完成" : "Done", exact: true })
      .click();
    await course.waitFor();
    await app.goto(base.origin + "/admin/feedback");
    await app.getByText("Correction requested", { exact: true }).click();
    await app.getByText("<b>Update this course</b>", { exact: true }).waitFor();
    const detail = app.getByRole(width >= 1024 ? "region" : "dialog", {
      name: zh ? "反馈详情" : "Report details",
    });
    await detail.waitFor();
    const statusButtons = detail.locator("button[aria-pressed]");
    assert.equal(await statusButtons.count(), 3);
    const topOffsets = await statusButtons.evaluateAll((buttons) =>
      buttons.map((button) => button.offsetTop),
    );
    assert.equal(new Set(topOffsets).size, 1, "Status actions fit one row");
    assert.equal(await app.locator("[data-feedback-launcher]").count(), 0);
    assert.ok(
      await app.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await app
      .getByText(zh ? "还原布局快照" : "Inspect layout snapshot")
      .click();
    await app.locator("details[open] figure > svg").waitFor();
    assert.match(
      await app.locator("details[open] figure figcaption").innerText(),
      zh ? /滚动位置/ : /Scroll /,
    );
    await app
      .getByRole("button", { name: zh ? "已解决" : "Resolved", exact: true })
      .click();
    await app
      .locator("main button")
      .filter({ hasText: "Correction requested" })
      .filter({ hasText: zh ? "已解决" : "Resolved" })
      .waitFor();
    assert.deepEqual(update, {
      id: payload.id,
      status: "resolved",
      revision: 0,
    });
    await nested.close();
    console.log("Feedback verified", width, locale);
  }
} finally {
  await browser.close();
}
