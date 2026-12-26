// Isolated release02. Intercept authentication, allow only loopback reads of
// the app and its catalog. Never send the synthetic plan or identity.
import assert from "node:assert/strict";
import { localOrigin } from "../ui-review/routes.mjs";
import { emptyPlan, PLAN_STORAGE_KEY } from "../../src/lib/planning/model.ts";
import { createScenario } from "../../src/lib/planning/scenarios.ts";
import {
  studyScope,
  studyStamp,
} from "../../src/lib/planning/study-session.ts";
import { expandSettings } from "./study-pages.mjs";
const base = localOrigin(process.env.BASE_URL ?? "http://127.0.0.1:3000");
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const user = {
  id: "retention-test",
  name: "Study",
  email: "study@example.invalid",
  emailVerified: true,
};
const plan = createScenario(emptyPlan(), "Alternate", "alt");
const account = PLAN_STORAGE_KEY + ":account:" + user.id;
const prefix =
  "course-atlas:study-result:v1:" +
  studyStamp(studyScope(user.id, "alt")) +
  ":";
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  let signedIn = true,
    gate,
    solves = 0;
  await context.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (
      u.origin !== base ||
      req.method() !== "GET" ||
      u.pathname.startsWith("/_vercel")
    )
      return route.abort();
    if (u.pathname === "/api/auth/get-session") {
      if (gate) await gate.promise;
      return route.fulfill({
        json: signedIn
          ? {
              user,
              session: {
                id: "test",
                userId: user.id,
                expiresAt: "2035-01-01T00:00:00Z",
              },
            }
          : null,
      });
    }
    if (u.pathname === "/api/account/access")
      return route.fulfill({
        json: {
          admin: false,
          accountId: signedIn ? user.id : null,
          development: false,
          expiresAt: null,
        },
      });
    if (
      u.pathname.startsWith("/api/") &&
      u.pathname !== "/api/planning/reference"
    )
      return route.fulfill({ status: 503, json: {} });
    return route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.exposeFunction("countSchedule", () => solves++);
  await page.addInitScript(
    ({ account, plan }) => {
      localStorage.setItem("course-atlas:locale:v1", "en");
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
      if (!localStorage.getItem(account))
        localStorage.setItem(
          account,
          JSON.stringify({ plan, base: plan, version: 1 }),
        );
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...rest) {
        const input = message?.type === "solve" ? message.input : message;
        if (input?.tree?.version?.treeId && input.options && input.plan)
          void window.countSchedule();
        return send.call(this, message, ...rest);
      };
    },
    { account, plan },
  );
  await page.clock.setFixedTime(new Date("2026-12-15T15:00:00Z"));
  await page.goto(base + "/planning?plan=alt", {
    waitUntil: "domcontentloaded",
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Balance semesters").click();
  await page
    .getByPlaceholder(/Information Systems, INFOSYS/)
    .fill("INFOSYS-BS");
  await page.locator("#ref-program-918").click();
  await button("Preview schedule").click();
  const overview = page.locator("[data-study-overview]");
  await overview.waitFor({ timeout: 60000 });
  const answer = await overview.innerText();
  const hasResult = () =>
    page.evaluate(
      (k) => Object.keys(sessionStorage).some((key) => key.startsWith(k)),
      prefix,
    );
  await page.waitForFunction(
    (k) => Object.keys(sessionStorage).some((key) => key.startsWith(k)),
    prefix,
  );
  assert.equal(solves, 1);
  const next = page.locator("[data-sticky-jump=next]");
  await next.tap();
  await page.locator('[data-term-index="2"]:focus').waitFor();
  await page.clock.setFixedTime(new Date("2026-12-15T17:31:22.037Z"));
  gate = Promise.withResolvers();
  const auth = page.waitForRequest(
    (r) => new URL(r.url()).pathname === "/api/auth/get-session",
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await auth;
  try {
    await page.waitForTimeout(900);
    assert(
      await hasResult(),
      "an unresolved session cannot prune the account result",
    );
    assert.equal(solves, 1);
  } finally {
    gate.resolve();
    gate = undefined;
  }
  await page.locator("[data-study-reused]").waitFor();
  assert.equal(await overview.innerText(), answer);
  await page.locator('[data-term-index="2"]').waitFor();
  assert.equal(solves, 1);
  console.log("PASS signed-in delayed refresh, retained term and 0 new solves");
  await expandSettings(page);
  await button("Preview schedule").click();
  await page.locator("[data-study-reused]").waitFor();
  await overview.waitFor();
  assert.equal(solves, 1);
  await expandSettings(page);
  await page
    .getByRole("spinbutton", { name: "Credits per term, max", exact: true })
    .fill("16");
  await overview.waitFor({ state: "hidden" });
  assert(!(await hasResult()));
  await overview.waitFor({ timeout: 60000 });
  assert.equal(solves, 2);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("[data-study-reused]").waitFor();
  assert.equal(solves, 2);
  console.log(
    "PASS unchanged preview, 1 solve on limit change, 0 on next refresh",
  );
  signedIn = false;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    (k) => !Object.keys(sessionStorage).some((key) => key.startsWith(k)),
    prefix,
  );
  assert.equal(await overview.count(), 0);
  assert.deepEqual(errors, []);
  console.log("PASS confirmed sign-out prunes the account result");
} finally {
  await browser.close();
}
