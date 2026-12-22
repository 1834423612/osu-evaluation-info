// Compile reviewed inputs for the public pathway publisher.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { designs, majors, choices } from "./gallery-design.mjs";
import transfers from "../../data/planning/pathway-transfers.json" with { type: "json" };
import { transferOptions } from "../../src/lib/lists/pathway-transfer.ts";
const [, , dir, corpusPath, reportPath, statsPath] = process.argv;
assert(statsPath, "gallery-publish.mjs SNAPSHOT_DIR CORPUS AUDIT EVIDENCE");
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const corpus = read(corpusPath),
  audit = read(reportPath),
  evidence = read(statsPath);
const { edition, publication, publishedAt } = corpus;
assert.equal(
  audit.corpusSha256,
  createHash("sha256").update(JSON.stringify(corpus)).digest("hex"),
  "Schedule changed since audit",
);
assert.equal(audit.integrity, "sha256", "A verified freeze is required");
assert.equal(audit.edition, edition);
assert.equal(audit.publication, publication);
assert.equal(evidence.publication, publication);
assert.equal(audit.counts.error, 0);
assert.equal(corpus.cases.length, audit.cases.length);
const observed = ["1264", "1268", "1272"];
const bySeason = {};
for (const term of observed) {
  const workload = read(join(dir, "workload-COL-" + term + "-UGRD.json"));
  assert.equal(workload.publication, publication);
  bySeason[term.at(-1)] = new Map();
  for (const o of workload.offerings) {
    if (
      o.status !== "fixed" ||
      !o.verifiedRules ||
      o.term !== term ||
      o.campus !== "COL"
    )
      continue;
    const rows = bySeason[term.at(-1)];
    const { title, credits, tags } = o;
    const section = evidence.sections.find(
      (s) => s.code === o.code && s.term === term,
    );
    rows.set(
      o.code,
      rows.has(o.code)
        ? null
        : {
            title,
            credits,
            tags,
            observed: term,
            rules: o.rules.map((r) => r.text),
            ...(section && {
              classes: section.classes,
              distance: section.distance,
              syllabi: section.syllabi,
            }),
          },
    );
  }
}
const catalog = {},
  programs = {},
  index = [];
function record(code, offer) {
  assert(evidence.stats[code], "Missing course statistics for " + code);
  const item = (catalog[code] ??= { ...evidence.stats[code], seasons: {} });
  item.seasons[offer.observed.at(-1)] = offer;
}
for (const base of corpus.cases.filter((c) => c.path.endsWith("/standard"))) {
  const {
    code,
    title,
    college,
    id,
    version,
    versionLabel,
    minimum,
    cip,
    awards,
    track,
    trackZh,
    assumptions,
    assumptionsZh,
    edges,
  } = base;
  const titleZh = majors[code.split("-")[0]];
  const tree = read(join(dir, "tree-" + id + "-" + version + ".json"));
  const names = new Map(tree.nodes.map((n) => [n.path, n.title]));
  const pool = new Set(),
    options = {};
  const variants = designs(base).map((v) => {
    const path = code + "/" + v.id;
    const plan = corpus.cases.find((c) => c.path === path);
    const report = audit.cases.find((e) => e.path === path);
    assert.deepEqual(plan.design, v, "Design changed since export: " + path);
    assert.equal(report.id, id);
    assert.equal(report.version, version);
    assert.deepEqual(report.codes, plan.codes);
    assert.deepEqual(
      report.loads,
      plan.units.map((t) => t.reduce((a, b) => a + b, 0)),
    );
    const { matches, checks, gaps, limited } = report.tree;
    const requirements = Object.fromEntries(
      matches.map((m) => [m.code, names.get(m.path) ?? m.path]),
    );
    for (const [i, list] of plan.terms.entries()) {
      const season = plan.codes[i].at(-1);
      for (const [j, c] of list.entries()) {
        if (c.startsWith("@")) continue;
        pool.add(c);
        const transfer = report.transfer?.target === c ? report.transfer : null;
        if (transfer) {
          const hosts = transferOptions(c, transfer.term);
          assert(
            hosts.length &&
              (!v.transfer.referenceTerm ||
                hosts.some((h) => h.mode === "online" && h.sameTerm)),
            "Missing external evidence " + path,
          );
        }
        const rows = bySeason[transfer?.referenceTerm.at(-1) ?? season],
          offer = rows.get(c);
        assert(offer && offer.credits === plan.units[i][j], path + " " + c);
        record(c, offer);
        const choice = choices.find((x) => x.targets.includes(c));
        if (!choice || requirements[c]) continue;
        const key = season + "|" + c;
        const substitutes = choice.candidates
          .filter((k) => {
            const proposed = rows.get(k);
            return (
              proposed &&
              !plan.terms.flat().includes(k) &&
              proposed.credits === offer.credits &&
              choice.tags.every(
                (tag) =>
                  offer.tags.includes(tag) && proposed.tags.includes(tag),
              ) &&
              proposed.rules.every((s) => /^Not open/i.test(s)) &&
              proposed.rules.every(
                (s) => !plan.terms.flat().some((k) => s.includes(k)),
              )
            );
          })
          .slice(0, 3);
        for (const k of substitutes) {
          record(k, rows.get(k));
          pool.add(k);
        }
        if (substitutes.length) options[key] = substitutes;
      }
    }
    const review = [
      ...new Set(
        report.findings
          .filter((f) => f.severity === "review" && f.code)
          .map((f) => f.code),
      ),
    ];
    const degree = report.degree.map(({ key, tag, state, codes }) => ({
      key,
      tag,
      state,
      codes,
    }));
    const { counts, publishedHours, estimatedHours, reservedHours } = report;
    const termByCourse = Object.fromEntries(
      plan.terms.flatMap((t, i) => t.map((c) => [c, plan.codes[i]])),
    );
    const changes = Object.fromEntries(
      Object.entries(termByCourse).filter(
        ([c, t]) =>
          base.codes[base.terms.findIndex((l) => l.includes(c))] !== t,
      ),
    );
    const { id: variantId, title, titleZh, theme, note, noteZh, transfer } = v;
    assert.deepEqual(changes, { ...v.moves, ...v.add }, path);
    if (transfer) {
      assert.equal(
        base.codes[base.terms.findIndex((t) => t.includes(transfer.target))],
        transfer.fallback,
        path,
      );
      assert(changes[transfer.target]?.endsWith("4"), path);
    }
    return {
      id: variantId,
      title,
      titleZh,
      theme,
      note,
      noteZh,
      changes,
      transfer: report.transfer,
      pendingHours: report.pendingHours,
      counts,
      review,
      degree,
      requirements,
      gaps: gaps.map((g) => g.title),
      checks: [...new Set(checks.map((c) => c.title).filter(Boolean))],
      limited,
      publishedHours,
      estimatedHours,
      reservedHours,
    };
  });
  const summary = { code, title, titleZh, college };
  const sources = [...new Set([...base.sources, tree.program.url])];
  assert(
    sources.every((s) => /^https:\/\/([a-z0-9-]+\.)*osu\.edu\//i.test(s)),
    code,
  );
  const program = {
    ...summary,
    id,
    version,
    versionLabel,
    minimum,
    cip,
    awards,
    track,
    trackZh,
    assumptions,
    assumptionsZh,
    edges,
    sources,
    sample: evidence.plans[code],
    treeId: tree.version.treeId,
    state: tree.version.state,
    omitted: tree.omitted,
    nodes: tree.nodes.length,
    base: Object.fromEntries(
      base.terms.flatMap((t, i) => t.map((c) => [c, base.codes[i]])),
    ),
    options,
    variants,
  };
  programs[code] = program;
  index.push({
    ...summary,
    courses: [...pool],
    required: Object.keys(program.base).filter((c) => !c.startsWith("@")),
    variants: variants.map(
      ({ id, title, titleZh, theme, changes, transfer }) => ({
        id,
        title,
        titleZh,
        theme,
        hosts: transfer
          ? transferOptions(transfers, transfer.target, transfer.term).map(
              (row) => ({
                school: row.school,
                online: row.sameTerm && row.mode === "online",
              }),
            )
          : [],
        added: Object.keys(changes).filter(
          (c) => !Object.hasOwn(program.base, c) && !c.startsWith("@"),
        ),
        options: Object.fromEntries(
          Object.entries({ ...program.base, ...changes }).flatMap(([c, t]) => {
            const substitutes = options[t.at(-1) + "|" + c];
            return substitutes ? [[c, substitutes]] : [];
          }),
        ),
      }),
    ),
  });
}
assert.equal(index.length, Object.keys(majors).length);
assert.equal(index.flatMap((x) => x.variants).length, corpus.cases.length);
const meta = { edition, publication, publishedAt, asOf: evidence.asOf };
// One line per record keeps diffs scoped without expanding the entire catalog.
const object = (rows) =>
  "{\n" +
  Object.entries(rows)
    .map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v))
    .join(",\n") +
  "\n}";
writeFileSync(
  "data/planning/pathway-details.json",
  '{"meta":' +
    JSON.stringify(meta) +
    ',"programs":' +
    object(programs) +
    ',"catalog":' +
    object(catalog) +
    "}\n",
);
writeFileSync(
  "data/planning/pathway-index.json",
  "[\n" + index.map((x) => JSON.stringify(x)).join(",\n") + "\n]\n",
);
console.log({
  programs: index.length,
  paths: corpus.cases.length,
  courses: Object.keys(catalog).length,
});
