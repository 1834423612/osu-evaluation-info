import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseStudyExport } from "../../src/lib/planning/study-export-schema.ts";
import {
  emptyPlan,
  PLAN_STORAGE_KEY,
  serializePlan,
} from "../../src/lib/planning/model.ts";
import { runHistoryScreens } from "../history/session.browser.mjs";

await runHistoryScreens(
  "exploration",
  async ({ page, origin, t, choose, capture, width }) => {
    const plan = emptyPlan();
    plan.documents.push({
      id: "official",
      source: "expanded-audit",
      auditMode: "official",
      pdfOrigin: "export",
      catalogTerm: "Autumn2026",
    });
    plan.programs.push({
      id: "exp",
      documentId: "official",
      title: "Science&Technology Exploration - UGRD - Pre Major - SCITEC-PRE",
      code: "SCITEC-PRE",
      declaration: "declared",
      appliedVersion: "AU2017",
      catalogTerm: "Autumn2026",
      remainingCredits: null,
    });
    plan.requirements.push({
      id: "e",
      programId: "exp",
      documentId: "official",
      parentId: null,
      title: "University Exploration",
      kind: "courses",
      reportedStatus: "remaining",
      alternatives: [],
      minimumCourses: null,
      minimumCredits: null,
      page: 1,
    });
    await page.addInitScript(
      ({ key, value }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      { key: PLAN_STORAGE_KEY, value: serializePlan(plan) },
    );
    await page.goto(origin + "/planning", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const button = (en, zh) =>
      page.getByRole("button", { name: t(en, zh), exact: true });
    await button("Balance semesters", "多学期排课").click();
    const search = page.locator("[data-program-search]");
    await search.waitFor({ timeout: 12000 });
    assert.equal(
      await search.getAttribute("placeholder"),
      t("Search by program, code or version", "搜索项目名称、代码或版本"),
    );
    const track = page.locator("[data-current-stage]");
    await track.waitFor({ timeout: 6000 });
    assert.match(await track.innerText(), /SCITEC-PRE/);
    await search.fill("SCITEC-PRE");
    await page.locator("#ref-program-1438").press("Enter");
    const hub = page.locator("[data-exploration-hub]");
    await hub.waitFor();
    assert.equal(await page.locator("[data-plan-settings]").count(), 0);
    await capture("track");
    assert.equal(
      await hub.locator("input").getAttribute("placeholder"),
      t("Search by major, code or college", "搜索专业名称、代码或学院"),
    );
    await hub.locator('[data-track-code="HLTHPR-PRE"]').click();
    await hub
      .locator('[data-track-code="HLTHPR-PRE"][aria-pressed="true"]')
      .waitFor();
    assert.match(await hub.innerText(), /Health Professions|健康职业/);
    await hub.locator("input").scrollIntoViewIfNeeded();
    await capture("fields");
    await hub.locator("input").fill("Nursing");
    await hub
      .locator('[data-target-code="NURSING-BS"] [data-field-code="HLTHPR-PRE"]')
      .waitFor();
    await hub.locator('[data-target-code="NURSING-BS"]').press("Enter");
    const settings = page.locator("[data-plan-settings]");
    await settings.waitFor();
    await choose(t("Start planning in", "开始排课"), "1272");
    await choose(t("Starting campus", "开始排课时的校区"), "MNS");
    await choose(t("Move to Columbus", "从何时转到主校"), "1288");
    await choose(t("Entered EXP as", "进入 EXP 时的身份"), "change");
    await button("Preview schedule", "生成排课预览").click();
    const prep = page.locator("[data-nursing-prep]");
    await prep.waitFor({ timeout: 60000 });
    await prep.scrollIntoViewIfNeeded();
    await prep.locator(":scope > summary").press("Enter");
    assert.match(await prep.innerText(), /SCITEC-PRE/);
    assert.equal(await prep.locator("[data-prerequisite]").count(), 7);
    assert.match(await prep.innerText(), /3\.2/);
    await page.locator('[data-study-overview="preparation"]').waitFor();
    const chemistry = prep.locator('[data-prerequisite="chemistry"]');
    await chemistry.locator("summary").press("Enter");
    assert.match(await chemistry.innerText(), /CHEM 1206 \+ CHEM 1208/);
    await chemistry.locator("summary").press("Enter");
    await capture("requirements");
    assert.doesNotMatch(await prep.innerText(), /2027-02-01/);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("[data-study-reused]").waitFor({ timeout: 50000 });
    await prep.waitFor();
    if (width === 1360) {
      const exportButton = page.locator("[data-study-export]");
      const toggle = page.locator("[data-toolbar-switch]");
      await toggle.focus();
      if (await exportButton.evaluate((el) => !!el.closest("[inert]")))
        await toggle.press("Enter");
      const activeExport = page.locator(
        "[data-plan-slide]:not([inert]) [data-study-export]",
      );
      await activeExport.waitFor();
      // While the switch owns focus, crossing the automatic view threshold
      // must not hide the just-selected controls or invalidate the next key.
      await page.locator("[data-study-result]").evaluate(async (el) => {
        const frame = () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          );
        el.scrollIntoView({ block: "start", behavior: "instant" });
        await frame();
        window.scrollTo({ top: 0, behavior: "instant" });
        await frame();
      });
      assert(await activeExport.isVisible());
      await exportButton.press("Enter");
      const dialog = page.getByRole("dialog");
      const download = async (format) => {
        const [file] = await Promise.all([
          page.waitForEvent("download", { timeout: 45000 }),
          dialog
            .getByRole("button", { name: t("Download ", "下载 ") + format })
            .click(),
        ]);
        assert.equal(await file.failure(), null);
        return readFile(await file.path());
      };
      assert.equal(
        await dialog
          .getByText("PDF", { exact: true })
          .getAttribute("data-state"),
        "on",
      );
      const pdf = await download("PDF");
      const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const task = getDocument({ data: new Uint8Array(pdf) });
      try {
        const document = await task.promise;
        assert(document.numPages >= 2);
        for (let i = 1; i <= document.numPages; i++)
          assert(
            (await (await document.getPage(i)).getOperatorList()).fnArray
              .length > 0,
          );
      } finally {
        await task.destroy();
      }
      await dialog.getByText("JSON", { exact: true }).click();
      const visible = await dialog.locator("pre").textContent();
      const bytes = await download("JSON");
      assert.equal(bytes.toString("utf8"), visible);
      const parsed = parseStudyExport(JSON.parse(visible));
      assert(
        parsed.entryGuidance.some((n) =>
          n.source.endsWith("/second-year-enrollment"),
        ),
      );
      assert(!/personalResult|bdpGrade|entryEvidence|SCITEC-PRE/.test(visible));
      assert(
        !parsed.terms.some((row) =>
          row.courses.some((c) => /^NURSING /.test(c.code)),
        ),
      );
      await page.keyboard.press("Escape");
    }
    await button("All programs", "全部项目").first().click();
    await search.fill("BIOMSCI-BS");
    await page.locator("#ref-program-238").click();
    await page.locator("[data-entry-block]").waitFor();
    assert.equal(await page.locator("[data-plan-settings]").count(), 0);
    await capture("first-year");
  },
);
