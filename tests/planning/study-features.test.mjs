import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseStudyFeatures,
  studyActions,
} from "../../src/lib/planning/study-features.ts";
import { loadStudyHistory } from "../../src/lib/planning/study-catalog.ts";
import { fixture } from "./reference-fixtures.mjs";
test("B09 rollback switches are independent and cannot bypass validation or silently relax constraints", async () => {
  const active = parseStudyFeatures("");
  assert(Object.isFrozen(active));
  assert.equal(Object.keys(active).length, 8);
  for (const k of Object.keys(active)) {
    const off = parseStudyFeatures(" " + k + "," + k);
    assert.equal(off[k], false);
    assert.equal(Object.values(off).filter(Boolean).length, 7);
  }
  assert.throws(
    () => parseStudyFeatures("candidateValidation,misprint"),
    /unknown_study_feature/,
  );
  const off = parseStudyFeatures(
    "portfolio,visitScenarios,historyEvidence,nativeStudyPdf,explanation,assessmentV2,sections,candidateValidation",
  );
  const old = { optionId: "selection", visitMode: "compare" };
  assert.deepEqual(studyActions(off, old), {
    apply: false,
    compare: false,
    unavailable: true,
  });
  assert.equal(studyActions(active, old).apply, true);
  assert.equal(
    studyActions(parseStudyFeatures("candidateValidation"), {}).apply,
    false,
  );
  assert.deepEqual(old, { optionId: "selection", visitMode: "compare" });
  assert.equal(
    studyActions(parseStudyFeatures("visitScenarios"), { visitMode: "no_col" })
      .apply,
    true,
  );
  assert.equal(
    studyActions(parseStudyFeatures("portfolio"), { optionId: "selection" })
      .apply,
    false,
  );
  const input = fixture("ART 1000", { options: { forecast: true, count: 8 } });
  let n = 0;
  assert.equal(
    await loadStudyHistory(
      input,
      new AbortController().signal,
      async () => {
        n++;
        throw Error("offline");
      },
      off,
    ),
    undefined,
  );
  assert.equal(n, 0);
  assert.equal(
    (
      await loadStudyHistory(
        input,
        new AbortController().signal,
        async () => {
          n++;
          throw Error("offline");
        },
        active,
      )
    ).state,
    "unavailable",
  );
  assert(n > 0);
});
