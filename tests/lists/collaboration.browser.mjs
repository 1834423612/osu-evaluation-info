// Writes only to an explicitly selected, disposable local development sandbox.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { localOrigin } from "../ui-review/routes.mjs";
if (process.env.LIST_SANDBOX_WRITE !== "1")
  throw Error("Use LIST_SANDBOX_WRITE=1 with a disposable local DEV sandbox.");
const origin = localOrigin(process.argv[2]);
const output = process.env.LIST_SCREENSHOTS;
if (output) mkdirSync(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const errors = [];
const label = "Workshop " + randomUUID().slice(0, 8);
async function actor(login, width) {
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width, height: 850 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await context.addInitScript(() => {
    if (!localStorage.getItem("course-atlas:locale:v1"))
      localStorage.setItem("course-atlas:locale:v1", "en");
    localStorage.setItem("course-atlas:translation-guide:v1", "done");
  });
  if (login) {
    const response = await context.request.post(origin + "/api/debug/sandbox", {
      headers: {
        origin,
        "content-type": "application/json",
        "x-waho-sample": login,
      },
      data: {},
      maxRedirects: 0,
      timeout: 60000,
    });
    assert.equal(
      response.status(),
      200,
      "DEV login " +
        login +
        " failed. Observe the sandbox login cooldown before retrying.",
    );
    assert.equal((await response.json()).ok, true);
    const session = await context.request.get(
      origin + "/api/auth/get-session",
      { maxRedirects: 0 },
    );
    assert.equal(
      (await session.json()).user.email,
      "dev-" + login + "@example.invalid",
    );
  }
  const page = await context.newPage();
  page.setDefaultTimeout(18000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  const button = (name) => page.getByRole("button", { name, exact: true });
  const visit = async (id) => {
    await page.goto(origin + "/lists/" + id, { timeout: 60000 });
  };
  async function api(input, status = 200) {
    const post = typeof input !== "string";
    const response = await context.request.fetch(
      origin + "/api/lists" + (post ? "" : "?" + input),
      {
        maxRedirects: 0,
        method: post ? "POST" : "GET",
        headers: { origin, "content-type": "application/json" },
        data: post ? input : undefined,
        timeout: 45000,
      },
    );
    const json = await response.json();
    assert.equal(
      response.status(),
      status,
      login + " " + (post ? input.action : "read") + " " + (json.error ?? ""),
    );
    return json;
  }
  const read = (id, status) => api("id=" + id, status);
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    if (output)
      await page.screenshot({ path: output + "/route-" + name + ".png" });
  };
  return { page, button, visit, read, api, shot };
}
async function ownCopyExercise(owner, guest, id, title) {
  const { page, button, visit, read, shot } = owner;
  await visit(id);
  await button("Delete original list").waitFor();
  let release;
  const paused = new Promise((resolve) => {
    release = resolve;
  });
  const matches = (url) =>
    /^\/lists\/[a-f0-9-]{36}$/.test(url.pathname) &&
    url.pathname !== "/lists/" + id;
  let held = false;
  await page.route(matches, async (route) => {
    held = true;
    await paused;
    await route.continue();
  });
  const arrived = page.waitForResponse(
    (r) =>
      r.url() === origin + "/api/lists" &&
      r.request().method() === "POST" &&
      r.request().postDataJSON()?.action === "fork",
  );
  const click = button("Make private copy").click({ noWaitAfter: true });
  let copy;
  try {
    const response = await arrived;
    assert.equal(response.status(), 200);
    copy = (await response.json()).id;
    assert.notEqual(copy, id);
    await page
      .getByText(/Private copy created/)
      .first()
      .waitFor();
    await page.waitForTimeout(300);
    assert.ok(held, "the new route must still be pending");
    assert.equal(await button("Delete original list").count(), 0);
    assert.equal(await button("Make private copy").count(), 0);
    assert.equal(
      await page
        .getByRole("link", { name: "Open private copy" })
        .getAttribute("href"),
      "/lists/" + copy,
    );
    await shot("fork-navigation");
  } finally {
    release();
    await click;
    await page.unroute(matches);
  }
  await page.waitForURL((url) => url.pathname === "/lists/" + copy);
  await button("Delete this copy").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Move this copy to trash?", { exact: true }).waitFor();
  await dialog.getByText(title, { exact: true }).waitFor();
  await shot("copy-confirm");
  await button("Keep list").click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal((await read(copy)).version, 1);
  await button("Delete this copy").click();
  await button("Move to trash").click();
  await button("Undo delete").waitFor();
  assert.equal((await guest.read(id)).version, 1);
  await read(copy, 404);
  await shot("undo");
  await button("Undo delete").click();
  await button("Delete this copy").waitFor();
  assert.equal((await read(copy)).version, 2);
  assert.equal((await read(copy)).parent.id, id);
  await page.setViewportSize({ width: 390, height: 850 });
  await button("Delete this copy").click();
  await shot("copy-confirm-390");
  await button("Move to trash").click();
  await page.getByRole("link", { name: "Open trash", exact: true }).click();
  await page.waitForURL((url) => url.searchParams.get("scope") === "trash");
  await page.reload();
  const item = page
    .getByRole("listitem")
    .filter({ has: page.getByText(title, { exact: true }) });
  await item.getByText(/Recover until/).waitFor();
  await shot("trash-390");
  await item.getByRole("button", { name: "Restore", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/lists/" + copy);
  await button("Delete this copy").waitFor();
  assert.equal((await read(copy)).version, 3);
  assert.equal((await guest.read(id)).version, 1);
  await page.setViewportSize({ width: 1280, height: 850 });
  await visit(id);
  await button("Delete original list").click();
  await dialog
    .getByText("Move the original to trash?", { exact: true })
    .waitFor();
  await shot("original-confirm");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal((await guest.read(id)).version, 1);
  console.log(
    "Owner fork, pending navigation guard, cancel, undo and recovery after reload passed.",
  );
}
try {
  const owner = await actor("alex", 1280);
  const author = await actor("jordan", 390);
  const guest = await actor("", 320);
  const item = {
    id: randomUUID(),
    subject: "MATH",
    catalogNumber: "1151",
    title: "Calculus I",
    term: "1268",
    campus: "COL",
    classNumber: "12345",
    note: "Base note",
    score: 4,
  };
  const content = {
    title: label,
    major: "CSE",
    description: "Before declaring",
    career: "",
    year: "",
    term: "",
    session: "",
    cover: {
      kind: "icon",
      icon: "lucide:book-open",
      background: "#5e385e",
      color: "#ffffff",
    },
    groups: [
      { id: randomUUID(), title: "Essentials", items: [item] },
      { id: randomUUID(), title: "Later", items: [] },
    ],
  };
  const create = {
    action: "create",
    content,
    visibility: "public",
    author: "River",
  };
  const { id } = await owner.api(create);
  const publicRoot = () => guest.read(id);
  const search = async (extra) =>
    (
      await guest.api(
        new URLSearchParams({ scope: "public", q: label, ...extra }).toString(),
      )
    ).lists.map((r) => r.id);
  assert.deepEqual(await search({ kind: "recommendation" }), [id]);
  assert.deepEqual(await search({ kind: "semester" }), []);
  await ownCopyExercise(owner, guest, id, label);
  await author.visit(id);
  await author.button("Make private copy").click();
  await author.page.waitForURL(
    (url) => url.pathname.startsWith("/lists/") && !url.pathname.endsWith(id),
  );
  const fork = author.page.url().split("/").at(-1);
  await owner.read(fork, 404);
  const copy = await author.read(fork);
  assert.equal(copy.visibility, "private");
  const who = await author.page.request.get(
    origin + "/api/account/institution",
    { maxRedirects: 0 },
  );
  assert.equal(
    copy.author,
    (await who.json()).profile.show_nickname ? "Jordan" : null,
  );
  const edit = (who, list, version, fields, rest = {}) =>
    who.api({
      action: "edit",
      id: list,
      version,
      author: who === owner ? "River" : "Jordan",
      visibility: "public",
      content: fields,
      ...rest,
    });
  await edit(author, fork, 1, content);
  assert.deepEqual((await publicRoot()).children, []);
  await author.api(
    { action: "propose", id: fork, version: 2, parentVersion: 1 },
    409,
  );
  await edit(author, fork, 2, { ...content, tags: [] });
  assert.deepEqual(
    (await publicRoot()).children.map((x) => x.id),
    [],
    "Clearing tags must not list an unchanged fork",
  );
  assert.equal((await author.read(fork)).hasChanges, false);
  const branch = structuredClone(content);
  branch.groups[0].items[0].note = "Contributor note";
  branch.groups[1].title = "New group title";
  await edit(author, fork, 3, branch);
  assert.deepEqual(
    (await publicRoot()).children.map((r) => r.id),
    [fork],
  );
  assert.deepEqual(await search({}), [id]);
  await edit(author, fork, 4, branch, { forkMode: "contribution" });
  assert.deepEqual((await publicRoot()).children, []);
  await author.visit(fork);
  await author.page
    .getByText("Contribution only · Public by link", { exact: true })
    .waitFor();
  await author.button("Propose changes").click();
  const modal = author.page.getByRole("dialog");
  await modal.getByRole("textbox").fill("Compare both");
  await modal
    .getByText(/MATH 1151/)
    .first()
    .click();
  await author.shot("propose");
  await author.button("Send proposal").click();
  await author.button("Withdraw proposal").waitFor();
  await author.page
    .getByText("Awaiting review · Not listed under the original", {
      exact: true,
    })
    .waitFor();
  assert.equal((await owner.read(id)).proposals.length, 1);
  assert.deepEqual((await publicRoot()).proposals, []);
  await author.api("history=1&id=" + id, 404);
  const local = structuredClone(content);
  local.groups[0].items[0].note = "Original note";
  local.groups.pop();
  local.term = "2026 秋季";
  await edit(owner, id, 1, local);
  assert.deepEqual(await search({ kind: "semester", term: "1268" }), [id]);
  assert.deepEqual(await search({ kind: "recommendation" }), []);
  const preview = await owner.api({ action: "preview", id, sourceId: fork });
  assert.equal(preview.changes.filter((c) => c.conflict).length, 2);
  await owner.api(
    {
      action: "merge",
      id,
      sourceId: fork,
      version: 2,
      sourceVersion: 6,
      choices: {},
    },
    409,
  );
  await owner.visit(id);
  await owner.button("Review proposal").click();
  const review = owner.page.getByRole("dialog");
  const merge = owner.button("Merge changes");
  await review.getByText("Contributor note", { exact: true }).click();
  assert.ok(await merge.isDisabled());
  await review.getByText("Not in this version", { exact: true }).waitFor();
  await review
    .getByRole("radiogroup")
    .getByText("New group title", { exact: true })
    .click();
  await owner.shot("conflict");
  await merge.click();
  await review.waitFor({ state: "hidden" });
  const merged = await publicRoot();
  assert.equal(merged.version, 3);
  assert.equal(merged.content.groups[0].items[0].note, "Contributor note");
  assert.equal(merged.content.groups[1].title, "New group title");
  assert.equal(merged.content.term, local.term);
  assert.deepEqual(merged.children, []);
  assert.deepEqual((await owner.read(id)).proposals, []);
  const history = await author.api("history=1&id=" + fork);
  assert.equal(history.revisions[0].kind, "accepted");
  const after = await author.read(fork);
  assert.ok(after.hasUpdates);
  assert.equal(after.hasChanges, false);
  const sync = await author.api({ action: "preview", id: fork, sourceId: id });
  assert.equal(sync.changes.length, 1);
  await author.api({
    action: "merge",
    id: fork,
    sourceId: id,
    version: after.version,
    sourceVersion: merged.version,
    choices: {},
  });
  const refreshed = await author.read(fork);
  assert.deepEqual(refreshed.content, merged.content);
  assert.deepEqual((await publicRoot()).children, []);
  await edit(
    author,
    fork,
    refreshed.version,
    { ...refreshed.content, title: label + " alternate" },
    { forkMode: "independent" },
  );
  assert.deepEqual(
    (await publicRoot()).children.map((c) => c.id),
    [fork],
  );
  assert.deepEqual(await search({}), [id]);
  await author.visit(fork);
  await author.page
    .getByText("Independent fork · Listed under the original", { exact: true })
    .waitFor();
  await owner.button("History").click();
  await owner.button("Set baseline v2").click();
  await owner.button("Compare v1").click();
  await review.getByText("Original note").waitFor();
  assert.equal(await owner.button("Restore v1").count(), 0);
  await owner.button("Compare with current").click();
  await review.getByText("Base note").waitFor();
  await owner.shot("restore");
  await owner.button("Restore v1").click();
  await owner.page.locator("[data-confirm-accept]").click();
  await review.waitFor({ state: "hidden" });
  const restored = await publicRoot();
  assert.equal(restored.version, 4);
  assert.deepEqual(restored.content, content);
  assert.equal(restored.author, "River");
  await owner.api({
    action: "delete",
    id,
    version: restored.version,
    confirmKind: "original",
  });
  await guest.read(id, 404);
  assert.deepEqual(await search({}), []);
  const isolated = await author.read(fork);
  assert.equal(isolated.parent, null);
  await owner.page.evaluate(() =>
    localStorage.setItem("course-atlas:locale:v1", "zh"),
  );
  await owner.page.setViewportSize({ width: 320, height: 820 });
  await owner.page.goto(origin + "/lists?scope=trash");
  const archived = owner.page
    .getByRole("listitem")
    .filter({ has: owner.page.getByText(label, { exact: true }) });
  await archived.getByRole("button", { name: "恢复", exact: true }).click();
  await owner.button("恢复公开").waitFor();
  await owner.shot("recover-public-320");
  await owner.button("取消").click();
  await guest.read(id, 404);
  await archived.getByRole("button", { name: "恢复", exact: true }).click();
  await owner.button("恢复公开").click();
  await owner.page.waitForURL((url) => url.pathname === "/lists/" + id);
  await owner.button("删除主课单").waitFor();
  assert.equal((await publicRoot()).version, 5);
  assert.equal((await author.read(fork)).parent.id, id);
  await owner.button("删除主课单").click();
  await owner.page.getByText("将主课单移入回收站？", { exact: true }).waitFor();
  await owner.shot("original-confirm-320");
  await owner.button("移入回收站").click();
  await owner.button("撤销删除").waitFor();
  await guest.read(id, 404);
  await owner.shot("undo-320");
  await author.api({ action: "detach", id: fork, version: isolated.version });
  await guest.read(fork, 404);
  assert.equal((await author.read(fork)).visibility, "private");
  assert.deepEqual(errors, []);
  console.log(
    "Real route list collaboration passed, including publication, copy visibility, merge, history, restore and detach.",
  );
} finally {
  await browser.close();
}
