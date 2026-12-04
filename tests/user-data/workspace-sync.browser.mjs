import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  planSchema,
} from "../../src/lib/planning/model.ts";
import { addPlanningCourse } from "../../src/lib/planning/workspace.ts";
import { exchangeItemSchema } from "../../src/lib/saved/exchange.ts";
import { syllabus } from "./fixtures.mjs";
import { newSyncState } from "../../src/lib/sync/model.ts";
import { collectionSchema } from "../../src/lib/saved/collection-schema.ts";
import { calendarSchema } from "../../src/lib/calendar/model.ts";
import { date, isolate, fixtureResponse } from "../ui-review/fixtures.mjs";
import { localOrigin } from "../ui-review/routes.mjs";
const origin = localOrigin(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://127.0.0.1:3000",
);
const output = resolve(
  process.env.USER_DATA_SCREENSHOT_DIR ?? "/tmp/osu-workspace-sync",
);
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
await mkdir(output, { recursive: true });
const account = "review-user";
const planKey = PLAN_STORAGE_KEY + ":account:" + account;
const savedKey = "course-atlas:saved-workspace:v1:account:" + account;
const base = addPlanningCourse(
  emptyPlan(),
  { subject: "CSE", number: "2221" },
  "Spring2027",
  () => "course-2221",
);
base.schedule.calendars = [
  calendarSchema.parse({
    id: "study",
    title: "Study calendar",
    kind: "personal",
    updatedAt: date,
    events: [
      {
        id: "event-1",
        title: "Study group",
        allDay: true,
        start: "2027-01-11",
        end: "2027-01-11",
        category: "event",
        location: "Original hall",
      },
    ],
  }),
];
const local = structuredClone(base),
  remote = structuredClone(base);
local.semesters[0].courses[0].title = "Device course title";
remote.semesters[0].courses[0].title = "Cloud course title";
local.schedule.campuses = { Spring2027: "LMA" };
remote.schedule.calendars[0].description = "Cloud-only description";
local.schedule.calendars[0].events[0].location = "Device library";
remote.schedule.calendars[0].events[0].location = "Cloud classroom";
const collection = (name) => ({
  kind: "collection",
  payload: collectionSchema.parse({
    id: "a2222222-2222-4222-8222-222222222222",
    name,
    tags: [],
    members: [],
  }),
});
const folder = collection("Device folder"),
  cloudFolder = collection("Cloud folder");
const key = "collection:" + folder.payload.id;
async function seed(
  page,
  needsReview = false,
  initialState = {},
  syllabi = [],
) {
  const state = {
    ...newSyncState(account),
    initialized: true,
    enabled: !needsReview,
    needsReview,
    cursor: 2,
    baseline: {
      [key]: { key, version: 1, item: collection("Original folder") },
    },
    seen: { [key]: folder },
    conflicts: [
      { key, local: folder, remote: { key, version: 2, item: cloudFolder } },
    ],
    ...initialState,
  };
  const workspace = {
    version: 2,
    records: Object.fromEntries(
      ["saved", "saved-sections", "saved-instructors", "saved-syllabi"].map(
        (name) => ["course-atlas:" + name + ":v1", "[]"],
      ),
    ),
    collections: [folder.payload],
  };
  workspace.records["course-atlas:saved-syllabi:v1"] = JSON.stringify(syllabi);
  await page.evaluate(
    async ({ planKey, savedKey, state, plan, workspace }) => {
      localStorage.setItem(planKey, JSON.stringify(plan));
      localStorage.setItem(savedKey, JSON.stringify(workspace));
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open("waho-user-data", 2);
        req.onupgradeneeded = () => {
          for (const [name, keyPath] of [
            ["sync", "accountId"],
            ["telemetry", "id"],
          ])
            req.result.createObjectStore(name, { keyPath });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction("sync", "readwrite");
        tx.objectStore("sync").put(state);
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    },
    {
      planKey,
      savedKey,
      state,
      workspace,
      plan: {
        base: planSchema.parse(base),
        plan: planSchema.parse(local),
        version: 1,
      },
    },
  );
}
async function readSettings(page) {
  return page.evaluate(async (account) => {
    const db = await new Promise((resolve, reject) => {
      const q = indexedDB.open("waho-user-data", 2);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
    const state = await new Promise((resolve, reject) => {
      const q = db.transaction("sync").objectStore("sync").get(account);
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => reject(q.error);
    });
    db.close();
    return state;
  }, account);
}
try {
  for (const [width, locale] of [
    [1440, "en"],
    [390, "zh"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 920 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    try {
      await isolate(context, origin, "account", locale, new Set());
      await context.route(origin + "/qa-sync-fixture", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: "<!doctype html><body></body>",
        }),
      );
      let cloud = planSchema.parse(remote),
        version = 2;

      await context.route(origin + "/api/planning/backup", (route) => {
        if (route.request().method() === "PUT") {
          const input = route.request().postDataJSON();
          if (input.accountId !== account || input.version !== version)
            return route.fulfill({ status: 409, json: { error: "stale" } });
          cloud = planSchema.parse(input.plan);
          version++;
        }
        return route.fulfill({
          json: { accountId: account, plan: cloud, version },
        });
      });
      const page = await context.newPage();
      const t = (en, zh) => (locale === "zh" ? zh : en);
      const button = (name, within = page) =>
        within.getByRole("button", { name, exact: true });
      const go = async (path) => {
        await page.goto(origin + path, { waitUntil: "domcontentloaded" });
      };
      const open = async (feature) => {
        await page
          .locator(
            '[data-sync-feature="' + feature + '"][data-conflict="true"]',
          )
          .first()
          .click();
        return page.getByRole("dialog");
      };
      const screenshot = async (name) => {
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "Viewport overflow",
        );
        await page.screenshot({
          path: resolve(output, name + "-" + width + ".png"),
        });
      };
      await go("/qa-sync-fixture");
      await seed(page);
      await go("/saved");
      let dialog = await open("favorites");
      await dialog.locator("dd").filter({ hasText: "Cloud folder" }).waitFor();
      await dialog.locator("dd").filter({ hasText: "Device folder" }).waitFor();
      await screenshot("favorites");
      await button(t("Pause sync", "暂停同步"), dialog).click();
      await button(t("Resume sync", "恢复同步"), dialog).waitFor();
      assert.equal((await readSettings(page)).features.favorites, false);
      assert.equal(
        await button(t("Use cloud", "使用云端"), dialog).isDisabled(),
        true,
      );
      await button(t("Resume sync", "恢复同步"), dialog).click();
      await button(t("Use cloud", "使用云端"), dialog).click();
      await page.waitForFunction(
        (key) =>
          JSON.parse(localStorage.getItem(key)).collections[0].name ===
          "Cloud folder",
        savedKey,
      );
      await go("/account");
      await page
        .locator('[data-sync-feature="planning"][data-conflict]')
        .waitFor();
      await go("/planning");
      dialog = await open("planning");
      await dialog.getByText(/CSE 2221.*Device course title/).waitFor();
      await dialog.getByText("Device course title", { exact: true }).waitFor();
      await dialog.getByText("Cloud course title", { exact: true }).waitFor();
      assert.equal(
        await dialog.getByText("Cloud classroom", { exact: true }).count(),
        0,
      );
      await screenshot("planning");
      await button(t("Use cloud values", "使用云端值"), dialog).click();
      await page.waitForFunction(
        (key) =>
          JSON.parse(localStorage.getItem(key)).plan.semesters[0].courses[0]
            .title === "Cloud course title",
        planKey,
      );
      await page.waitForFunction(
        (key) =>
          JSON.parse(localStorage.getItem(key)).cloud.schedule.campuses
            ?.Spring2027 === "LMA",
        planKey,
      );
      assert.equal(
        cloud.schedule.campuses.Spring2027,
        "LMA",
        "Independent local edits must survive a conflict choice",
      );
      assert.equal(
        cloud.schedule.calendars[0].events[0].location,
        "Cloud classroom",
      );
      const state = await page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key)),
        planKey,
      );
      assert.equal(
        state.plan.schedule.calendars[0].events[0].location,
        "Device library",
      );
      assert(state.conflict, "The calendar conflict must remain undecided");
      await go("/calendar");
      dialog = await open("calendars");
      await dialog.getByText(/Study calendar.*Study group/).waitFor();
      await dialog.getByText("Device library", { exact: true }).waitFor();
      await dialog.getByText("Cloud classroom", { exact: true }).waitFor();
      await screenshot("calendar");
      await button(t("Keep device values", "保留本机值"), dialog).click();
      await page.waitForFunction((key) => {
        const state = JSON.parse(localStorage.getItem(key));
        return (
          !state.conflict &&
          state.cloud.schedule.calendars[0].events[0].location ===
            "Device library"
        );
      }, planKey);
      assert.equal(
        cloud.schedule.calendars[0].description,
        "Cloud-only description",
      );
      assert.equal(cloud.semesters[0].courses[0].title, "Cloud course title");
      await button(t("Sync now", "立即同步"), dialog).click();
      assert.equal(new URL(page.url()).pathname, "/calendar");
      await context.route(
        origin + "/api/account/development",
        async (route) => {
          if (route.request().method() === "GET")
            return route.fulfill({
              json: {
                development: true,
                linked: true,
                label: "Review account",
              },
            });
          const { action } = route.request().postDataJSON();
          if (action === "preview")
            return route.fulfill({
              json: {
                preview: "review-only",
                favorites: 0,
                calendars: 1,
                documents: 0,
                conflicts: ["account.planning.appliedVersion"],
                differences: [
                  {
                    path: ["planning", "appliedVersion"],
                    local: "AU2025",
                    cloud: "AU2026",
                  },
                ],
              },
            });
          assert.equal(
            action,
            "pull",
            "Conflict preview must not promote any changes",
          );
          return route.fulfill({ json: { development: true, linked: true } });
        },
      );
      await go("/qa-sync-fixture");
      await seed(page, false, { enabled: false, conflicts: [], outbox: [] });
      await go("/account");
      await button(t("Preview merge to production", "预览合并到生产")).click();
      const preview = page
        .locator("section")
        .filter({
          has: page.getByRole("button", {
            name: t("Preview merge to production", "预览合并到生产"),
          }),
        })
        .last();
      await preview.locator("dd").filter({ hasText: "AU2025" }).waitFor();
      await preview.locator("dd").filter({ hasText: "AU2026" }).waitFor();
      await preview
        .locator("dt")
        .filter({ hasText: t("Development account", "开发账号") })
        .waitFor();
      await preview
        .locator("dt")
        .filter({ hasText: t("Production account", "生产账号") })
        .waitFor();
      assert.equal(
        await button(
          t("Merge these changes to production", "将这些修改合并到生产"),
        ).count(),
        0,
      );
      await screenshot("development-preview");
      const localItem = exchangeItemSchema.parse({
        kind: "syllabus",
        payload: { ...syllabus, checkedAt: "2026-12-02T02:51:03.347Z" },
      });
      const remoteItem = exchangeItemSchema.parse({
        kind: "syllabus",
        payload: { ...syllabus, checkedAt: "2026-12-01T19:33:44.565Z" },
      });
      const syllabusKey = "syllabus:" + syllabus.id;
      await go("/qa-sync-fixture");
      await seed(
        page,
        false,
        {
          enabled: false,
          conflicts: [
            {
              key: syllabusKey,
              local: localItem,
              remote: { key: syllabusKey, version: 2, item: remoteItem },
            },
          ],
        },
        [localItem.payload],
      );
      await go("/saved");
      await page.waitForFunction(async (account) => {
        const db = await new Promise((resolve) => {
          const req = indexedDB.open("waho-user-data", 2);
          req.onsuccess = () => resolve(req.result);
        });
        const state = await new Promise((resolve) => {
          const req = db.transaction("sync").objectStore("sync").get(account);
          req.onsuccess = () => resolve(req.result);
        });
        db.close();
        return state?.conflicts.length === 0;
      }, account);
      assert.equal((await readSettings(page)).enabled, false);
      assert.equal(
        await page
          .locator('[data-sync-feature="favorites"][data-conflict="true"]')
          .count(),
        0,
      );
      assert.equal(
        await page.evaluate(
          (key) =>
            JSON.parse(
              JSON.parse(localStorage.getItem(key)).records[
                "course-atlas:saved-syllabi:v1"
              ],
            )[0].checkedAt,
          savedKey,
        ),
        localItem.payload.checkedAt,
      );
      const changedItem = structuredClone(remoteItem);
      changedItem.payload.entry.catalogNumber = "1200";
      changedItem.payload.entry.classNumber = "29740";
      changedItem.payload.section.classNumber = "29740";
      await go("/qa-sync-fixture");
      await seed(
        page,
        false,
        {
          enabled: false,
          conflicts: [
            {
              key: syllabusKey,
              local: localItem,
              remote: { key: syllabusKey, version: 3, item: changedItem },
            },
          ],
        },
        [localItem.payload],
      );
      await go("/saved");
      const urgent = page
        .locator('[data-sync-feature="favorites"][data-conflict="true"]')
        .first();
      await urgent.waitFor();
      assert.equal(
        await urgent.evaluate((el) => {
          const probe = document.createElement("span");
          probe.style.color = "var(--color-destructive)";
          el.append(probe);
          const expected = getComputedStyle(probe).color;
          probe.remove();
          return (
            getComputedStyle(el).color === expected &&
            getComputedStyle(el).borderTopColor === expected
          );
        }),
        true,
        "A pending conflict uses the urgent foreground and border",
      );
      dialog = await open("favorites");
      const courseField = dialog.locator(
        '[data-sync-field="entry.catalogNumber"]',
      );
      await courseField
        .getByText(t("Syllabus · Course number", "课程大纲 · 课程号"), {
          exact: true,
        })
        .waitFor();
      assert.deepEqual(await courseField.locator("dd").allTextContents(), [
        "1151",
        "1200",
      ]);
      const classField = dialog.locator(
        '[data-sync-field="entry.classNumber"]',
      );
      await classField
        .getByText(t("Syllabus · Class number", "课程大纲 · 班号"), {
          exact: true,
        })
        .waitFor();
      assert.deepEqual(await classField.locator("dd").allTextContents(), [
        "12345",
        "29740",
      ]);
      assert.equal(
        await dialog.locator('[data-sync-field="checkedAt"]').isVisible(),
        false,
      );
      await screenshot("favorites-course-class");

      console.log(
        locale,
        width,
        "resolved favorites, academic-plan and nested calendar conflicts on their own pages",
      );
    } finally {
      await context.close();
    }
  }

  const previewContext = await browser.newContext({
    viewport: { width: 950, height: 900 },
    serviceWorkers: "block",
  });
  try {
    await isolate(previewContext, origin, "account", "en", new Set());
    await previewContext.route(origin + "/qa-sync-fixture", (r) =>
      r.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
    );
    await previewContext.route(origin + "/api/sync", (r) =>
      r.fulfill({
        json: {
          accountId: account,
          cursor: 2,
          floor: 1,
          reset: false,
          records: [{ key, version: 2, item: cloudFolder }],
          receipts: [],
        },
      }),
    );
    const page = await previewContext.newPage();
    await page.goto(origin + "/qa-sync-fixture");
    await seed(page, true);
    await page.goto(origin + "/account");
    await page
      .getByRole("button", { name: "Review merge", exact: true })
      .click();
    let dialog = page.getByRole("dialog", { name: "Merge favorites" });
    await dialog.locator("dd").filter({ hasText: "Cloud folder" }).waitFor();
    await dialog.locator("dd").filter({ hasText: "Device folder" }).waitFor();
    assert.equal(
      await dialog
        .getByRole("button", { name: "Use cloud", exact: true })
        .count(),
      0,
    );
    await page.screenshot({
      path: resolve(output, "account-merge-preview.png"),
    });
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await page.goto(origin + "/saved");
    await page
      .locator('[data-sync-feature="favorites"][data-conflict]')
      .click();
    dialog = page.getByRole("dialog", { name: "Favorites sync" });
    await dialog
      .getByRole("button", { name: "Review favorites merge", exact: true })
      .click();
    await dialog.locator("dd").filter({ hasText: "Cloud folder" }).waitFor();
    await dialog
      .getByRole("button", {
        name: "Merge & enable favorites sync",
        exact: true,
      })
      .click();
    await dialog
      .getByRole("button", { name: "Keep device", exact: true })
      .waitFor();
    const enabled = await readSettings(page);
    assert.deepEqual(enabled.features, {
      favorites: true,
      planning: false,
      calendars: false,
    });
    assert.equal(enabled.needsReview, false);
    console.log(
      "Expired history preview shows both folder names before merging; resuming favorites leaves other categories paused",
    );
  } finally {
    await previewContext.close();
  }
  for (const kind of ["guest", "unverified"]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 850 },
      serviceWorkers: "block",
    });
    try {
      await isolate(context, origin, "account", "en", new Set());
      await context.route(origin + "/qa-sync-fixture", (r) =>
        r.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
      );
      await context.route(origin + "/api/auth/get-session", (r) => {
        const response = fixtureResponse(
          new URL(r.request().url()),
          "account",
          null,
        );
        return r.fulfill({
          json:
            kind === "guest"
              ? null
              : {
                  ...response.json,
                  user: { ...response.json.user, emailVerified: false },
                },
        });
      });
      const page = await context.newPage();
      const exchanges = [];
      page.on("request", (req) => {
        if (
          ["/api/sync", "/api/planning/backup"].includes(
            new URL(req.url()).pathname,
          )
        )
          exchanges.push(req.url());
      });
      await page.goto(origin + "/qa-sync-fixture");
      await seed(page);
      await page.goto(origin + "/saved");
      await page.locator('[data-sync-feature="favorites"]').click();
      const dialog = page.getByRole("dialog", { name: "Favorites sync" });
      await dialog
        .getByRole("link", {
          name:
            kind === "unverified" ? "Verify email to sync" : "Sign in to sync",
        })
        .waitFor();
      assert.equal(
        await dialog.getByText("Device folder", { exact: true }).count(),
        0,
      );
      assert.equal(
        await dialog.getByRole("button", { name: "Resume sync" }).count(),
        0,
      );
      await page.goto(origin + "/account");
      if (kind === "unverified")
        await page
          .getByText("Verify your email to sync this device.")
          .waitFor();
      assert.equal(
        await page.getByText("Cloud folder", { exact: true }).count(),
        0,
      );
      assert.deepEqual(exchanges, []);
      console.log(
        kind,
        "cannot see cached private comparisons or issue sync requests",
      );
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
