import assert from "node:assert/strict";
import { test } from "node:test";
import {
  historyPickParams,
  readHistoryPick,
  readHistoryPicks,
  writeHistoryPick,
} from "../../src/lib/history/selection.ts";
import { clearDetailParams } from "../../src/lib/preferences/detail-route.ts";

const scope = "ACCTMIS 2200:UGRD:COL:1272";
test("matrix choices stay scoped by course, career, parent term and both campuses", () => {
  let raw = null;
  const picks = [
    [scope, "COL", "1268"],
    [scope, "MNS", "1248"],
    ["ACCTMIS 2200:UGRD:MNS:1272", "COL", "1252"],
    ["ACCTMIS 2200:UGRD:COL:1268", "COL", "1254"],
    ["ACCTMIS 2200:GRAD:COL:1272", "COL", "1244"],
    ["MATH 1151:UGRD:COL:1272", "COL", "1258"],
  ];
  for (const [key, campus, term] of picks)
    raw = writeHistoryPick(raw, key, { campus, term });
  assert.deepEqual(
    readHistoryPicks(raw).map(({ scope, pick }) => [
      scope,
      pick.campus,
      pick.term,
    ]),
    picks.toReversed(),
  );
  const changed = writeHistoryPick(raw, scope, {
    campus: "COL",
    term: "1254",
    strict: true,
    year: "2025",
    season: "SU",
  });
  const entries = readHistoryPicks(changed);
  assert.equal(entries.length, picks.length);
  assert.deepEqual(entries[0], {
    scope,
    pick: {
      campus: "COL",
      term: "1254",
      strict: true,
      year: "2025",
      season: "SU",
    },
  });
});

test("invalid fields and duplicate parameters do not leak through storage, URLs or search", () => {
  for (const raw of ["{", "[null,{},[3,5]]", "[]", "x".repeat(30000), "null"])
    assert.deepEqual(readHistoryPicks(raw), []);
  const query = new URLSearchParams(
    "historyCampus=col&historyYear=2028&historyTerm=1268&historyTerm=1272&historySeason=AU&historyStrict=false&historyView=bars&term=1272&campus=col&sectionFilters=open&planView=board&q=x",
  );
  assert.equal(
    historyPickParams(readHistoryPick(query)).toString(),
    "historyCampus=COL&historySeason=AU&historyYear=2028",
  );
  clearDetailParams(query);
  assert.deepEqual(Object.fromEntries(query), {
    term: "1272",
    campus: "col",
    planView: "board",
    q: "x",
  });
  assert.equal(
    writeHistoryPick(null, "example@example.org", { campus: "COL" }),
    null,
  );
  assert.equal(writeHistoryPick(null, scope, { campus: "unknown" }), null);
  const serialized = writeHistoryPick("broken", scope, {
    campus: "MNS",
    term: "bad",
    q: "private",
    year: "secret",
    season: "AU",
  });
  assert.doesNotMatch(serialized, /bad|private|secret/);
});

test("stored matrix choices are bounded and keep the latest explicit selection first", () => {
  let raw = null;
  for (let i = 0; i < 65; i++)
    raw = writeHistoryPick(raw, "MATH " + (1100 + i) + "::COL:1268", {
      campus: "COL",
      term: "1238",
    });
  const recent = readHistoryPicks(raw);
  assert.equal(recent.length, 64);
  assert.equal(recent[0].scope, "MATH 1164::COL:1268");
  assert(!recent.some((entry) => entry.scope.startsWith("MATH 1100:")));
});
