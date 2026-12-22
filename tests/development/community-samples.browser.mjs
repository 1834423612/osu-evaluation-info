// Mutates disposable synthetic fixtures only. Supply the isolated server URL.
import assert from "node:assert/strict";
import { answerConfirmation } from "../ui-review/confirmation.mjs";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { localOrigin } from "../ui-review/routes.mjs";
import { exampleComment } from "../../src/lib/development/translated-comments.ts";
if (process.env.COMMUNITY_SANDBOX_WRITE !== "1")
  throw Error(
    "Set COMMUNITY_SANDBOX_WRITE=1 only for a disposable DEV sandbox",
  );
const origin = localOrigin(process.argv[2]);
const port = new URL(origin).port;
if (!port || Number(port) < 1024 || port === "3000")
  throw Error("Use a separate explicit DEV port");
const output = process.env.COMMUNITY_SCREENSHOTS;
if (output) await mkdir(output, { recursive: true });
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  args: ["--no-proxy-server"],
});
const external = [],
  errors = [],
  remoteTranslation = [];
const search = (term) =>
  origin + "/?q=MATH%201151&term=" + term + "&campus=col";
const zhText = "每周先做两道极限题，再看讲义。期中前复习错题比刷整套题更有效。";
const enText =
  "Study groups made the difference for me. We took turns explaining each solution on the whiteboard.";
const note =
  "A spring recitation note for the local DEV exercise " +
  randomUUID().slice(0, 8);
const target = { kind: "course", id: "MATH:1151:COL" };
const btn = (scope, name) =>
  scope.getByRole("button", { name, exact: typeof name === "string" });
async function capture(page, name) {
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  if (output) await page.screenshot({ path: output + "/" + name + ".png" });
}
async function actor(id, name, width) {
  const context = await browser.newContext({
    locale: "en-US",
    viewport: { width, height: 920 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  let verified = false;
  await context.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (u.origin !== origin) {
      external.push(u.hostname);
      return route.abort();
    }
    if (u.pathname === "/api/instructors/photo") {
      errors.push("Unexpected DEV avatar lookup");
      return route.abort();
    }
    if (u.pathname === "/api/translate") {
      remoteTranslation.push(req.method());
      return route.abort();
    }
    if (u.pathname === "/api/community" && req.method() === "POST") {
      assert.ok(verified);
      assert.equal(req.headers()["x-waho-geo"], undefined);
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    if (!localStorage.getItem("course-atlas:locale:v1"))
      localStorage.setItem("course-atlas:locale:v1", "en");
    localStorage.setItem("course-atlas:translation-guide:v1", "done");
  });
  const page = await context.newPage();
  page.setDefaultTimeout(18000);
  page.setDefaultNavigationTimeout(60000);
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(search("1262"));
  const tools = page.locator("[data-debug-tools]");
  const sample = btn(tools, new RegExp(name));
  await tools.waitFor();
  if (!(await sample.isVisible()))
    await tools.locator("button").first().click();
  await tools.getByText("Local · sample database", { exact: true }).waitFor();
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === origin + "/api/debug/sandbox" &&
        r.request().method() === "POST",
      { timeout: 60000 },
    ),
    page.waitForEvent("domcontentloaded", { timeout: 60000 }),
    sample.click(),
  ]);
  assert.equal(
    response.status(),
    200,
    "Sample sign-in failed. Check the DEV login cooldown.",
  );
  const session = await page.request.get(origin + "/api/auth/get-session", {
    maxRedirects: 0,
  });
  assert.equal(session.status(), 200);
  const { user } = await session.json();
  assert.match(user.id, new RegExp("^dev-" + id + "-[a-f0-9]{12}$"));
  assert.equal(user.email, "dev-" + id + "@example.invalid");
  assert.equal(user.name, name);
  verified = true;
  console.log("DEV sample", name);
  return { page, user };
}
const card = (page) =>
  page.locator(".course-card").filter({ hasText: "MATH 1151" }).first();
async function discussion(page, term) {
  await page.goto(search(term));
  await card(page).locator("[data-analytics-action=course_open]").click();
  await page.waitForURL(
    (u) => u.searchParams.get("course") === term + "-MATH-1151-COL",
  );
  await btn(
    page.locator('[data-community="course"]'),
    /Community discussion|站内讨论/,
  ).click();
  const dialog = page.getByRole("dialog").last();
  await dialog.locator("[data-comment-term='1262']").first().waitFor();
  await dialog.locator("[data-comment-term='1268']").first().waitFor();
  await dialog.locator("[data-comment-term='all']").first().waitFor();
  return dialog;
}
const row = (dialog, text) =>
  dialog.locator("ol > li").filter({ hasText: text });
async function translate(page, dialog, source, locale) {
  const zh = locale === "zh-CN",
    tr = exampleComment(source, locale);
  assert.ok(tr);
  const item = row(dialog, source);
  await item
    .locator("[data-comment-term='1268']")
    .filter({ hasText: zh ? "2026 秋季" : "Autumn 2026" })
    .waitFor();
  const action = btn(item, zh ? "翻译为中文" : "Translate to English");
  await action.waitFor();
  assert.equal(await dialog.locator("[data-translation-provider]").count(), 0);
  await action.click();
  const translated = row(dialog, tr);
  await translated.getByText(tr, { exact: true }).waitFor();
  await translated.locator('[data-translation-provider="sample"]').waitFor();
  await capture(page, zh ? "zh-dev" : "en-dev");
  await translated.locator("[data-translation-action]").click();
  await item.getByText(source, { exact: true }).waitFor();
  console.log("Manual sample translation", locale);
}
async function change(page, action, button) {
  const [r] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === origin + "/api/community" &&
        r.request().method() === "POST" &&
        r.request().postDataJSON().action === action,
    ),
    button.click().then(() => {
      if (action === "remove") return answerConfirmation(page, "accept");
    }),
  ]);
  assert.equal(r.status(), action === "comment" ? 201 : 200, action);
  return r.request().postDataJSON();
}
try {
  const { page } = await actor("alex", "Alex", 1280);
  const saved = card(page).locator(
    "[data-analytics-action=course_favorite_folders][aria-pressed=true]",
  );
  const save = card(page).locator("[data-analytics-action=course_favorite]");
  await save.click();
  await saved.waitFor();
  await page.reload();
  await saved.waitFor();
  console.log("Saved spring course persisted");
  let dialog = await discussion(page, "1262");
  await translate(page, dialog, zhText, "en");
  const first = row(dialog, zhText);
  const vote = await change(page, "vote", btn(first, /^Upvote ·/));
  assert.equal(vote.value, 1);
  await btn(first, /^Undo upvote ·/).waitFor();
  const tag = dialog.getByLabel("Applies to", { exact: true });
  await tag.click();
  await page.getByRole("option", { name: "Spring 2026", exact: true }).click();
  await dialog.getByRole("textbox").fill(note);
  const posted = await change(page, "comment", btn(dialog, "Post comment"));
  assert.deepEqual(posted.target, target);
  assert.equal(posted.termCode, "1262");
  await row(dialog, note).locator("[data-comment-term='1262']").waitFor();
  await page.reload();
  dialog = await discussion(page, "1268");
  await btn(row(dialog, zhText), /^Undo upvote ·/).waitFor();
  await row(dialog, note).locator("[data-comment-term='1262']").waitFor();
  await capture(page, "spring-in-autumn");
  console.log("Spring comment and vote persisted on the autumn page");
  await page.goto(search("1268"));
  await btn(page, "Switch to Chinese").click();
  await btn(page, "切换到英文").waitFor();
  dialog = await discussion(page, "1268");
  await translate(page, dialog, enText, "zh-CN");
  await row(dialog, note).getByText("2026 春季", { exact: true }).waitFor();
  const { page: visitor, user } = await actor("guest", "Robin", 390);
  const locked = await discussion(visitor, "1268");
  await locked
    .getByText("Verify your university email", { exact: true })
    .waitFor();
  assert.equal(await locked.getByRole("textbox").count(), 0);
  await row(locked, note).waitFor();
  await capture(visitor, "unverified");
  const result = await visitor.evaluate(
    async ({ id, target, nonce }) => {
      const res = await fetch("/api/community", {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json", "X-Waho-Account": id },
        body: JSON.stringify({
          action: "comment",
          tag: "note",
          target,
          nonce,
          termCode: "1262",
          body: "Unverified DEV test comment",
        }),
      });
      return [res.status, (await res.json()).error];
    },
    { id: user.id, target, nonce: randomUUID() },
  );
  assert.deepEqual(result, [403, "institution_required"]);
  await change(page, "vote", btn(row(dialog, zhText), /^取消点赞 ·/));
  await change(page, "remove", btn(row(dialog, note), "删除"));
  await row(dialog, note).waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  assert.deepEqual(remoteTranslation, []);
  assert.deepEqual(external, []);
  console.log(
    "Unverified posting denied. No external requests or live translation.",
  );
} finally {
  await browser.close();
}
