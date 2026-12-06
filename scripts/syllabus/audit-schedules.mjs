import pg from "pg";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  extractSyllabusSections,
  syllabusText,
} from "../../src/lib/syllabus/content.ts";
import {
  extractSyllabusSchedule,
  syllabusSectionBody,
} from "../../src/lib/syllabus/insights.ts";
import { matchScheduleWeek } from "../../src/lib/syllabus/schedule-weeks.ts";

const output = process.argv[2] ?? ".cache/syllabus-schedule-audit.json";
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  statement_timeout: 90000,
});
const digest = (v) => createHash("sha256").update(v).digest("hex");
const counter = () => ({
  documents: 0,
  noDocumentText: 0,
  missingSchedule: 0,
  sections: 0,
  structured: 0,
  sourceFallback: 0,
  items: 0,
  sessions: 0,
});
const report = {
  scannedAt: "",
  all: counter(),
  latest: counter(),
  historical: counter(),
  outcomes: Object.create(null),
  layouts: Object.create(null),
  weekForms: Object.create(null),
  otherSectionSignals: Object.create(null),
  components: Object.create(null),
  versions: [],
};
const cache = new Map();
const numericWords =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/gi;
const ordinalWords =
  /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth)\b/gi;
const weekMarker =
  /(?:\b(?:weeks?(?:\(s\))?|wks?\.?)(?![a-z])|\bw(?=\s*\d)|第(?=\s*\d))/gi;
const normalize = (label) =>
  label
    .toLowerCase()
    .replace(numericWords, "{word}")
    .replace(ordinalWords, "{ordinal}")
    .replace(/\b[ivxl]+\b/gi, "{roman}")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim();
const sourceHint =
  /\b(?:week\s+of|week\s*[:#]?\s*(?:\d|one|two|three)|(?:class|day|module|session)\s+\d|date\s+topic)\b/i;
const dateLike =
  /^(?:[mtwrf]\s*\d{1,2}\/|(?:week\s+of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(?:mon|tue|wed|thu|fri|sat|sun)|(?:\d{1,2}\/){1,2}\d|20\d{2}-)/i;
function fallbackReason(body) {
  if (
    !body ||
    /^(?:syllabus\s*[-–—:]\s*)?(?:course\s+)?(?:schedule|calendar)\s*:?\s*$/i.test(
      body,
    )
  )
    return "blank";
  if (
    /^(?:n\s*\/?\s*a|none|not applicable|not available|tbd|tba)[.!]?\s*$/i.test(
      body,
    )
  )
    return "explicit-placeholder";
  if (/^\[syllabus image\]$/i.test(body)) return "image-only";
  if (
    /^(?:https?:\/\/\S+|[^\n]{1,120}\.(?:docx?|pdf|xlsx?))$/i.test(body.trim())
  )
    return "link-or-file-only";
  if (
    /(?:no (?:set|fixed|specific|defined|traditional) (?:class |weekly |course )?schedule|(?:schedule|topics|calendar).{0,85}(?:case[- ]by[- ]case|individually|collaboratively|jointly|in consultation|negotiated)|(?:self[- ]paced|independent (?:study|research)|individualized|student and (?:advisor|instructor) will determine))/is.test(
      body,
    )
  )
    return "individual-or-flexible";
  if (
    /(?:see|refer to|posted (?:on|in)|available (?:on|in)|listed on).{0,65}(?:carmen|canvas|syllabus|calendar|schedule)/is.test(
      body,
    )
  )
    return "source-reference";
  return sourceHint.test(body)
    ? "unresolved-schedule-markers"
    : "unclassified-source";
}
function add(map, key, label) {
  const sample = label.replace(/https?:\/\/\S+|\S+@\S+/gi, "[…]").slice(0, 60);
  const form = map.get(key) ?? { count: 0, label: sample };
  form.count++;
  map.set(key, form);
}
function record(map, key, version, n = 1, label) {
  const group = version.latest ? "latest" : "historical";
  const stat = (map[key] ??= {
    latest: 0,
    historical: 0,
    example: {
      code: version.code,
      snapshot: version.snapshot,
      hash: version.hash,
      course: version.course,
      ...(label ? { label } : {}),
    },
  });
  stat[group] += n;
}
// Inspect source lines independently of the extractor's success. This catches known
// formats in sections whose remaining rows fell back to the source document.
function scanWeekForms(lines, items) {
  const forms = new Map();
  const recordWeek = (position, parsed, raw) => {
    const after = raw.slice(parsed.label.length);
    let delimiter = "";
    if (/^[A-Z][a-z]{2}/.test(after)) delimiter = " (joined topic)";
    else if (/^_/.test(after)) delimiter = " (underscored topic)";
    add(
      forms,
      position + " " + normalize(parsed.label) + delimiter,
      parsed.label,
    );
  };
  for (const line of lines) {
    let end = 0;
    const start = matchScheduleWeek(line);
    if (start) {
      recordWeek("leading", start, line);
      end = start.label.length;
    }
    for (const marker of line.matchAll(weekMarker)) {
      if (marker.index < end) continue;
      const tail = line.slice(marker.index);
      const parsed = matchScheduleWeek(tail);
      if (parsed) {
        recordWeek("embedded", parsed, tail);
        end = marker.index + parsed.label.length;
        continue;
      }
      const special =
        /^weeks?\s+\d{1,2}(?:[a-z]\b|\s*[-–—]\s*\d{1,2}\+|\/finals\s+week)/i.exec(
          tail,
        ) ??
        /^w\s*\d{1,2}\/\d+/i.exec(tail) ??
        /^(?:week(?:s|\(s\))?|wk\.?)\s*#?\s*\d+\.\d+/i.exec(tail) ??
        /^week\s+of\b/i.exec(tail);
      if (special) add(forms, "source " + normalize(special[0]), special[0]);
      else if (/^(?:weeks?|wks?\.?)\s*[:#({-]?\s*(?:\d|[ivx]+\b)/i.test(tail))
        add(
          forms,
          "unresolved " +
            normalize(tail.slice(0, 31)).replace(/[a-z]{3,}/g, "{text}"),
          tail.slice(0, 31),
        );
      else if (marker.index === 0)
        add(forms, "unnumbered week heading or prose", marker[0]);
    }
  }
  for (const i of items)
    if (i.weekRanges.length && !matchScheduleWeek(i.label)) {
      const bare = matchScheduleWeek(i.label, true);
      if (bare) recordWeek("header-defined", bare, i.label);
    }
  return forms;
}
function inspect(html) {
  const [section] = extractSyllabusSections({
    components: [{ id: "audit", html }],
  });
  if (section.category !== "schedule") {
    const marked =
      section.text.split(/\n+/).filter((line) => matchScheduleWeek(line))
        .length >= 2;
    return {
      present: !!section.text,
      other: true,
      title: section.title,
      marked,
    };
  }
  const body = syllabusText(syllabusSectionBody(section.html)).trim();
  const { items } = extractSyllabusSchedule(section);
  const layouts = new Set();
  if (/<table\b/i.test(section.html)) layouts.add("table");
  if (/<li\b/i.test(section.html)) layouts.add("list");
  if (/<p\b/i.test(section.html)) layouts.add("paragraph");
  if (/<br\b/i.test(section.html)) layouts.add("line-break");
  for (const item of items) {
    if (item.weekRanges.length) layouts.add("numbered-week");
    else if (dateLike.test(item.label)) layouts.add("date");
    else if (/^(?:module|unit|lesson|session|day|class)\s/i.test(item.label))
      layouts.add("module-or-session");
    else layouts.add("source-label");
    if (item.sessions.length) layouts.add("dated-sessions");
  }
  return {
    present: !!section.text,
    other: false,
    outcome: items.length ? "structured" : fallbackReason(body),
    layouts: [...layouts],
    forms: scanWeekForms(body.split(/\n+/), items),
    items: items.length,
    sessions: items.reduce((n, i) => n + i.sessions.length, 0),
  };
}
await client.connect();
try {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const {
    rows: [snapshot],
  } = await client.query(
    "SELECT count(*)::int AS count,transaction_timestamp() AS at FROM osu_syllabus.document_versions",
  );
  report.scannedAt = snapshot.at.toISOString();
  // The newest version per code follows syllabusBackupDocument's archive ordering.
  await client.query(
    "DECLARE versions NO SCROLL CURSOR FOR SELECT code,snapshot_id AS snapshot,content_hash AS hash,concat_ws(' ',data->'entry'->>'subject',data->'entry'->>'catalogNumber') AS course, ARRAY(SELECT component->>'html' FROM jsonb_array_elements(data->'components') component) AS html, row_number() OVER (PARTITION BY code ORDER BY osu_syllabus.official_modified(data->>'modifiedAt') DESC NULLS LAST,first_fetched_at DESC,content_hash DESC,snapshot_id DESC)=1 AS latest FROM osu_syllabus.document_versions",
  );
  for (;;) {
    const { rows } = await client.query("FETCH FORWARD 100 FROM versions");
    if (!rows.length) break;
    for (const { html, ...version } of rows) {
      const sections = [];
      let present = false;
      const counters = [
        report.all,
        version.latest ? report.latest : report.historical,
      ];
      for (const c of counters) c.documents++;
      for (const raw of html) {
        const key = digest(raw ?? "");
        if (!cache.has(key)) cache.set(key, inspect(raw ?? ""));
        const s = cache.get(key);
        present ||= s.present;
        if (s.other) {
          if (s.marked) record(report.otherSectionSignals, s.title, version);
          continue;
        }
        sections.push(key);
        report.components[key] ??= {
          outcome: s.outcome,
          items: s.items,
          sessions: s.sessions,
          layouts: s.layouts,
          forms: Object.fromEntries(
            [...s.forms].map(([form, observation]) => [
              form,
              observation.count,
            ]),
          ),
        };
        record(report.outcomes, s.outcome, version);
        for (const family of s.layouts) record(report.layouts, family, version);
        for (const [form, observation] of s.forms)
          record(
            report.weekForms,
            form,
            version,
            observation.count,
            observation.label,
          );
        for (const c of counters) {
          c.sections++;
          c[s.items ? "structured" : "sourceFallback"]++;
          c.items += s.items;
          c.sessions += s.sessions;
        }
      }
      for (const c of counters) {
        if (!sections.length) c.missingSchedule++;
        if (!present) c.noDocumentText++;
      }
      report.versions.push({ ...version, sections });
    }
  }
  if (report.all.documents !== snapshot.count)
    throw new Error("Archive cursor/count mismatch");
  await client.query("ROLLBACK");
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  console.log(
    JSON.stringify({
      all: report.all,
      latest: report.latest,
      historical: report.historical,
      forms: Object.keys(report.weekForms).length,
      output,
    }),
  );
} finally {
  await client.end();
}
