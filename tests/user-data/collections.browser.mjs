import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { course } from "./fixtures.mjs";
const { chromium } = await import(
    process.env.PLAYWRIGHT_MODULE ?? "playwright"
  ),
  base = new URL(
    process.env.USER_DATA_TEST_BASE_URL ?? "http://localhost:3000",
  ),
  out = resolve(
    process.env.USER_DATA_SCREENSHOT_DIR ?? ".cache/collections-browser",
  );
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
try {
  for (const [width, locale] of [
    [1440, "en"],
    [768, "en"],
    [390, "en"],
    [320, "zh"],
  ]) {
    const context = await browser.newContext({
        viewport: { width, height: 1000 },
      }),
      errors = [];
    await context.addInitScript(
      ({ course, locale }) => {
        localStorage.setItem("course-atlas:locale:v1", locale);
        if (!localStorage.getItem("qa-seeded")) {
          localStorage.setItem(
            "course-atlas:saved:v1",
            JSON.stringify([
              course,
              {
                ...course,
                id: course.id + "-second",
                title: "Second course",
                catalogNumber: "1152",
              },
            ]),
          );
          localStorage.setItem("qa-seeded", "true");
        }
      },
      { course, locale },
    );
    await context.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== base.origin || u.pathname.startsWith("/_vercel"))
        return r.abort();
      if (u.pathname.startsWith("/api/"))
        return r.fulfill({ status: 503, json: { error: "QA isolated" } });
      return r.continue();
    });
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error" && /hydration|maximum update/i.test(m.text()))
        errors.push(m.text());
    });
    const t = (en, zh) => (locale === "zh" ? zh : en);
    await p.goto(new URL("/saved", base).href);
    const manager = p.locator("[data-saved-manager]");
    const button = (name) => manager.getByRole("button", { name, exact: true });
    const close = async (dialog) => {
      await dialog
        .getByRole("button", { name: t("Close", "关闭"), exact: true })
        .last()
        .click();
      await dialog.waitFor({ state: "hidden" });
    };
    await p.locator(".course-card").nth(1).waitFor();
    const search = manager.getByRole("searchbox", {
      name: t("Find saved items or tags", "查找收藏或标签"),
    });
    await search.fill("1152");
    await p.locator(".course-card").nth(1).waitFor({ state: "hidden" });
    assert.equal(await p.locator(".course-card").count(), 1);
    assert.ok((await p.locator(".course-card").innerText()).includes("1152"));
    await search.fill("no-folder-with-this-name");
    await button(t("Clear search", "清空搜索")).click();
    await p.locator(".course-card").nth(1).waitFor();
    await button(t("Manage", "管理")).click();
    await p.getByRole("checkbox", { name: /MATH 1152/ }).check();
    await button(t("Organize selection", "整理选择")).click();
    const manage = p.getByRole("dialog").filter({
      has: p.getByRole("heading", {
        name: new RegExp(t("Organize selection", "整理选择")),
      }),
    });
    await manage.waitFor();
    await p.screenshot({
      animations: "disabled",
      path: resolve(out, `organize-${width}-${locale}.png`),
    });
    await manage
      .getByRole("button", {
        name: t("New collection", "新建分组"),
        exact: true,
      })
      .click();
    let dialog = p.getByRole("dialog").last();
    await dialog
      .getByLabel(t("Name", "名称"), { exact: true })
      .fill("Autumn / 秋季");
    const tags = dialog.getByPlaceholder(
      t("e.g. Career prep", "例如：专业必修"),
    );
    for (const tag of ["Degree", "Major"]) {
      await tags.fill(tag);
      await tags.press("Enter");
    }
    const iconSearch = dialog.getByRole("searchbox", {
      name: t("Find collection icon", "查找分组图标"),
    });
    await iconSearch.fill(t("book", "书"));
    await iconSearch.press("Enter");
    await iconSearch.blur();
    await p.screenshot({
      animations: "disabled",
      path: resolve(out, `icon-search-${width}-${locale}.png`),
    });
    await dialog
      .getByRole("button", { name: t("Clear icon search", "清空图标搜索") })
      .click();
    assert.equal(await iconSearch.inputValue(), "");
    assert(await iconSearch.evaluate((el) => document.activeElement === el));
    await p.screenshot({
      animations: "disabled",
      path: resolve(out, `editor-${width}-${locale}.png`),
    });
    await dialog
      .getByRole("button", {
        name: t("Save collection", "保存分组"),
        exact: true,
      })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await manage.waitFor({ state: "hidden" });
    assert.equal(await p.locator(".course-card").count(), 1);
    await manager
      .getByRole("radio", { name: new RegExp(t("All favorites", "全部收藏")) })
      .click();
    await p.locator(".course-card").nth(1).waitFor();
    await search.fill("Major");
    await p.locator(".course-card").nth(1).waitFor({ state: "hidden" });
    assert.equal(
      await p.locator(".course-card").count(),
      1,
      "collection tags filter card view",
    );
    await manager.getByRole("radio", { name: /Autumn/ }).click();
    assert.equal(
      await search.inputValue(),
      "",
      "new folder clears the previous filter",
    );
    await button(t("Export", "导出")).click();
    dialog = p.getByRole("dialog");
    const fileDownload = async (name) => {
      const action = dialog.getByRole("button", { name, exact: true });
      await action.waitFor();
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        action.click(),
      ]);
      return download.createReadStream();
    };
    await dialog
      .getByRole("button", { name: t("Download collection", "下载收藏清单") })
      .waitFor();
    await p.screenshot({
      animations: "disabled",
      path: resolve(out, "export-" + width + "-" + locale + ".png"),
    });
    const exported = await fileDownload(
      t("Download collection", "下载收藏清单"),
    );
    let raw = "";
    for await (const chunk of exported) raw += chunk;
    assert.equal(JSON.parse(raw).items.length, 1);
    assert.equal(JSON.parse(raw).title, "Autumn / 秋季");
    assert.equal(JSON.parse(raw).collections, undefined);
    await close(dialog);
    await button(t("Edit collection", "编辑分组")).click();
    dialog = p.getByRole("dialog");
    await dialog
      .getByLabel(t("Name", "名称"), { exact: true })
      .fill("Updated term");
    await p.screenshot({
      animations: "disabled",
      path: resolve(out, `rename-${width}-${locale}.png`),
    });
    await dialog
      .getByRole("button", {
        name: t("Save collection", "保存分组"),
        exact: true,
      })
      .click();
    await dialog.waitFor({ state: "hidden" });
    await p.reload();
    await manager.getByRole("radio", { name: /Updated term/ }).click();
    assert.equal(await p.locator(".course-card").count(), 1);
    await button(t("Edit collection", "编辑分组")).click();
    dialog = p.getByRole("dialog");
    await dialog
      .getByRole("button", {
        name: t("Delete collection", "删除分组"),
        exact: true,
      })
      .click();
    await dialog
      .getByRole("button", {
        name: t("Confirm deletion", "确认删除"),
        exact: true,
      })
      .click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await p.locator(".course-card").count(), 2);
    await button(t("Undo", "撤销")).click();
    await button(t("Edit collection", "编辑分组")).waitFor();
    assert.equal(await p.locator(".course-card").count(), 1);
    await button(t("Export", "导出")).click();
    dialog = p.getByRole("dialog");
    const privateBackup = await fileDownload(
      t("Full private backup", "完整私人备份"),
    );
    let backupRaw = "";
    for await (const chunk of privateBackup) backupRaw += chunk;
    const backup = JSON.parse(backupRaw);
    assert.equal(backup.format, "waho-private-backup");
    assert.equal(backup.workspace.collections.length, 1);
    await close(dialog);
    await p.evaluate(() => {
      const key = "course-atlas:saved-workspace:v1",
        workspace = JSON.parse(localStorage.getItem(key));
      for (const key of Object.keys(workspace.records))
        workspace.records[key] = "[]";
      workspace.collections = [];
      localStorage.setItem(key, JSON.stringify(workspace));
      window.dispatchEvent(new Event("course-atlas:preferences"));
    });
    await manager.locator("input[type=file]").setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(backupRaw),
    });
    await manager
      .getByRole("button", { name: t("Merge backup", "合并备份"), exact: true })
      .click();
    await manager
      .getByText(locale === "zh" ? /2 项已恢复/ : /2 added/)
      .waitFor();
    assert.equal(await p.locator(".course-card").count(), 1);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await manager.screenshot({
      path: out + "/collections-" + width + "-" + locale + ".png",
    });
    const all = manager.getByRole("radio", {
      name: new RegExp(t("All favorites", "全部收藏")),
    });
    const folder = manager.getByRole("radio", { name: /Updated term/ });
    await all.click();
    await p.locator(".course-card").nth(1).waitFor();
    const organizeFirst = async () => {
      await button(t("Manage", "管理")).click();
      await p.getByRole("checkbox", { name: /MATH 1151/ }).check();
      await button(t("Organize selection", "整理选择")).click();
      await manage.waitFor();
    };
    await organizeFirst();
    await manage
      .getByRole("combobox", { name: t("Destination collection", "目标分组") })
      .click();
    await p.getByRole("option", { name: /Updated term/ }).click();
    await manage
      .getByRole("button", {
        name: new RegExp(t("Add to collection", "加入分组")),
      })
      .click();
    await manage.waitFor({ state: "hidden" });
    await folder.click();
    await p.locator(".course-card").nth(1).waitFor();
    await organizeFirst();
    await manage
      .getByRole("button", {
        name: t("Remove from collection", "移出分组"),
        exact: true,
      })
      .click();
    await manage.waitFor({ state: "hidden" });
    await p.locator(".course-card").nth(1).waitFor({ state: "hidden" });
    assert.equal(await p.locator(".course-card").count(), 1);
    await all.click();
    await p.locator(".course-card").nth(1).waitFor();
    assert.equal(
      await p.locator(".course-card").count(),
      2,
      "Removing a folder membership keeps the saved item",
    );
    assert.deepEqual(errors, []);
    await context.close();
    console.log("Collections passed " + width + " " + locale);
  }
} finally {
  await browser.close();
}
