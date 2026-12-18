import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { snapshot } from "./fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const output =
  process.env.USER_DATA_SCREENSHOT_DIR ?? ".cache/share-transfer-codes";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const id = "12345678-1234-4234-8234-123456789abc";
try {
  for (const [width, locale] of [
    [1440, "en"],
    [390, "zh"],
    [320, "en"],
  ]) {
    for (const transfer of [false, true]) {
      const name = transfer ? "transfer" : "share";
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
        hasTouch: width < 600,
      });
      await isolate(context, origin, name, locale, new Set());
      const page = await context.newPage();
      const errors = [],
        requests = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const capture = async (kind) => {
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          kind + " overflow",
        );
        await page.screenshot({
          animations: "disabled",
          path: join(output, `${name}-${kind}-${width}-${locale}.png`),
        });
      };
      await page.route(
        transfer ? "**/api/transfers/request" : "**/api/shares/resolve",
        (route) => {
          const body = route.request().postDataJSON();
          requests.push(body);
          return route.fulfill({
            json: transfer
              ? { id, pairId: "device", challenge: "308" }
              : { id },
          });
        },
      );
      let approved = false;
      const actions = [];
      if (transfer)
        await page.route("**/api/transfers/" + id, (route) => {
          const body = route.request().postDataJSON();
          if (body.action === "status")
            return route.fulfill({ json: { approved, available: true } });
          actions.push(body);
          if (body.action === "claim")
            return route.fulfill({
              json: { snapshot, claim: "fixture-receipt" },
            });
          if (actions.length === 2)
            return route.fulfill({ status: 503, json: { error: "retry" } });
          return route.fulfill({ json: { ok: true } });
        });
      await page.goto(origin + "/" + name);
      const input = page.getByRole("textbox", {
        name: transfer
          ? locale === "zh"
            ? "配对码"
            : "Pairing code"
          : locale === "zh"
            ? "分享码"
            : "Share code",
        exact: true,
      });
      const submit = page.getByRole("button", {
        name: transfer
          ? /Request transfer|请求接收/
          : /Open collection|打开清单/,
      });
      await input.waitFor();
      await page.waitForLoadState("networkidle");
      assert.equal(await input.getAttribute("inputmode"), "numeric");
      assert.equal(await input.getAttribute("autocomplete"), "one-time-code");
      await capture("ready");
      await input.fill("0123");
      assert(await submit.isDisabled());
      await input.press("Backspace");
      assert.equal(await input.inputValue(), "012");
      await input.evaluate((el) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData("text/plain", "012-345");
        el.dispatchEvent(
          new ClipboardEvent("paste", {
            bubbles: true,
            cancelable: true,
            clipboardData,
          }),
        );
      });
      assert.equal(await input.inputValue(), "012345");
      assert(await submit.isEnabled());
      const slots = input.locator("+ div > span");
      await input.press("End");
      await input.press("ArrowLeft");
      await input.press("ArrowLeft");
      assert.equal(await input.evaluate((el) => el.selectionStart), 4);
      assert.equal(
        await slots.nth(4).getAttribute("data-active"),
        "true",
        "Arrow navigation follows the text caret",
      );
      await input.press("Shift+ArrowLeft");
      assert.equal(await slots.nth(3).getAttribute("data-active"), "true");
      await input.press("3");
      assert.equal(await input.inputValue(), "012345");
      const third = await slots.nth(2).boundingBox();
      if (width < 600)
        await page.touchscreen.tap(
          third.x + third.width / 2,
          third.y + third.height / 2,
        );
      else
        await page.mouse.click(
          third.x + third.width / 2,
          third.y + third.height / 2,
        );
      assert.deepEqual(
        await input.evaluate((el) => [el.selectionStart, el.selectionEnd]),
        [2, 3],
      );
      await input.press("8");
      assert.equal(await input.inputValue(), "018345");
      await input.fill("012345");
      assert.equal(
        await input.evaluate((el) => document.activeElement === el),
        true,
      );
      await capture("code");
      if (transfer) await submit.click();
      else await input.press("Enter");
      await page.waitForURL(origin + "/" + name + "/" + id);
      assert.deepEqual(requests, [{ code: "012345" }]);
      if (transfer) {
        await page.getByText("308", { exact: true }).waitFor();
        assert(
          await page
            .getByRole("button", { name: /Receive favorites|接收收藏/ })
            .isDisabled(),
        );
      } else {
        await page
          .getByRole("button", { name: /Save selected|转存所选/ })
          .waitFor();
      }
      await capture("preview");
      if (transfer) {
        approved = true;
        await page.evaluate(() =>
          window.dispatchEvent(new Event("course-atlas:transfer-change")),
        );
        await page
          .getByRole("button", { name: /Receive favorites|接收收藏/ })
          .click();
        await page
          .getByRole("checkbox", { name: /Select this view|全选当前列表/ })
          .uncheck();
        await page
          .locator("li[data-kind=course]")
          .getByRole("checkbox")
          .check();
        const save = page.getByRole("button", {
          name: /Save selected · 1|转存所选 · 1/,
        });
        await save.waitFor();
        await capture("selection");
        await save.click();
        await page
          .getByRole("button", {
            name: /Confirm completion again|重新确认完成/,
          })
          .click();
        await page
          .getByRole("link", { name: /Open saved favorites|查看收藏/ })
          .waitFor();
        assert.deepEqual(actions, [
          { action: "claim", pairId: "device" },
          { action: "ack", claim: "fixture-receipt" },
          { action: "ack", claim: "fixture-receipt" },
        ]);
      } else {
        const search = page.getByRole("searchbox", {
          name: /Search shared contents|搜索分享内容/,
        });
        await search.fill("Calclus");
        await page.locator("li[data-kind=course]").waitFor();
        assert.equal(await page.locator("li[data-kind=instructor]").count(), 0);
        await search.fill("12345");
        await page.getByText(/outside this view|当前列表外/).waitFor();
        await page
          .getByRole("button", { name: /Clear search|清空搜索/ })
          .click();
        assert.equal(await search.inputValue(), "");
      }
      assert.deepEqual(errors, []);
      await context.close();
      console.log("Code entry passed", name, width, locale);
    }
  }
} finally {
  await browser.close();
}
