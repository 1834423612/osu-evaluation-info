import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const base = localOrigin(
  process.env.GUIDE_TEST_BASE_URL ?? "http://localhost:3000",
);
const output =
  process.env.GUIDE_TEST_OUTPUT ?? ".cache/reference-dialog-actions";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const width of [390, 1440]) {
    for (const route of ["saved", "planning"]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
        hasTouch: width === 390,
      });
      await isolate(context, base, route, "en", new Set());
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base + "/" + route);
      const opener =
        route === "saved"
          ? page.locator('[data-analytics-action="course_open"]').first()
          : page
              .getByRole("button", { name: "MATH 1151", exact: true })
              .first();
      await opener.click();
      const outer = page.getByRole("dialog").last();
      const ratings = outer.getByRole("tab", {
        name: route === "saved" ? "Evaluations & trends" : "Evaluations",
        exact: true,
      });
      await ratings.click();
      const trigger = outer.locator('[data-reference-info="scoring"]').first();
      // These hit tests must use trusted clicks; the previous overlay covered the
      // nested panel even when Playwright's visibility check returned true.
      await trigger.click();
      const help = page.locator("[data-reference-drawer]");
      await help.getByText("Show the calculation", { exact: true }).click();
      assert(await help.getByRole("math").isVisible());
      for (const [label, path] of [
        ["Project · Data and methods", "/methodology"],
        ["Open the full guide", "/reference#scoring"],
      ]) {
        const link = help.getByRole("link", { name: label, exact: true });
        const [popup] = await Promise.all([
          page.waitForEvent("popup"),
          link.click(),
        ]);
        await popup.waitForURL(base + path);
        await popup.close();
      }
      await page.screenshot({
        path: join(output, `${route}-explanation-${width}.png`),
      });
      await help.getByRole("button", { name: "Close explanation" }).click();
      await help.waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.activeElement?.matches('[data-reference-info="scoring"]'),
      );
      await trigger.click();
      await page.keyboard.press("Escape");
      await help.waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.activeElement?.matches('[data-reference-info="scoring"]'),
      );
      if (route === "planning") {
        const folders = outer
          .getByRole("button", { name: /Edit saved folders/ })
          .first();
        await folders.click();
        await page
          .getByRole("button", { name: "Remove from favorites", exact: true })
          .click();
        const undo = outer.getByRole("button", { name: "Undo", exact: true });
        await undo.click();
        await folders.waitFor();
        assert.equal(await folders.getAttribute("aria-pressed"), "true");
      }
      await outer
        .getByRole("button", {
          name: route === "planning" ? "Close" : "Close course details",
          exact: true,
        })
        .filter({ visible: true })
        .last()
        .click();
      await page.waitForFunction(
        () => !document.querySelector('[role="dialog"][data-state="open"]'),
      );
      await page.waitForFunction(
        (node) => node === document.activeElement,
        await opener.elementHandle(),
        { timeout: 3500 },
      );
      if (route === "saved" && width === 390) {
        let requests = 0;
        let shares = null;
        let release;
        const gate = new Promise((resolve) => {
          release = resolve;
        });
        await context.route("**/api/shares", async (request) => {
          requests++;
          await gate;
          if (shares !== null) return request.fulfill({ json: { shares } });
          return request.fulfill({
            status: 503,
            json: { error: "unavailable" },
          });
        });
        const links = page.getByRole("button", {
          name: "Shared links",
          exact: true,
        });
        await links.click();
        const manager = page.getByRole("dialog", {
          name: "Shared collections",
        });
        const notice = manager
          .getByRole("status")
          .filter({ hasText: "Sharing service unavailable." });
        const empty = manager.getByText("No shared links yet.", {
          exact: true,
        });
        const totals = manager
          .locator("span > strong")
          .filter({ hasText: /^\d+$/ });
        await manager.getByText("Loading…", { exact: true }).waitFor();
        assert.equal(await empty.count(), 0);
        assert.equal(await totals.count(), 0);
        release();
        await notice.waitFor();
        await manager.getByRole("alert").waitFor();
        assert.equal(await totals.count(), 0);
        assert.equal(await empty.count(), 0);
        await page.screenshot({
          path: join(output, "saved-sharing-unavailable-390.png"),
        });
        const handle = manager.getByRole("button", { name: "Drag to close" });
        const centerHits = (locator) =>
          locator.evaluate((element) => {
            const rect = element.getBoundingClientRect();
            return element.contains(
              document.elementFromPoint(
                rect.x + rect.width / 2,
                rect.y + rect.height / 2,
              ),
            );
          });
        await handle.click({ trial: true, timeout: 3000 });
        assert(
          await centerHits(handle),
          "toast must not intercept the drag handle",
        );
        assert(
          await centerHits(
            manager.getByRole("button", { name: "Close", exact: true }),
          ),
        );
        const refresh = manager.getByRole("button", {
          name: "Refresh",
          exact: true,
        });
        await refresh.click();
        assert(requests >= 2);
        await notice
          .getByRole("button", { name: "Dismiss", exact: true })
          .click();
        await notice.waitFor({ state: "hidden" });
        await manager.getByRole("alert").waitFor();
        shares = [];
        await refresh.click();
        await empty.waitFor();
        assert.equal(await manager.getByRole("alert").count(), 0);
        assert.deepEqual(await totals.allTextContents(), ["0", "0", "0"]);
        await page.screenshot({
          path: join(output, "saved-sharing-empty-390.png"),
        });
        shares = [
          {
            id: "fixture-share",
            title: "Study partners",
            visibility: "link",
            opens: 7,
            previews: 9,
            imports: 2,
            revoked_at: null,
            expires_at: null,
          },
        ];
        await refresh.click();
        await manager.getByText("Study partners", { exact: true }).waitFor();
        shares = null;
        await refresh.click();
        await manager
          .getByText("Refresh failed. Showing the last loaded links.")
          .waitFor();
        assert.equal(
          await manager.getByText("Study partners", { exact: true }).count(),
          1,
        );
        assert.deepEqual(await totals.allTextContents(), ["1", "7", "2"]);
        await notice.waitFor();
        await page.screenshot({
          path: join(output, "saved-sharing-stale-390.png"),
        });
        const bounds = await handle.boundingBox();
        const x = bounds.x + bounds.width / 2,
          y = bounds.y + bounds.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 95, { steps: 8 });
        await page.mouse.up();
        await manager.waitFor({ state: "hidden" });
        console.log(
          "saved 390 shared-links 503: refresh, dismiss, drag and close hit target passed",
        );
      }
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        route,
        width,
        "calculation, both links, close, Escape and focus passed",
      );
    }
  }
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
    reducedMotion: "reduce",
  });
  await isolate(context, base, "saved", "zh", new Set());
  let shares = null;
  await context.route("**/api/shares", (route) =>
    route.fulfill(
      shares === null
        ? { status: 503, json: { error: "unavailable" } }
        : { json: { shares } },
    ),
  );
  const page = await context.newPage();
  await page.goto(base + "/saved");
  await page.getByRole("button", { name: "已分享链接", exact: true }).click();
  const manager = page.getByRole("dialog", { name: "已分享的清单" });
  await manager.getByText("无法读取分享链接，请刷新重试。").waitFor();
  await page.screenshot({
    path: join(output, "saved-sharing-unavailable-zh-390.png"),
  });
  const refresh = manager.getByRole("button", { name: "刷新", exact: true });
  shares = [];
  await refresh.click();
  await manager.getByText("还没有分享链接。").waitFor();
  await page.screenshot({
    path: join(output, "saved-sharing-empty-zh-390.png"),
  });
  shares = [
    {
      id: "fixture-share",
      title: "学习小组",
      visibility: "link",
      opens: 7,
      previews: 9,
      imports: 2,
      revoked_at: null,
      expires_at: null,
    },
  ];
  await refresh.click();
  await manager.getByText("学习小组", { exact: true }).waitFor();
  shares = null;
  await refresh.click();
  await manager.getByText("刷新失败，当前显示上次读取的分享链接。").waitFor();
  assert.deepEqual(
    await manager
      .locator("span > strong")
      .filter({ hasText: /^\d+$/ })
      .allTextContents(),
    ["1", "7", "2"],
  );
  await page.screenshot({
    path: join(output, "saved-sharing-stale-zh-390.png"),
  });
  await context.close();
  console.log(
    "saved 390 Chinese initial error, retry, confirmed empty, retained snapshot passed",
  );
} finally {
  await browser.close();
}
