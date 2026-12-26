import { test } from "node:test";
import assert from "node:assert/strict";
import { studySourceUrl } from "../../src/lib/planning/study-source-url.ts";
import { studySample } from "./reference-fixtures.mjs";
import { studyExportV2 } from "../../src/lib/planning/study-export-v2.ts";
import { parseStudyExport } from "../../src/lib/planning/study-export-schema.ts";
import { reasons } from "../../src/lib/planning/study-finding-copy.ts";
const pdf =
  "https://csw.osu.edu/wp-content/uploads/2024/10/BSSW-Handbook-25.pdf";
const web = "https://fisher.osu.edu/undergraduate/admissions/current-buckeyes";
const catalog = "https://classes.osu.edu/";
test("Only registered OSU source addresses and positive PDF page references may be linked", () => {
  for (const u of [
    web,
    catalog,
    pdf,
    pdf + "#page=17",
    "https://gpadmissions.osu.edu/programs/program.aspx?prog=0357",
  ])
    assert.equal(studySourceUrl(u), u);
  for (const u of [
    "javascript:alert(1)",
    "data:text/plain,private",
    "http://classes.osu.edu/",
    web + "?return=foo",
    web + "#page=3",
    pdf + "#page=0",
    pdf + "#page=1&private",
    pdf + "#%70age=01",
    web + "%252F%2553ECRET",
    web + "/../current-buckeyes",
    catalog + "private-report",
    catalog + "login",
    catalog.replace("classes", "classes.osu.edu@classes"),
    catalog.replace("edu/", "edu.evil.com/"),
    "https://unregistered.osu.edu/course",
    "https://buckeyelink.osu.edu/",
    "https://:pass@classes.osu.edu/",
    "https://classes.osu.edu:8443/",
    web + "\n",
  ])
    assert.equal(studySourceUrl(u), undefined, u);
});
test("v2 and print share public evidence, location-safe source links and stable finding copy", () => {
  const [input, p] = studySample();
  for (const l of ["zh", "en"]) {
    const d = studyExportV2(input, p, l);
    assert.equal(d.locale, l);
    assert.ok(d.sources.length > 0);
    for (const s of d.sources) assert.equal(s.url, catalog);
    for (const issue of d.findings)
      assert.ok(reasons[issue.code][l === "zh" ? 2 : 1].length);
    const legacy = structuredClone(d);
    delete legacy.locale;
    for (const s of legacy.sources) delete s.url;
    assert.deepEqual(parseStudyExport(legacy), legacy);
    d.sources[0].url = "https://classes.osu.edu/private";
    assert.throws(() => parseStudyExport(d));
  }
});
