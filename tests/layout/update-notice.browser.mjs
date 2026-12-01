import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { isolate } from "../ui-review/fixtures.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000",
);
const output = process.env.SHELL_TEST_OUTPUT ?? "/tmp/osu-update-notice";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const width of [390, 1280]) {
    const mobile = width < 600;
    const context = await browser.newContext({
      viewport: { width, height: 850 },
      hasTouch: mobile,
      isMobile: mobile,
      reducedMotion: "reduce",
    });
    await isolate(context, base.origin, "catalog", "en", new Set());
    await context.route("**/api/build-info", (route) =>
      route.fulfill({
        json: {
          version: 1,
          build: {
            sha: "f".repeat(40),
            environment: "production",
            timeKind: "commit",
            message: "Catalog update",
            updatedAt: null,
          },
        },
      }),
    );
    const page = await context.newPage();
    await page.goto(base.href);
    const notice = page.locator("[data-update-notice]");
    await notice.waitFor();
    await page.locator(".course-card h2 button").first().click();
    const modal = page.getByRole("dialog").last();
    await modal.waitFor();
    const dismiss = notice.getByRole("button", {
      name: "Dismiss update notice",
    });
    const refresh = notice.getByRole("button", {
      name: "Refresh",
      exact: true,
    });
    await page.screenshot({
      path: output + "/notice-course-" + width + ".png",
    });
    for (const button of [refresh, dismiss]) {
      assert(
        await button.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          );
        }),
        "the notice button receives the pointer above the open course",
      );
    }
    await modal.locator("button:visible").first().focus();
    // Walk the actual modal tab cycle rather than granting focus to the notice.
    const count = await modal.locator("button, a, input, [tabindex]").count();
    let reached = false;
    for (let i = 0; i < count + 4; i++) {
      await page.keyboard.press("Shift+Tab");
      if (await dismiss.evaluate((el) => el === document.activeElement)) {
        reached = true;
        break;
      }
    }
    assert(
      reached,
      "keyboard users can reach the notification inside the modal",
    );
    if (mobile) await dismiss.tap();
    else await page.keyboard.press("Enter");
    await notice.waitFor({ state: "hidden" });
    assert(await modal.isVisible());
    assert(
      await modal.evaluate((el) => el.contains(document.activeElement)),
      "focus stays inside the course",
    );
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
    await context.close();
  }
  console.log(
    "PASS update notice hit testing, touch, keyboard and modal focus",
  );
} finally {
  await browser.close();
}
