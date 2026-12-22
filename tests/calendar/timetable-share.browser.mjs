import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import {
  PLAN_STORAGE_KEY,
  emptyPlan,
  planSchema,
} from "../../src/lib/planning/model.ts";
import { isolate } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
import { recordShareCopies } from "../user-data/share-clipboard.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = localOrigin(process.argv[2]);
const out = process.env.TIMETABLE_SCREENSHOTS;
if (out) await mkdir(out, { recursive: true });
const account = "review-user",
  term = "Autumn2026";
const seat = {
  id: "seat",
  subject: "MATH",
  number: "1151",
  kind: "course",
  title: "Private notes",
  section: "0010",
  credits: 5,
  page: null,
  status: "planned",
  userStatus: "registered",
  evidenceRole: "observation",
};
const roster = {
  subject: seat.subject,
  catalogNumber: seat.number,
  title: "Calculus I",
  creditsMin: 5,
  creditsMax: 5,
  campusCode: "COL",
  termCode: "1268",
  sections: [
    {
      classNumber: "10900",
      section: "0010",
      component: "Lecture",
      session: "Full Term",
      instructionMode: "In Person",
      instructors: [{ name: "Instructor" }],
      meetings: [
        {
          days: [0, 2],
          startTime: "9:10 am",
          endTime: "10:05 am",
          startDate: "2026-08-31",
          endDate: "2026-09-18",
          location: "Room 205",
        },
      ],
    },
  ],
};
const grant = {
  id: "12345678-1234-4234-8234-123456789abc",
  token: "a".repeat(43),
  intentProof: "b".repeat(64),
  expiresAt: null,
  author: { timetableTerm: term, includeLocations: false },
};
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale, empty] of [
    [1366, "en", false],
    [390, "zh", false],
    [320, "en", true],
    [1024, "zh", true],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      isMobile: width < 600,
      hasTouch: width < 600,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const t = (en, zh) => (locale === "zh" ? zh : en);
    const plan = planSchema.parse({
      ...emptyPlan(),
      semesters: empty
        ? []
        : [{ term, campus: "COL", reportedCredits: 5, courses: [seat] }],
    });
    const failures = [],
      intents = [],
      writes = [],
      deletes = [];
    let links = empty ? [grant] : [],
      denyRead = true,
      denyCopy = true;
    await isolate(context, origin, "account", locale, new Set());
    await context.addInitScript(recordShareCopies);
    await context.route(origin + "/timetable-fixture", (r) =>
      r.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
    );
    await context.route(origin + "/api/planning/backup*", (r) =>
      r.fulfill({ json: { accountId: account, plan, version: 1 } }),
    );
    await context.route(origin + "/api/calendar/academic*", (r) =>
      r.fulfill({
        json: {
          days: [
            {
              id: "1",
              date: "2026-09-07",
              end: "2026-09-07",
              title: "Labor Day",
              noClasses: true,
              categories: [],
              kind: "holiday",
            },
          ],
        },
      }),
    );
    await context.route(origin + "/api/catalog/course*", (r) =>
      r.fulfill({ json: { course: roster } }),
    );
    await context.route(origin + "/api/share-actions", (r) => {
      intents.push(r.request().postDataJSON());
      return denyCopy
        ? r.fulfill({ status: 403, json: { error: "denied" } })
        : r.fulfill({ json: { ok: true } });
    });
    await context.route(origin + "/api/calendar/links*", (r) => {
      const req = r.request();
      if (req.headers()["x-waho-publication-scope"] !== "u:" + account)
        failures.push("missing scope");
      if (req.method() === "GET") {
        if (new URL(req.url()).searchParams.get("scope") !== "timetable")
          failures.push("mixed calendar grants");
        if (denyRead)
          return r.fulfill({ status: 503, json: { error: "fixture" } });
        return r.fulfill({ json: { links } });
      }
      if (req.method() === "DELETE") {
        deletes.push(req.postDataJSON());
        links = [];
        return r.fulfill({ json: { ok: true } });
      }
      const body = req.postDataJSON();
      writes.push(body);
      const link = {
        ...grant,
        token: (body.includeLocations ? "c" : "a").repeat(43),
        author: { ...grant.author, includeLocations: body.includeLocations },
      };
      links = [link];
      return r.fulfill({ json: link });
    });
    const p = await context.newPage();
    p.setDefaultTimeout(14000);
    p.on("pageerror", (e) => failures.push(e.message.slice(0, 160)));
    try {
      await p.goto(origin + "/timetable-fixture");
      await p.evaluate(
        async ({ account, key, plan }) => {
          localStorage.setItem(
            key + ":account:" + account,
            JSON.stringify({ plan, base: plan, cloud: plan, version: 1 }),
          );
          const db = await new Promise((resolve, reject) => {
            const r = indexedDB.open("waho-user-data", 2);
            r.onupgradeneeded = () => {
              r.result.createObjectStore("sync", { keyPath: "accountId" });
              r.result.createObjectStore("telemetry", { keyPath: "id" });
            };
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
          });
          await new Promise((resolve, reject) => {
            const tx = db.transaction("sync", "readwrite");
            tx.objectStore("sync").put({
              version: 1,
              accountId: account,
              enabled: true,
              initialized: true,
              features: { favorites: false, planning: true, calendars: false },
              once: false,
              cursor: 0,
              baseline: {},
              seen: {},
              outbox: [],
              conflicts: [],
              needsReview: false,
              lastSyncAt: null,
            });
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error);
          });
          db.close();
        },
        { account, key: PLAN_STORAGE_KEY, plan },
      );
      await p.goto(origin + "/timetable");
      const trigger = p.getByRole("button", {
        name: empty
          ? t("Manage shared links", "管理分享链接")
          : t("Share & sync", "分享订阅"),
        exact: true,
      });
      await trigger.click();
      const dialog = p.getByRole("dialog", {
        name: t("Share & subscribe", "分享与订阅"),
      });
      const button = (en, zh) =>
        dialog.getByRole("button", { name: t(en, zh), exact: true });
      const link = dialog.getByRole("textbox", {
        name: t("Timetable link", "课表链接"),
      });
      const retry = button("Retry loading links", "重新读取链接");
      await retry.waitFor();
      denyRead = false;
      await retry.click();
      if (empty) {
        await button("View", "查看").waitFor();
        assert.equal(
          await button("Create live link", "创建实时链接").count(),
          0,
        );
        denyCopy = false;
        await button("View", "查看").click();
      } else {
        const toggle = dialog.getByRole("checkbox");
        assert.equal(await toggle.isChecked(), false);
        await button("Create live link", "创建实时链接").click();
        await link.waitFor();
        assert.deepEqual(writes, [
          {
            timetableTerm: term,
            planningVersion: 1,
            includeLocations: false,
            expiresIn: 604800,
          },
        ]);
      }
      await link.waitFor();
      const shared = new URL(await link.inputValue());
      assert.equal(shared.pathname, "/timetable/share");
      assert.equal(shared.search, "");
      assert.equal(shared.hash, "#id=" + grant.id + "&key=" + grant.token);
      const feed = dialog.getByRole("textbox", {
        name: t("Subscription URL", "订阅地址"),
      });
      const address = new URL(await feed.inputValue());
      assert.equal(address.pathname, "/api/calendar/feed.ics");
      assert.equal(address.searchParams.get("key"), grant.token);
      for (const host of ["calendar.google.com", "outlook.live.com"]) {
        const external = await dialog
          .locator('a[href*="' + host + '"]')
          .getAttribute("href");
        assert(!external.includes(grant.token));
      }
      assert.equal(
        await dialog.locator('a[href^="webcal:"]').getAttribute("href"),
        address.href.replace(/^https?:/, "webcal:"),
      );
      assert(await dialog.getByRole("link", { name: /iPhone/ }).isVisible());
      assert(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
      );
      if (out)
        await p.screenshot({
          path: out + "/timetable-share-" + width + ".png",
        });
      if (!empty) {
        const denied = p.waitForResponse(
          (r) => r.url().endsWith("/api/share-actions") && r.status() === 403,
        );
        await button("Copy timetable link", "复制课表链接").click();
        await denied;
        assert.deepEqual(await p.evaluate(() => window.shareCopies), []);
        denyCopy = false;
        await button("Copy timetable link", "复制课表链接").click();
        await p.waitForFunction(() => window.shareCopies.length === 1);
        assert.equal(
          (await p.evaluate(() => window.shareCopies))[0].value,
          shared.href,
        );
        await dialog.getByRole("checkbox").click();
        await button("Update link", "更新链接").click();
        await p.waitForFunction(() =>
          Array.from(document.querySelectorAll("input[readonly]")).some((el) =>
            el.value.includes("c".repeat(43)),
          ),
        );
        assert.equal(writes[1].includeLocations, true);
      }
      await button("Revoke", "撤销").click();
      await link.waitFor({ state: "hidden" });
      assert.deepEqual(deletes, [{ id: grant.id }]);
      assert(
        intents.every((i) => i.resource === "calendar" && i.id === grant.id),
      );
      await p.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.deepEqual(failures, []);
      console.log(
        locale,
        width,
        empty ? "manage and revoke" : "publish, consent and revoke",
        "OK",
      );
    } catch (error) {
      console.error(
        locale,
        width,
        failures,
        (await p.locator("body").innerText()).slice(-740),
      );
      throw error;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
