import test from "node:test";
import assert from "node:assert/strict";
import {
  extractFisher,
  extractTransfer,
  extractCampus,
  extractSchools,
  extractCriteria,
  verifySnapshot,
} from "../../scripts/planning/college-entry.mjs";

test("external transfer and regional campus thresholds cannot overwrite current-student criteria", () => {
  const criteria = `<li>Have transfer credit officially evaluated and posted for Math 1131 or Math 1151 (or equivalent) with a grade of C or better.</li>
 <li>Have transfer credit officially evaluated and posted for English 1110 with a grade of C or better.</li>
 <li>Completion of 27 semester hours of collegiate level coursework earned post-high school graduation.</li>
 <li>Must have a minimum cumulative GPA of a 3.14.</li>
 <li>Admitted transfer students must submit transfer credit materials online.</li>`;
  const transfer = (intl) =>
    "<h3>Transfer Students - Domestic</h3>" +
    criteria +
    "<h3>Transfer Students - International</h3><li>Admitted international transfer students must have LESS THAN 65 semester hours.</li>" +
    intl;
  const data = extractTransfer(transfer(criteria));
  assert.equal(data.hours, 27);
  assert.equal(data.gpa, "3.14");
  assert.equal(data.internationalMaxExclusive, 65);
  assert.throws(() =>
    extractTransfer(transfer(criteria.replace("3.14", "3.28"))),
  );
  assert.throws(() =>
    extractTransfer(transfer(criteria).replace("LESS THAN", "at most")),
  );
  const campus =
    "<p>You can change to the Columbus campus with a minimum of 32 earned hours (earned after high school graduation) and at least a 2.1 cumulative Ohio State GPA. This excludes credits earned from testing.</p>";
  assert.equal(extractCampus(campus).hours, 32);
  assert.equal(extractCampus(campus).gpa, "2.1");
  assert.throws(() => extractCampus(campus.replace("excludes", "includes")));
});

test("new major names, repeated focus areas and different pre-major thresholds are parsed from OSU headings", () => {
  const data = extractCriteria(`<h2>No GPA requirement</h2>
  <li><a>History</a></li><li><a>History</a></li>
  <h2>2.5 Ohio State GPA required</h2>
  <li><a>New Program</a> (2.5 GPA for premajor, 2.85 GPA for major)</li>
  <h2>Application required</h2>
  <li><a>New Creative Program</a> (portfolio)</li>
  <li><a>Another Program</a> (admitted students typically have a 3.5 GPA or higher)</li>
  <h2>Footer</h2><li><a>Not a major</a></li>`);
  assert.deepEqual(data.groups.find((g) => g.names.includes("History")).names, [
    "History",
  ]);
  assert.equal(
    data.groups.find((g) => g.names.includes("New Program")).majorGpa,
    "2.85",
  );
  assert.equal(
    data.groups.find((g) => g.names.includes("New Creative Program")).type,
    "portfolio",
  );
  assert.equal(
    data.groups.find((g) => g.names.includes("Another Program")).gpa,
    null,
  );
  assert.ok(!data.groups.some((g) => g.names.includes("Not a major")));
});

const page = `
 <h2>Business</h2>
 <li>Minimum Ohio State GPA of <b>3.17</b> or better</li>
 <li>Completion of English 1110 or any Writing and Information Literacy (WIL) GE with a grade of C or better</li>
 <li>Completion of Math 1131 or 1151 or equivalent with a grade of C or better</li>
 <li>Completion of 28 semester hours of coursework (this includes transfer credit, EM, AP, PSEO)</li>
 <li>Completion at least 14 semester hours of Ohio State letter-graded coursework earned after high school graduation.</li>
 <li>Autumn admission: April 9 through June 1</li>
 <li>Spring admission: August 15 through September 15</li>
 <li>Summer admission: January 1 through January 31</li>
 <p>Students who change their major to business must complete onboarding during their first semester in Fisher.</p>
 <p>You can fulfill the requirement in one of two ways:</p>
 <li>Enroll in <b>BUSADM&nbsp;1250</b>. This two-credit course is an option.</li>
 <li>Attend a Major Change Workshop: This three-hour, in-person workshop has registration information by email within the first five weeks.</li>
 <p>Students who do not enroll in BUSADM 1250 will have a registration lock until they complete a Major Change Workshop.</p>
 <h2>Campus</h2>`;

test("Fisher values come from the current HTML and a changed lock or alternative cannot silently publish", () => {
  const info = extractFisher(page);
  assert.equal(info.writing.minimum, "C");
  assert.equal(info.math.minimum, "C");
  assert.throws(() =>
    extractFisher(page.replace("includes transfer", "excludes transfer")),
  );
  assert.throws(() => extractFisher(page.replace(", AP, PSEO", ", PSEO")));
  assert.throws(() =>
    extractFisher(page.replace("after high school", "before high school")),
  );
  assert.equal(
    extractFisher(
      page.replace(
        "Math 1131 or 1151 or equivalent with a grade of C",
        "Math 1131 or 1151 or equivalent with a grade of B-",
      ),
    ).math.minimum,
    "B-",
  );
  assert.throws(() =>
    extractFisher(page.replace("through June 1", "through April 8")),
  );
  assert.throws(() =>
    extractFisher(page.replace("English 1110", "English 1111")),
  );
  assert.equal(info.course, "BUSADM 1250");
  assert.equal(info.credits, 2);
  assert.equal(info.duration, 3);
  assert.equal(info.notice, 5);
  assert.equal(info.gpa, "3.17");
  assert.equal(info.hours, 28);
  assert.equal(info.graded, 14);
  assert.deepEqual(info.windows.autumn, [4, 9, 6, 1]);
  assert.throws(() =>
    extractFisher(page.replace("one of two ways", "both ways")),
  );
  assert.throws(() =>
    extractFisher(
      page.replace("until they complete", "until they register for"),
    ),
  );
  assert.throws(() => extractFisher(page.replace("in-person", "virtual")));
  assert.throws(() =>
    extractFisher(page.replace("BUSADM 1250 will", "BUSADM 1251 will")),
  );
  assert.throws(() => extractFisher(page.replace("GPA of", "average of")));
});
test("new OSU sections appear without a hard-coded college or course list and incomplete refreshes fail closed", () => {
  const sections = extractSchools(
    `<h2>College/School</h2>
 <h3>Example College</h3><p>Students must attend an information session in Carmen.</p>
 <h3>Another School</h3><p>Apply with a portfolio and a minimum GPA of 2.5.</p>
 <h2>Footer</h2><p>unrelated interview</p>`,
    "College/School",
  );
  assert.deepEqual(
    sections.map((s) => s.name),
    ["Example College", "Another School"],
  );
  assert.ok(sections[0].signals.includes("session"));
  assert.ok(!sections[0].signals.includes("portfolio"));
  assert.ok(sections[1].signals.includes("portfolio"));
  assert.ok(!sections[1].signals.includes("interview"));
  const sample = {
    colleges: ["A", "B"],
    current: sections,
    transfer: sections,
    fisher: extractFisher(page),
  };
  assert.throws(() =>
    verifySnapshot(sample, { ...sample, current: sections.slice(1) }),
  );
  assert.throws(() => verifySnapshot(sample, { ...sample, colleges: ["A"] }));
  assert.throws(() =>
    verifySnapshot(sample, { ...sample, transfer: [...sections, sections[0]] }),
  );
  assert.throws(() => extractSchools("<h2>Bad gateway</h2>", "College/School"));
});
