import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { servePublicRatings } from "./public-ratings.mjs";
import { fixtureResponse } from "./fixtures.mjs";

async function query(method, url, body, upstream, headers = {}, options) {
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  Object.assign(req, {
    method,
    url,
    headers: {
      host: "localhost:3436",
      authorization: "local",
      cookie: "session=local",
      ...headers,
    },
  });
  const res = {
    writeHead(status) {
      this.status = status;
    },
    end(data) {
      this.body = JSON.parse(data);
    },
  };
  return {
    handled: await servePublicRatings(req, res, upstream, options),
    ...res,
  };
}

test("public course identifiers only; original keys remain local", async () => {
  const result = await query(
    "POST",
    "/api/evaluations?debug=1",
    {
      courses: [
        {
          id: "private-id",
          subject: "MATH",
          catalogNumber: "1151",
          campusCode: "COL",
          instructors: [
            { name: "private name", email: "field.1@osu.edu" },
            { name: "other", email: "a@example.test" },
          ],
        },
      ],
    },
    async (url, options) => {
      assert.equal(url.href, "https://osu-course.kjch.net/api/evaluations");
      assert.deepEqual(options.headers, {
        Accept: "application/json",
        "Content-Type": "application/json",
      });
      assert.equal(options.redirect, "error");
      const [c] = JSON.parse(options.body).courses;
      assert.equal(c.id, "0");
      assert.deepEqual(c.instructors, [
        { name: "field.1", email: "field.1@osu.edu" },
      ]);
      return Response.json({ summaries: { 0: { status: "available" } } });
    },
  );
  assert.equal(result.body.summaries["private-id"].status, "available");
});

test("local writes and errors stay isolated; upstream can recover", async () => {
  let calls = 0;
  const unavailable = async () => {
    calls++;
    throw new Error("offline");
  };
  assert.equal(
    (await query("POST", "/api/account/profile", {}, unavailable)).handled,
    false,
  );
  assert.equal(
    (await query("DELETE", "/api/evaluations", {}, unavailable)).status,
    405,
  );
  assert.equal(
    (
      await query("GET", "/api/evaluations", null, unavailable, {
        host: "other.test",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await query("POST", "/api/evaluations", {}, unavailable, {
        origin: "https://other.test",
      })
    ).status,
    403,
  );
  assert.equal(
    (await query("POST", "/api/rmp/summaries", {}, unavailable)).status,
    400,
  );
  assert.equal(calls, 0);
  const path =
    "/api/rmp/course?subject=MATH&catalog=99999&campus=COL&scope=course-history";
  assert.equal((await query("GET", path, null, unavailable)).status, 503);
  assert.equal(calls, 1);
  assert.equal(
    (
      await query("GET", path, null, async () =>
        Response.json({ status: "no-data" }),
      )
    ).body.status,
    "no-data",
  );
});

test("library and profile queries forward only their documented filters", async () => {
  const upstream = async (url) =>
    Response.json({ path: url.pathname, params: [...url.searchParams.keys()] });
  const list = await query(
    "GET",
    "/api/rmp/professors?q=Alex&secret=x",
    null,
    upstream,
  );
  assert.deepEqual(list.body.params, ["q", "campus", "identity", "offset"]);
  const profile = await query(
    "GET",
    "/api/rmp/professors/123?course=MATH1151&custom=y",
    null,
    upstream,
  );
  assert.deepEqual(profile.body.params, ["course", "offset"]);
  assert.equal(
    (await query("GET", "/api/rmp/professors/123?offset=-1", null, upstream))
      .status,
    400,
  );
  assert.equal(
    (await query("POST", "/api/rmp/professors/123", {}, upstream)).status,
    405,
  );
});

test("fixture course, missing control and independent source failures", () => {
  const lookup = (path, catalog, scenario = "home") =>
    fixtureResponse(
      new URL(
        "http://localhost" +
          path +
          "?subject=MATH&catalog=" +
          catalog +
          "&campus=COL&professor=123",
      ),
      scenario,
    );
  assert.equal(
    lookup("/api/evaluations", "1151").json.primary.responseCount,
    26,
  );
  assert.equal(lookup("/api/evaluations", "99999").json.status, "no-data");
  assert.equal(lookup("/api/rmp/course", "99999").json.status, "no-data");
  assert.equal(lookup("/api/rmp/course/reviews", "1151").json.total, 5);
  assert.equal(
    lookup("/api/evaluations", "1151", "official-unavailable").status,
    503,
  );
  assert.equal(
    lookup("/api/rmp/course", "1151", "official-unavailable").json.status,
    "available",
  );
  assert.equal(
    lookup("/api/rmp/course", "1151", "rmp-unavailable").json.status,
    "unavailable",
  );
});

test("optional catalog reader forwards public GET filters without browser credentials", async () => {
  let calls = 0;
  const upstream = async (url, options) => {
    calls++;
    assert.equal(url.origin, "https://osu-course.kjch.net");
    assert.equal(url.searchParams.get("q"), "math 1151");
    assert.equal(url.searchParams.get("private"), null);
    assert.equal(options.headers.Cookie, undefined);
    assert.equal(options.headers.authorization, undefined);
    return Response.json({ courses: [] });
  };
  const path = "/api/catalog/search?q=math+1151&term=1268&private=ignore";
  assert.equal((await query("GET", path, undefined, upstream)).handled, false);
  assert.equal(
    (await query("POST", path, {}, upstream, {}, { publicCatalog: true }))
      .status,
    405,
  );
  assert.equal(
    (await query("GET", path, undefined, upstream, {}, { publicCatalog: true }))
      .status,
    200,
  );
  assert.equal(calls, 1);
});

test("local course details recover from the public snapshot without forwarding credentials", async () => {
  const path = "/api/catalog/course?mode=snapshot&subject=MATH&catalog=1151&term=1268&campus=col";
  const config = { publicCatalog: true };
  let reads = 0;
  const upstream = async (url, options) => {
    reads++;
    assert.equal(url.href, "https://osu-course.kjch.net" + path);
    assert.equal(options.method, "GET");
    assert.deepEqual(options.headers, { Accept: "application/json" });
    return Response.json({ course: { sections: [{ classNumber: "12345" }] }, sourceMode: "snapshot" });
  };
  assert.equal((await query("GET", path, undefined, upstream)).handled, false);
  assert.equal((await query("GET", "/api/catalog/course", undefined, upstream, {}, config)).handled, false);
  assert.equal((await query("POST", path, {}, upstream, {}, config)).status, 405);
  assert.equal((await query("GET", path.replace("1151", "invalid"), undefined, upstream, {}, config)).status, 400);
  assert.equal((await query("GET", path + "&private=ignored", undefined, upstream, {}, config)).status, 200);
  assert.equal(reads, 1);
});
