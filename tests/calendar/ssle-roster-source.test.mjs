import assert from "node:assert/strict";
import test from "node:test";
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
