import assert from "node:assert/strict";
import test from "node:test";
import {
  discoverSsleTermPages,
  fetchSsleDates,
  parseSsleTermPage,
} from "../../scripts/calendar/ssle-source.mjs";

const hub =
  "https://registrar.osu.edu/faculty-support/survey-of-student-learning-experience-ssle/";
const autumn = hub + "ssle-dates-autumn/";
const spring = hub + "ssle-dates-spring/";
const page = /* html */ `
  <h2>Important SSLE dates: Autumn 2026</h2>
  <table><thead><tr><th>Term and Session</th><th>Survey Opens</th><th>Survey Closes</th></tr></thead>
  <tbody>
    <tr><td>7-week Session 1 (August 25 - October 12)</td><td>October 7</td><td>October 12</td></tr>
    <tr><td>Full Term (August 25 - December 9)</td><td>November 28</td><td>December 10</td></tr>
    <tr><td>7-week Session 2 (October 19 - December 9)</td><td>December 3</td><td>December 10</td></tr>
  </tbody></table>
  <p><span>**SSLE opens at 4:00 a.m. EST.&nbsp; </span><span>SSLE closes at 11:59 p.m. EST.**</span></p>
  <p>SSLE Reports will be available on Tuesday, December 22.<br></p>
  <h2>Active SSLEs for Current Semester</h2>
`;
const hubHtml = '<a href="ssle-dates-autumn/">Autumn</a>';
const summer = hub + "ssle-dates-summer/";
const summerPage = `
  <h2>Important SSLE dates: Summer Semester 2026</h2>
  <table><tr><th>Term/Session</th><th>Survey Opens</th><th>Survey Closes</th></tr>
  <tr><td>Full Summer Term</td><td>7/22/2026</td><td>8/2/2026</td></tr>
  <tr><td>4-week Session 1</td><td>6/1/2026</td><td>6/3/2026</td></tr></table>
  <p>The Survey of Student Learning Experience (SSLE) Summer 2026 reports will be available on Tuesday, August 11.</p>
`;

test("discovers only official seasonal pages, once each, ignoring navigation fragments", () => {
  const html = [
    hubHtml,
    '<a href="./ssle-dates-autumn/#dates">Autumn</a>',
    '<a href="' + spring + '">Spring</a>',
    '<a href="https://example.com/ssle-dates-summer/">Elsewhere</a>',
    '<a href="/outside/ssle-dates-summer/">Elsewhere</a>',
    '<a href="ssle-reports/">Reports</a>',
  ].join("");
  assert.deepEqual(discoverSsleTermPages(html), [autumn, spring]);
  assert.throws(() => discoverSsleTermPages("<p>Temporarily unavailable</p>"));
});

test("parses each published session and the term-wide report with the Registrar's clock labels", () => {
  const days = parseSsleTermPage(page, autumn);
  assert.deepEqual(
    days.map(({ ssle, date }) => [ssle.session, ssle.action, date]),
    [
      ["7-week Session 1", "opens", "2026-10-07"],
      ["7-week Session 1", "closes", "2026-10-12"],
      ["Full Term", "opens", "2026-11-28"],
      ["Full Term", "closes", "2026-12-10"],
      ["7-week Session 2", "opens", "2026-12-03"],
      ["7-week Session 2", "closes", "2026-12-10"],
      ["", "reports", "2026-12-22"],
    ],
  );
  assert.deepEqual(days[2].ssle, {
    term: "Autumn 2026",
    session: "Full Term",
    action: "opens",
    time: "04:00",
    timeZoneLabel: "EST",
    sourceUrl: autumn,
  });
  assert.equal(days[3].ssle.time, "23:59");
  assert.equal(days[6].ssle.time, null);
  assert.equal(days[6].ssle.timeZoneLabel, null);
  const noOpenZone = parseSsleTermPage(
    page.replace("4:00 a.m. EST", "4:00 a.m."),
    autumn,
  );
  assert.equal(noOpenZone[0].ssle.time, "04:00");
  assert.equal(noOpenZone[0].ssle.timeZoneLabel, null);
  for (const day of days) {
    assert.equal(day.end, day.date);
    assert.deepEqual(day.categories, ["SSLE"]);
    assert.equal(day.kind, "deadline");
    assert.equal(day.noClasses, false);
  }
  const updated = page
    .replace("August 25 - December 9", "08/26 – 12/10")
    .replace("November 28", "11/29");
  assert.deepEqual(
    parseSsleTermPage(updated, autumn).map((day) => day.id),
    days.map((day) => day.id),
  );
  assert.equal(days[2].id, "ssle-autumn-2026-full-term-opens");
});

test("resolves December-to-January report dates with and without the published year", () => {
  for (const date of ["Saturday, January 2", "01/02/2027"]) {
    const days = parseSsleTermPage(
      page.replace("Tuesday, December 22", date),
      autumn,
    );
    assert.equal(days.at(-1).date, "2027-01-02");
  }
  const noClock = page.replace(/<p><span>[\s\S]*?<\/p>/, "");
  assert.ok(
    parseSsleTermPage(noClock, autumn).every(
      (day) => day.ssle.time === null && day.ssle.timeZoneLabel === null,
    ),
  );
});

test("reads the numeric summer format and verifies the term named in the report announcement", () => {
  const days = parseSsleTermPage(summerPage, summer);
  assert.equal(days[0].ssle.session, "Full Summer Term");
  assert.equal(days[0].ssle.term, "Summer 2026");
  assert.equal(days[0].date, "2026-07-22");
  assert.equal(days.at(-1).date, "2026-08-11");
  assert.throws(() =>
    parseSsleTermPage(
      summerPage.replace("Summer 2026 reports", "Spring 2026 reports"),
      summer,
    ),
  );
});

test("keeps confirmed survey windows when reports are absent or explicitly pending", () => {
  for (const note of [
    "",
    "<p>SSLE Reports: TBD.</p>",
    "<p>SSLE Reports will be available on a date to be announced.</p>",
  ]) {
    const days = parseSsleTermPage(
      page.replace(/<p>SSLE Reports[\s\S]*?<\/p>/, note),
      autumn,
    );
    assert.equal(days.length, 6);
    assert.ok(days.every((day) => day.ssle.action !== "reports"));
  }
});

test("rejects malformed or incomplete seasonal tables and metadata", () => {
  for (const [from, to] of [
    ["November 28", "11/31"],
    ["December 10", "TBA"],
    ["October 12</td>", "October 1</td>"],
    ["October 7", "October 7 or 8"],
    ["Full Term (", "7-week Session 1 ("],
    ["Autumn 2026", "Spring 2026"],
    ["Autumn 2026", "Autumn"],
    ["Autumn 2026", "Autumn 0026"],
    ["December 22", "December 23"],
    ["4:00 a.m.", "4:90 a.m."],
    ["December 22.", "December 22 or December 23."],
    ["December 22.", "December 22 at TBD."],
    [
      "<p>SSLE Reports will be available on Tuesday, December 22.<br></p>",
      "<div>SSLE Reports will be available on an unspecified December day.</div>",
    ],
  ]) {
    assert.throws(
      () => parseSsleTermPage(page.replace(from, to), autumn),
      undefined,
      from + " => " + to,
    );
  }
});

test("retries pages independently and rejects the whole collection on any incomplete term", async () => {
  const html = hubHtml + '<a href="ssle-dates-spring/">Spring</a>';
  const requests = [];
  const fetchImpl = async (url, init) => {
    requests.push(url);
    assert.equal(init.redirect, "error");
    if (url === hub) return new Response(html);
    if (url === autumn) return new Response(page);
    if (requests.filter((item) => item === spring).length === 1)
      return new Response("", { status: 503 });
    return new Response(
      page
        .replace("Autumn 2026", "Spring 2026")
        .replace("Tuesday, December 22", "December 22"),
    );
  };
  const days = await fetchSsleDates({ fetchImpl });
  assert.equal(days.length, 14);
  assert.deepEqual(
    [...new Set(days.map((day) => day.ssle.term))],
    ["Autumn 2026", "Spring 2026"],
  );
  assert.equal(requests.filter((url) => url === hub).length, 1);
  assert.equal(requests.filter((url) => url === autumn).length, 1);
  await assert.rejects(
    fetchSsleDates({
      fetchImpl: async (url) =>
        new Response(
          url === hub ? html : url === autumn ? page : "<h1>Unavailable</h1>",
        ),
    }),
    /ssle-dates-spring/,
  );
});
