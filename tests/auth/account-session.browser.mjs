import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { snapshot } from "../user-data/fixtures.mjs";
import { newSyncState } from "../../src/lib/sync/model.ts";

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
const output =
  process.env.USER_DATA_SCREENSHOT_DIR ?? ".cache/account-session-browser";
await mkdir(output, { recursive: true });

const now = Date.now();
const anonymousDevices = await fetch(new URL("/api/account/devices", base));
assert.equal(
  anonymousDevices.status,
  401,
  "anonymous requests cannot read account devices",
);
const crossOriginRevoke = await fetch(new URL("/api/account/devices", base), {
  method: "POST",
  headers: {
    Origin: "https://other.example",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ id: "unowned-device" }),
});
assert.equal(
  crossOriginRevoke.status,
  403,
  "cross-site device revocation fails before account lookup",
);
const anonymousRevoke = await fetch(new URL("/api/account/devices", base), {
  method: "POST",
  headers: { Origin: base.origin, "Content-Type": "application/json" },
  body: JSON.stringify({ id: "unowned-device" }),
});
assert.ok(
  [401, 403].includes(anonymousRevoke.status),
  "a device id alone cannot authorize revocation",
);
const user = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Session fixture",
  email: "session@example.test",
  emailVerified: true,
  createdAt: new Date(now - 3 * 86400000).toISOString(),
  updatedAt: new Date(now).toISOString(),
};
const session = {
  id: "this-device",
  userId: user.id,
  token: "fixture-current-session",
  createdAt: new Date(now - 2 * 86400000).toISOString(),
  updatedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + 86400000).toISOString(),
};
const collection = {
  id: "a2222222-2222-4222-8222-222222222222",
  name: "Preserved collection",
  icon: "lucide:folder-heart",
  tags: ["Degree"],
  members: ["course:" + snapshot.items[0].payload.id],
};

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
let activePage;
try {
  for (const width of [1440, 390, 320]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
      reducedMotion: "reduce",
    });
    await context.addInitScript(() => {
      localStorage.setItem("course-atlas:locale:v1", "en");
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    });
    let devicesAvailable = false,
      admin = true,
      legacySessionReads = 0;
    const revoked = [],
      errors = [];
    await context.route("**/*", async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (url.origin !== base.origin || url.pathname.startsWith("/_vercel"))
        return route.abort();
      const json = (value, status = 200) =>
        route.fulfill({ status, json: value });
      if (url.pathname === "/api/auth/get-session")
        return json({ user, session });
      if (url.pathname === "/api/auth/list-sessions") {
        legacySessionReads++;
        return json({ code: "SESSION_NOT_FRESH" }, 403);
      }
      if (url.pathname === "/api/auth/passkey/list-user-passkeys")
        return json({ code: "UNAVAILABLE" }, 503);
      if (url.pathname === "/api/account/access")
        return json({
          admin,
          development: false,
          accountId: user.id,
          expiresAt: now + 86400000,
        });
      if (url.pathname === "/api/account/status")
        return json({
          enabled: true,
          email: true,
          passkey: true,
          profile: false,
        });
      if (url.pathname === "/api/account/devices") {
        if (request.method() === "POST") {
          revoked.push(request.postDataJSON());
          return json({ code: "SESSION_NOT_FRESH" }, 403);
        }
        if (!devicesAvailable) return json({ error: "unavailable" }, 503);
        return json({
          devices: [
            {
              id: session.id,
              agent: "Mozilla/5.0 Windows Chrome/130.0",
              ip: "192.0.2.10",
              createdAt: session.createdAt,
              updatedAt: session.updatedAt,
              expiresAt: session.expiresAt,
              context: { model: "Current laptop" },
              location: null,
            },
            {
              id: "other-device",
              agent: "Mozilla/5.0 Windows Chrome/130.0",
              ip: "192.0.2.11",
              createdAt: session.createdAt,
              updatedAt: session.updatedAt,
              expiresAt: session.expiresAt,
              context: { model: "Other laptop" },
              location: null,
            },
          ],
        });
      }
      if (url.pathname === "/api/debug/session")
        return json({ authorized: false, configured: false, expiresAt: 0 });
      if (url.pathname === "/api/sync") return json({ error: "offline" }, 503);
      if (url.pathname.startsWith("/api/auth/")) return json([]);
      if (url.pathname.startsWith("/api/")) return json({});
      return route.continue();
    });
    const page = await context.newPage();
    activePage = page;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(new URL("/account", base).href);
    const devices = page.locator("#devices");
    await devices
      .getByText("Devices could not be loaded.", { exact: false })
      .waitFor();
    await page
      .getByText("Passkeys could not be loaded.", { exact: false })
      .waitFor();
    devicesAvailable = true;
    await devices.getByRole("button", { name: "Retry", exact: true }).click();
    await devices.getByText("Other laptop · Chrome", { exact: true }).waitFor();
    assert.equal(
      await devices
        .getByText("Devices could not be loaded.", { exact: false })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByText("Passkeys could not be loaded.", { exact: false })
        .count(),
      1,
      "passkey failure does not block device retry",
    );
    assert.equal(
      legacySessionReads,
      0,
      "device display does not call the freshness-gated token endpoint",
    );
    await devices
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    await page
      .getByText(
        "Sign in again to change sign-in security. You can still view your devices.",
        { exact: true },
      )
      .waitFor();
    assert.deepEqual(
      revoked,
      [{ id: "other-device" }],
      "revocation uses an account-scoped id, never a session bearer token",
    );
    assert.equal(
      await devices.getByText("Other laptop · Chrome", { exact: true }).count(),
      1,
    );
    const nav = page.getByRole("navigation", {
      name: "Account sections",
      exact: true,
    });
    await nav
      .getByRole("link", { name: "Administration", exact: true })
      .waitFor();
    admin = false;
    await page.evaluate(() =>
      window.dispatchEvent(new Event("waho:admin-access")),
    );
    await nav
      .getByRole("link", { name: "Administration", exact: true })
      .waitFor({ state: "hidden" });
    admin = true;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await nav
      .getByRole("link", { name: "Administration", exact: true })
      .waitFor();

    for (const anchor of ["sync", "security", "devices", "profile"]) {
      const target = nav.locator(`a[href="#${anchor}"]`);
      await target.click();
      await nav
        .locator(`a[href="#${anchor}"][aria-current=location]`)
        .waitFor();
      assert.equal(await nav.locator("[aria-current]").count(), 1);
      assert.ok(
        await page
          .locator("#" + anchor)
          .evaluate((el) => el.getBoundingClientRect().top >= 60),
        "section heading below the header",
      );
    }
    const state = newSyncState(user.id);
    state.initialized = true;
    state.conflicts = Array.from({ length: 6 }, (_, index) => {
      const local = structuredClone(snapshot.items[0]);
      if (index) local.payload.id += "-" + index;
      const cloud = structuredClone(local);
      cloud.payload.sections[0].meetings[0].startTime = "10:00";
      cloud.payload.description =
        "Cloud description " + "long text ".repeat(80);
      cloud.payload.creditsMin = 6;
      const key = "course:" + local.payload.id;
      return { key, local, remote: { key, item: cloud, version: index + 1 } };
    });
    await page.evaluate(
      async ({ state, collection }) => {
        localStorage.setItem(
          "course-atlas:saved-workspace:v1:account:" + state.accountId,
          JSON.stringify({
            version: 2,
            records: {
              "course-atlas:saved:v1": JSON.stringify(
                state.conflicts.map((conflict) => conflict.local.payload),
              ),
              "course-atlas:saved-sections:v1": "[]",
              "course-atlas:saved-instructors:v1": "[]",
              "course-atlas:saved-syllabi:v1": "[]",
            },
            collections: [collection],
          }),
        );
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open("waho-user-data", 2);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        await new Promise((resolve, reject) => {
          const transaction = db.transaction("sync", "readwrite");
          transaction.objectStore("sync").put(state);
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error);
        });
        db.close();
      },
      { state, collection },
    );
    // Boot the provider from the prepared workspace, so identity and storage
    // scopes agree before the test resumes favorites via the normal switch.
    await page.reload();
    const conflicts = page.getByRole("region", {
      name: "Sync conflicts",
      exact: true,
    });
    await conflicts
      .getByRole("heading", { name: "Choose a version", exact: true })
      .waitFor();
    assert.equal(
      await conflicts.locator("article").count(),
      3,
      "conflicts start with a bounded page",
    );
    await conflicts
      .locator("article")
      .first()
      .getByRole("button", { name: "Compare all 3 fields", exact: true })
      .click();
    await conflicts
      .locator("article")
      .first()
      .getByText("Sections · #12345 (s1) · Meetings · 1 · Start time", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await conflicts
        .locator("article")
        .first()
        .getByText("09:00", { exact: true })
        .count(),
      1,
    );
    assert.equal(
      await conflicts
        .locator("article")
        .first()
        .getByText("10:00", { exact: true })
        .count(),
      1,
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
      "account and conflict content stay inside the viewport",
    );
    await conflicts.screenshot({ path: `${output}/conflicts-${width}.png` });
    await conflicts
      .getByRole("button", { name: "Show more (3 remaining)", exact: true })
      .click();
    assert.equal(await conflicts.locator("article").count(), 6);
    const useCloud = conflicts
      .locator("article")
      .first()
      .getByRole("button", { name: "Use cloud", exact: true });
    assert.equal(
      await useCloud.isDisabled(),
      true,
      "paused favorites cannot be overwritten",
    );
    await page
      .getByRole("switch", { name: "Favorites & folders", exact: true })
      .click();
    await useCloud.click();
    await page.waitForFunction(async (accountId) => {
      const request = indexedDB.open("waho-user-data", 2);
      const db = await new Promise((resolve) => {
        request.onsuccess = () => resolve(request.result);
      });
      return new Promise((resolve) => {
        const query = db.transaction("sync").objectStore("sync").get(accountId);
        query.onsuccess = () => {
          const count = query.result?.conflicts.length;
          db.close();
          resolve(count === 5);
        };
      });
    }, user.id);
    const savedCollection = await page.evaluate(
      (accountId) =>
        JSON.parse(
          localStorage.getItem(
            "course-atlas:saved-workspace:v1:account:" + accountId,
          ),
        ).collections[0],
      user.id,
    );
    assert.deepEqual(
      savedCollection,
      collection,
      "choosing a favorite version preserves collection metadata",
    );
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`account session and field comparison passed at ${width}px`);
  }
} catch (error) {
  if (activePage) {
    console.error(
      (await activePage.locator("body").innerText()).slice(0, 8000),
    );
    console.error(
      await activePage.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .map((element) => ({
            tag: element.tagName,
            class: String(element.className).slice(0, 200),
            text: element.textContent?.slice(0, 90),
            right: element.getBoundingClientRect().right,
            left: element.getBoundingClientRect().left,
          }))
          .filter(
            (element) => element.right > innerWidth + 1 || element.left < -1,
          )
          .slice(0, 20),
      ),
    );
    await activePage.screenshot({
      path: output + "/failure.png",
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser.close();
}
