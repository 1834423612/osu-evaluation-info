import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { z } from "zod";
import { materialize } from "../../src/lib/lists/pathway-schedule.ts";
import { transferOptions } from "../../src/lib/lists/pathway-transfer.ts";
import { pathwayThemes } from "../../src/lib/lists/pathway-index.ts";
import {
  courseCode,
  courseEvidence,
  majorCode,
  pathwaySummary,
  programEvidence,
  releaseMetadata,
  transferSources,
  transferGuides,
  transferSections,
} from "../../src/lib/lists/pathway-payload.ts";

const sourceSchema = z.strictObject({
  meta: releaseMetadata,
  index: z.array(pathwaySummary).nonempty(),
  programs: z.record(majorCode, programEvidence),
  catalog: z.record(courseCode, courseEvidence),
  transfers: z.strictObject({
    sources: transferSources,
    guides: z.record(courseCode, transferGuides.nonempty()),
    sections: z.record(courseCode, transferSections.nonempty()),
  }),
});

function validateProgram(data, summary) {
  const { code, title, titleZh, college, variants, base, catalog, transfers } =
    data;
  const all = new Set();
  assert.equal(variants.length, new Set(variants.map((v) => v.id)).size, code);
  assert(
    variants.some((v) => v.id === "standard"),
    code,
  );
  const index = variants.map(
    ({
      id,
      theme,
      title,
      titleZh,
      transfer,
      changes,
      publishedHours,
      estimatedHours,
      pendingHours,
      reservedHours,
    }) => {
      const context = code + "/" + id;
      assert(
        pathwayThemes.some((t) => t.id === theme),
        context,
      );
      const terms = materialize(data, id);
      const total = terms.reduce((sum, t) => sum + t.load, 0);
      assert.equal(
        total,
        publishedHours + estimatedHours + pendingHours + reservedHours,
        context,
      );
      assert(total >= data.minimum, context);
      const courses = [],
        options = {};
      for (const { items, key, load } of terms) {
        assert(load <= 18 && (load >= 12 || key.endsWith("4")), context);
        for (const item of items) {
          if (item.reserved) continue;
          all.add(item.code);
          courses.push(item.code);
          if (item.options.length) options[item.code] = item.options;
          for (const alternative of item.options) {
            all.add(alternative);
            assert.equal(
              catalog[alternative]?.seasons[key.at(-1)]?.credits,
              item.credits,
              context,
            );
          }
        }
      }
      const available = [...courses, ...Object.values(options).flat()];
      assert.equal(new Set(available).size, available.length, context);
      assert.equal(Boolean(transfer), theme === "transfer", context);
      const hosts = [];
      if (transfer) {
        const { target, term, referenceTerm, fallback } = transfer;
        const assigned = terms
          .find((t) => t.key === term)
          ?.items.find((i) => i.transfer);
        assert.equal(assigned?.code, target, context);
        assert.equal(assigned.observed, referenceTerm, context);
        assert.equal(assigned.credits, pendingHours, context);
        assert.equal(base[target], fallback, context);
        for (const row of transferOptions(transfers, target, term))
          hosts.push({
            school: row.school,
            online: row.sameTerm && row.mode === "online",
          });
        assert(hosts.length, context);
      } else assert.equal(pendingHours, 0, context);
      // Search stores shared courses in base order, then variant additions.
      return {
        id,
        theme,
        title,
        titleZh,
        courses: Object.keys({ ...base, ...changes }).filter(
          (c) => !c.startsWith("@"),
        ),
        options,
        hosts,
      };
    },
  );
  assert.deepEqual(
    summary,
    {
      code,
      title,
      titleZh,
      college,
      courses: summary.courses,
      variants: index,
    },
    code,
  );
  assert.equal(summary.courses.length, all.size, code);
  assert.deepEqual(new Set(summary.courses), all, code);
}

export function digestRelease(payload) {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function preparePathways(input) {
  // Validate without reordering the author's object keys.
  sourceSchema.parse(input);
  const { meta, index, programs, catalog, transfers } = input;
  assert.equal(new Set(index.map((p) => p.code)).size, index.length);
  assert.equal(index.length, Object.keys(programs).length);
  const rows = index.map((summary, i) => {
    const code = summary.code,
      program = programs[code];
    validateProgram({ ...program, catalog, meta, transfers }, summary);
    return { code, position: i + 1, summary, program };
  });
  assert.deepEqual(
    new Set(index.flatMap((p) => p.courses)),
    new Set(Object.keys(catalog)),
  );
  const { sources, guides, sections } = transfers;
  const codes = new Set([
    ...Object.keys(catalog),
    ...Object.keys(guides),
    ...Object.keys(sections),
  ]);
  const courses = [...codes].sort().map((code) => {
    const evidence = catalog[code] ?? null;
    for (const [season, offer] of Object.entries(evidence?.seasons ?? {})) {
      assert.equal(offer.observed.at(-1), season, code);
      assert((offer.distance ?? 0) <= (offer.classes ?? 0), code);
    }
    const matches = guides[code] ?? [],
      offerings = sections[code] ?? [];
    for (const guide of matches) {
      if (guide.target !== code) {
        assert.equal(code, guide.target + ".01", code);
        assert.deepEqual(matches, guides[guide.target], code);
      }
    }
    for (const row of offerings) {
      const guide = matches.find((m) => m.school === row.school);
      assert(guide, code + " " + row.school);
      // "ENGL 1110 / 1111" lists alternatives under a shared subject.
      const subject = guide.course.split(" ")[0];
      const alternatives = guide.course
        .split(" / ")
        .map((c) => (c.includes(" ") ? c : subject + " " + c));
      assert(alternatives.includes(row.course), code + " " + row.school);
    }
    return { code, evidence, guides: matches, sections: offerings };
  });
  const payload = { format: 1, meta, sources, programs: rows, courses };
  return { release: digestRelease(payload), payload };
}
