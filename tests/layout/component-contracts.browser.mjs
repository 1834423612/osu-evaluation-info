import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(
  process.env.NAV_TEST_BASE_URL ?? "http://localhost:3000",
);
const dest = process.env.NAV_TEST_OUTPUT ?? ".cache/component-contracts";
await mkdir(dest, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const rows = [];
try {
  for (const locale of ["en", "zh"]) {
    const ctx = await browser.newContext({
      viewport: { width: 1024, height: 768 },
      reducedMotion: "reduce",
    });
    await isolate(ctx, origin, "account", locale, new Set());
    const page = await ctx.newPage();
    await page.goto(origin + "/account");
    const security = page.locator("#security");
    await security
      .getByText(locale === "zh" ? "通行密钥" : "Passkeys", { exact: true })
      .first()
      .waitFor({ state: "attached" });
    const headings = await security
      .locator("h2,h3")
      .evaluateAll((nodes) =>
        nodes.map((n) => [
          n.tagName,
          getComputedStyle(n).fontSize,
          n.textContent.trim(),
        ]),
      );
    const header = page.locator("header.app-header");
    const nav = await header
      .locator(".main-nav > a:visible,.main-nav > button:visible")
      .evaluateAll((nodes) =>
        nodes.map((n) => {
          const walker = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
          const fragments = [];
          while (walker.nextNode()) {
            if (!walker.currentNode.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(walker.currentNode);
            for (const box of range.getClientRects())
              if (box.width > 0)
                fragments.push({ top: box.top, bottom: box.bottom });
          }
          const b = n.getBoundingClientRect();
          // A smaller badge can sit on the same visual row with a different baseline.
          const top = Math.max(...fragments.map((part) => part.top));
          const bottom = Math.min(...fragments.map((part) => part.bottom));
          return {
            label: n.innerText,
            oneRow: fragments.length > 0 && bottom > top,
            right: b.right,
          };
        }),
      );
    await page.screenshot({ path: join(dest, "nav-" + locale + "-1024.png") });
    await security.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: join(dest, "security-" + locale + "-1024.png"),
    });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(origin + "/reference");
    const directory = page.locator("main").getByRole("combobox").first();
    await directory.waitFor();
    const tracks = await directory.evaluate(
      (n) => getComputedStyle(n.parentElement).gridTemplateColumns,
    );
    await page.screenshot({
      path: join(dest, "reference-" + locale + "-360.png"),
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin);
    const filters = page.locator("[data-slot=sheet-trigger]:visible").first();
    await filters.focus();
    await page.keyboard.press("Enter");
    const panel = page.locator("[data-slot=sheet-content]");
    const close = panel.getByRole("button", { name: /^(Close|关闭)$/ });
    const box = await close.boundingBox();
    await page.screenshot({
      path: join(dest, "filters-" + locale + "-390.png"),
    });
    await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    // Radix restores trigger focus after the exiting focus scope unmounts.
    await page.waitForFunction((trigger) => document.activeElement === trigger, await filters.elementHandle());
    const returned = await filters.evaluate(
      (n) => n === document.activeElement,
    );
    await page.setViewportSize({ width: 320, height: 850 });
    await page.evaluate(() => document.documentElement.style.setProperty("font-size", "200%", "important"));
    const sourceLink = page.locator("footer.site-footer [data-open-source]");
    await sourceLink.scrollIntoViewIfNeeded();
    const footerBounds = await sourceLink.evaluate((link) => {
      const range = document.createRange();
      range.selectNodeContents(link.querySelector("strong"));
      return [link.getBoundingClientRect(), ...range.getClientRects(),
        ...[...link.querySelectorAll("svg")].map((icon) => icon.getBoundingClientRect())]
        .map(({left, right}) => ({left, right}));
    });
    assert(await sourceLink.evaluate((link) => {
      const footer = link.closest("footer");
      return footer.scrollWidth <= footer.clientWidth + 1;
    }), locale + ": the footer build stamp also fits at 200% root font");
    assert(footerBounds.every((rect) => rect.left >= 0 && rect.right <= 320.5),
      locale + ": footer GitHub link, text and icons remain in the 320px viewport at 200% root font");
    rows.push({ locale, headings, nav, tracks, close: box, returned, footerBounds });
    await ctx.close();
    const guest = await browser.newContext({ viewport: { width: 320, height: 844 } });
    await isolate(guest, origin, "account-guest", locale, new Set());
    const login = await guest.newPage();
    await login.goto(origin + "/account");
    const password = login.getByLabel(locale === "zh" ? "密码" : "Password", { exact: true });
    const reveal = login.getByRole("button", { name: locale === "zh" ? "显示密码" : "Show password" });
    await reveal.click();
    assert.equal(await password.getAttribute("type"), "text");
    const field = await password.boundingBox();
    const hide = login.getByRole("button", { name: locale === "zh" ? "隐藏密码" : "Hide password" });
    const eye = await hide.boundingBox();
    assert(eye && field && eye.y >= field.y && eye.y + eye.height <= field.y + field.height,
      "Password visibility button must fit inside the mobile field");
    await hide.press("Space");
    assert.equal(await password.getAttribute("type"), "password");
    const missing = await login.goto(origin + "/ui-review-missing");
    assert.equal(missing.status(), 404);
    const recovery = login.locator("main");
    await recovery.locator("[data-mascot-expression]").waitFor();
    assert.equal(await recovery.getByRole("heading", { level: 1 }).count(), 1);
    assert.equal(await recovery.getByRole("link").first().getAttribute("href"), "/");
    assert.equal(await recovery.getByRole("button", {
      name: locale === "zh" ? "网站反馈" : "Site feedback", exact: true,
    }).count(), 1);
    assert.equal(await login.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await recovery.getByRole("button").first().press("Enter");
    await login.locator("[data-feedback-editor]").waitFor();
    await guest.close();
  }
  await writeFile(join(dest, "geometry.json"), JSON.stringify(rows, null, 2));
  for (const r of rows) {
    assert.deepEqual(
      r.headings.map(([tag, size]) => [tag, size]),
      [
        ["H2", "20px"],
        ["H3", "16px"],
        ["H3", "16px"],
      ],
    );
    assert.equal(r.tracks.trim().split(/\s+/).length, 1);
    assert(r.close.width >= 44 && r.close.height >= 44);
    assert(r.returned);
    assert(r.nav.every((n) => n.right <= 1025));
    for (const link of r.nav) assert(link.oneRow, JSON.stringify(link));
  }
} finally {
  await browser.close();
}
