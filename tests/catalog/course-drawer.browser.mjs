import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { isolate } from "../ui-review/fixtures.mjs";
import { course, rmpSummary } from "../ui-review/catalog-fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = localOrigin(process.env.BASE_URL ?? "http://localhost:3000");
const out = process.env.COURSE_DRAWER_OUTPUT ?? ".cache/course-drawer";
await mkdir(out, { recursive: true });
course.sections[0].component = "Lecture";
course.sections[1].component = "Recitation";
const browser = await chromium.launch();
try {
  for (const width of [320, 390, 1280])
    for (const locale of ["zh", "en"]) {
      const zh = locale === "zh";
      // A known profile can still lack evidence of teaching this course.
      rmpSummary.instructors[0].association =
        width === 390 ? "unconfirmed" : "verified";
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
        isMobile: width < 600,
        hasTouch: width < 600,
      });
      await isolate(ctx, base, "home", locale, new Set());
      const p = await ctx.newPage();
      p.setDefaultTimeout(15000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      const snap = async (name) => {
        await p.screenshot({
          path: join(out, ["drawer", width, locale, name].join("-") + ".png"),
        });
        assert(
          await p.evaluate(() =>
            [
              document.documentElement,
              ...document.querySelectorAll('[role="dialog"]'),
            ].every((el) => el.scrollWidth <= el.clientWidth + 1),
          ),
          name + " overflow",
        );
      };
      await p.goto(base);
      const card = p.locator(".course-card").first();
      const title = card.locator("[data-analytics-action=course_open]");
      await title.waitFor();
      await card
        .locator(".course-eyeline")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      const line = await card.locator(".course-eyeline").boundingBox();
      assert.ok((await title.boundingBox()).y >= line.y + line.height - 1);
      await snap("search");
      await title.click();
      const section = p.locator("[data-class-number]").first();
      await section.waitFor();
      const save = p.locator(
        '[role="dialog"] [data-analytics-action=course_favorite_folders]',
      );
      await save.waitFor();
      await save.click({ trial: true });
      await snap("initial");
      assert.equal(await save.getAttribute("aria-pressed"), "true");
      assert.ok(
        await save.locator("svg path").evaluate((path) => {
          const rect = path.getBoundingClientRect(),
            css = getComputedStyle(path);
          return (
            rect.width >= 8 &&
            rect.height >= 10 &&
            css.fill === css.color &&
            css.fill !== "none" &&
            css.visibility === "visible"
          );
        }),
        "saved bookmark must render offline",
      );
      const btn = p.locator(".dw-filter-heading button").first();
      if ((await btn.getAttribute("aria-expanded")) === "false")
        await btn.click();
      for (const key of ["component", "instruction_mode"]) {
        const choices = p.locator('[data-analytics-label="' + key + '"]');
        assert.ok((await choices.count()) >= 2);
        await choices.first().click();
        assert.ok(
          await choices.evaluateAll((items) =>
            items.every((item, i) => {
              const r = item.getBoundingClientRect();
              return items.slice(i + 1).every((next) => {
                const n = next.getBoundingClientRect();
                return r.right + 3 <= n.left || r.bottom + 3 <= n.top;
              });
            }),
          ),
          key + " filters need distinct target areas",
        );
      }
      const center = (el) => el.scrollIntoView({ block: "center" });
      await p.locator(".dw-filter-content").evaluate(center);
      await snap("filters");
      await section
        .getByRole("button", {
          name: zh ? /^展开.*详情$/ : /^Expand .* details$/,
        })
        .click();
      await p.locator(".dw-section-facts").first().evaluate(center);
      for (const kind of ["section", "instructor"]) {
        const buttons = section.locator("[data-community=" + kind + "] button");
        assert.equal(await buttons.count(), 2);
        const graphics = await buttons
          .locator("svg")
          .evaluateAll((nodes) => nodes.map((n) => n.innerHTML));
        assert.equal(graphics.length, 2);
        assert.notEqual(graphics[0], graphics[1]);
      }
      const status = section.locator(
        "[data-section-availability]:not([data-has-seats]) [data-tone]",
      );
      assert.ok(
        await status.evaluate(
          (el) =>
            el.clientHeight < 2 * parseFloat(getComputedStyle(el).lineHeight),
        ),
        "short seat status should fit on one line",
      );
      await snap("section");
      await p.locator("[data-tab-value=ratings]").first().click();
      await p.getByRole("tab", { name: /RMP/ }).first().click();
      await p.locator("[data-rmp-open]").first().click();
      const profile = p.locator("[data-rmp-selected]").first();
      await profile.waitFor();
      const role = profile.locator("[data-directory-role-trigger]").first();
      assert.equal(
        await role.innerText(),
        zh ? "查询 OSU 任职" : "Check OSU role",
      );
      assert.equal(
        await profile.locator("[data-rmp-link=linked]").first().innerText(),
        zh ? "RMP 档案已关联" : "RMP profile linked",
      );
      const note = zh ? "任课关联待确认" : "Teaching link unconfirmed";
      assert.equal((await profile.innerText()).includes(note), width === 390);
      await snap("rmp");
      await role.click();
      const directory = p.locator("[data-directory-popover]");
      await directory.waitFor();
      assert.match(await directory.innerText(), /OSU/);
      assert.ok(
        await profile.locator("[data-rmp-link=linked]").first().isVisible(),
      );
      await p.keyboard.press("Escape");
      await directory.waitFor({ state: "hidden" });
      const strip = profile.locator('[data-community="rmp-review"]').first();
      const counts = strip.locator('[data-source="rmp"]');
      await counts.evaluate(center);
      assert.equal(await counts.locator("a,button,[tabindex]").count(), 0);
      assert.match(await counts.innerText(), /只读|Read only/);
      assert.equal(await strip.locator("button[aria-pressed]").count(), 2);
      await snap("votes");
      assert.deepEqual(errors, []);
      console.log(width, locale, "passed");
      await ctx.close();
    }
} finally {
  await browser.close();
}
