import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { fetchSsleRoster } from "../../scripts/calendar/ssle-roster-source.mjs";

const official = "https://registrar-apps.osu.edu/ssle/onlinesslelist2.asp";
const campuses = ["COL", "MNS"];
const departments = ["ART", "ROOM"];
const columns = [
  "Date SSLEs Activated",
  "Last Name",
  "First Name",
  "Course",
  "Class Number",
  "Comments",
  "Accurate as of",
];
const teacher = [
  "11/28/2026",
  "Example",
  "Taylor",
  "ART 1234.01 LEC",
  "12345",
  "Y",
  "12/07/2026",
];
const empty = [
  "NA",
  "no participants",
  "",
  "no participating classes",
  "none",
  "",
  "NA",
];
function options(values, selected) {
  return ["", ...values]
    .map(
      (value) =>
        '<option value="' +
        value +
        '"' +
        (value === selected ? ' selected="selected"' : "") +
        ">" +
        value +
        "</option>",
    )
    .join("");
}
function page(campus = "", dept = "", rows, optionsOverride = {}) {
  const body = rows
    ? "<table class='sortable'><thead>" +
      columns.map((value) => "<th>" + value + "</th>").join("") +
      "</thead>" +
      rows
        .map(
          (cells) =>
            "<tr>" +
            cells.map((value) => "<td>" + value + "</td>").join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>"
    : "";
  return (
    '<html><body><form action="onlinesslelist2.asp" method="post"><select name="Campus">' +
    options(optionsOverride.campuses ?? campuses, campus) +
    '</select><select name="Dept">' +
    options(optionsOverride.departments ?? departments, dept) +
    "</select>" +
    body +
    "</form></body></html>"
  );
}
const calendarDays = [
  { date: "2026-11-28", ssle: { term: "Autumn 2026", action: "opens" } },
  { date: "2026-12-10", ssle: { term: "Autumn 2026", action: "closes" } },
];
// The Registrar's discovery response on 2026-12-21, after autumn surveys closed.
const unpublished = `
  <form action="onlinesslelist2.asp" method="post">
    <SELECT id="Campus" NAME="Campus">
      <OPTION VALUE='' Selected='Selected'>Choose a Campus....</OPTION>
    </SELECT>
    <SELECT id="Dept" NAME="Dept" disabled="true">
      <OPTION VALUE='' Selected='Selected'>Choose a Dept....</OPTION>
    </SELECT>
    <input id="ViewSEIs" type="submit" value="View Activation Dates" disabled="true"/>
    <input id="ClearSelections" type="submit" value="Clear Selections"/>
  </form>`;
function simulate(change = (_key, html) => html) {
  const requests = [];
  return {
    requests,
    fetchImpl: async (url, init) => {
      assert.equal(url, official);
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
      const body = new URLSearchParams(init.body);
      const campus = body.get("Campus") ?? "",
        dept = body.get("Dept") ?? "";
      assert.equal(body.has("Dept"), campus === "COL");
      const key = [campus, dept].join("/");
      requests.push(key);
      const rows = !campus
        ? undefined
        : dept === "ROOM"
          ? [empty]
          : [teacher, [...teacher.slice(0, 2), "Spencer", ...teacher.slice(3)]];
      return new Response(change(key, page(campus, dept, rows)));
    },
  };
}
test("recognizes a placeholder-only discovery form after the Eastern closing day without inventing a snapshot", async () => {
  const { requests, fetchImpl } = simulate(() => unpublished);
  const result = await fetchSsleRoster({
    calendarDays: [
      ...calendarDays,
      { date: "2027-04-19", ssle: { term: "Spring 2027", action: "opens" } },
      { date: "2027-04-26", ssle: { term: "Spring 2027", action: "closes" } },
    ],
    fetchImpl,
    now: new Date("2026-12-11T05:00:00Z"),
  });
  assert.deepEqual(result, {
    changed: false,
    skipped: true,
    reason: "roster-not-published",
    sourceUrl: official,
  });
  assert.deepEqual(requests, ["/", "/", "/"]);
});
test("an empty form cannot mask an active survey or incomplete calendar", async () => {
  const { fetchImpl } = simulate(() => unpublished);
  await Promise.all([
    assert.rejects(
      fetchSsleRoster({
        calendarDays,
        fetchImpl,
        now: new Date("2026-12-11T04:59:59Z"),
      }),
      /Autumn 2026/,
    ),
    assert.rejects(
      fetchSsleRoster({
        calendarDays: [
          ...calendarDays,
          {
            date: "2026-10-07",
            ssle: { term: "Autumn 2026", session: "Short", action: "opens" },
          },
          {
            date: "2026-10-12",
            ssle: { term: "Autumn 2026", session: "Short", action: "closes" },
          },
        ],
        fetchImpl,
        now: new Date("2026-10-20T12:00:00Z"),
      }),
      /Autumn 2026/,
    ),
    assert.rejects(
      fetchSsleRoster({ calendarDays: [], fetchImpl }),
      /calendar/i,
    ),
    assert.rejects(
      fetchSsleRoster({ calendarDays: [calendarDays[0]], fetchImpl }),
      /calendar/i,
    ),
  ]);
});
test("an empty roster requires a matching semester and valid survey dates at Eastern semester boundaries", async () => {
  const { fetchImpl } = simulate(() => unpublished);
  const autumn2025 = [
    { date: "2025-11-28", ssle: { term: "Autumn 2025", action: "opens" } },
    { date: "2025-12-10", ssle: { term: "Autumn 2025", action: "closes" } },
  ];
  const spring = [
    { date: "2026-04-15", ssle: { term: "Spring 2026", action: "opens" } },
    { date: "2026-04-25", ssle: { term: "Spring 2026", action: "closes" } },
  ];
  const summer = [
    { date: "2026-07-22", ssle: { term: "Summer 2026", action: "opens" } },
    { date: "2026-08-02", ssle: { term: "Summer 2026", action: "closes" } },
  ];
  const fetchEmpty = (date, days) =>
    fetchSsleRoster({ fetchImpl, calendarDays: days, now: new Date(date) });
  await Promise.all([
    assert.rejects(
      fetchEmpty("2026-12-02T17:00:00Z", autumn2025),
      /calendar.*Autumn 2026/i,
    ),
    assert.rejects(
      fetchEmpty("2026-12-02T17:00:00Z", [
        { date: "2026-04-15", ssle: { term: "Autumn 2026", action: "opens" } },
        { date: "2026-04-25", ssle: { term: "Autumn 2026", action: "closes" } },
      ]),
      /calendar.*Autumn 2026/i,
    ),
    assert.rejects(
      fetchEmpty("2026-07-25T17:00:00Z", [...spring, ...calendarDays]),
      /calendar.*Summer 2026/i,
    ),
    assert.rejects(
      fetchEmpty("2027-01-01T05:00:00Z", [
        ...calendarDays,
        {
          date: "2027-01-05",
          ssle: { term: "Autumn 2026", action: "reports" },
        },
      ]),
      /calendar.*Spring 2027/i,
    ),
    assert.rejects(
      fetchEmpty("2026-09-01T04:00:00Z", summer),
      /calendar.*Autumn 2026/i,
    ),
    ...[
      ["2026-05-01T03:59:59Z", spring],
      ["2026-05-01T04:00:00Z", summer],
      ["2026-09-01T03:59:59Z", summer],
      ["2026-09-01T04:00:00Z", calendarDays],
      ["2027-01-01T04:59:59Z", calendarDays],
    ].map(async ([date, days]) => {
      assert.equal((await fetchEmpty(date, days)).skipped, true, date);
    }),
  ]);
});
test("rejects partial or malformed selectors, unexpected results and a roster withdrawn mid-fetch", async () => {
  const now = new Date("2026-12-21T14:00:00Z");
  const pages = [
    unpublished.replace(
      "</SELECT>",
      '<option value="COL">COL</option></SELECT>',
    ),
    unpublished.replace("Choose a Dept....", "Service unavailable"),
    unpublished.replace(' disabled="true"/>', "/>"),
    unpublished.replace("</form>", "<table></table></form>"),
    unpublished.replace("</form>", '<select name="Term"></select></form>'),
    unpublished.replace("</form>", ""),
    unpublished.replace("</SELECT>", ""),
    unpublished.replace('NAME="Dept"', 'NAME="Other"'),
  ];
  await Promise.all(
    pages.map((html) =>
      assert.rejects(
        fetchSsleRoster({
          fetchImpl: async () => new Response(html),
          calendarDays,
          now,
        }),
      ),
    ),
  );
  const { fetchImpl } = simulate((key, html) =>
    key === "COL/ART" ? unpublished : html,
  );
  await assert.rejects(
    fetchSsleRoster({ fetchImpl, calendarDays, now }),
    /COL\/ART/,
  );
});
test("a transient empty discovery page still recovers the current roster on retry", async () => {
  let first = true;
  const { fetchImpl } = simulate((_key, html) => {
    if (!first) return html;
    first = false;
    return unpublished;
  });
  const result = await fetchSsleRoster({ fetchImpl, calendarDays });
  assert.equal(result.term, "Autumn 2026");
  assert.equal(result.rows.length, 4);
});
function previewWithAutumnCalendar(year) {
  const fixture = `
    import { mock } from "node:test";
    mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-21T15:00:00Z") });
    const html = ${JSON.stringify(unpublished)};
    globalThis.fetch = async (url) => new Response(
      url === ${JSON.stringify(official)} ? html :
      url.endsWith("ssle-dates-autumn/") ?
        '<h2>Important SSLE dates: Autumn ${year}</h2><table><tr><th>Term and Session</th><th>Survey Opens</th><th>Survey Closes</th></tr><tr><td>Full Term</td><td>November 28</td><td>December 10</td></tr></table>' :
        '<a href="ssle-dates-autumn/">Autumn</a>'
    );`;
  const script = fileURLToPath(
    new URL("../../scripts/calendar/sync-ssle-roster.mjs", import.meta.url),
  );
  return spawnSync(
    process.execPath,
    ["--import", "data:text/javascript," + encodeURIComponent(fixture), script],
    { env: { GITHUB_ACTIONS: "true" }, encoding: "utf8", timeout: 10000 },
  );
}
test("a read-only Actions preview fails when the published term page is stale", () => {
  const result = previewWithAutumnCalendar(2025);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /calendar.*Autumn 2026/i);
  assert.doesNotMatch(result.stderr, /::warning::/);
});
test("a read-only Actions preview reports an unpublished roster without database configuration", () => {
  const result = previewWithAutumnCalendar(2026);
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.apply, false);
  assert.equal(summary.reason, "roster-not-published");
  assert.match(result.stderr, /::warning::/);
});
test("visits every discovered partition, retains co-teachers and verifies explicit empty results", async () => {
  const { requests, fetchImpl } = simulate();
  const snapshot = await fetchSsleRoster({ calendarDays, fetchImpl });
  assert.deepEqual(snapshot.partitions, [
    { campus: "COL", department: "ART", rowCount: 2 },
    { campus: "COL", department: "ROOM", rowCount: 0 },
    { campus: "MNS", department: null, rowCount: 2 },
  ]);
  assert.equal(snapshot.term, "Autumn 2026");
  assert.equal(snapshot.sourceUrl, official);
  assert.equal(snapshot.accurateAsOf, "2026-12-07");
  assert.deepEqual(snapshot.campuses, campuses);
  assert.deepEqual(snapshot.departments, departments);
  assert.deepEqual(snapshot.rows[0], {
    campus: "COL",
    department: "ART",
    subject: "ART",
    catalogNumber: "1234.01",
    component: "LEC",
    classNumber: "12345",
    firstName: "Taylor",
    lastName: "Example",
    activationDate: "2026-11-28",
    comments: "Y",
    accurateAsOf: "2026-12-07",
  });
  assert.equal(snapshot.rows[1].firstName, "Spencer");
  assert.equal(snapshot.rows[2].department, null);
  assert.ok(requests.includes("MNS/"));
});
test("does not publish partial, misrouted, mixed-term or mixed-vintage pages", async () => {
  for (const [from, to] of [
    ["no participating classes", "temporarily unavailable"],
    ["</table>", ""],
    ["Date SSLEs Activated", "Changed label"],
    ['value="ROOM" selected', 'value="OTHER" selected'],
    ["no participants", ""],
    ["onlinesslelist2.asp", "https://example.org/other"],
  ]) {
    const { fetchImpl } = simulate((key, html) =>
      key === "COL/ROOM" ? html.replace(from, to) : html,
    );
    await assert.rejects(
      fetchSsleRoster({ calendarDays, fetchImpl }),
      undefined,
      from,
    );
  }
  for (const [from, to] of [
    ["12/07/2026", "12/06/2026"],
    ["11/28/2026", "03/10/2026"],
    ["11/28/2026", "11/31/2026"],
  ]) {
    const { fetchImpl } = simulate((key, html) =>
      key === "MNS/" ? html.replace(from, to) : html,
    );
    await assert.rejects(
      fetchSsleRoster({ calendarDays, fetchImpl }),
      undefined,
      from,
    );
  }
});
test("accepts the Registrar's completed header-only table as a zero-result partition", async () => {
  const { fetchImpl } = simulate((key, html) =>
    key === "COL/ROOM" ? html.replace(/<tr>.*?<\/tr>/, "") : html,
  );
  const snapshot = await fetchSsleRoster({ calendarDays, fetchImpl });
  assert.equal(snapshot.partitions[1].rowCount, 0);
});
test("retries the failing partition independently and rejects unmatched or ambiguous term evidence", async () => {
  let retry = true;
  const { requests, fetchImpl } = simulate((key, html) => {
    if (key === "COL/ART" && retry) {
      retry = false;
      return "<p>Maintenance</p>";
    }
    return html;
  });
  await fetchSsleRoster({ calendarDays, fetchImpl });
  assert.equal(requests.filter((x) => x === "COL/ART").length, 2);
  assert.equal(requests.filter((x) => x === "MNS/").length, 1);
  const mock = simulate().fetchImpl;
  await assert.rejects(fetchSsleRoster({ calendarDays: [], fetchImpl: mock }));
  await assert.rejects(
    fetchSsleRoster({
      calendarDays: [
        ...calendarDays,
        { date: "2026-11-28", ssle: { term: "Spring 2027", action: "opens" } },
      ],
      fetchImpl: mock,
    }),
  );
});
test("attempts every partition after permanent failures and reports each failed partition and cause", async () => {
  const allDepts = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
  const attempts = new Map();
  const fetchImpl = async (_url, init) => {
    const params = new URLSearchParams(init.body);
    const campus = params.get("Campus") ?? "",
      dept = params.get("Dept") ?? "";
    attempts.set(dept, (attempts.get(dept) ?? 0) + 1);
    if (allDepts.slice(0, 4).includes(dept))
      return new Response("", { status: 503 });
    return new Response(
      page(campus, dept, campus ? [teacher] : undefined, {
        departments: allDepts,
      }),
    );
  };
  await assert.rejects(
    fetchSsleRoster({ calendarDays, fetchImpl }),
    (error) => {
      for (const dept of allDepts.slice(0, 4))
        assert.ok(error.message.includes("COL/" + dept + ": HTTP 503"));
      return true;
    },
  );
  assert.deepEqual(
    allDepts.map((dept) => attempts.get(dept)),
    [3, 3, 3, 3, 1, 1, 1, 1, 1],
  );
});

test("a complete spring roster ahead of the calendar waits without guessing a term", async () => {
  const now = new Date("2026-12-23T14:00:00Z");
  const { fetchImpl } = simulate((key, html) =>
    html
      .replaceAll("11/28/2026", key === "MNS/" ? "01/11/2027" : "04/15/2027")
      .replaceAll("12/07/2026", "12/22/2026"),
  );
  const early = await fetchSsleRoster({ fetchImpl, calendarDays, now });
  assert.equal(early.reason, "roster-awaiting-calendar");
  assert.equal(early.changed, false);
  assert.equal(early.skipped, true);
  const spring = [
    { date: "2027-04-15", ssle: { term: "Spring 2027", action: "opens" } },
    { date: "2027-04-23", ssle: { term: "Spring 2027", action: "closes" } },
  ];
  assert.equal(
    (
      await fetchSsleRoster({
        fetchImpl,
        calendarDays: [...calendarDays, ...spring],
        now,
      })
    ).term,
    "Spring 2027",
  );
  for (const dates of [
    [],
    calendarDays.slice(0, 1),
    [
      ...calendarDays,
      ...spring.map((d) => ({ ...d, date: d.date.replace("15", "16") })),
    ],
  ])
    await assert.rejects(
      fetchSsleRoster({ fetchImpl, calendarDays: dates, now }),
      /did not match/,
    );
  await assert.rejects(
    fetchSsleRoster({
      fetchImpl,
      calendarDays,
      now: new Date("2027-01-11T05:00:00Z"),
    }),
    /did not match/,
  );
});
