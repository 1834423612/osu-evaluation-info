import { test } from "node:test";
import assert from "node:assert/strict";
import { safeHistoryUrl } from "../../src/lib/history/source-link.ts";

const grade = "https://foia.grades.llc/schools/osu/requests/c995479e";
const bitstream =
  "https://kb.osu.edu/server/api/core/bitstreams/12345678-abcd-ef00-9876-abcdef012345/content";
const report =
  "https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?DPT=ACCTMIS&YrQtr=20263&strm=1264";
test("release links retain the actual request, observation report and schedule", () => {
  for (const [kind, url] of [
    ["grade", grade],
    ["bulletin", bitstream],
    ["eari", report],
    ["schedule", "https://lima.osu.edu/media/389"],
    [
      "schedule",
      "https://lima.osu.edu/sites/default/files/documents/2023/06/15RegSpring2015.pdf",
    ],
    [
      "schedule",
      "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20264.html",
    ],
    [
      "schedule",
      "https://solutions.org.ohio-state.edu/MRN/_Flat/MRNFull2022.html",
    ],
    [
      "bulletin",
      "https://registrar.osu.edu/media/1cojczyq/course-offerings-bulletin-2025-2026-final.pdf",
    ],
  ])
    assert.equal(safeHistoryUrl(kind, url), url);
});

test("no fabricated or unrelated source, credentials or redirect targets", () => {
  for (const [kind, url] of [
    ["catalog", null],
    ["bulletin", bitstream.replace("12345678-", "1234567-")],
    ["bulletin", bitstream.replace("12345678-", "123456789")],
    ["bulletin", bitstream.replace("kb.osu.edu", "kb.osu.edu.invalid")],
    ["bulletin", bitstream + "?token=private"],
    ["evaluation", grade],
    ["grade", null],
    ["eari", grade],
    ["grade", report],
    ["grade", "javascript:alert(1)"],
    ["grade", "https://foia.grades.llc/"],
    ["grade", grade.replace("https:", "http:")],
    ["grade", grade.replace("llc/", "llc.invalid/")],
    ["grade", grade.replace("foia", "userinfo@foia")],
    ["eari", report + "&secret=private"],
    ["eari", report.replace("ACCTMIS", "%2Fsecret")],
    ["schedule", "https://lima.osu.edu/media/../redirect?target=x"],
    [
      "schedule",
      "https://lima.osu.edu/sites/default/files/documents/2023/06/%2e%2e%2fredirect.pdf",
    ],
    [
      "schedule",
      "https://solutions.org.ohio-state.edu/MNS/_Flat/MRN20264.html",
    ],
  ])
    assert.equal(safeHistoryUrl(kind, url), null);
});
