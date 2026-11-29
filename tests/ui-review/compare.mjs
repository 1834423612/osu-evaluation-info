import { readFile, writeFile, mkdir } from "node:fs/promises";
import { basename, join, relative, resolve } from "node:path";
import { createHash } from "node:crypto";

const [beforePath, afterPath, outputPath] = process.argv
  .slice(2)
  .map((value) => resolve(value));
if (!outputPath)
  throw Error("Usage: node compare.mjs BEFORE_DIR AFTER_DIR NEW_DIR");
const read = async (directory) =>
  JSON.parse(await readFile(join(directory, "manifest.json"), "utf8"));
const [before, after] = await Promise.all([read(beforePath), read(afterPath)]);
const [baseRun, newRun] = await Promise.all(
  [beforePath, afterPath].map(async (directory) =>
    JSON.parse(await readFile(join(directory, "run.json"), "utf8")),
  ),
);
for (const key of ["fixtureSha256", "browser", "fixedTime", "timezone", "mode"])
  if (!baseRun[key] || baseRun[key] !== newRun[key])
    throw Error("Unmatched review configuration: " + key);
const key = (row) => [row.name, row.width, row.height, row.locale].join("/");
const previous = new Map(before.map((row) => [key(row), row]));
if (
  !before.length ||
  before.length !== after.length ||
  previous.size !== before.length ||
  new Set(after.map(key)).size !== after.length
)
  throw Error("Different route or viewport counts");
const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const cards = [];
const reports = {
  en: [
    "# Route evidence",
    "",
    "[简体中文](coverage.zh-CN.md)",
    "",
    "Each row links the recorded first viewport at the original resolution. The result covers the HTTP status, main content, expected fixture text where specified, document bounds, off-screen controls outside scroll containers, first keyboard focus and browser page errors. It does not evaluate every interaction or certify accessibility.",
    "",
    "| Page | CSS viewport | Locale | Before | After | Candidate checks |",
    "| --- | --- | --- | --- | --- | --- |",
  ],
  zh: [
    "# 路由验收证据",
    "",
    "[English](coverage.md)",
    "",
    "每行可打开原尺寸首屏。结果涵盖 HTTP 状态、主体内容、已指定的模拟数据文本、文档边界、滚动容器外的越界控件、首次键盘焦点及页面异常。表中结论只适用于这些检查；完整交互和辅助技术需另行验证。",
    "",
    "| 页面 | CSS 视口 | 语言 | 重构前 | 重构后 | 候选版本检查 |",
    "| --- | --- | --- | --- | --- | --- |",
  ],
};
for (const row of after) {
  const old = previous.get(key(row));
  if (!old || row.path !== old.path)
    throw Error("Missing matched baseline: " + key(row));
  const figures = [],
    links = [];
  for (const [label, dir, item] of [
    ["Before", beforePath, old],
    ["After", afterPath, row],
  ]) {
    if (!item.file || basename(item.file) !== item.file)
      throw Error("Missing or unexpected file: " + key(row));
    const path = join(dir, item.file),
      buffer = await readFile(path);
    if (createHash("sha256").update(buffer).digest("hex") !== item.sha256)
      throw Error("Screenshot integrity check failed: " + path);
    const href = relative(outputPath, path)
      .split("\\")
      .join("/")
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    links.push(href);
    const findings = [...item.issues, ...item.errors];
    figures.push(
      "<figure><figcaption>" +
        label +
        (findings.length ? " · " + escape(findings.join(" | ")) : "") +
        '</figcaption><a href="' +
        href +
        '"><img loading="lazy" alt="' +
        label +
        " " +
        escape(item.name) +
        '" src="' +
        href +
        '"></a></figure>',
    );
  }
  for (const [locale, lines] of Object.entries(reports)) {
    const state =
      row.errors.length || row.issues.length
        ? locale === "en"
          ? "Failed"
          : "失败"
        : locale === "en"
          ? "Passed"
          : "通过";
    const details = links
      .map((link) => "[" + row.width + " px](" + link + ")")
      .join(" | ");
    lines.push(
      "| " +
        row.name +
        " | " +
        row.width +
        " × " +
        row.height +
        " | " +
        row.locale +
        " | " +
        details +
        " | " +
        state +
        " |",
    );
  }
  cards.push({
    width: row.width,
    name: row.name,
    html:
      "<section><h2>" +
      escape(row.name) +
      " · " +
      row.width +
      " × " +
      row.height +
      " · " +
      escape(row.locale) +
      "</h2><div>" +
      figures.join("") +
      "</div></section>",
  });
}
await mkdir(outputPath, { recursive: false });
await Promise.all(
  Object.entries(reports).map(([locale, lines]) =>
    writeFile(
      join(outputPath, locale === "en" ? "coverage.md" : "coverage.zh-CN.md"),
      lines.join("\n") + "\n",
    ),
  ),
);
const style =
  "body{font:16px/1.5 system-ui;margin:2rem auto;max-width:1150px;padding:0 1rem;color:#17312d;background:#f4f6f4}section{border-bottom:1px solid #b5c3be;padding-bottom:1.75rem}section div{display:grid;grid-template-columns:1fr 1fr;gap:1rem}figure{margin:0;min-width:0}figcaption{font-weight:600;margin-bottom:.4rem}img{max-width:100%;height:auto;display:block;border:1px solid #c7d0cc}a{color:#19614b}";
for (const w of [...new Set(cards.map((r) => r.width))]) {
  const html =
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Before / after · ' +
    w +
    " px</title><style>" +
    style +
    "</style><main><h1>Before / after · " +
    w +
    " px</h1><p>Open either screenshot at its original resolution.</p>" +
    cards
      .filter((c) => c.width === w)
      .map((c) => c.html)
      .join("") +
    "</main></html>";
  await writeFile(join(outputPath, w + ".html"), html);
}
console.log(cards.length + " matched route / viewport pairs in " + outputPath);
