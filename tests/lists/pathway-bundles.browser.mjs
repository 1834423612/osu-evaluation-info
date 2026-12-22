import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(process.argv[2]);
const output = process.env.LIST_SCREENSHOTS;
if (output) mkdirSync(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const slot = "ANTHROP 2200";
const pair = ["ANIMSCI 2000", "ENR 3280"];
const plus = ["EARTHSC 1108", "ANIMSCI 2000"];

async function check(width, locale) {
  const mobile = width < 640;
  const t = (en, zh) => (locale === "zh" ? zh : en);
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 790 : 900 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  try {
    await isolate(context, origin, "guest", locale, new Set());
    let outage = !mobile && locale === "en";
    let requests = 0;
    const errors = [];
    await context.route(origin + "/api/pathways/**", (r) => {
      const req = r.request();
      assert.equal(req.method(), "GET");
      if (new URL(req.url()).searchParams.has("catalog")) {
        requests++;
        if (outage) {
          outage = false;
          return r.fulfill({ status: 503, json: { error: "unavailable" } });
        }
      }
      return r.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (error) => errors.push(error.message));
    const main = page.getByRole("main");
    const dialog = page.getByRole("dialog");
    const button = (name, scope = dialog) =>
      scope.getByRole("button", { name, exact: true });
    const open = button(
      t("Alternatives for " + slot, slot + " 的备选课"),
      main,
    );
    const apply = button(t("Apply bundle", "应用组合"));
    const save = button(t("Save as independent plan", "存为独立方案"), main);
    const find = dialog.getByRole("searchbox");
    const custom = button(t("Custom", "自由组合"));
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll('[role="dialog"]'),
        ]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.tagName),
      );
      assert.deepEqual(overflow, [], name + " has horizontal overflow");
      if (output)
        await page.screenshot({
          path: output + "/" + locale + "-" + width + "-" + name + ".png",
          animations: "disabled",
        });
    };
    async function edit() {
      await open.click();
      const builder = dialog.getByRole("button", {
        name: /Build a bundle|自选拼好课/,
      });
      await builder.focus();
      await page.keyboard.press("Enter");
    }
    async function add(code) {
      await find.fill(code.replace(" ", ""));
      await dialog.locator('[data-bundle-course="' + code + '"]').click();
    }
    async function accept(codes) {
      await apply.click();
      await dialog.waitFor({ state: "hidden" });
      await page.waitForURL(
        (url) =>
          url.searchParams.get("swap") === slot + "|" + codes.join(" + "),
      );
      await main
        .getByText(
          t(
            /Bundle for ANTHROP 2200 · Planning only/,
            /组合替代 ANTHROP 2200 · 仅规划/,
          ),
        )
        .first()
        .waitFor();
    }
    await page.goto(origin + "/lists/pathways/INFOSYS-BS?variant=standard");
    const failFirst = outage;
    await edit();
    if (failFirst) await button(t("Retry", "重试")).click();
    await find.waitFor();
    assert.ok(await apply.isDisabled());
    await shot("directory");
    await find.fill("not-a-real-class");
    await button(t("Clear filters", "清空筛选")).click();
    await button("2 + 2").click();
    const ratings = button(t("RMP difficulty", "RMP 难度"));
    await ratings.click();
    const scores = await dialog
      .locator("[data-bundle-course]")
      .allTextContents();
    assert.ok(scores.length > 1);
    const values = scores.map((s) => Number(s.match(/RMP ([\d.]+)\/5/)[1]));
    assert.deepEqual(
      values,
      [...values].sort((a, b) => a - b),
    );
    await ratings.click();
    await add(pair[0]);
    assert.ok(await apply.isDisabled());
    await add(pair[1]);
    assert.match(await dialog.innerText(), /2 \+ 2 = 4/);
    await shot("two-plus-two");
    await accept(pair);
    await edit();
    await custom.waitFor();
    await button(t("Remove ", "移除 ") + pair[1]).click();
    await button("3 + 2").click();
    await add(plus[0]);
    assert.match(await dialog.innerText(), /2 \+ 3 = 5/);
    await custom.click();
    await add("CSE 2451");
    assert.match(await dialog.innerText(), /2 \+ 3 \+ 2 = 7/);
    await button(t("Remove CSE 2451", "移除 CSE 2451")).click();
    await button(t("Remove ", "移除 ") + pair[0]).click();
    await button("3 + 2").click();
    await shot("two-credit-candidates");
    await add(plus[1]);
    assert.match(await dialog.innerText(), /3 \+ 2 = 5/);
    assert.match(await dialog.innerText(), /\+1 extra|超出 1 学分/);
    await shot("three-plus-two");
    await accept(plus);
    assert.equal(
      requests,
      failFirst ? 2 : 1,
      "One catalog read per successful release",
    );
    const shared = page.url();
    outage = mobile && locale === "zh";
    const failRestore = outage;
    await page.reload();
    if (failRestore) {
      const retry = button(t("Retry", "重试"), main);
      await retry.waitFor();
      assert.ok(await save.isDisabled());
      await retry.click();
    }
    await main
      .getByText(/EARTHSC 1108 \+ ANIMSCI 2000 · 5 .*\(\+1\)/)
      .waitFor();
    assert.equal(page.url(), shared);
    await open.scrollIntoViewIfNeeded();
    await shot("applied");
    const download = page.waitForEvent("download");
    await button(t("Download JSON", "下载 JSON"), main).click();
    const data = JSON.parse(
      readFileSync(await (await download).path(), "utf8"),
    );
    const replacement = data.replacementEvidence[slot];
    assert.deepEqual(replacement.choice.codes, plus);
    assert.equal(replacement.choice.planningOnly, true);
    assert.equal(replacement.extraCredits, 1);
    assert.equal(replacement.requiredCredits, 4);
    assert.ok(!Object.hasOwn(data, "bundleCatalog"));
    await save.click();
    await button(t("Save plan", "保存方案")).click();
    await main
      .getByRole("link", { name: t("Open saved plan", "打开已存方案") })
      .waitFor();
    const saved = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      PLAN_STORAGE_KEY,
    );
    const courses = saved.scenarios
      .at(-1)
      .plan.semesters.flatMap((s) => s.courses);
    for (const code of plus) {
      const matches = courses.filter(
        (c) => c.subject + " " + c.number === code,
      );
      assert.equal(matches.length, 1);
      assert.equal(matches[0].status, "planned");
      assert.equal(matches[0].credits, null);
    }
    await edit();
    await button(t("All alternatives", "全部备选课")).click();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(page.url(), shared);
    await button(t("Reset swaps", "还原换课"), main).click();
    await page.waitForURL((url) => !url.searchParams.has("swap"));
    assert.equal(
      await main.getByText(/EARTHSC 1108 \+ ANIMSCI 2000/).count(),
      0,
    );
    assert.deepEqual(errors, []);
    console.log("Bundle builder passed", locale, width);
  } finally {
    await context.close();
  }
}
try {
  for (const [width, locale] of [
    [1280, "en"],
    [390, "zh"],
    [320, "en"],
    [1280, "zh"],
  ])
    await check(width, locale);
} finally {
  await browser.close();
}
