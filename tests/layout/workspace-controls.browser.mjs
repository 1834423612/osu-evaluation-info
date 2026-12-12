import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.NAV_TEST_BASE_URL ?? "http://localhost:3000",
);
const output = process.env.NAV_TEST_OUTPUT ?? ".cache/workspace-controls";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const width of [320, 390, 919, 920, 1440]) {
    for (const locale of ["en", "zh"]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        hasTouch: width < 640,
        isMobile: width < 640,
        reducedMotion: "reduce",
      });
      await isolate(context, origin, "account-guest", locale, new Set());
      const page = await context.newPage();
      await page.goto(origin + "/account");
      const methods = page.getByRole("radiogroup", {
        name: locale === "zh" ? "登录方式" : "Sign-in method",
      });
      const password = methods.getByRole("radio").first();
      await password.waitFor();
      assert.equal(await password.getAttribute("aria-checked"), "true");
      await password.focus();
      await page.keyboard.press("ArrowRight");
      const passkey = methods.getByRole("radio").nth(1);
      await passkey.locator(":scope:focus").waitFor();
      await page.keyboard.press("Space");
      assert.equal(await passkey.getAttribute("aria-checked"), "true");
      assert.equal(
        await methods.getByRole("radio", { checked: true }).count(),
        1,
      );
      const access = page.getByRole("radiogroup", {
        name: locale === "zh" ? "账号入口" : "Account access",
      });
      await access.getByRole("radio").nth(1).click();
      await page
        .getByRole("heading", {
          name: locale === "zh" ? "创建账号" : "Create an account",
        })
        .waitFor();
      assert.equal(await methods.count(), 0);
      await access.getByRole("radio").first().click();
      await methods.waitFor();
      await page.screenshot({
        path: join(output, `account-${locale}-${width}.png`),
      });
      await page.goto(origin + "/history");
      const kinds = page.getByRole("radiogroup", {
        name: locale === "zh" ? "记录类型" : "Activity type",
      });
      const viewed = kinds.getByRole("radio").last();
      await viewed.waitFor();
      if (width < 640) {
        for (const choice of await kinds.getByRole("radio").all()) {
          const box = await choice.boundingBox();
          assert.ok(box);
          // Tap near the lower edge to exercise the full compact target.
          await choice.tap({ position: { x: 8, y: box.height - 4 } });
          assert.equal(await choice.getAttribute("aria-checked"), "true");
        }
      } else {
        await viewed.click();
      }
      assert.equal(await viewed.getAttribute("aria-checked"), "true");
      assert.equal(
        await kinds.getByRole("radio", { checked: true }).count(),
        1,
      );
      // A phone can scroll the strip; each choice must fit when brought into view.
      const choices = kinds.getByRole("radio");
      const stacked = width >= 920;
      const positions = [];
      const boxes = [];
      for (const choice of await choices.all()) {
        await choice.scrollIntoViewIfNeeded();
        const box = await choice.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1);
        assert.ok(box.width >= 36 && box.height >= 36);
        const metrics = await choice.evaluate((el) => ({
          label: el.textContent,
          width: el.clientWidth,
          contentWidth: el.scrollWidth,
          flex: getComputedStyle(el).flex,
          viewport: window.innerWidth,
        }));
        assert(
          metrics.contentWidth <= metrics.width + 1,
          JSON.stringify(metrics),
        );
        positions.push(stacked ? box.x : box.y);
        boxes.push(box);
      }
      assert(Math.max(...positions) - Math.min(...positions) < 2);
      if (stacked) {
        for (let i = 1; i < boxes.length; i++) {
          assert(boxes[i].y >= boxes[i - 1].y + boxes[i - 1].height);
          assert(Math.abs(boxes[i].width - boxes[0].width) < 2);
        }
      }
      const prior = choices.nth(1);
      await viewed.focus();
      await page.keyboard.press(stacked ? "ArrowUp" : "ArrowLeft");
      await prior.locator(":scope:focus").waitFor();
      await page.keyboard.press("Space");
      assert.equal(await prior.getAttribute("aria-checked"), "true");
      await page.keyboard.press(stacked ? "ArrowDown" : "ArrowRight");
      await viewed.locator(":scope:focus").waitFor();
      await page.keyboard.press("Space");
      assert.equal(await viewed.getAttribute("aria-checked"), "true");
      const active = await viewed.boundingBox();
      assert(active && active.x >= 0 && active.x + active.width <= width + 1);
      await page.screenshot({
        path: join(output, `history-${locale}-${width}.png`),
      });
      await context.close();
    }
  }
  console.log(
    "10 bilingual account and history layouts passed keyboard, selection, flow and bounds checks",
  );
} finally {
  await browser.close();
}
