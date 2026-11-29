import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { snapshot } from "./fixtures.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const origin = new URL(
    process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
  ),
  output = process.env.USER_DATA_SCREENSHOT_DIR ?? ".cache/sync-browser";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const user = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "qa@example.test",
  emailVerified: true,
  name: "Example User",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};
let seq = 0,
  calls = 0,
  dropTitle = null,
  lostOperation = null,
  lostAtLoad = 0;
const trace = [],
  devices = [],
  replayedOperations = [];
const cloud = new Map(),
  receipts = new Map();
async function device(width, seed) {
  const context = await browser.newContext({
    viewport: { width, height: 1000 },
  });
  let signedIn = true,
    loads = 0;
  await context.addInitScript(
    ({ seed, item }) => {
      localStorage.setItem("course-atlas:locale:v1", "en");
      if (seed && !localStorage.getItem("qa-seeded")) {
        localStorage.setItem(
          "course-atlas:saved:v1",
          JSON.stringify([item.payload]),
        );
        localStorage.setItem(
          "course-atlas:saved-workspace:v1",
          JSON.stringify({
            version: 2,
            records: {
              "course-atlas:saved:v1": JSON.stringify([item.payload]),
              "course-atlas:saved-sections:v1": "[]",
              "course-atlas:saved-instructors:v1": "[]",
              "course-atlas:saved-syllabi:v1": "[]",
            },
            collections: [
              {
                id: "a2222222-2222-4222-8222-222222222222",
                name: "Autumn collection",
                tags: ["Degree"],
                members: ["course:" + item.payload.id],
              },
            ],
          }),
        );
        localStorage.setItem("qa-seeded", "true");
      }
    },
    { seed, item: snapshot.items[0] },
  );
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin !== origin.origin || url.pathname.startsWith("/_vercel/"))
      return route.abort();
    if (req.isNavigationRequest() && url.pathname === "/account") loads++;
    const json = (x, status = 200) => route.fulfill({ status, json: x });
    if (url.pathname === "/api/account/status")
      return json({ enabled: true, email: true, passkey: true });
    if (url.pathname === "/api/account/access")
      return json({
        admin: false,
        development: false,
        accountId: null,
        expiresAt: null,
      });
    if (url.pathname === "/api/account/devices") return json({ devices: [] });
    if (url.pathname === "/api/planning/backup")
      return json({ accountId: user.id, version: 0, plan: null });
    if (url.pathname === "/api/telemetry")
      return json({
        receipts: (req.postDataJSON()?.events ?? []).map((event) => event.id),
      });
    if (url.pathname === "/api/auth/get-session")
      return json(
        signedIn
          ? {
              user,
              session: {
                id: "session-id",
                userId: user.id,
                token: "mock-session",
                expiresAt: new Date(Date.now() + 86400000).toISOString(),
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            }
          : null,
      );
    if (url.pathname === "/api/auth/sign-out") {
      signedIn = false;
      return json({ success: true });
    }
    if (url.pathname.startsWith("/api/auth/")) return json([]);
    if (url.pathname === "/api/sync") {
      calls++;
      const body = req.postDataJSON();
      trace.push({
        width,
        request: calls,
        cursor: body.cursor,
        operations: body.operations.map(({ id, key, item }) => ({
          id,
          key,
          title: item?.payload?.title,
        })),
      });
      assert.equal(body.accountId, user.id);
      const results = [];
      for (const op of body.operations) {
        if (op.id === lostOperation?.id && loads > lostAtLoad)
          replayedOperations.push(structuredClone(op));
        if (receipts.has(op.id)) {
          results.push(receipts.get(op.id));
          continue;
        }
        let record = cloud.get(op.key) ?? {
            key: op.key,
            version: 0,
            item: null,
          },
          status = "applied";
        if (
          op.base !== record.version &&
          JSON.stringify(op.item) !== JSON.stringify(record.item)
        )
          status = "conflict";
        else if (JSON.stringify(op.item) !== JSON.stringify(record.item)) {
          record = { key: op.key, item: op.item, version: ++seq };
          cloud.set(op.key, record);
        }
        const r = { id: op.id, status, record };
        receipts.set(op.id, r);
        results.push(r);
      }
      const lost =
        width === 390 && dropTitle
          ? body.operations.find((op) => op.item?.payload?.title === dropTitle)
          : null;
      if (lost) {
        lostOperation = structuredClone(lost);
        lostAtLoad = loads;
        dropTitle = null;
        return route.abort();
      }
      // Keep this device's acknowledgement unavailable until its reload. Other
      // devices' empty polls must never consume the injected response loss.
      if (
        width === 390 &&
        loads <= lostAtLoad &&
        body.operations.some((op) => op.id === lostOperation?.id)
      ) {
        return route.abort();
      }
      return json({
        accountId: user.id,
        cursor: seq,
        floor: 0,
        reset: false,
        records: [...cloud.values()].filter((x) => x.version > body.cursor),
        receipts: results,
      });
    }
    if (url.pathname.startsWith("/api/"))
      return json({ error: "isolated_sync_fixture" }, 503);
    return route.continue();
  });
  const page = await context.newPage();
  devices.push({ width, page });
  return { context, page };
}
async function setup(page) {
  await page.goto(new URL("/account", origin).href);
  await page.getByRole("button", { name: "Sync now", exact: true }).waitFor();
}
async function count(page) {
  return page.evaluate((id) => {
    const raw = localStorage.getItem(
      "course-atlas:saved-workspace:v1:account:" + id,
    );
    return raw
      ? JSON.parse(JSON.parse(raw).records["course-atlas:saved:v1"] ?? "[]")
          .length
      : 0;
  }, user.id);
}
async function syncState(page) {
  return page.evaluate(async (id) => {
    const request = indexedDB.open("waho-user-data");
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return new Promise((resolve, reject) => {
      const query = db.transaction("sync").objectStore("sync").get(id);
      query.onsuccess = () => {
        resolve(query.result);
        db.close();
      };
      query.onerror = () => {
        reject(query.error);
        db.close();
      };
    });
  }, user.id);
}
async function waitForSyncState(page, predicate, message) {
  const deadline = Date.now() + 15000;
  let state;
  while (Date.now() < deadline) {
    state = await syncState(page);
    if (state && predicate(state)) return state;
    await page.waitForTimeout(50);
  }
  assert.fail(
    `${message}: ${JSON.stringify({ outbox: state?.outbox, conflicts: state?.conflicts, cursor: state?.cursor })}`,
  );
}
try {
  const a = await device(1440, true),
    b = await device(390, false);
  await setup(a.page);
  await a.page.waitForFunction(
    (id) =>
      !!localStorage.getItem("course-atlas:saved-workspace:v1:account:" + id),
    user.id,
  );
  assert.equal(
    await a.page.evaluate(
      (id) =>
        JSON.parse(
          JSON.parse(
            localStorage.getItem(
              "course-atlas:saved-workspace:v1:account:" + id,
            ),
          ).records["course-atlas:saved:v1"],
        )[0].description,
      user.id,
    ),
    snapshot.items[0].payload.description,
  );
  await setup(b.page);
  assert.equal(await count(b.page), 1);
  assert.equal(cloud.size, 2);
  const before = calls;
  await b.page.waitForTimeout(2500);
  assert.ok(calls - before < 5, "empty sync must not loop");
  await a.page.screenshot({ path: output + "/desktop.png", fullPage: true });
  await b.page.screenshot({ path: output + "/phone.png", fullPage: true });

  // A lost response leaves a durable operation; reload retries the same operation ID.
  const key = "course:" + snapshot.items[0].payload.id;
  async function changeTitle(page, title) {
    await page.evaluate(
      ({ id, title }) => {
        const k = "course-atlas:saved-workspace:v1:account:" + id,
          w = JSON.parse(localStorage.getItem(k)),
          items = JSON.parse(w.records["course-atlas:saved:v1"]);
        items[0].title = title;
        w.records["course-atlas:saved:v1"] = JSON.stringify(items);
        localStorage.setItem(k, JSON.stringify(w));
        window.dispatchEvent(new Event("course-atlas:preferences"));
      },
      { id: user.id, title },
    );
  }
  dropTitle = "Saved after lost response";
  await changeTitle(b.page, "Saved after lost response");
  await b.page
    .getByText("Waiting to retry · pending changes are kept.", { exact: true })
    .waitFor();
  const failedSeq = seq;
  assert.ok(
    lostOperation,
    "the injected response loss applies to the edited item, not an empty poll",
  );
  const persistedOperation = (await syncState(b.page)).outbox[0];
  assert.deepEqual(
    persistedOperation,
    lostOperation,
    "the unacknowledged operation is durable before reload",
  );
  await b.page.reload();
  await b.page.getByRole("button", { name: "Sync now", exact: true }).waitFor();
  await waitForSyncState(
    b.page,
    (state) => state.outbox.length === 0,
    "reload must acknowledge the durable operation",
  );
  assert.equal(
    seq,
    failedSeq,
    "replay of the lost acknowledgement must not create a second version",
  );
  assert.ok(
    replayedOperations.length > 0,
    "reload retries the durable operation",
  );
  for (const operation of replayedOperations)
    assert.deepEqual(
      operation,
      lostOperation,
      "reload preserves the exact operation id and payload",
    );
  // An offline edit and a cloud edit based on the same revision require a visible choice.
  await b.page.getByRole("button", { name: "Pause", exact: true }).click();
  await waitForSyncState(
    b.page,
    (state) => !state.enabled,
    "pause must persist before editing or navigation",
  );
  const cloudEdit = structuredClone(cloud.get(key).item);
  cloudEdit.payload.title = "Updated on another device";
  cloud.set(key, { key, item: cloudEdit, version: ++seq });
  await changeTitle(b.page, "My offline title");
  await b.page
    .getByRole("button", { name: "Resume sync", exact: true })
    .click();
  await b.page
    .getByRole("heading", { name: "Choose a version", exact: true })
    .waitFor();
  await b.page.getByText("Title", { exact: true }).waitFor();
  await b.page.screenshot({
    path: output + "/phone-conflict.png",
    fullPage: true,
  });
  await b.page.getByRole("button", { name: "Use cloud", exact: true }).click();
  await b.page
    .getByRole("heading", { name: "Choose a version", exact: true })
    .waitFor({ state: "hidden" });

  await b.page.getByRole("button", { name: "Pause", exact: true }).click();
  await waitForSyncState(
    b.page,
    (state) => !state.enabled,
    "pause must persist before editing or navigation",
  );
  const collectionKey = "collection:a2222222-2222-4222-8222-222222222222",
    folderEdit = structuredClone(cloud.get(collectionKey).item);
  folderEdit.payload.name = "Cloud collection name";
  cloud.set(collectionKey, {
    key: collectionKey,
    item: folderEdit,
    version: ++seq,
  });
  await b.page.evaluate((id) => {
    const key = "course-atlas:saved-workspace:v1:account:" + id,
      w = JSON.parse(localStorage.getItem(key));
    w.collections[0].name = "Device collection name";
    localStorage.setItem(key, JSON.stringify(w));
    window.dispatchEvent(new Event("course-atlas:preferences"));
  }, user.id);
  await b.page
    .getByRole("button", { name: "Resume sync", exact: true })
    .click();
  await b.page
    .getByRole("button", { name: "Keep both collections", exact: true })
    .waitFor();
  await b.page.getByText("Name", { exact: true }).waitFor();
  await b.page.screenshot({
    path: output + "/phone-collection-conflict.png",
    fullPage: true,
  });
  await b.page
    .getByRole("button", { name: "Keep both collections", exact: true })
    .click();
  await b.page
    .getByRole("heading", { name: "Choose a version", exact: true })
    .waitFor({ state: "hidden" });
  await b.page.getByRole("button", { name: "Sync now", exact: true }).click();
  await waitForSyncState(
    b.page,
    (state) =>
      state.outbox.length === 0 &&
      Object.values(state.baseline).filter(
        (record) => record.item?.kind === "collection",
      ).length === 2,
    "both collection versions must reach the cloud",
  );
  const folders = [...cloud.values()]
    .filter((x) => x.item?.kind === "collection")
    .map((x) => x.item.payload.name)
    .sort();

  assert.deepEqual(folders, [
    "Cloud collection name",
    "Device collection name (copy)",
  ]);
  await b.page.getByRole("button", { name: "Pause", exact: true }).click();
  await waitForSyncState(
    b.page,
    (state) => !state.enabled,
    "pause must persist before editing or navigation",
  );
  await b.page.goto(new URL("/saved", origin).href);
  await b.page.getByText("Sync paused", { exact: true }).waitFor();
  await b.page.locator(".course-card").first().waitFor();
  await b.page.getByRole("button", { name: "Manage", exact: true }).click();
  await b.page
    .getByRole("checkbox", { name: "Select this view (1)", exact: true })
    .check();
  await b.page
    .getByRole("button", { name: "Organize selection", exact: true })
    .click();
  await b.page.getByRole("button", { name: "Remove (1)", exact: true }).click();
  await b.page.getByText("1 removed", { exact: true }).waitFor();
  assert.equal(await count(b.page), 0);
  // Resume sends the deletion with its base revision rather than re-importing cloud data.
  await b.page.goto(new URL("/account", origin).href);
  await b.page
    .getByRole("button", { name: "Resume sync", exact: true })
    .click();
  await waitForSyncState(
    b.page,
    (state) => state.outbox.length === 0 && state.baseline[key]?.item === null,
    "resuming must acknowledge the paused deletion",
  );
  await a.page.getByRole("button", { name: "Sync now", exact: true }).click();
  await waitForSyncState(
    a.page,
    (state) => state.baseline[key]?.item === null,
    "the other device must receive the deletion",
  );
  assert.equal(await count(a.page), 0);
  assert.equal([...cloud.values()][0].item, null);
  // Signing out reveals the untouched guest snapshot; the account copy remains isolated.
  await a.page.getByRole("button", { name: "Sign out", exact: true }).click();
  await a.page.getByRole("textbox", { name: "Email", exact: true }).waitFor();
  await a.page.goto(new URL("/saved", origin).href);
  await a.page
    .getByRole("heading", { name: /Saved|favorites/i })
    .first()
    .waitFor();
  assert.equal(
    await a.page.evaluate(
      () => JSON.parse(localStorage.getItem("course-atlas:saved:v1")).length,
    ),
    1,
  );
  for (const p of [a.page, b.page])
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
  console.log(
    "Two-device merge, bounded polling, paused deletion, resume, guest isolation and responsive layouts passed (auth and sync mocked)",
  );
} catch (error) {
  console.error(JSON.stringify(trace.slice(-15), null, 2));
  for (const { width, page } of devices) {
    console.error(
      "DEVICE",
      width,
      (await page.locator("body").innerText()).slice(0, 4500),
    );
    console.error(
      await page.evaluate(async (id) => {
        const request = indexedDB.open("waho-user-data");
        const db = await new Promise((resolve) => {
          request.onsuccess = () => resolve(request.result);
        });
        return new Promise((resolve) => {
          const query = db.transaction("sync").objectStore("sync").get(id);
          query.onsuccess = () => {
            resolve(query.result);
            db.close();
          };
        });
      }, user.id),
    );
  }
  throw error;
} finally {
  await browser.close();
}
