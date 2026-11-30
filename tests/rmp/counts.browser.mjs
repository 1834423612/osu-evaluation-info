import assert from "node:assert/strict";
import { isolate } from "../ui-review/fixtures.mjs";
import { profile } from "../ui-review/catalog-fixtures.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = process.env.RMP_TEST_BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
try {
  for (const count of [0, 1, 2]) {
    const context = await browser.newContext();
    try {
      await isolate(context, origin, "rmp", "en", new Set());
      await context.route("**/api/rmp/professors?*", (route) =>
        route.fulfill({
          json: {
            profiles: Array.from({ length: count }, (_, index) => ({
              ...profile,
              id: String(index + 1),
              storedReviewCount: count,
            })),
            total: count,
            nextOffset: null,
          },
        }),
      );
      const page = await context.newPage();
      await page.goto(origin + "/rmp");
      await page
        .getByText(count === 1 ? "1 profile" : count + " profiles", {
          exact: true,
        })
        .waitFor();
      const cards = page.locator("[data-rmp-profile]");
      assert.equal(await cards.count(), count);
      if (count > 0)
        await cards
          .first()
          .getByText(count === 1 ? "1 review" : "2 reviews", { exact: true })
          .waitFor();
    } finally {
      await context.close();
    }
  }
  console.log(
    "English RMP counts passed for zero, one and two profiles and their stored reviews.",
  );
} finally {
  await browser.close();
}
