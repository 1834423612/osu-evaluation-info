import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = await import(
    process.env.PLAYWRIGHT_MODULE ?? "playwright"
  ),
  base = new URL(
    process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
  ),
  out = resolve(
    process.env.USER_DATA_SCREENSHOT_DIR ?? ".cache/history-browser",
  );
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale] of [
    [1440, "en"],
    [320, "zh"],
  ]) {
    const context = await browser.newContext({
        viewport: { width, height: 900 },
      }),
      t = (en, zh) => (locale === "zh" ? zh : en);
    await context.addInitScript((locale) => {
      localStorage.setItem("course-atlas:locale:v1", locale);
      localStorage.setItem(
        "course-atlas:history:v1",
        JSON.stringify([
          {
            id: "search:math",
            kind: "search",
            title: "MATH 1151",
            context: "1268 · COL",
            href: "/?q=MATH+1151&term=1268&token=qa-private#private",
            at: new Date().toISOString(),
          },
          {
            id: "course:one",
            kind: "course",
            title:
              "ACADAFF 2021 · Calculus I and Long Course Titles in the History Workspace",
            context: "1268 · COL",
            href: "/?q=MATH+1151&course=1268-MATH-1151-COL",
            at: new Date().toISOString(),
          },
        ]),
      );
    }, locale);
    await context.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== base.origin || u.pathname.startsWith("/_vercel"))
        return r.abort();
      if (u.pathname.startsWith("/api/"))
        return r.fulfill({ status: 503, json: { error: "QA isolated" } });
      return r.continue();
    });
    const p = await context.newPage(),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", () => errors.push("Unexpected native dialog"));
    await p.goto(new URL("/history", base).href);
    await p
      .getByRole("button", {
        name: t("Remove history entry", "删除记录"),
        exact: true,
      })
      .nth(1)
      .waitFor();
    assert.equal(
      await p
        .getByRole("button", {
          name: t("Remove history entry", "删除记录"),
          exact: true,
        })
        .count(),
      2,
    );
    const rows = p.locator("main li:has(time)");
    const geometry = await rows.evaluateAll((items) =>
      items.map((row) => {
        const cells = [
          row.querySelector("input"),
          row.querySelector("time"),
          row.querySelector("a svg"),
          row.querySelector("strong"),
          row.querySelector("small"),
          row.querySelector("button"),
        ];
        return cells.map((cell) => {
          const rect = cell.getBoundingClientRect();
          return {
            x: rect.left,
            center:
              rect.top + rect.height / 2 - row.getBoundingClientRect().top,
          };
        });
      }),
    );
    await p.screenshot({
      path: resolve(out, `history-rows-${width}-${locale}.png`),
    });
    await writeFile(
      resolve(out, `history-rows-${width}-${locale}.json`),
      JSON.stringify(geometry),
    );
    for (const [index, cell] of geometry[0].entries()) {
      assert.ok(
        Math.abs(cell.x - geometry[1][index].x) <= 1,
        "matching history columns align at " +
          width +
          "px: " +
          JSON.stringify(geometry),
      );
    }
    for (const cells of geometry) {
      assert.ok(
        cells.every((cell) => Math.abs(cell.center - cells[0].center) <= 1),
        "row controls and text share a center: " + JSON.stringify(cells),
      );
    }
    if (width === 320) {
      const item = rows.filter({ hasText: "ACADAFF 2021" });
      const scroller = item
        .getByRole("link")
        .locator("xpath=ancestor::*[@data-slot='history-scroll']");
      const pinned = () =>
        item.evaluate((row) =>
          ["input", "time", "button"].map(
            (selector) => row.querySelector(selector).getBoundingClientRect().x,
          ),
        );
      const before = await pinned();
      const overflowEdges = () =>
        item.evaluate((row) =>
          ["time", "button"].map((selector) => {
            const sticky = row.querySelector(selector).parentElement;
            return getComputedStyle(sticky).boxShadow !== "none";
          }),
        );
      assert.deepEqual(
        await overflowEdges(),
        [false, true],
        "only the hidden end of a row has an overflow shadow",
      );
      await scroller.focus();
      await scroller.press("ArrowRight");
      await p.waitForFunction(() => document.activeElement.scrollLeft > 0);
      assert.deepEqual(await pinned(), before);
      await scroller.evaluate((node) => {
        node.scrollLeft = node.scrollWidth;
      });
      await p.waitForFunction(() => {
        const el = document.activeElement;
        return el.scrollLeft >= el.scrollWidth - el.clientWidth - 1;
      });
      await scroller.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      assert.deepEqual(
        await overflowEdges(),
        [true, false],
        "the shadow moves to the hidden start of the row",
      );
      assert.deepEqual(await pinned(), before);
      await scroller.evaluate((node) => {
        node.scrollLeft = 0;
      });
    }
    const search = p.getByRole("searchbox", {
      name: t("Search your history", "搜索历史记录"),
    });
    await rows.first().getByRole("checkbox").check();
    await p
      .getByRole("button", { name: t("Delete selected", "删除所选") })
      .waitFor();
    await search.fill("1151");
    assert.equal(await rows.count(), 1);
    assert.equal(
      await p
        .getByRole("button", { name: t("Delete selected", "删除所选") })
        .count(),
      0,
      "search clears a selection that is no longer visible",
    );
    await search.fill("nothing-matches-this");
    await p
      .getByRole("button", { name: t("Clear search", "清空搜索") })
      .click();
    await rows.nth(1).waitFor();
    const exported = p.waitForEvent("download");
    await p
      .getByRole("button", {
        name: t("Export history", "导出记录"),
        exact: true,
      })
      .click();
    const stream = await (await exported).createReadStream();
    let raw = "";
    for await (const chunk of stream) raw += chunk;
    const data = JSON.parse(raw);
    assert.equal(data.format, "waho-history");
    assert.equal(data.items.length, 2);
    assert.equal(raw.includes("qa-private"), false);
    assert.equal(data.items[0].href.includes("token="), false);
    await p
      .getByRole("button", { name: t("Clear", "清空"), exact: true })
      .click();
    let dialog = p.getByRole("dialog");
    await dialog
      .getByRole("button", { name: t("Cancel", "取消"), exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await p
      .getByRole("button", {
        name: t("Remove history entry", "删除记录"),
        exact: true,
      })
      .nth(1)
      .waitFor();
    assert.equal(
      await p
        .getByRole("button", {
          name: t("Remove history entry", "删除记录"),
          exact: true,
        })
        .count(),
      2,
    );
    await p
      .getByRole("button", { name: t("Clear", "清空"), exact: true })
      .click();
    await dialog.waitFor();
    await p.screenshot({
      path: out + "/clear-" + width + "-" + locale + ".png",
    });
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await dialog
      .getByRole("button", {
        name: t("Clear history", "清空记录"),
        exact: true,
      })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(
      await p
        .getByRole("button", {
          name: t("Remove history entry", "删除记录"),
          exact: true,
        })
        .count(),
      0,
    );
    const other = await context.newPage();
    await other.addInitScript(() =>
      window.addEventListener(
        "storage",
        (event) => event.stopImmediatePropagation(),
        true,
      ),
    );
    await other.goto(new URL("/history", base).href);
    const removeOther = other.getByRole("button", {
      name: t("Remove history entry", "删除记录"),
      exact: true,
    });
    await removeOther.nth(1).waitFor();
    const math = p
      .locator("main li")
      .filter({ has: p.getByRole("link", { name: /MATH 1151/ }) });
    await math
      .getByRole("button", {
        name: t("Remove history entry", "删除记录"),
        exact: true,
      })
      .click();
    await math.waitFor({ state: "hidden" });
    assert.equal(
      await removeOther.count(),
      2,
      "The second tab intentionally has a stale rendered list",
    );
    await other
      .locator("main li")
      .filter({ has: other.getByRole("link", { name: /Calculus I/ }) })
      .getByRole("button", {
        name: t("Remove history entry", "删除记录"),
        exact: true,
      })
      .click();
    await other
      .getByRole("button", { name: t("Clear", "清空"), exact: true })
      .waitFor({ state: "visible" });
    await other.waitForFunction(
      () =>
        JSON.parse(localStorage.getItem("course-atlas:history:v1")).length ===
        0,
    );
    assert.deepEqual(errors, []);
    await context.close();
    console.log("History passed " + width + " " + locale);
  }
} finally {
  await browser.close();
}
