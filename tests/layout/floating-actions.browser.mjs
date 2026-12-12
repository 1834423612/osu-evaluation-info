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
        const coversNames = await top.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const names = document
            .querySelector("#long-instructor-test p")
            .getBoundingClientRect();
          return (
            names.right > rect.left &&
            names.left < rect.right &&
            names.top < rect.bottom &&
            names.bottom > rect.top
          );
        });
        assert.equal(
          coversNames,
          false,
          "the return-to-top button covers instructor names",
        );
        // A tiny nested score at the right end of the line can fall
        // between the corner probes, even with the rest of the row in view.
        await page.evaluate(() => {
          const row = document.querySelector("#long-instructor-test p");
          row.style.cssText =
            "position:absolute;bottom:16px;right:16px;width:80px;height:42px;" +
            "display:flex;align-items:center;justify-content:flex-end;padding-right:5px;font-size:14px;line-height:18px;margin:0";
          const score = document.createElement("span");
          score.textContent = "4";
          row.replaceChildren(score);
        });
        await page.waitForTimeout(450);
        assert.equal(
          await top.evaluate((button) => {
            const a = button.getBoundingClientRect();
            const b = document
              .querySelector("#long-instructor-test p span")
              .getBoundingClientRect();
            return (
              b.right > a.left &&
              b.left < a.right &&
              b.bottom > a.top &&
              b.top < a.bottom
            );
          }),
          false,
          "the return-to-top button covers a nested course score",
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
