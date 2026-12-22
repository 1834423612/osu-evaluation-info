import assert from "node:assert/strict";
import { profile } from "../ui-review/catalog-fixtures.mjs";
import { isolate, fixtureResponse } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.NAV_TEST_BASE_URL ?? "http://localhost:3000",
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, height, locale] of [
    [1366, 768, "en"],
    [1440, 940, "en"],
    [390, 844, "zh"],
    [320, 690, "en"],
    [320, 844, "zh"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 600,
      reducedMotion: "reduce",
    });
    await isolate(context, origin, "rmp", locale, new Set());
    const profiles = Array.from({ length: 14 }, (_, n) => ({
      ...profile,
      id: String(701 + n),
      name: "Morgan Bell " + (n + 1),
    }));
    await context.route("**/api/rmp/professors?*", (route) =>
      route.fulfill({
        json: { profiles, total: profiles.length, nextOffset: null },
      }),
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/rmp", { waitUntil: "networkidle" });
    const save = page
      .locator('[data-rmp-profile="707"]')
      .getByRole("button", { name: /^(Save |收藏 )/ });
    const bubble = page.locator("[data-feedback-launcher]");
    await bubble.waitFor();
    await save.evaluate(
      (node, y) => {
        const box = node.getBoundingClientRect();
        window.scrollBy({
          top: box.top + box.height / 2 - y,
          behavior: "instant",
        });
      },
      height - (width < 640 ? 106 : 86),
    );
    await page.waitForTimeout(350);
    const point = await save.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      return { x, y, hit: node.contains(document.elementFromPoint(x, y)) };
    });
    assert(
      point.hit,
      width + "px: a floating action covers the faculty bookmark",
    );
    const obscured = await bubble.evaluate((launcher) => {
      const edge = launcher.getBoundingClientRect();
      return [...document.querySelectorAll("[data-rmp-profile] button")]
        .filter((button) => {
          const r = button.getBoundingClientRect();
          return (
            r.left < edge.right &&
            r.right > edge.left &&
            r.top < edge.bottom &&
            r.bottom > edge.top
          );
        })
        .map((button) => button.getAttribute("aria-label"));
    });
    assert.deepEqual(
      obscured,
      [],
      width + "px: the launcher overlaps the edge of a result action",
    );
    if (width < 640) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
    await page
      .locator("[data-save-collection-picker]")
      .waitFor({ timeout: 5000 });
    assert.equal(await page.locator("[data-feedback-editor]").count(), 0);
    await page.keyboard.press("Escape");
    await page
      .locator("[data-save-collection-picker]")
      .waitFor({ state: "hidden" });
    await bubble.click();
    await page.locator("[data-feedback-editor]").waitFor({ timeout: 4000 });
    await page.keyboard.press("Escape");
    await page.locator("[data-feedback-editor]").waitFor({ state: "hidden" });
    if (width < 640) {
      await page.goto(origin, { waitUntil: "networkidle" });
      if (width === 390) {
        // Place two instructor names at the usual return-to-top position.
        // This is ordinary text, with no button role or explicit obstacle flag.
        await page.evaluate(() => {
          const space = document.createElement("div");
          space.id = "long-instructor-test";
          space.style.cssText = "height:1700px;flex:none;position:relative";
          const names = document.createElement("p");
          names.textContent = "Alex Riverstone、Taylor Stonebranch";
          names.style.cssText =
            "position:absolute;right:22px;bottom:28px;font-size:14px;line-height:18px;margin:0";
          space.append(names);
          document.body.append(space);
          space.scrollIntoView({ block: "end", behavior: "instant" });
        });
        const top = page.locator("[data-scroll-top]");
        await top.waitFor();
        await page.waitForTimeout(450);
        const corner = { x: width - 58, y: height - 58, width: 42, height: 42 };
        assert.deepEqual(
          await top.boundingBox(),
          corner,
          "ordinary text cannot move back to top",
        );
        const stable = await bubble.boundingBox();
        await page.evaluate(() => {
          const row = document.querySelector("#long-instructor-test p");
          row.dataset.floatingObstacle = "";
          row.style.cssText =
            "position:absolute;right:0;bottom:0;height:380px;width:100%";
          row.innerHTML =
            "<button style='position:absolute;bottom:24px;right:20px'>4</button>";
        });
        for (const offset of [-120, 48, 72]) {
          await page.evaluate(
            (y) => window.scrollBy({ top: y, behavior: "instant" }),
            offset,
          );
          await page.waitForTimeout(210);
          assert.deepEqual(
            await top.boundingBox(),
            corner,
            "a scrolling card cannot move back to top",
          );
          assert.deepEqual(
            await bubble.boundingBox(),
            stable,
            "a scrolling card cannot move feedback",
          );
        }
        await page.evaluate(() => {
          const bar = document.createElement("div");
          bar.id = "fixed-widget";
          bar.style.cssText =
            "position:fixed;bottom:0;right:0;height:78px;width:140px;z-index:140";
          document.body.append(bar);
        });
        await page.waitForFunction(
          () =>
            document.querySelector("[data-scroll-top]")?.getBoundingClientRect()
              .bottom <=
            innerHeight - 90,
        );
        await page.locator("#fixed-widget").evaluate((el) => el.remove());
        await page.waitForFunction(
          () =>
            document.querySelector("[data-scroll-top]")?.getBoundingClientRect()
              .bottom ===
            innerHeight - 16,
        );
        await top.tap();
        await page.waitForFunction(() => window.scrollY < 2);
        await page.evaluate(() =>
          document.querySelector("#long-instructor-test").remove(),
        );
      }
      const status = page.locator(".source-status").first();
      await status.waitFor();
      if (width === 320 && locale === "zh") {
        // Pin the line to the launcher's resting height, even when the
        // fixture has fewer banners than a populated local catalog.
        const heightWithStatus = await status.evaluate((node) =>
          Math.round(node.getBoundingClientRect().top + 108),
        );
        await page.setViewportSize({ width, height: heightWithStatus });
        await page.waitForTimeout(420);
        const textCovered = await status.evaluate((node) => {
          const edge = document
            .querySelector("[data-feedback-launcher]")
            .getBoundingClientRect();
          const range = new Range();
          range.selectNodeContents(node);
          return Array.from(range.getClientRects()).some(
            (r) =>
              r.left < edge.right &&
              r.right > edge.left &&
              r.top < edge.bottom &&
              r.bottom > edge.top,
          );
        });
        assert.equal(
          textCovered,
          false,
          "the feedback launcher covers the catalog sync status",
        );
        await page.setViewportSize({ width, height });
      }
      await page.locator(".course-card h2 button").first().click();
      const drawer = page.locator('[role="dialog"][data-state="open"]').last();
      await drawer.getByText("Calculus I", { exact: true }).first().waitFor();
      const tools = drawer.locator("[data-debug-tools] button").first();
      if (await page.locator("[data-debug-tools]").count()) {
        await tools.waitFor();
        await page.waitForTimeout(500);
        const covered = await drawer.evaluate((host) => {
          const button = host
            .querySelector("[data-debug-tools] button")
            .getBoundingClientRect();
          const labels = host.querySelectorAll(
            "h1,h2,h3,button,input,textarea",
          );
          return [...labels]
            .filter((el) => !el.closest("[data-debug-tools]"))
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return (
                r.width &&
                r.height &&
                r.left < button.right &&
                r.right > button.left &&
                r.top < button.bottom &&
                r.bottom > button.top
              );
            })
            .map((el) => el.textContent.slice(0, 45));
        });
        assert.deepEqual(
          covered,
          [],
          width + "px: DEV trigger covers title or action",
        );
        await tools.click();
        await drawer.locator("[data-debug-tools][data-expanded]").waitFor();
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
        assert.equal(
          await drawer.isVisible(),
          true,
          "Escape in DEV should leave course details open",
        );
        assert.equal(
          await tools.getAttribute("aria-expanded"),
          "false",
          "Escape collapses DEV before the current modal",
        );
        assert.equal(
          await tools.evaluate((el) => document.activeElement === el),
          true,
        );
        await page.keyboard.press("Escape");
        await drawer.waitFor({ state: "hidden", timeout: 3000 });
      }
    }
    if (width === 390 || width === 1366)
      await dragLaunchers(page, width, height);
    assert.deepEqual(errors, []);
    console.log(width, locale, "floating controls and bookmarks passed");
    await context.close();
  }
  // A one-digit total can sit between the launcher's edge and center.
  // Use a real ranking row and place it at the default phone dock height.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await isolate(context, origin, "admin-statistics", "zh", new Set());
  await context.route("**/api/admin/analytics?*", (route) => {
    const response = fixtureResponse(
      new URL(route.request().url()),
      "admin-statistics",
    );
    return route.fulfill({
      json: {
        ...response.json,
        searches: ["CSE 2221", "MATH 1151", "PSYCH 9999"].map((query) => ({
          query,
          submissions: "1",
        })),
      },
    });
  });
  const page = await context.newPage();
  await page.goto(origin + "/admin/statistics", { waitUntil: "networkidle" });
  const count = page
    .locator("li")
    .filter({ hasText: "PSYCH 9999" })
    .locator("strong");
  await count.waitFor({ timeout: 6000 });
  const height = await count.evaluate((el) =>
    Math.round(
      el.getBoundingClientRect().top +
        el.getBoundingClientRect().height / 2 +
        106,
    ),
  );
  await page.setViewportSize({ width: 390, height });
  await page.waitForTimeout(450);
  assert.equal(
    await count.evaluate((el) => {
      const number = el.getBoundingClientRect();
      const dock = document
        .querySelector("[data-feedback-launcher]")
        .getBoundingClientRect();
      return (
        number.right > dock.left &&
        number.left < dock.right &&
        number.bottom > dock.top &&
        number.top < dock.bottom
      );
    }),
    false,
    "the feedback launcher covers a single-digit search count",
  );
  console.log("Phone leaderboard counts remain visible");
  // A continuous stack of full-width clickable results leaves no safe gap
  // between rows. Their scores and disclosure icons must stay in reach.
  await context.route("**/api/popular?*", (route) => {
    const response = fixtureResponse(new URL(route.request().url()), "popular");
    return route.fulfill({
      json: {
        ...response.json,
        items: Array.from({ length: 20 }, (_, index) => ({
          ...response.json.items[0],
          key: String(index),
        })),
      },
    });
  });
  await page.setViewportSize({ width: 768, height: 940 });
  await page.goto(origin + "/popular", { waitUntil: "networkidle" });
  await page.locator("main li button").nth(9).waitFor({ timeout: 6000 });
  for (const width of [768, 390, 1280, 1536]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() =>
      window.scrollTo({ top: 530, behavior: "instant" }),
    );
    await page.waitForTimeout(440);
    assert.equal(
      await page.locator("[data-feedback-launcher]").evaluate((button) => {
        const dock = button.getBoundingClientRect();
        return [...document.querySelectorAll("main li button")].some((row) => {
          const rect = row.getBoundingClientRect();
          return (
            rect.right > dock.left &&
            rect.bottom > dock.top &&
            rect.top < dock.bottom
          );
        });
      }),
      false,
      width + "px: the feedback launcher covers a discovery row",
    );
  }
  console.log("Course discovery rows clear the dock");
  await context.close();
} finally {
  await browser.close();
}

async function dragLaunchers(page, width, height) {
  const dev = page.locator("[data-debug-tools] button").first();
  const feedback = page.locator("[data-feedback-launcher]");
  const touch = width < 640 ? await page.context().newCDPSession(page) : null;
  const send = (type, x, y) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
  const targets = [feedback];
  if (await dev.isVisible()) targets.push(dev);
  const center = (box) => [box.x + box.width / 2, box.y + box.height / 2];
  for (const item of targets) {
    await item.click({ trial: true, timeout: 3500 });
    const before = await item.boundingBox();
    const x = width * (item === dev ? 0.65 : 0.35),
      y = height * 0.5;
    if (touch) {
      await send("touchStart", ...center(before));
      await send("touchMove", x, y);
      assert.notDeepEqual(
        await item.boundingBox(),
        before,
        "touch drag leaves the edge",
      );
      await send("touchCancel");
      assert.deepEqual(
        await item.boundingBox(),
        before,
        "pointercancel restores the previous position",
      );
    }
    await page.mouse.move(...center(before));
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 5 });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    assert.deepEqual(
      await item.boundingBox(),
      before,
      "Escape cancels the drag",
    );
    await item.focus();
    await page.keyboard.press(
      before.x < width / 2 ? "ArrowRight" : "ArrowLeft",
    );
    assert.notDeepEqual(
      await item.boundingBox(),
      before,
      "keyboard repositioning",
    );
    await page.keyboard.press("Escape");
    assert.deepEqual(
      await item.boundingBox(),
      before,
      "cancel keyboard repositioning",
    );
    if (touch) {
      await send("touchStart", ...center(before));
      await send("touchMove", x, y);
      await send("touchEnd");
    } else {
      await page.mouse.move(...center(before));
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 5 });
      await page.mouse.up();
    }
    const moved = await item.boundingBox();
    assert(
      Math.abs(center(moved)[0] - x) < 3 && Math.abs(center(moved)[1] - y) < 3,
      "drag follows the pointer",
    );
    assert.equal(
      await page
        .locator("[data-feedback-editor],[data-debug-tools][data-expanded]")
        .count(),
      0,
    );
    await page.waitForTimeout(1800);
    assert.deepEqual(
      await item.boundingBox(),
      moved,
      "do not dock while recently moved",
    );
    await page.waitForTimeout(1120);
    const docked = await item.boundingBox();
    assert(
      item === dev ? width - docked.x - docked.width <= 12 : docked.x <= 12,
      "snap to nearest side",
    );
    await item.focus();
    await page.keyboard.press("Enter");
    const panel = page.locator(
      item === dev
        ? "[data-debug-tools][data-expanded]"
        : "[data-feedback-editor]",
    );
    await panel.waitFor({ timeout: 3500 });
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden", timeout: 3500 });
  }
  await touch?.detach();
}
