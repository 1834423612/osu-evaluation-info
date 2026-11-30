import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { date, fixtureResponse, isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://127.0.0.1:3000",
);
const output = resolve(
  process.env.USER_DATA_SCREENSHOT_DIR ?? "/tmp/osu-sync-initialization",
);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
await mkdir(output, { recursive: true });

async function readSettings(page) {
  return page.evaluate(async () => {
    const request = indexedDB.open("waho-user-data");
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const read = db
        .transaction("sync")
        .objectStore("sync")
        .get("review-user");
      const state = await new Promise((resolve, reject) => {
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      });
      return {
        initialized: state.initialized,
        enabled: state.enabled,
        once: !!state.once,
      };
    } finally {
      db.close();
    }
  });
}

try {
  for (const [width, choice] of [
    [390, "once"],
    [1440, "pause"],
    [1440, "automatic"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const release = Promise.withResolvers();
    try {
      await isolate(context, origin, "account", "en", new Set());
      let first = true;
      await context.route(origin + "/api/sync", async (route) => {
        const input = route.request().postDataJSON();
        if (first) {
          first = false;
          assert.equal(input.operations.length, 0);
          await release.promise;
        }
        await route.fulfill(
          fixtureResponse(new URL(route.request().url()), "account", input),
        );
      });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(date));
      // The first sync request stays in flight while a manual preview reads from the same fixture.
      const pendingRequest = page.waitForRequest(origin + "/api/sync");
      await page.goto(origin + "/account", { waitUntil: "domcontentloaded" });
      await page
        .getByRole("button", { name: "Set up sync", exact: true })
        .waitFor();
      const initialRead = await pendingRequest;
      const resume = page.getByRole("button", {
        name: "Resume sync",
        exact: true,
      });
      const pause = page.getByRole("button", { name: "Pause", exact: true });
      if (choice !== "automatic") {
        const oneTime = choice === "once";
        await page
          .getByRole("button", {
            name: oneTime ? "Merge once" : "Set up sync",
            exact: true,
          })
          .click();
        const preview = page.getByRole("dialog", { name: "Merge favorites" });
        await preview
          .getByRole("button", {
            name: oneTime ? "Merge once" : "Merge & enable sync",
            exact: true,
          })
          .click();
        if (!oneTime) await pause.click();
        await resume.waitFor();
        assert.deepEqual(await readSettings(page), {
          initialized: true,
          once: oneTime,
          enabled: false,
        });
      }
      release.resolve();
      const response = await initialRead.response();
      assert(response?.ok());
      await response.finished();
      await page.waitForLoadState("networkidle");
      const expected = {
        initialized: true,
        enabled: choice === "automatic",
        once: choice === "once",
      };
      assert.deepEqual(
        await readSettings(page),
        expected,
        "The late automatic preview must preserve the manual sync choice",
      );
      const finalAction = expected.enabled ? pause : resume;
      await finalAction.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: resolve(output, choice + "-" + width + ".png"),
      });
      console.log(choice, width, expected);
    } finally {
      release.resolve();
      await context.close();
    }
  }
} finally {
  await browser.close();
}
