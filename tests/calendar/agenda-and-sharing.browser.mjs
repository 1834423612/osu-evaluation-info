import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import ICAL from "ical.js";
import { resolve } from "node:path";
import { emptyPlan, PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import {
  addPlanningCourse,
  currentSemester,
} from "../../src/lib/planning/workspace.ts";
import { calendarSchema } from "../../src/lib/calendar/model.ts";
import { recordShareCopies } from "../user-data/share-clipboard.mjs";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.CALENDAR_TEST_BASE_URL ?? "http://localhost:3000",
);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
const out = resolve(
  process.env.CALENDAR_SCREENSHOT_DIR ?? ".cache/calendar-browser",
);
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const shareIds = {
  valid: "dc1b6c84-1f67-44ef-a22f-dd4311c86f01",
  expired: "dc1b6c84-1f67-44ef-a22f-dd4311c86f02",
  empty: "dc1b6c84-1f67-44ef-a22f-dd4311c86f03",
  published: "dc1b6c84-1f67-44ef-a22f-dd4311c86f04",
};
const academicTitle = "Reading Day | Autumn semester 7-week session 2";
const thanksgivingTitle =
  "Thanksgiving Day; no classes, offices closed | Autumn semester, 7-week session 2";
const title =
  "Integrated design studio: final presentation " +
  "with supporting materials ".repeat(5) +
  "A".repeat(75);
const calendar = calendarSchema.parse({
  id: "studio",
  title: "Studio schedule",
  kind: "personal",
  includeAcademic: false,
  updatedAt: "2027-01-01",
  events: [
    {
      id: "presentation",
      title,
      start: "2027-01-12T15:00:00Z",
      end: "2027-01-12T16:00:00Z",
      category: "class",
      allDay: false,
      location: "Room " + "N".repeat(60),
    },
  ],
});
let plan = emptyPlan();
plan = addPlanningCourse(
  plan,
  { subject: "CSE", number: "2221" },
  currentSemester(),
  () => "current",
);
plan = addPlanningCourse(
  plan,
  { subject: "MATH", number: "1151" },
  "Autumn2023",
  () => "previous",
);
plan = addPlanningCourse(
  plan,
  { subject: "ART", number: "2000" },
  null,
  () => "unassigned",
);
plan.schedule.calendars = [calendar];
try {
  for (const locale of ["en", "zh"]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: "reduce",
      timezoneId: "Asia/Shanghai",
    });
    const t = (en, zh) => (locale === "zh" ? zh : en);
    await context.addInitScript(recordShareCopies);
    await context.addInitScript(
      ({ key, plan, locale, shareIds }) => {
        if (!localStorage.getItem(key))
          localStorage.setItem(key, JSON.stringify(plan));
        localStorage.setItem("course-atlas:locale:v1", locale);
        localStorage.setItem("course-atlas:translation-guide:v1", "done");
        for (const id of Object.values(shareIds))
          sessionStorage.setItem(
            "course-atlas:capability:calendar:" + id,
            "X".repeat(43),
          );
      },
      { key: PLAN_STORAGE_KEY, plan, locale, shareIds },
    );
    const intentProof = "e".repeat(64);
    const intents = [];
    let rejectIntent = true;
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (url.pathname === "/api/share-actions") {
        assert.equal(route.request().method(), "POST");
        intents.push(route.request().postDataJSON());
        return rejectIntent
          ? route.fulfill({ status: 404, json: { error: "missing" } })
          : route.fulfill({ json: { ok: true } });
      }
      if (url.pathname === "/api/calendar/public") {
        const id = url.searchParams.get("id");
        return id === shareIds.expired
          ? route.fulfill({ status: 404, json: {} })
          : route.fulfill({
              json: {
                intentProof,
                calendars: [
                  id === shareIds.empty
                    ? { ...calendar, events: [] }
                    : id === shareIds.published
                      ? {
                          ...calendar, id: "osu-official-holidays", title: "假期与停课",
                          events: [{
                            id: "official-thanksgiving", title: "感恩节", officialScope: "停课 · 办公室关闭",
                            description: thanksgivingTitle, start: "2026-11-26", end: "2026-11-27",
                            allDay: true, category: "holiday",
                          }],
                        }
                      : calendar,
                ],
                author: { nickname: "Fixture" },
              },
            });
      }
      if (url.pathname === "/api/calendar/academic")
        return route.fulfill({
          json: {
            days: [
              {
                id: "thanksgiving", date: "2026-11-26", end: "2026-11-26",
                title: thanksgivingTitle, categories: [], kind: "holiday", noClasses: true,
              },
              {
                id: "reading",
                date: "2026-12-10",
                end: "2026-12-10",
                title: academicTitle,
                categories: [],
                kind: "term",
                noClasses: false,
              },
              ...[
                [
                  "exam-period",
                  "2026-12-09",
                  "2026-12-12",
                  "Final examination period",
                ],
                [
                  "second",
                  "2026-12-10",
                  "2026-12-10",
                  "Evening examination schedule",
                ],
                ["friday", "2026-12-11", "2026-12-11", "Last day of classes"],
              ].map(([id, date, end, title]) => ({
                id,
                date,
                end,
                title,
                categories: [],
                kind: "exam",
                noClasses: false,
              })),
            ],
            fetchedAt: "2026-12-01",
          },
        });
      if (url.pathname.startsWith("/api/"))
        return route.fulfill({ status: 503, json: {} });
      return route.continue();
    });
    const page = await context.newPage();
    const capture = (name) =>
      page.screenshot({
        path: resolve(out, name + "-" + locale + "-390.png"),
        animations: "disabled",
      });
    await page.goto(new URL("/planning", base).href);
    const course = page
      .getByRole("button", { name: "CSE 2221", exact: true })
      .first();
    await course.waitFor();
    const unassigned = page.getByRole("heading", {
      name: t("To arrange", "待安排"),
      exact: true,
    });
    const workspaceMenu = page.getByRole("button", {
      name: t("Choose planning workspace", "选择规划工作区"),
      exact: true,
    });
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const sizing = await workspaceMenu.evaluate((node) => {
        const label = node.querySelector("span"),
          icon = node.querySelector("svg");
        const range = document.createRange();
        range.selectNodeContents(label);
        return {
          width: node.clientWidth,
          label: range.getBoundingClientRect().width,
          gap:
            icon.getBoundingClientRect().left -
            range.getBoundingClientRect().right,
          inset:
            node.getBoundingClientRect().right -
            icon.getBoundingClientRect().right,
        };
      });
      assert.ok(
        sizing.gap >= 0 && sizing.gap <= 8 && sizing.inset <= 9,
        JSON.stringify(sizing),
      );
      console.log("planning workspace selector", locale, width, sizing);
    }
    const courseBox = await course.boundingBox();
    const previous = await page
      .getByRole("button", { name: "MATH 1151", exact: true })
      .first()
      .boundingBox();
    assert.ok(
      (await unassigned.boundingBox()).y < courseBox.y &&
        courseBox.y < previous.y,
      "unassigned courses precede the current year and the earlier academic years",
    );
    await capture("current-semester");
    await page.clock.setFixedTime(new Date("2026-12-11T02:00:00Z"));
    await page.goto(new URL("/calendar", base).href);
    const select = page.getByRole("combobox", {
      name: t("Calendar view", "日历视图"),
    });
    const formats = page.getByRole("radiogroup", {
      name: t("Official calendar dates", "官方校历日期"),
    });
    const checkFormatPosition = async () => {
      await formats.waitFor();
      assert.equal(await formats.count(), 1);
      const sourceList = page.getByRole("complementary", {
        name: t("Calendars", "日历清单"),
      });
      const formatBox = await formats.boundingBox();
      assert.ok(
        formatBox.y + formatBox.height <= (await sourceList.boundingBox()).y,
        "the format control precedes the source list and calendar content",
      );
    };
    await checkFormatPosition();
    await select.click();
    await page.getByRole("option", { name: t("Agenda", "日程清单") }).click();
    const row = page.getByRole("button", {
      name: new RegExp("^Integrated design studio"),
    });
    await row.waitFor();
    const geometry = await row.evaluate((node) => ({
      w: node.getBoundingClientRect().width,
      container: node.parentElement.clientWidth,
      h: node.getBoundingClientRect().height,
      wrap: getComputedStyle(node).whiteSpace,
    }));
    await capture("long-agenda");
    assert.ok(
      geometry.w <= geometry.container + 1 &&
        geometry.h > 60 &&
        geometry.wrap === "normal",
      JSON.stringify(geometry),
    );
    await row.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: title }).waitFor();
    await page.keyboard.press("Escape");
    await row.locator(":scope:focus").waitFor();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page
      .getByRole("button", {
        name: t("Edit Studio schedule", "编辑 Studio schedule"),
        exact: true,
      })
      .click();
    const settings = page.getByRole("dialog", {
      name: t("Calendar settings", "日历设置"),
    });
    await capture("calendar-settings");
    const radio = await settings.getByRole("radio").first().boundingBox();
    assert.ok(radio.width <= 36 && radio.height <= 36);
    await settings
      .getByRole("button", {
        name: t("Remove calendar", "移除日历"),
        exact: true,
      })
      .click();
    const confirm = settings.getByRole("button", {
      name: t("Confirm removal", "确认移除"),
      exact: true,
    });
    const drawer = await settings.elementHandle();
    // Read the exiting frame before Vaul unmounts its portal.
    const [exit] = await Promise.all([
      page.waitForFunction(
        (drawer) =>
          drawer.isConnected &&
          drawer.dataset.state === "closed" && {
            heading: drawer.querySelector("h2")?.textContent,
            description: document.getElementById(
              drawer.getAttribute("aria-describedby"),
            )?.textContent,
          },
        drawer,
      ),
      confirm.click(),
    ]);
    assert.deepEqual(await exit.jsonValue(), {
      heading: t("Calendar settings", "日历设置"),
      description: t(
        "Name it, choose an appearance and add sources",
        "设置名称、外观与日程来源",
      ),
    });
    await page
      .locator("[data-calendar-id=studio]")
      .waitFor({ state: "detached" });
    await page.waitForFunction((node) => !node.isConnected, drawer);
    await page
      .getByRole("button", { name: t("New calendar", "新建日历"), exact: true })
      .click();
    await page
      .getByRole("button", {
        name: new RegExp("^" + t("Personal calendar", "个人日历")),
      })
      .click();
    const create = page.getByRole("dialog", {
      name: t("Create your calendar", "创建你的日历"),
      exact: true,
    });
    await create
      .getByRole("textbox", {
        name: t("Calendar name", "日历名称"),
        exact: true,
      })
      .waitFor();
    assert.equal(
      await create
        .getByRole("button", {
          name: t("Remove calendar", "移除日历"),
          exact: true,
        })
        .count(),
      0,
    );
    await create
      .getByRole("button", { name: t("Close", "关闭"), exact: true })
      .click();
    await create.waitFor({ state: "hidden" });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator('[data-calendar-id="osu-official-deadlines"]').getByRole("button").click();
    await checkFormatPosition();
    const official = page.locator('[data-calendar-id="osu-official-academic"]');
    await official.getByRole("button").click();
    await checkFormatPosition();
    const concise = formats.getByRole("radio", { name: t("Concise", "简明"), exact: true });
    const original = formats.getByRole("radio", { name: t("OSU original", "OSU 原文"), exact: true });
    assert.equal(await concise.isChecked(), true, "legacy plans start in concise English");
    await original.click();
    const officialEvent = page
      .locator("[data-date-band]")
      .filter({ hasText: academicTitle });
    const checkDates = async () => {
      const day = (number) =>
        page.getByRole("button", { name: "2026-12-" + number, exact: true });
      const current = day(10);
      assert.equal(await current.getAttribute("aria-current"), "date");
      assert.equal(await day(11).getAttribute("aria-current"), null);
      assert.ok(
        await current
          .locator("span")
          .last()
          .evaluate((node) => {
            const style = getComputedStyle(node);
            return (
              style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
              Number.parseFloat(style.borderRadius) >= node.clientHeight / 2
            );
          }),
        "the date marker is a filled circle on today's Eastern date",
      );
      for (const [title, first, last] of [
        [academicTitle, "10", "10"],
        ["Final examination period", "09", "12"],
        ["Evening examination schedule", "10", "10"],
        ["Last day of classes", "11", "11"],
      ]) {
        const band = page
          .locator("[data-date-band]")
          .filter({ hasText: title });
        const [box, left, right] = await Promise.all([
          band.boundingBox(),
          day(first).boundingBox(),
          day(last).boundingBox(),
        ]);
        assert.ok(
          Math.abs(box.x - left.x) <= 2 &&
            Math.abs(box.x + box.width - right.x - right.width) <= 2,
          title + " spans only its own columns",
        );
        assert.ok((await band.getAttribute("aria-label")).includes(title));
      }
      await current.focus();
      await page.keyboard.press("Enter");
      const entry = page
        .locator("[data-agenda-row]")
        .filter({ hasText: academicTitle });
      await entry.waitFor();
      assert.equal(await entry.locator("strong").innerText(), academicTitle);
      assert.equal(
        await page.locator("[data-agenda-row]").count(),
        3,
        "the selected day includes overlapping ranges and excludes Friday's event",
      );
      await entry.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("dialog", { name: academicTitle }).waitFor();
      await page.keyboard.press("Escape");
      await entry.locator(":scope:focus").waitFor();
      await current.click();
      await entry.waitFor({ state: "detached" });
    };
    await checkDates();
    await capture("official-month");
    await select.click();
    await page
      .getByRole("option", { name: t("Week", "周视图"), exact: true })
      .click();
    await checkDates();
    const label = page.locator(".ui-components-calendar-calendar-week-allDay > span");
    assert.ok(await label.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getClientRects().length === 1 && range.getBoundingClientRect().width <= node.clientWidth;
    }), "the all-day label fits the time-axis column on a single line");
    await capture("official-week");
    await officialEvent.click();
    const detail = page.getByRole("dialog", { name: academicTitle });
    await detail.evaluate(async (node) => {
      await Promise.all(node.getAnimations().map((animation) => animation.finished));
    });
    const detailBox = await detail.boundingBox();
    const viewport = page.viewportSize();
    assert.equal(await detail.getAttribute("data-slot"), "sheet-content");
    assert.ok(detailBox.x >= 0 && detailBox.y >= 0);
    assert.ok(Math.abs(detailBox.x + detailBox.width - viewport.width) <= 1);
    assert.ok(Math.abs(detailBox.y + detailBox.height - viewport.height) <= 1);
    if (viewport.width <= 600) {
      assert.equal(detailBox.width, viewport.width);
      assert.ok(detailBox.height < viewport.height * 0.6);
    } else {
      assert.ok(detailBox.width <= 480);
    }
    assert.equal(await detail.getByRole("button", { name: t("Edit event", "编辑日程") }).count(), 0);
    await capture("official-details");
    await page.keyboard.press("Escape");
    const holidays = page.locator('[data-calendar-id="osu-official-holidays"]');
    await holidays.getByRole("button").click();
    await checkFormatPosition();
    await page.getByRole("button", { name: t("Previous month", "上个月"), exact: true }).click();
    const holidayBand = page.locator("[data-date-band]");
    await holidayBand.filter({ hasText: thanksgivingTitle }).waitFor();
    await concise.click();
    assert.equal(await holidayBand.innerText(), "Thanksgiving Day");
    const language = page.getByRole("combobox", { name: t("Summary language", "摘要语言"), exact: true });
    await language.click();
    await page.getByRole("option", { name: "简体中文", exact: true }).click();
    await holidayBand.filter({ hasText: "感恩节" }).waitFor();
    assert.match(await holidayBand.getAttribute("aria-label"), /停课/);
    await holidayBand.click();
    const conciseDetail = page.getByRole("dialog", { name: "感恩节", exact: true });
    await conciseDetail.getByText(/停课/).first().waitFor();
    await page.keyboard.press("Escape");
    await select.click();
    await page.getByRole("option", { name: t("Agenda", "日程清单"), exact: true }).click();
    const holidayRow = page.locator("[data-agenda-row]").filter({ hasText: "感恩节" });
    await holidayRow.getByText(/停课/).waitFor();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: t("Export", "导出"), exact: true }).click();
    const file = new ICAL.Component(ICAL.parse(await readFile(await (await download).path(), "utf8")));
    assert.equal(file.getFirstSubcomponent("vevent").getFirstPropertyValue("summary"), "感恩节");
    await page.getByRole("button", { name: t("Share & subscribe", "分享与订阅") }).click();
    const share = page.getByRole("dialog", { name: t("Share calendars", "分享日历") });
    const author = share.getByRole("textbox", { name: t("Public nickname (optional)", "公开昵称（可选）"), exact: true });
    assert(await author.isEditable());
    await author.focus();
    await capture("edit-share");
    assert.equal(await share.getByRole("checkbox", { name: new RegExp(t("Holidays & breaks", "假期与停课")) }).isChecked(), true);
    await share.getByRole("button", { name: t("Close", "关闭"), exact: true }).first().click();
    await share.waitFor({ state: "hidden" });
    await page.waitForFunction((key) => {
      const pref = JSON.parse(localStorage.getItem(key)).schedule.officialCalendarPresentation;
      return pref?.mode === "concise" && pref?.locale === "zh";
    }, PLAN_STORAGE_KEY);
    await page.reload();
    await concise.waitFor();
    assert.equal(await concise.isChecked(), true);
    assert.equal(await language.innerText(), "简体中文");
    for (const id of ["missing", "expired", "empty", "valid", "published"]) {
      await page.goto(
        new URL(
          "/calendar/shared" + (id === "missing" ? "" : "?id=" + shareIds[id]),
          base,
        ).href,
      );
      if (id === "missing" || id === "expired") {
        assert.equal(await page.getByRole("textbox", { name: t("Subscription URL", "订阅地址") }).count(), 0);
        const link = page.getByRole("link", {
          name: t("Go to my calendar", "返回我的日历"),
        });
        await link.waitFor();
        assert.equal(await link.getAttribute("href"), "/calendar");
        assert.equal(
          await page
            .getByRole("button", { name: t("Next week", "下一周") })
            .count(),
          0,
        );
        await capture("shared-" + id);
      } else if (id === "empty") {
        await page
          .getByText(
            t("These calendars have no events.", "这些日历中还没有日程。"),
          )
          .waitFor();
      } else if (id === "published") {
        const field = page.getByRole("textbox", { name: t("Subscription URL", "订阅地址") });
        const subscription = new URL(await field.inputValue());
        assert.equal(subscription.pathname, "/api/calendar/feed.ics");
        assert.equal(subscription.searchParams.get("id"), shareIds.published);
        assert.equal(subscription.searchParams.get("key"), "X".repeat(43));
        assert.equal(subscription.hash, "");
        assert.equal(await page.getByRole("link", { name: "Google Calendar" }).getAttribute("href"),
          "https://calendar.google.com/calendar/u/0/r/settings/addbyurl");
        const copy = page.getByRole("button", { name: t("Copy subscription URL", "复制订阅地址") });
        const intent = { resource: "calendar", id: shareIds.published, channel: "copy-link", intentProof };
        await copy.click();
        await page.getByText(t("Could not verify the share. Refresh the link and try again.", "无法确认分享权限，请刷新链接后重试。"), { exact: true }).waitFor();
        assert.deepEqual(intents, [intent]);
        assert.deepEqual(await page.evaluate(() => window.shareCopies), []);
        rejectIntent = false;
        await page.evaluate(() => { window.denyCopy = true; });
        await page.getByRole("button", { name: t("Copy subscription URL", "复制订阅地址") }).click();
        await page.getByText(t("Select the link and copy it manually.", "请选择链接后手动复制。"), { exact: true }).waitFor();
        assert.deepEqual(intents, [intent, intent]);
        await field.focus();
        assert.equal(await field.evaluate(input => input.value.slice(input.selectionStart, input.selectionEnd)), subscription.href);
        assert.equal(await formats.count(), 0, "recipients use the owner's published format");
        await page.getByRole("button", { name: /^感恩节, 停课/ }).click();
        const detail = page.getByRole("dialog", { name: "感恩节", exact: true });
        await detail.getByText("停课 · 办公室关闭").waitFor();
        await detail.getByText(thanksgivingTitle, { exact: true }).waitFor();
        assert.equal(await detail.getByRole("button", { name: t("Edit event", "编辑日程") }).count(), 0);
        await page.keyboard.press("Escape");
      } else {
        const source = page.getByRole("checkbox", { name: /Studio schedule/ });
        await source.waitFor();
        assert.equal(await source.isChecked(), true);
        await source.click();
        assert.equal(await source.isChecked(), false);
        await source.click();
        await capture("shared-valid");
      }
    }
    for (const status of [403, 404]) {
      await page.route("**/api/planning/shares/read", (route) =>
        route.fulfill({ status, json: { error: "unavailable" } }),
      );
      await page.goto(
        new URL("/planning/share/" + shareIds.expired, base).href,
      );
      await page
        .getByRole("alert")
        .filter({ hasText: t("This link expired", "链接已过期") })
        .waitFor();
      const recovery = page.getByRole("link", {
        name: t("Go to my semester plan", "返回我的学期规划"),
      });
      assert.equal(await recovery.getAttribute("href"), "/planning");
      await capture("shared-plan-" + status);
    }
    console.log(locale, { courseY: courseBox.y, agenda: geometry });
    await context.close();
  }
} finally {
  await browser.close();
}
