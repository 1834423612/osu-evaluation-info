import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { isolate, date } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const origin = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const output = process.env.COMMENT_TRANSLATION_OUTPUT;
if (output) await mkdir(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [locale, width] of [
    ["zh", 390],
    ["en", 320],
    ["en", 1280],
  ]) {
    const zh = locale === "zh";
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    await isolate(context, origin, "home", locale, new Set());
    await context.addInitScript((replace) => {
      Object.defineProperty(window, "LanguageDetector", { value: undefined });
      localStorage.setItem("course-atlas:translation-model:v1", "ollama");
      localStorage.setItem("course-atlas:translation-auto:v1", "true");
      localStorage.setItem(
        "course-atlas:translation-mode:v1",
        replace ? "replace" : "bilingual",
      );
    }, width === 320);
    const source = zh ? "Great professor!" : "讲解很清楚。";
    const result = zh ? "很棒的教授！" : "Clear explanations.";
    const other = "Muy buena clase";
    const messages = [
      source,
      zh ? "CSE 2221 值得推荐" : "Good.",
      other,
      "RMP 5/5 🐸",
    ];
    const votes = { up: 0, down: 0, mine: 0 };
    const items = messages.map((body, i) => ({
      id: "244a730a-a155-4cc9-a0b6-28a090678db" + i,
      body,
      tag: "note",
      mine: false,
      votes,
      createdAt: date,
    }));
    await context.route("**/api/community*", (route) =>
      route.fulfill({
        json: {
          access: "guest",
          votes,
          total: items.length,
          items,
          next: null,
        },
      }),
    );
    const calls = [];
    await context.route("**/api/translate", (route) => {
      const { items, mode } = route.request().postDataJSON();
      for (const item of items)
        if (messages.includes(item.text)) calls.push({ ...item, mode });
      if (items.some((item) => item.text === other))
        return route.fulfill({ status: 503, json: {} });
      return route.fulfill({
        json: {
          version: 1,
          results: items.map(({ id, target }) => ({
            id,
            target,
            translation: result,
            provider: "ollama",
            status: "translated",
            durationMs: 1,
            cache: "miss",
          })),
        },
      });
    });
    const errors = [];
    const page = await context.newPage();
    page.setDefaultTimeout(14000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin);
    await page
      .locator(".course-card [data-analytics-action=course_open]")
      .first()
      .click();
    await page
      .locator('[data-community="course"]')
      .getByRole("button", { name: zh ? /站内讨论/ : /Community discussion/ })
      .click();
    const dialog = page.getByRole("dialog").last();
    const rows = dialog.locator("ol > li");
    await rows.nth(3).waitFor();
    await page.waitForTimeout(350);
    assert.equal(
      calls.length,
      0,
      "automatic translation does not submit comments",
    );
    const action = zh ? "翻译为中文" : "Translate to English";
    assert.equal(
      await dialog.getByRole("button", { name: action, exact: true }).count(),
      2,
    );
    for (const i of [1, 3])
      assert.equal(
        await rows.nth(i).locator("[data-translation-action]").count(),
        0,
      );
    const first = rows.first();
    await first
      .getByRole("button", { name: action, exact: true })
      .press("Enter");
    await first.getByText(result, { exact: true }).waitFor();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].mode, "ollama");
    assert.equal(calls[0].text, source);
    assert.equal(calls[0].context.kind, "student-review");
    assert.equal(calls[0].target, zh ? "zh-CN" : "en");
    assert.equal(
      await first.getByText(source, { exact: true }).count(),
      width === 320 ? 0 : 1,
    );
    if (output)
      await page.screenshot({
        path: output + "/" + locale + "-" + width + ".png",
      });
    await first.locator("[data-translation-action]").click();
    assert(await first.getByText(source, { exact: true }).isVisible());
    const third = rows.nth(2);
    await third.getByRole("button", { name: action, exact: true }).click();
    await third.getByRole("status").waitFor();
    assert(await third.getByText(other, { exact: true }).isVisible());
    assert.equal(calls[1].target, zh ? "zh-CN" : "en");
    assert.equal(calls.length, 2);
    assert.deepEqual(errors, []);
    console.log("Comment translation passed", locale, width);
    await context.close();
  }
} finally {
  await browser.close();
}
