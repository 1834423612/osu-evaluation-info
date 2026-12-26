import test from "node:test";
import assert from "node:assert/strict";
import {
  catalogTermPhase,
  catalogSourceNote,
} from "../../src/lib/catalog/term-context.ts";

test("Eastern final and first days bound instructional terms, including winter break", () => {
  const phase = (term, date) => catalogTermPhase(term, new Date(date));
  assert.equal(phase("1268", "2026-12-18T04:59:59Z"), "current");
  assert.equal(phase("1268", "2026-12-18T05:00:00Z"), "past");
  assert.equal(phase("1272", "2026-12-15T15:00:00Z"), "future");
  assert.equal(phase("1272", "2026-12-26T15:00:00Z"), "next");
  assert.equal(phase("1272", "2027-01-11T04:59:59Z"), "next");
  assert.equal(phase("1272", "2027-01-11T05:00:00Z"), "current");
  assert.equal(phase("1272", "2027-05-05T04:00:00Z"), "past");
  assert.equal(phase("1274", "2027-05-05T04:00:00Z"), "next");
  assert.equal(phase("1278", "2027-08-06T14:00:00Z"), "next");
  assert.equal(phase("1002", "2027-01-11T04:59:59Z"), "past");
  assert.equal(phase("1302", "2030-01-11T04:59:59Z"), "unknown");
  assert.equal(phase("bad", "2027-01-11T04:59:59Z"), "unknown");
});

test("archive date only for archived records, never claim cached or live seats", () => {
  const date = new Date("2026-12-26T12:00:00Z");
  const note = (term, mode, at, archive) =>
    catalogSourceNote(term, mode, at, archive, "zh", date);
  const at = "2026-12-25T23:00:00Z";
  assert.match(note("1268", "mirror", at), /已结束.*归档.*2026/);
  assert.doesNotMatch(note("1272", "mirror", at), /归档|备份|缓存|实时|2026/);
  assert.equal(note("1272", "official", at), null);
  assert.match(
    note("1272", "official", at, {
      reason: "not-in-latest-snapshot",
      snapshotAt: at,
    }),
    /未收录.*2026/,
  );
  assert.doesNotMatch(note("1268", "mirror", "not-a-date"), /Invalid Date|NaN/);
  assert.match(
    catalogSourceNote("1268", "mirror", at, undefined, "en", date),
    /ended.*archived/i,
  );
});
