import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.NAV_TEST_BASE_URL ?? "http://localhost:3000",
);
const output = process.env.NAV_TEST_OUTPUT ?? ".cache/browser-zoom";
const profile = await mkdtemp(join(tmpdir(), "osu-browser-zoom-"));
const extension = join(profile, "extension");
await mkdir(extension);
await mkdir(output, { recursive: true });
await writeFile(
  join(extension, "manifest.json"),
  JSON.stringify({
    manifest_version: 3,
    name: "Local zoom check",
    version: "1.0",
    permissions: ["tabs"],
    background: { service_worker: "worker.js" },
  }),
);
await writeFile(
  join(extension, "worker.js"),
  "chrome.runtime.onInstalled.addListener(() => {});",
);
let context;
try {
  context = await chromium.launchPersistentContext(join(profile, "profile"), {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    channel: "chromium",
    headless: true,
    viewport: null,
    reducedMotion: "reduce",
    args: [
      "--window-size=1440,900",
      "--disable-extensions-except=" + extension,
      "--load-extension=" + extension,
    ],
  });
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker", { timeout: 12000 }));
  await isolate(context, origin, "home", "en", new Set());
  const page = await context.newPage();
  await page.goto(origin);
  await page.getByRole("heading", { level: 1 }).waitFor();
  const baseline = await page.evaluate(() => ({
    width: innerWidth,
    dpr: devicePixelRatio,
  }));
  const zoom = await worker.evaluate(async (origin) => {
    const tab = (await chrome.tabs.query({})).find((t) =>
      t.url?.startsWith(origin + "/"),
    );
    if (!tab) throw Error("Local review tab missing");
    await chrome.tabs.setZoom(tab.id, 2);
    return chrome.tabs.getZoom(tab.id);
  }, origin);
  assert.equal(zoom, 2);
  await page.waitForFunction(
    (width) => Math.abs(innerWidth - width / 2) <= 1,
    baseline.width,
  );
  const cdp = await context.newCDPSession(page);
  async function captureViewport(file) {
    // Preserve the zoomed browser surface, including the OS-sized viewport.
    const shot = await cdp.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      captureBeyondViewport: false,
    });
    await writeFile(join(output, file), Buffer.from(shot.data, "base64"));
  }
  const results = [];
  for (const path of [
    "/",
    "/planning",
    "/calendar",
    "/reference",
    "/transfer",
  ]) {
    await page.goto(origin + path);
    const heading = page.getByRole("heading", { level: 1 }).first();
    await heading.waitFor();
    const result = await page.evaluate(() => ({
      width: innerWidth,
      doc: document.documentElement.scrollWidth,
      dpr: devicePixelRatio,
      heading: document.querySelector("h1")?.textContent,
    }));
    assert.equal(result.dpr, baseline.dpr * 2);
    assert(result.doc <= result.width + 1, path + " overflows at 200%");
    const trigger = page.locator("[data-nav-group=explore]");
    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    await page.getByRole("menu").waitFor();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() =>
      document.activeElement?.matches("[data-nav-group=explore]"),
    );
    await captureViewport((path.slice(1) || "courses") + "-200.png");
    results.push({ path, ...result });
  }
  await page.goto(origin);
  await page
    .getByRole("button", {
      name: "Show historical course evaluations",
      exact: true,
    })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  const sources = dialog.getByRole("tablist", {
    name: "Evaluation source",
    exact: true,
  });
  await dialog.getByRole("heading", { name: /Student evaluations/ }).waitFor();
  await sources.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const button = document.querySelector(".rating-source-tabs [role=tab]");
    const box = button?.getBoundingClientRect();
    return (
      box &&
      button.contains(
        document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        ),
      )
    );
  });
  const ratingLayout = await sources.evaluate((list) => {
    const parent = list.getBoundingClientRect();
    const panel = list.parentElement
      .querySelector(":scope > [role=tabpanel][data-state=active]")
      .getBoundingClientRect();
    return {
      parent: parent.toJSON(),
      panel: panel.toJSON(),
      width: innerWidth,
      choices: [...list.querySelectorAll("[role=tab]")].map((tab) =>
        tab.getBoundingClientRect().toJSON(),
      ),
    };
  });
  for (const box of ratingLayout.choices) {
    assert(
      box.top >= ratingLayout.parent.top - 1 &&
        box.bottom <= ratingLayout.panel.top + 1,
      JSON.stringify(ratingLayout),
    );
    assert(
      box.left >= 0 && box.right <= ratingLayout.width + 1,
      JSON.stringify(ratingLayout),
    );
  }
  await captureViewport("ratings-200.png");
  console.log(
    JSON.stringify(
      {
        zoom,
        baseline,
        results,
        ratingLayout,
      },
      null,
      2,
    ),
  );
} finally {
  await context?.close();
  await rm(profile, { recursive: true, force: true });
}
