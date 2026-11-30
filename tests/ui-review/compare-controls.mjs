import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { createHash } from "node:crypto";

const [before, after, output] = process.argv.slice(2).map((x) => resolve(x));
if (!output)
  throw Error("Usage: node compare-controls.mjs BEFORE AFTER NEW_OUTPUT");
await mkdir(output, { recursive: false });
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const link = (path, text) =>
  '<a href="' + escape(relative(output, path)) + '">' + escape(text) + "</a>";
const rows = [],
  sheets = [];
const read = async (dir, job) =>
  JSON.parse(await readFile(join(dir, job, "coverage.json"), "utf8"));
const jobs = async (dir) =>
  (await readdir(dir, { withFileTypes: true }))
    .filter((x) => x.isDirectory())
    .map((x) => x.name)
    .sort();
const prior = await jobs(before),
  latest = await jobs(after);
if (JSON.stringify(prior) !== JSON.stringify(latest))
  throw Error("Unmatched route/viewport directories");
function counts(report) {
  return {
    states: report.states.length,
    occurrences: report.states.reduce((sum, s) => sum + s.controls.length, 0),
    changed: report.actions.filter((a) => a.status === "observed change")
      .length,
    activated: report.actions.filter((a) => a.status.startsWith("activated"))
      .length,
    failed: report.actions.filter((a) => a.status === "failed").length,
    excluded: report.excluded.length,
    errors: [...new Set(report.errors)],
    missingFixtures: report.unconfigured,
  };
}
function controlRows(state) {
  const output = new Map();
  for (const control of state.controls) {
    const group = output.get(control.key) ?? [];
    group.push(control);
    output.set(control.key, group);
  }
  return output;
}
function geometry(old, now) {
  if (!old || !now) return undefined;
  const changes = {};
  for (const prop of ["x", "y", "w", "h"])
    if (Math.abs(now.box[prop] - old.box[prop]) >= 1)
      changes[prop] = +(now.box[prop] - old.box[prop]).toFixed(1);
  for (const prop of Object.keys(now.css))
    if (now.css[prop] !== old.css[prop])
      changes[prop] = [old.css[prop], now.css[prop]];
  if (now.clippedWidth !== old.clippedWidth)
    changes.clippedWidth = [old.clippedWidth, now.clippedWidth];
  if (now.issues.some((issue) => !old.issues.includes(issue)))
    changes.newWarnings = now.issues.filter((x) => !old.issues.includes(x));
  return Object.keys(changes).length ? changes : undefined;
}
const style =
  "body{font:15px/1.45 system-ui,sans-serif;max-width:1400px;margin:24px auto;padding:0 16px;color:#202025}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ccc;text-align:left;vertical-align:top;padding:6px}details{margin:8px 0}summary{cursor:pointer}img{max-width:48%;vertical-align:top;border:1px solid #bbb}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#164f8c}";
const page = (title, html) =>
  '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' +
  escape(title) +
  "</title><style>" +
  style +
  "</style><h1>" +
  escape(title) +
  "</h1>" +
  html;
for (const job of latest) {
  const [a, b] = await Promise.all([read(before, job), read(after, job)]);
  if (
    !a.revision ||
    !b.revision ||
    a.fixtureHash !== b.fixtureHash ||
    a.browser !== b.browser ||
    a.width !== b.width ||
    a.path !== b.path
  )
    throw Error("Unlike captures: " + job);
  const oldStates = new Map(a.states.map((s) => [JSON.stringify(s.chain), s]));
  const newStates = new Set(b.states.map((s) => JSON.stringify(s.chain)));
  const changes = [],
    frames = [];
  let paired = 0;
  for (const [dir, report] of [
    [before, a],
    [after, b],
  ]) {
    for (const filename of new Set(
      report.states.map((s) => s.screenshot).filter(Boolean),
    )) {
      const bytes = await readFile(join(dir, job, filename));
      if (
        createHash("sha256").update(bytes).digest("hex").slice(0, 16) +
          ".png" !==
        filename
      )
        throw Error("Screenshot integrity: " + job + "/" + filename);
    }
  }
  for (const state of b.states) {
    const old = oldStates.get(JSON.stringify(state.chain));
    if (old) {
      paired++;
      const first = controlRows(old),
        second = controlRows(state);
      for (const key of new Set([...first.keys(), ...second.keys()])) {
        const x = first.get(key) ?? [],
          y = second.get(key) ?? [];
        for (let i = 0; i < Math.max(x.length, y.length); i++) {
          const delta = geometry(x[i], y[i]);
          if (delta || !x[i] || !y[i])
            changes.push({
              state: state.id,
              oldState: old.id,
              key,
              occurrence: i + 1,
              change: !x[i] ? "added" : !y[i] ? "missing" : "geometry/style",
              delta,
            });
        }
      }
    }
    if (old?.screenshot || state.screenshot) {
      const image = (dir, file) =>
        file
          ? '<a href="' +
            escape(relative(output, join(dir, job, file))) +
            '"><img loading="lazy" src="' +
            escape(relative(output, join(dir, job, file))) +
            '"></a>'
          : "No screenshot";
      frames.push(
        "<details><summary>" +
          escape(
            state.id +
              " " +
              (state.chain.map((k) => JSON.parse(k)[2]).join(" → ") ||
                "Initial page"),
          ) +
          "</summary>" +
          image(before, old?.screenshot) +
          image(after, state.screenshot) +
          "</details>",
      );
    }
  }
  const info = {
    job,
    baseline: counts(a),
    candidate: counts(b),
    pairedStates: paired,
    unmatchedBefore: a.states
      .filter((s) => !newStates.has(JSON.stringify(s.chain)))
      .map((s) => s.id),
    unmatchedAfter: b.states
      .filter((s) => !oldStates.has(JSON.stringify(s.chain)))
      .map((s) => s.id),
    controlChanges: changes.length,
  };
  rows.push(info);
  await writeFile(
    join(output, job + ".json"),
    JSON.stringify({ ...info, changes }),
  );
  const actions = b.actions
    .map(
      (x) =>
        "<tr><td>" +
        escape(x.state) +
        "</td><td>" +
        escape(
          x.chain.map((k) => JSON.parse(k)[2] || JSON.parse(k)[1]).join(" → "),
        ) +
        "</td><td>" +
        escape(x.status) +
        "</td><td>" +
        escape(x.error || x.operation) +
        "</td><td>" +
        escape(x.focused) +
        "</td></tr>",
    )
    .join("");
  const exclusions = b.excluded
    .map(
      (x) =>
        "<li>" +
        escape(
          x.chain.map((k) => JSON.parse(k)[2] || JSON.parse(k)[1]).join(" → ") +
            " — " +
            x.reason,
        ) +
        "</li>",
    )
    .join("");
  const pairedLink = link(
    join(output, job + ".json"),
    "Matched geometry, styles and added/missing controls",
  );
  await writeFile(
    join(output, job + ".html"),
    page(
      job,
      "<p>" +
        link(join(output, "index.html"), "All routes") +
        " · " +
        pairedLink +
        " · " +
        link(join(before, job, "coverage.json"), "Baseline occurrences") +
        " · " +
        link(join(after, job, "coverage.json"), "Candidate occurrences") +
        "</p><pre>" +
        escape(JSON.stringify(info, null, 2)) +
        "</pre><h2>Screenshot states</h2>" +
        frames.join("") +
        "<h2>Control exercise</h2><table><tr><th>State</th><th>Control path</th><th>Observation</th><th>Operation/error</th><th>Focus reached</th></tr>" +
        actions +
        "</table><details><summary>Explicit exclusions (" +
        b.excluded.length +
        ")</summary><ul>" +
        exclusions +
        "</ul></details>",
    ),
  );
  if (a.states[0]?.screenshot && b.states[0]?.screenshot)
    sheets.push({
      job,
      before: relative(output, join(before, job, a.states[0].screenshot)),
      after: relative(output, join(after, job, b.states[0].screenshot)),
    });
}
await writeFile(join(output, "summary.json"), JSON.stringify(rows, null, 2));
await writeFile(join(output, "sheets.json"), JSON.stringify(sheets, null, 2));
await writeFile(
  join(output, "index.html"),
  page(
    "Interaction coverage",
    "<p>Each row describes one independent fixture and viewport. “Observed change” means an activation changed rendered content, controls or location. Inspect the paired screenshots for visual correctness. Links, sensitive fields, disabled controls and exploration limits are listed per state. Small-target and occlusion warnings require manual inspection.</p><table><tr><th>Review</th><th>Matched states</th><th>Occurrences</th><th>Changed</th><th>Activated only</th><th>Failed</th><th>Excluded</th><th>Geometry/style or presence changes</th></tr>" +
      rows
        .map(
          (r) =>
            "<tr><td>" +
            link(join(output, r.job + ".html"), r.job) +
            "</td>" +
            [
              r.pairedStates,
              r.candidate.occurrences,
              r.candidate.changed,
              r.candidate.activated,
              r.candidate.failed,
              r.candidate.excluded,
              r.controlChanges,
            ]
              .map((n) => "<td>" + n + "</td>")
              .join("") +
            "</tr>",
        )
        .join("") +
      "</table>",
  ),
);
