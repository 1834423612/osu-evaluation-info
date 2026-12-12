import { recordShareCopies } from "./share-clipboard.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { isolate } from "../ui-review/fixtures.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const output = process.env.SHELL_TEST_OUTPUT ?? "/tmp/osu-share-link-actions";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const id = "250a49f8-c2aa-4ad1-b67f-7b3e9b6c662f";
try {
  for (const [platform, width] of [
    ["Win32", 1440],
    ["MacIntel", 1000],
    ["iPhone", 390],
  ]) {
    const mobile = platform === "iPhone";
    const context = await browser.newContext({
      viewport: { width, height: 840 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    await isolate(context, base.origin, "catalog", "en", new Set());
    await context.addInitScript(recordShareCopies);
    await context.addInitScript((platform) => {
      Object.defineProperty(navigator, "platform", { value: platform });
      window.nativeCalls = 0;
      // The header sets the document language in its hydration effect.
      const observer = new MutationObserver(() => {
        document.documentElement.dataset.shareHydrated = "true";
        observer.disconnect();
      });
      observer.observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ["lang"],
      });
      Object.defineProperty(navigator, "share", {
        value: async () => {
          window.nativeCalls++;
          throw new DOMException("Cancelled", "AbortError");
        },
      });
    }, platform);
    const page = await context.newPage();
    let releaseRequest;
    let nextResponse = { status: 200, json: { id } };
    const requests = [];
    await page.route("**/api/user-data/session", (r) =>
      r.fulfill({ json: {} }),
    );
    await page.route("**/api/page-links", async (r) => {
      requests.push(r.request().postDataJSON());
      await new Promise((resolve) => {
        releaseRequest = resolve;
      });
      await r.fulfill(nextResponse);
    });
    page.on("pageerror", (error) => console.error(platform, error.message));
    await page.goto(
      new URL("/reference?private=discard#instruction-modes", base).href,
      { waitUntil: "networkidle" },
    );
    await page.locator('html[data-share-hydrated="true"]').waitFor();
    const share = page.getByRole("button", {
      name: "Share this page",
      exact: true,
    });
    const panel = page.locator("[data-page-share]");
    const field = panel.getByRole("textbox", { name: "Share link" });
    async function open() {
      const sent = page.waitForRequest((r) =>
        r.url().endsWith("/api/page-links"),
      );
      await share.click();
      await sent;
      await field.waitFor();
    }
    await open();
    assert.equal(
      await field.inputValue(),
      base.origin + "/reference#instruction-modes",
    );
    assert.deepEqual(await page.evaluate(() => window.shareCopies), []);
    releaseRequest();
    await page.waitForFunction(
      () => window.shareCopies.length || window.nativeCalls,
    );
    const url = base.origin + "/l/" + id;
    assert.deepEqual(await page.evaluate(() => window.shareCopies), [
      { value: url, revealed: true },
    ]);
    assert.equal(await page.evaluate(() => window.nativeCalls), 0);
    await page
      .locator(".action-toast")
      .getByText("Link copied", { exact: true })
      .waitFor();
    await panel.evaluate((node) =>
      Promise.all(
        node
          .getAnimations({ subtree: true })
          .map((animation) => animation.finished.catch(() => {})),
      ),
    );
    const toast = await page.locator(".action-toast").boundingBox();
    const viewport = page.viewportSize();
    assert(
      toast.y >= 0 &&
        toast.y < 32 &&
        Math.abs(toast.x + toast.width / 2 - viewport.width / 2) < 2,
      "copy feedback stays centered at the viewport top",
    );
    await page.screenshot({
      path: output + "/share-" + platform + ".png",
      animations: "disabled",
    });
    const device = panel.getByRole("button", { name: "Share on device" });
    if (mobile) {
      await device.tap();
      assert.equal(await field.inputValue(), url);
      assert.equal(await page.evaluate(() => window.nativeCalls), 1);
      assert.equal(await page.evaluate(() => window.shareCopies.length), 1);
    } else assert.equal(await device.isVisible(), false);
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    nextResponse = { status: 503, json: {} };
    await page.evaluate(() => {
      window.denyCopy = true;
    });
    await open();
    releaseRequest();
    await page
      .locator(".action-toast")
      .getByText(/copy it manually/)
      .waitFor();
    assert.equal(
      await field.inputValue(),
      base.origin + "/reference#instruction-modes",
    );
    assert.equal(await page.evaluate(() => window.shareCopies.length), 2);
    await page.evaluate(() => {
      window.denyCopy = false;
    });
    await panel.getByRole("button", { name: "Copy link" }).click();
    assert.equal(await page.evaluate(() => window.shareCopies.length), 3);
    await page.keyboard.press("Escape");
    await open();
    await page.keyboard.press("Escape");
    const finished = page.waitForResponse((r) =>
      r.url().endsWith("/api/page-links"),
    );
    releaseRequest();
    await (await finished).finished();
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(
      await page.evaluate(() => window.shareCopies.length),
      3,
      "closing cancels the pending copy",
    );
    assert(requests.every((r) => r.href === "/reference#instruction-modes"));
    await context.close();
  }
  const context = await browser.newContext({
    viewport: { width: 390, height: 840 },
    hasTouch: true,
    isMobile: true,
  });
  await isolate(context, base.origin, "saved", "en", new Set());
  await context.addInitScript(recordShareCopies);
  const page = await context.newPage();
  const cap = "S".repeat(43),
    rotated = "R".repeat(43);
  const url = base.origin + "/share/" + id + "#k=";
  await page.route("**/api/user-data/session", (r) => r.fulfill({ json: {} }));
  await page.route("**/api/shares", (r) => {
    if (r.request().method() === "POST") {
      const body = r.request().postDataJSON();
      assert.equal(body.showAuthor, false);
      assert.equal(body.visibility, "link");
      return r.fulfill({
        json: {
          id,
          capability: cap,
          management: "fixture-management",
          expiresAt: null,
          code: null,
        },
      });
    }
    return r.fulfill({
      json: {
        shares: [
          {
            id,
            title: "Collection fixture",
            visibility: "link",
            expires_at: null,
            revoked_at: null,
            code: null,
            opens: 0,
            imports: 0,
            previews: 0,
          },
        ],
      },
    });
  });
  await page.route("**/api/shares/" + id, (r) =>
    r.fulfill({
      json: {
        capability:
          r.request().postDataJSON()?.action === "rotate" ? rotated : cap,
      },
    }),
  );
  await page.goto(new URL("/saved", base).href, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Choose sharing contents" }).click();
  const dialog = page.getByRole("dialog");
  const shareTitle = dialog.getByRole("textbox", {
    name: "Share title",
    exact: true,
  });
  await shareTitle.fill("Collection fixture");
  const search = dialog.getByRole("searchbox", {
    name: "Search sharing contents",
  });
  await search.fill("Calculus");
  await dialog.getByRole("button", { name: "Select matches" }).click();
  await dialog.getByRole("button", { name: "Clear search" }).click();
  const wholeFolder = dialog.getByRole("checkbox", { name: /^Share all of/ });
  assert(
    await wholeFolder.evaluate((el) => el.indeterminate),
    "a matching subset keeps unrelated records private",
  );
  await dialog.getByRole("radio", { name: "Link + code", exact: true }).click();
  await page.screenshot({
    animations: "disabled",
    path: output + "/share-settings.png",
  });
  await dialog.getByRole("radio", { name: "Link", exact: true }).click();
  await wholeFolder.check();
  await dialog.getByRole("button", { name: /^Create share/ }).click();
  const created = dialog.getByRole("textbox", {
    name: "Share link",
    exact: true,
  });
  await created.waitFor();
  assert.equal(await created.inputValue(), url + cap);
  assert.deepEqual(await page.evaluate(() => window.shareCopies), [
    { value: url + cap, revealed: true },
  ]);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Shared links", exact: true }).click();
  const row = dialog.locator("li").filter({ hasText: "Collection fixture" });
  await row.getByRole("button", { name: "Copy link", exact: true }).click();
  const managed = dialog.getByRole("textbox", {
    name: "Select and copy this link",
  });
  await managed.waitFor();
  assert.equal(await managed.inputValue(), url + cap);
  await row.getByRole("button", { name: "Replace link", exact: true }).click();
  await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.waitForFunction(
    (url) =>
      document.querySelector('input[aria-label="Select and copy this link"]')
        ?.value === url,
    url + rotated,
  );
  assert.deepEqual(
    await page.evaluate(() => window.shareCopies.map((c) => c.value)),
    [url + cap, url + cap, url + rotated],
  );
  assert(
    await page.evaluate(() => window.shareCopies.every((c) => c.revealed)),
  );
  await page.screenshot({ path: output + "/share-collection.png" });
  await page.goto(url + rotated, { waitUntil: "networkidle" });
  await page
    .getByRole("button", { name: "Copy link", exact: true })
    .first()
    .click();
  assert.equal(
    await page.getByRole("textbox", { name: "Share link" }).inputValue(),
    url + rotated,
  );
  assert.deepEqual(await page.evaluate(() => window.shareCopies), [
    { value: url + rotated, revealed: true },
  ]);
  await context.close();
  console.log(
    "PASS visible link before every copy, desktop native suppression, mobile cancellation, fallback URL, denied clipboard, manual retry and pending dismissal",
  );
} finally {
  await browser.close();
}
