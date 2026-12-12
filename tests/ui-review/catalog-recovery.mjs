import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { date, isolate, fixtureResponse } from "./fixtures.mjs";
import { localOrigin } from "./routes.mjs";
const [url, dir, subset = "catalog"] = process.argv.slice(2),
  origin = localOrigin(url);
await mkdir(dir);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const cases = [
  ["menu", 390, "zh", "课程说明与数据方法", "/reference"],
  ["menu", 1440, "zh", "收藏与分享", "/saved"],
  ["menu", 1440, "zh", "账号与个人工具", "/account"],
  ["menu", 390, "en", "My account and tools", "/planning"],
  ["menu", 390, "zh", "账号与个人工具", "/planning"],
  ["menu", 1440, "en", "My account and tools", "/planning"],
  ["rating", 390, "en"],
  ["rating", 390, "zh"],
  ["cloud", 1440, "en"],
  ["retry", 390, "en"],
  ["retry", 1440, "zh"],
];
const noticeCases = [
  ["footer", 320, "en"],
  ["footer", 320, "zh"],
  ...cases.slice(0, 3),
  ["menu", 390, "en", "Guides and data", "/reference"],
  ["menu", 1440, "en", "Saved and sharing", "/saved"],
  ["menu", 1440, "en", "My account and tools", "/account"],
  ...[390, 1440].flatMap((width) =>
    ["en", "zh"].map((locale) => ["notice", width, locale]),
  ),
];
const results = [];
try {
  for (const [kind, width, lang, trigger, destination] of subset === "notice"
    ? noticeCases
    : cases) {
    const result = {
      kind,
      width,
      lang,
      trigger,
      destination,
      revision: process.env.REVIEW_REVISION,
      checks: [],
    };
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
      locale: "en-US",
    });
    try {
      const initialLanguage =
        subset === "notice" && lang === "en" ? "zh" : "en";
      await isolate(context, origin, "home", initialLanguage, new Set());
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(date));
      await page.goto(origin);
      await page.getByText("Calculus I", { exact: true }).first().waitFor();
      const switchLanguage = page.locator(
        'header [data-analytics-action="locale_switch"]',
      );
      if (initialLanguage !== lang) await switchLanguage.click();
      const notice = page.locator("[data-language-notice]");
      if (subset === "notice") await notice.waitFor({ timeout: 4000 });
      if (kind === "menu") {
        await page.getByRole("button", { name: trigger, exact: true }).click();
        const item = page
          .locator('[role="menuitem"][href="' + destination + '"]')
          .filter({ visible: true })
          .first();
        if (await item.count()) {
          // Radix initially keeps its portal offscreen until collision positioning settles.
          const node = await item.elementHandle();
          await page.waitForFunction(
            (el) => {
              const b = el.getBoundingClientRect();
              return b.width > 0 && b.top >= 0 && b.bottom <= innerHeight;
            },
            node,
            { timeout: 2500 },
          );
          result.hitTest = await item.evaluate((el) => {
            const r = el.getBoundingClientRect(),
              x = r.x + r.width / 2,
              y = r.y + r.height / 2,
              hit = document.elementFromPoint(x, y);
            return {
              x,
              y,
              target: el.innerText,
              hit: hit?.outerHTML.slice(0, 220),
              inside: el.contains(hit),
              languageNotice: !!hit?.closest("[data-language-notice]"),
            };
          });
          if (subset === "notice") {
            result.menuScreenshot =
              ["open-menu", width, lang, destination.slice(1)].join("-") +
              ".png";
            await page.screenshot({
              path: join(dir, result.menuScreenshot),
              animations: "disabled",
            });
            assert.equal(result.hitTest.inside, true, "menu center is covered");
          }
          if (result.hitTest.languageNotice) {
            result.obstructedScreenshot =
              ["obstructed", width, lang, destination.slice(1)].join("-") +
              ".png";
            await page.screenshot({
              path: join(dir, result.obstructedScreenshot),
              animations: "disabled",
            });
          }
        }
        if (
          !(await item.count()) &&
          destination === "/planning" &&
          width >= 1024
        ) {
          await page.keyboard.press("Escape");
          await page
            .locator('header nav a[href="/planning"]')
            .filter({ visible: true })
            .click();
          result.checks.push(
            "responsive direct planning link replaces menu item",
          );
        } else await item.click({ timeout: 5000 });
        await page.waitForURL((u) => u.pathname === destination);
        await page.locator("main").waitFor();
        result.checks.push("menu reaches expected local page");
      } else if (kind === "footer") {
        const link = page.locator(".site-footer a[href='/methodology']");
        await link.evaluate((el) => {
          window.scrollBy(0, el.getBoundingClientRect().top - innerHeight + 58);
        });
        await page.waitForTimeout(250);
        const hit = () =>
          link.evaluate((el) => {
            const { x, y, width, height } = el.getBoundingClientRect();
            return el.contains(
              document.elementFromPoint(x + width / 2, y + height / 2),
            );
          });
        assert(await hit(), "Language notification covers a footer link");
        await link.focus();
        assert(await hit(), "Focused footer link must remain visible");
        await link.click({ timeout: 1500 });
        await page.waitForURL((url) => url.pathname === "/methodology");
        result.checks.push(
          "Footer links stay operable below the language notification",
        );
      } else if (kind === "notice") {
        const header = page.locator("header").first();
        const headerBox = await header.boundingBox(),
          noticeBox = await notice.boundingBox();
        assert.ok(headerBox && noticeBox);
        result.headerBottom = headerBox.y + headerBox.height;
        result.noticeTop = noticeBox.y;
        assert.ok(result.noticeTop >= result.headerBottom - 1);
        await page.screenshot({
          path: join(dir, "notice-open-" + width + "-" + lang + ".png"),
          animations: "disabled",
        });
        await notice
          .getByRole("button", {
            name: lang === "en" ? "切回中文" : "Back to English",
            exact: true,
          })
          .click();
        await page.waitForFunction(
          (locale) => localStorage.getItem("course-atlas:locale:v1") === locale,
          initialLanguage,
        );
        result.checks.push("undo restores previous language");
        await switchLanguage.click();
        await notice
          .getByRole("button", {
            name:
              lang === "en" ? "Dismiss language notification" : "关闭语言提示",
            exact: true,
          })
          .click();
        await notice.waitFor({ state: "hidden" });
        assert.equal(
          await page.evaluate(() =>
            localStorage.getItem("course-atlas:locale:v1"),
          ),
          lang,
        );
        result.checks.push(
          "dismiss hides notification and preserves selected language",
        );
      } else if (kind === "rating") {
        await page
          .getByRole("button", {
            name:
              lang === "en"
                ? "Show historical course evaluations"
                : "查看课程历史评价",
            exact: true,
          })
          .click();
        const tab = page.getByRole("tab", { name: /^RMP/ });
        await tab.waitFor();
        await tab.click();
        await tab.locator(':scope[aria-selected="true"]').waitFor();
        result.stableAccessibleLabel = await tab.innerText();
        result.checks.push("RMP source selected after count settles");
      } else if (kind === "cloud") {
        const expand = page.getByRole("button", {
          name: "Full word cloud",
          exact: true,
        });
        await expand.click({ timeout: 6000 });
        const collapse = page.getByRole("button", {
          name: "Collapse word cloud",
          exact: true,
        });
        await collapse.click();
        await expand.waitFor();
        assert.equal(await expand.getAttribute("aria-expanded"), "false");
        result.checks.push("word cloud expands and collapses");
      } else {
        const query = "subject:MATH";
        let online = false,
          requests = 0;
        await context.route(origin + "/api/catalog/search?**", (route) => {
          requests++;
          if (!online)
            return route.fulfill({
              status: 503,
              json: { error: "fixture_offline" },
            });
          const response = fixtureResponse(
            new URL("/api/catalog", origin),
            "home",
          );
          return route.fulfill({
            json: {
              ...response.json,
              sourceMode: "index",
              searchInfo: {
                engine: "index",
                kind: "keyword",
                query,
                complete: true,
                suggestions: [],
              },
            },
          });
        });
        // Full navigations reset the English fixture locale. Seed the requested locale on this page.
        await context.addInitScript(
          (v) => localStorage.setItem("course-atlas:locale:v1", v),
          lang,
        );
        await page.goto(
          origin +
            "/?q=" +
            encodeURIComponent(query) +
            "&searchMode=index&filters=1",
        );
        const retry = page.getByRole("button", { name: /^(Retry|重试)$/ });
        await retry.waitFor({ timeout: 7000 });
        const before = requests;
        online = true;
        await retry.click();
        await page
          .getByText("Calculus I", { exact: true })
          .first()
          .waitFor({ timeout: 7000 });
        assert.ok(requests > before);
        assert.equal(new URL(page.url()).searchParams.get("q"), query);
        result.checks.push(
          "retry issues fresh query, restores course and preserves original filter",
        );
      }
      const file =
        [kind, width, lang, destination?.slice(1)].filter(Boolean).join("-") +
        ".png";
      await page.screenshot({ path: join(dir, file), animations: "disabled" });
      result.screenshot = file;
    } catch (e) {
      result.error = e.message.slice(0, 1600);
    } finally {
      await context.close();
      results.push(result);
      await writeFile(
        join(dir, "results.json"),
        JSON.stringify(results, null, 2),
      );
      console.log(
        kind,
        width,
        lang,
        destination || "",
        result.checks.length,
        result.error || "",
      );
    }
  }
} finally {
  await browser.close();
}

if (process.env.REVIEW_STRICT === "1" && results.some((row) => row.error))
  process.exitCode = 1;
