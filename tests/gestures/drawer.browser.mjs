import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const out = process.env.PLANNING_TEST_OUTPUT;
if (out) await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [width, locale] of [
    [390, "zh"],
    [320, "en"],
    [768, "en"],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: width === 320 ? "reduce" : "no-preference",
    });
    await isolate(ctx, base, "home", locale, new Set());
    const page = await ctx.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(8000);
    const cdp = await ctx.newCDPSession(page);
    const move = async (type, y, x = width / 2) =>
      cdp.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y ? [{ x, y }] : [],
      });
    const shot = async (label) => {
      if (out)
        await page.screenshot({
          path: out + "/" + locale + width + "-" + label + ".png",
        });
    };
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page
      .locator(".course-card [data-analytics-action=course_open]")
      .first()
      .click({ timeout: 30000 });
    const sheet = page.locator("[data-slot=drawer-content]").first(),
      grip = sheet.locator("[data-slot=drawer-handle]");
    await grip.waitFor();
    const description = await grip.getAttribute("aria-describedby");
    assert(description);
    const instructions = await page
      .locator('[id="' + description + '"]')
      .textContent();
    assert.match(
      instructions,
      locale === "zh" ? /上箭头.*下箭头.*回车/ : /Up arrow.*Down arrow.*Enter/,
    );
    await page.locator("[data-class-number]").first().waitFor();
    const rect = () => sheet.boundingBox();
    await page.waitForTimeout(500);
    const initial = await rect();
    console.log(width, "initial", initial);
    assert(Math.abs(initial.height - 633) < 4);
    const y = initial.y + 15;
    await move("touchStart", y);
    for (let i = 1; i <= 6; i++) {
      await move("touchMove", y - i * 8);
      await page.waitForTimeout(50);
    }
    const mid = await rect();
    console.log("mid", mid);
    assert(mid.y < initial.y - 35 && mid.y > initial.y - 60);
    await shot("drag");
    await move("touchCancel");
    await page.waitForTimeout(330);
    assert(Math.abs((await rect()).y - initial.y) < 2);

    if (width !== 320) {
      // Hold the real snap animation at an intermediate frame. Dispatching
      // the next drag against a wall-clock timeout would race slow CI hosts.
      await grip.evaluate((handle) => {
        handle.addEventListener(
          "pointerup",
          () => {
            const motion = handle
              .closest("[data-slot=drawer-content]")
              .getAnimations()
              .find((a) => a.effect?.getKeyframes().some((f) => f.maxHeight));
            if (motion) {
              motion.pause();
              motion.currentTime = 24;
            }
          },
          { once: true },
        );
      });
      await move("touchStart", y);
      await move("touchMove", y - 88);
      await move("touchEnd");
      const paused = await rect();
      assert(paused.y > 20 && paused.y < initial.y - 75, "snap is in flight");
      await move("touchStart", paused.y + 14);
      await move("touchMove", paused.y + 30);
      const reversed = await rect();
      assert(
        Math.abs(reversed.y - paused.y - 16) < 3,
        "reversing mid-snap tracks the finger from the visible position",
      );
      await move("touchCancel");
      await page.waitForTimeout(330);
      assert((await rect()).height >= 842, "cancel resumes the original snap");
    }
    await grip.focus();
    await page.keyboard.press("ArrowDown");
    assert(Math.abs((await rect()).height - initial.height) < 3);
    await page.keyboard.press("ArrowDown");
    assert(await sheet.isVisible(), "Down at compact height never dismisses");
    await page.keyboard.press("ArrowUp");
    assert((await rect()).height >= 842, "Up expands the drawer");
    await page.keyboard.press("ArrowDown");
    assert(Math.abs((await rect()).height - initial.height) < 3);
    assert(await grip.evaluate((el) => document.activeElement === el));

    const swipe = async (y, delta) => {
      await move("touchStart", y);
      for (let i = 1; i <= 10; i++)
        await move("touchMove", y + (delta * i) / 10);
      await move("touchEnd");
      await page.waitForTimeout(330);
    };
    await swipe(510, -160);
    assert((await rect()).height >= 842, "body swipe expands to full height");
    await shot("full");
    await swipe(610, -155);
    const scrolled = await sheet.evaluate((el) =>
      [...el.querySelectorAll("*")].some((n) => n.scrollTop > 10),
    );
    assert(scrolled, "full height content can scroll");
    await sheet.evaluate((el) =>
      el.querySelectorAll("*").forEach((n) => {
        if (n.scrollTop) n.scrollTop = 0;
      }),
    );
    await swipe(325, 172);
    assert(
      Math.abs((await rect()).y - initial.y) < 3,
      "one pull collapses without dismissing",
    );
    await swipe(initial.y + 14, 118);
    await sheet.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    await ctx.close();
    console.log("PASS drawer", width, locale);
  }
} finally {
  await browser.close();
}
