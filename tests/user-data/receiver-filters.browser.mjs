import assert from "node:assert/strict";
import { snapshot } from "./fixtures.mjs";
import { isolate, date } from "../ui-review/fixtures.mjs";
import { localOrigin, routes } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
async function verifySharedDetailHistory() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await isolate(context, origin, "share-preview", "en", new Set());
  const page = await context.newPage();
  const shared = structuredClone(snapshot);
  shared.items[1].payload.courseTitle = "Section snapshot title";
  // Keep the chosen snapshot visible even after the normal live roster refresh.
  await page.route("**/api/catalog/course?*", (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  let available = true;
  await page.route("**/api/shares/read", (route) =>
    route.fulfill(
      available
        ? { json: { snapshot: shared, visibility: "public", expiresAt: null } }
        : { status: 410, json: {} },
    ),
  );
  const pathname = routes.find(([name]) => name === "share-preview")[1];
  await page.goto(origin + pathname);
  const section = page
    .locator('li[data-kind="section"]')
    .getByRole("button", { name: /^Preview / });
  const panel = page.locator(".course-detail-panel, .course-detail-drawer");
  const title = panel.getByText("Section snapshot title", { exact: true });
  await section.click();
  await title.waitFor();
  const detail = new URL(page.url());
  await page.reload();
  await title.waitFor({ timeout: 10000 });
  await page.goBack();
  await panel.waitFor({ state: "hidden" });
  assert.equal(new URL(page.url()).searchParams.has("course"), false);
  await page.goForward();
  await title.waitFor();
  await panel.getByRole("tab", { name: "Syllabus", exact: true }).click();
  await page.reload();
  await title.waitFor();
  assert.equal(
    await panel
      .getByRole("tab", { name: "Syllabus", exact: true })
      .getAttribute("aria-selected"),
    "true",
  );
  assert.equal(
    new URL(page.url()).searchParams.get("focusSection"),
    shared.items[1].payload.section.classNumber,
  );
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "hidden" });

  const legacy = new URL(detail);
  legacy.searchParams.delete("sharedItem");
  legacy.searchParams.delete("focusSection");
  await page.goto(legacy.href);
  await panel
    .getByText(shared.items[0].payload.title, { exact: true })
    .waitFor();
  for (const [key, value] of [
    ["course", "not-shared"],
    ["focusSection", "other-section"],
    ["sharedItem", "9999"],
    ["term", "wrong-term"],
  ]) {
    const unknown = new URL(detail);
    unknown.searchParams.set(key, value);
    await page.goto(unknown.href);
    await section.waitFor();
    assert.equal(await panel.count(), 0, "unavailable " + key);
  }
  available = false;
  await page.goto(detail.href);
  await page.getByText(/This share expired/).waitFor();
  assert.equal(await panel.count(), 0, "expired share");
  await context.close();
  console.log(
    "Shared item identity and selected tab survive reload and forward. Missing or expired items stay closed.",
  );
}
try {
  await verifySharedDetailHistory();
  for (const name of ["share-preview", "transfer-receive"]) {
    const path = routes.find(([id]) => id === name)[1];
    for (const width of [320, 390]) {
      for (const locale of ["en", "zh"]) {
        const context = await browser.newContext({
          viewport: { width, height: 844 },
          hasTouch: true,
          locale: locale === "zh" ? "zh-CN" : "en-US",
          reducedMotion: "reduce",
        });
        await isolate(context, origin, name, locale, new Set());
        const page = await context.newPage();
        await page.clock.setFixedTime(new Date(date));
        await page.goto(origin + path);
        if (name === "transfer-receive")
          await page
            .getByRole("button", { name: /Receive favorites|接收收藏/ })
            .click();
        const options = page
          .getByRole("radiogroup", {
            name: locale === "en" ? "Content types" : "内容类型",
          })
          .getByRole("radio");
        await options.first().waitFor();
        assert.equal(await options.count(), 5);
        const rowTops = await options.evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().top),
        );
        assert(Math.max(...rowTops) - Math.min(...rowTops) < 2);
        for (const item of await options.all()) {
          await item.scrollIntoViewIfNeeded();
          const inside = await item.evaluate((el) => {
            const button = el.getBoundingClientRect(),
              count = el.querySelector("small").getBoundingClientRect();
            return (
              button.left >= 0 &&
              button.right <= innerWidth + 1 &&
              count.left >= button.left - 1 &&
              count.right <= button.right + 1
            );
          });
          assert(
            inside,
            `${name} ${width}px ${locale}: ${await item.innerText()}`,
          );
        }
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        );
        await options.nth(3).click();
        assert.equal(await options.nth(3).getAttribute("aria-checked"), "true");
        await context.close();
      }
    }
  }
  console.log(
    "Eight receiving views fit their content-type counts and allow filtering.",
  );
} finally {
  await browser.close();
}
