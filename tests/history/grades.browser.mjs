import assert from "node:assert/strict";
import { runHistoryScreens } from "./session.browser.mjs";

await runHistoryScreens(
  "grade-summary",
  async ({ page, origin, t, capture, width }) => {
    const requests = [];
    let searches = 0;
    page.on("request", (req) => {
      if (
        req.isNavigationRequest() ||
        new URL(req.url()).pathname === "/api/catalog/search"
      )
        searches++;
      if (new URL(req.url()).pathname === "/api/catalog/history")
        requests.push(req.postDataJSON());
    });
    const visit = async (term) => {
      await page.goto(
        origin + "/?term=" + term + "&campus=col&filters=1&q=MATH+1151",
        { waitUntil: "domcontentloaded", timeout: 60000 },
      );
      const card = page
        .locator('.course-card[data-analytics-value="MATH 1151"]')
        .first();
      await card.locator("[data-history-latest]").waitFor();
      const summary = card.locator('[data-grade-summary="MATH 1151"]');
      assert.equal(await summary.count(), 1);
      return summary;
    };
    const trigger = await visit("1272");
    await trigger.scrollIntoViewIfNeeded();
    assert.match(await trigger.innerText(), /SU2026/);
    assert.match(await trigger.innerText(), /71/);
    assert.match(await trigger.innerText(), /D\/E\s*23%/);
    assert.match(await trigger.getAttribute("aria-label"), /D\/E.*23%/);
    assert.ok(
      await trigger.locator('[data-grade-signal="low"] svg').isVisible(),
    );
    const colors = await trigger
      .locator("[data-grade-strip] > span")
      .evaluateAll((spans) =>
        spans.map((s) => getComputedStyle(s).backgroundColor),
      );
    assert.equal(new Set(colors).size, 5);
    assert.equal(
      requests.filter(
        (q) => q.latestBefore === "1272" && q.codes.includes("MATH 1151"),
      ).length,
      1,
      "card and history must share one request",
    );
    const url = page.url();
    await capture("card");
    await trigger.focus();
    if (width < 600) await trigger.tap();
    else await trigger.press("Enter");
    const content = page.locator('[data-grade-release="1264"]');
    await content.waitFor();
    assert.match(await content.innerText(), /W[^\d]+12/);
    assert.match(await content.innerText(), /12\s*\/\s*52/);
    assert.match(await content.innerText(), /15%/);
    assert.deepEqual(
      await content
        .locator("[data-grade-band] dd[aria-hidden] > div")
        .evaluateAll((bars) =>
          bars.map((s) => getComputedStyle(s).backgroundColor),
        ),
      colors,
    );
    const citation = content.locator('a[href*="grades.llc"]');
    assert.equal(await citation.getAttribute("target"), "_blank");
    assert.match(await citation.getAttribute("rel"), /noreferrer/);
    assert.equal(await content.locator("[data-grade-band]").count(), 7);
    const a = content.locator('[data-grade-band="A"]');
    const letters = await content
      .locator("[data-grade-band]")
      .evaluateAll((rows) =>
        rows
          .slice(0, 5)
          .reduce(
            (sum, row) =>
              sum + Number(row.getAttribute("data-grade-count") ?? 0),
            0,
          ),
      );
    assert.equal(letters, 52);
    assert.match(await a.innerText(), /23\.1%/);
    assert.doesNotMatch(
      await content.locator('[data-grade-band="W"]').innerText(),
      /%/,
    );
    assert.ok(
      await content.locator('[data-grade-band="other"] summary').isVisible(),
    );
    await content.locator('[data-grade-band="other"] summary').click();
    await content.locator("[data-grade-glossary]").waitFor();
    assert.match(
      await content.locator("[data-grade-glossary]").innerText(),
      /EN|I|S|No Grade/,
    );
    assert.ok(await content.locator('a[href*="transcript-key"]').isVisible());
    await capture("glossary");
    await content.locator('[data-grade-band="other"] summary').click();
    assert.equal(page.url(), url);
    assert.ok(!requests.some((q) => q.detail));
    await capture("release");
    const close = async (panel = content) => {
      if (width < 600)
        await page
          .getByRole("button", { name: t("Close", "关闭"), exact: true })
          .last()
          .tap();
      else await page.keyboard.press("Escape");
      await panel.waitFor({ state: "detached" });
    };
    await close();
    if (width >= 600)
      await page.waitForFunction(() =>
        document.activeElement?.matches("[data-grade-summary]"),
      );
    const all = page
      .locator('.course-card [data-grade-overall="MATH 1151"]')
      .first();
    assert.equal(await all.count(), 1);
    const panel = page.locator("[data-overall-panel]");
    const initialReads = requests.length;
    assert.equal(await all.getAttribute("data-grade-mode"), "decay");
    const openAll = async () => {
      await all.click();
      await panel.waitFor();
      assert.ok((await panel.locator("[data-grade-period]").count()) > 1);
    };
    await openAll();
    const terms = await panel
      .locator("[data-grade-period]")
      .evaluateAll((rows) => rows.map((row) => row.dataset.gradePeriod));
    assert.equal(terms[0], "1264");
    assert.deepEqual(terms, [...new Set(terms)].sort().reverse());
    const percentages = () =>
      panel
        .locator("[data-grade-band]")
        .evaluateAll((rows) =>
          rows.map((row) => row.lastElementChild.textContent),
        );
    const weighted = await percentages();
    await capture("weighted");
    const pooled = panel.getByRole("button", {
      name: t("All grades equally", "按记录汇总"),
    });
    await pooled.focus();
    const before = await panel.evaluateHandle((el) => ({
      panel: el,
      trigger: document.querySelector(".course-card [data-grade-overall]"),
      root: document.querySelector(".course-card"),
      y: window.scrollY,
    }));
    const searchCount = searches;
    await pooled.press("Enter");
    assert.notDeepEqual(await percentages(), weighted);
    assert.equal(new URL(page.url()).searchParams.get("gradeMode"), "pooled");
    assert.equal(await all.getAttribute("data-grade-mode"), "pooled");
    assert.equal(requests.length, initialReads);
    assert.match(await panel.innerText(), /A–E/);
    await capture("pooled");
    assert.ok(
      await before.evaluate(
        ({ panel, root, trigger, y }) =>
          panel.isConnected &&
          root.isConnected &&
          trigger.isConnected &&
          Math.abs(y - window.scrollY) <= 1 &&
          panel.contains(document.activeElement),
      ),
      "a display preference must keep the same course, popup, focus and scroll position",
    );
    await before.dispose();
    assert.equal(
      searches,
      searchCount,
      "a grade view must not trigger search or navigation",
    );
    await panel.locator("summary").click();
    assert.ok(await panel.locator("[data-grade-period] a").first().isVisible());
    await panel.locator("summary").click();
    await close(panel);
    await page.reload({ waitUntil: "domcontentloaded" });
    await all.waitFor();
    assert.equal(await all.getAttribute("data-grade-mode"), "pooled");
    await openAll();
    await panel
      .getByRole("button", { name: t("Recent weighted", "近期加权") })
      .click();
    assert.deepEqual(await percentages(), weighted);
    await close(panel);
    await page.locator(".course-card [data-history-open]").first().click();
    await page.locator("[data-offering-history]").waitFor();
    const nested = page.locator(
      '.course-detail-header [data-grade-summary="MATH 1151"]',
    );
    await nested.click();
    await content.waitFor();
    await close();
    assert.equal(await page.locator("[data-offering-history]").count(), 1);
    const older = await visit("1262");
    await older.click();
    const previous = page.locator('[data-grade-release="1258"]');
    await previous.waitFor();
    assert.match(
      await previous.innerText(),
      /W[^\d]*(Not included|不含|未提供)/i,
    );
    assert.doesNotMatch(await previous.innerText(), /W\s+0/);
    await capture("older-scope");
    await close(previous);
    const compare = async (code, campus, kind) => {
      await page.goto(
        origin +
          "/?term=1272&campus=" +
          campus +
          "&filters=1&q=" +
          encodeURIComponent(code),
        { waitUntil: "domcontentloaded" },
      );
      const button = page
        .locator('.course-card [data-grade-summary="' + code + '"]')
        .first();
      await button.waitFor();
      await button.scrollIntoViewIfNeeded();
      const cue = button.locator("[data-grade-signal]");
      assert.equal(await cue.getAttribute("data-grade-signal"), kind);
      await capture(kind);
      return cue;
    };
    assert.match(
      await (await compare("ECON 2002.01", "col", "high")).innerText(),
      /79%/,
    );
    assert.doesNotMatch(
      await (await compare("MATH 1151", "mns", "small")).innerText(),
      /%/,
    );
  },
);
