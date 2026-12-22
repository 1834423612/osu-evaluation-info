import assert from "node:assert/strict";
import { answerConfirmation } from "../ui-review/confirmation.mjs";
import { mkdir } from "node:fs/promises";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
if (process.env.USER_DATA_SCREENSHOT_DIR)
  await mkdir(process.env.USER_DATA_SCREENSHOT_DIR, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
async function holdSaves(p) {
  await p.evaluate(
    () =>
      new Promise((resolve) => {
        window.releaseFavorites = false;
        const req = indexedDB.open("waho-user-data");
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction("sync", "readwrite");
          tx.oncomplete = () => db.close();
          const deadline = Date.now() + 5000;
          function hold() {
            if (window.releaseFavorites || Date.now() > deadline) return;
            tx.objectStore("sync").get("hold").onsuccess = hold;
            resolve();
          }
          hold();
        };
      }),
  );
}
async function waitForSaves(p) {
  await p.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("waho-user-data");
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("sync", "readonly");
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
        };
      }),
  );
}
try {
  for (const [locale, width, height] of [
    ["en", 1366, 780],
    ["zh", 390, 844],
    ["en", 667, 320],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: width < 700,
      reducedMotion: "reduce",
    });
    await isolate(context, origin, "catalog", locale, new Set());
    const p = await context.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(origin, { waitUntil: "networkidle" });
    p.setDefaultTimeout(5000);
    const trigger = p
        .locator(".course-card button[data-analytics-action^=course_favorite]")
        .first(),
      picker = p.locator("[data-save-collection-picker]");
    await trigger.waitFor();
    if ((await trigger.getAttribute("aria-pressed")) === "true") {
      await trigger.click();
      await picker
        .getByRole("button", { name: /Remove from favorites|取消此项收藏/ })
        .click();
      await picker.waitFor({ state: "hidden" });
    }
    await trigger.focus();
    await trigger.evaluate((button) => {
      button.click();
      button.click();
    });
    await picker.waitFor();
    await waitForSaves(p);
    assert.equal(
      await trigger.getAttribute("aria-pressed"),
      "true",
      "a repeated click while writing must not undo the save",
    );
    if (process.env.USER_DATA_SCREENSHOT_DIR)
      await p.screenshot({
        path:
          process.env.USER_DATA_SCREENSHOT_DIR + "/picker-" + width + ".png",
      });
    const newFolder = picker.getByRole("textbox", {
      name: /New collection name|新建收藏夹名称/,
    });
    await newFolder.fill("秋季 · Autumn");
    await p.keyboard.press("Escape");
    await answerConfirmation(p, "cancel", /collection changes|分组选择/);
    assert.equal(await newFolder.inputValue(), "秋季 · Autumn");
    await newFolder.fill("");
    await p.keyboard.press("Escape");
    await picker.waitFor({ state: "hidden" });
    await p.waitForFunction(
      (b) => b === document.activeElement,
      await trigger.elementHandle(),
    );
    await trigger.click();
    await picker.waitFor();
    await p.evaluate(() =>
      window.scrollBy({
        top: window.scrollY > 80 ? -80 : 80,
        behavior: "instant",
      }),
    );
    await picker.waitFor({ state: "hidden" });
    await trigger.click();
    await picker.waitFor();
    await p.keyboard.press("Escape");
    await picker.waitFor({ state: "hidden" });
    await p.locator(".course-card h2 button").first().click();
    const detail = p
      .locator('[role="dialog"] button[data-analytics-action^=course_favorite]')
      .first();
    await detail.waitFor();
    assert.equal(await detail.getAttribute("aria-pressed"), "true");
    await detail.click();
    await picker.waitFor();
    assert.equal(await picker.getAttribute("data-nested"), "true");
    await p.keyboard.press("Escape");
    await picker.waitFor({ state: "hidden" });
    await p.waitForFunction(
      (b) => b === document.activeElement,
      await detail.elementHandle(),
    );
    await detail.click();
    await picker.waitFor();
    // A removal in another tab invalidates this panel even while it has focus.
    const other = await context.newPage();
    await other.goto(origin, { waitUntil: "networkidle" });
    await other.evaluate(() => {
      const key = "course-atlas:saved-workspace:v1",
        workspace = JSON.parse(localStorage.getItem(key));
      workspace.records["course-atlas:saved:v1"] = "[]";
      localStorage.setItem(key, JSON.stringify(workspace));
      window.dispatchEvent(new StorageEvent("storage", { key }));
    });
    await picker.waitFor({ state: "hidden" });
    assert.equal(await detail.getAttribute("aria-pressed"), "false");
    await p.keyboard.press("Escape");
    await detail.waitFor({ state: "hidden" });
    assert.equal(await trigger.getAttribute("aria-pressed"), "false");
    const peer = other
      .locator(".course-card button[data-analytics-action^=course_favorite]")
      .first();
    await peer.waitFor();
    assert.equal(await peer.getAttribute("aria-pressed"), "false");
    // Queue both adds behind the same real storage lock.
    await holdSaves(p);
    await Promise.all(
      [trigger, peer].map((b) => b.evaluate((el) => el.click())),
    );
    await p.evaluate(() => {
      window.releaseFavorites = true;
    });
    await Promise.all(
      [p, other].map((page) =>
        page.evaluate(
          () =>
            new Promise((resolve) => {
              const req = indexedDB.open("waho-user-data");
              req.onsuccess = () => {
                const db = req.result;
                db.transaction("sync", "readonly").oncomplete = () => {
                  db.close();
                  resolve();
                };
              };
            }),
        ),
      ),
    );
    assert.equal(
      await trigger.getAttribute("aria-pressed"),
      "true",
      "a second tab's add must not undo the first",
    );
    assert.equal(await peer.getAttribute("aria-pressed"), "true");
    const activePicker = (await picker.count())
      ? picker
      : other.locator("[data-save-collection-picker]");
    await activePicker.waitFor();
    await activePicker
      .getByRole("button", { name: /Remove from favorites|取消此项收藏/ })
      .click();
    await activePicker.waitFor({ state: "hidden" });
    await other.close();
    if (width === 1366) {
      // Keep an in-progress search intact if the save finishes after focus moves.
      const search = p.locator('input[type="search"]:visible').first();
      await holdSaves(p);
      await trigger.click();
      await search.focus();
      await p.keyboard.type("math");
      await p.evaluate(() => {
        window.releaseFavorites = true;
      });
      await waitForSaves(p);
      await p.waitForFunction(
        (button) => button.getAttribute("aria-pressed") === "true",
        await trigger.elementHandle(),
      );
      await p.keyboard.type(" 1151");
      assert.equal(await search.inputValue(), "math 1151");
      assert.equal(await picker.count(), 0);
      await search.fill("");
      await p.keyboard.press("Escape");

      // Outside dismissal must leave the newly clicked control focused.
      await trigger.click();
      await picker.waitFor();
      await search.click();
      await picker.waitFor({ state: "hidden" });
      await p.keyboard.type("math 1151");
      assert.equal(await search.inputValue(), "math 1151");
      await search.fill("");
      await p.keyboard.press("Escape");
      await trigger.click();
      await picker
        .getByRole("button", { name: /Remove from favorites/ })
        .click();
      await picker.waitFor({ state: "hidden" });
    }
    await p.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k.startsWith("course-atlas:saved-workspace"))
          throw new DOMException("quota", "QuotaExceededError");
        return write.call(this, k, v);
      };
    });
    await trigger.click();
    await p.locator('.action-toast[data-state="error"]').waitFor();
    assert.equal(await trigger.getAttribute("aria-pressed"), "false");
    assert.equal(await picker.count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log(locale, width, "favorite picker passed");
  }
} finally {
  await browser.close();
}
