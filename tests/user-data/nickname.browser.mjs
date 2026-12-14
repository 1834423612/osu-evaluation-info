import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = new URL(
  process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(base.hostname));
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, profileConfigured] of [
    [1280, false],
    [390, true],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: 880 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const user = {
      id: "fixture-id",
      email: "fixture@example.invalid",
      emailVerified: true,
      name: "fixture@example.invalid",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const session = {
      id: "session",
      userId: user.id,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      token: "fixture",
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
    const institution = { verified: true, email: null, primary: true };
    let saved;
    await context.addInitScript(() => {
      localStorage.setItem("course-atlas:locale:v1", "en");
      localStorage.setItem("course-atlas:translation-guide:v1", "done");
    });
    await context.route("**/*", (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== base.origin) return route.abort();
      const json = (value) => route.fulfill({ json: value });
      if (!url.pathname.startsWith("/api/"))
        return req.method() === "GET" ? route.continue() : route.abort();
      switch (url.pathname) {
        case "/api/auth/get-session":
          return json({ user, session });
        case "/api/auth/update-user":
          user.name = req.postDataJSON().name;
          return json({ status: true });
        case "/api/auth/passkey/list-user-passkeys":
          return json([]);
        case "/api/account/status":
          return json({
            enabled: true,
            email: true,
            passkey: true,
            profile: true,
          });
        case "/api/account/access":
          return json({
            admin: false,
            development: false,
            accountId: user.id,
            expiresAt: Date.now() + 86400000,
          });
        case "/api/account/devices":
          return json({ devices: [] });
        case "/api/account/institution":
          if (req.method() === "POST") {
            saved = {
              account: req.headers()["x-waho-account"],
              ...req.postDataJSON(),
            };
            return json({ ok: true, institution });
          }
          return json({
            institution,
            profileConfigured,
            profile: {
              display_name: "",
              show_name: false,
              show_email: false,
              show_nickname: false,
            },
          });
        default:
          return json({});
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(new URL("/account", base).href, {
      waitUntil: "domcontentloaded",
    });
    const checkbox = page.getByRole("checkbox", { name: /Show nickname/ });
    await checkbox.waitFor();
    assert.equal(await checkbox.isChecked(), false);
    async function rename(value) {
      await page.locator("#profile input").fill(value);
      await page
        .locator("#profile")
        .getByRole("button", { name: "Save changes" })
        .click();
      await page.getByText(value, { exact: true }).last().waitFor();
    }
    await rename("MapleLeaf");
    assert.equal(
      await checkbox.isChecked(),
      !profileConfigured,
      "only unconfigured profiles follow the new alias",
    );
    await checkbox.uncheck();
    await rename("MapleBranch");
    assert.equal(
      await checkbox.isChecked(),
      false,
      "a pending explicit choice must survive renaming",
    );
    await page.getByRole("button", { name: "Save visibility" }).click();
    await page.getByText("Saved.", { exact: true }).first().waitFor();
    assert.deepEqual(saved, {
      action: "profile",
      account: user.id,
      display_name: "",
      show_name: false,
      show_email: false,
      show_nickname: false,
    });
    await context.close();
    console.log("PASS", width, { profileConfigured });
  }
} finally {
  await browser.close();
}
