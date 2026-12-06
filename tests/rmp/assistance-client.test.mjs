import test from "node:test";
import assert from "node:assert/strict";
import { readJson } from "../../src/lib/user-data/http.ts";
import {
  assistanceProposalInput,
  safeEvidenceUrl,
} from "../../src/lib/rmp/assistance-types.ts";
import {
  parseAssistanceClient,
  runAssistanceClient,
} from "../../scripts/rmp/assistance-client.mjs";
test("AI client uses only an explicit safe origin, omits cookies and refuses redirects", async () => {
  const job = "11111111-1111-4111-8111-111111111111";
  assert.throws(
    () =>
      parseAssistanceClient([
        "export",
        "--base",
        "https://user:password@example.test",
        "--job",
        job,
      ]),
    /HTTPS/,
  );
  assert.throws(
    () =>
      parseAssistanceClient([
        "export",
        "--base",
        "https://example.test/other-origin",
        "--job",
        job,
      ]),
    /HTTPS/,
  );
  assert.throws(
    () =>
      parseAssistanceClient([
        "export",
        "--base",
        "http://example.test",
        "--job",
        job,
      ]),
    /HTTPS/,
  );
  const calls = [];
  const output = await runAssistanceClient(
    ["export", "--base", "https://example.test", "--job", job],
    { RMP_ASSISTANCE_TOKEN: "waho-rmp-ai_" + "a".repeat(43) },
    async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({ jobId: job, groups: [] }));
    },
  );
  assert.equal(
    calls[0].url,
    "https://example.test/api/admin/rmp/assistance/job/" + job,
  );
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.credentials, "omit");
  assert.equal(output.jobId, job);
});

test("explicit private HTTP permits only loopback and the Tailscale 100.64/10 range", () => {
  const job = "11111111-1111-4111-8111-111111111111";
  for (const base of [
    "http://127.0.0.1:3103",
    "http://[::1]:3103",
    "http://100.64.0.1:3103",
    "http://100.127.255.255:3103",
  ]) {
    const parsed = parseAssistanceClient([
      "export",
      "--base",
      base,
      "--job",
      job,
      "--allow-private-http",
    ]);
    assert.equal(parsed.base, base);
  }
  for (const base of [
    "http://100.63.255.255:3103",
    "http://100.128.0.1:3103",
    "http://10.0.0.1:3103",
    "http://8.8.8.8:3103",
    "http://user:secret@100.64.0.1:3103",
  ])
    assert.throws(() =>
      parseAssistanceClient([
        "export",
        "--base",
        base,
        "--job",
        job,
        "--allow-private-http",
      ]),
    );
  assert.throws(() =>
    parseAssistanceClient([
      "export",
      "--base",
      "http://100.64.0.1:3103",
      "--job",
      job,
    ]),
  );
});

test("AI submissions reject chunked oversized bodies before parsing and citation URLs cannot carry credentials", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(1_000_001));
      controller.enqueue(new Uint8Array(1_000_001));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request(
    "https://example.test/api/admin/rmp/assistance/job/11111111-1111-4111-8111-111111111111",
    {
      method: "POST",
      body,
      duplex: "half",
      headers: { "Content-Type": "application/json" },
    },
  );
  assert.equal(request.headers.has("content-length"), false);
  await assert.rejects(
    readJson(request, assistanceProposalInput, 2_000_000),
    (error) => error.code === "too_large" && error.status === 413,
  );
  assert.equal(cancelled, true);
  for (const url of [
    "https://user:secret@osu.edu/course",
    "javascript:alert(1)",
    "http://osu.edu/course",
  ])
    assert.equal(safeEvidenceUrl.safeParse(url).success, false);
  assert.equal(
    safeEvidenceUrl.safeParse("https://osu.edu/course").success,
    true,
  );
});
test("independent CLI reads the requested cursor and rejects proposal tokens for direct access", async () => {
  const id = "11111111-1111-4111-8111-111111111111",
    options = [
      "bindings",
      "--base",
      "https://example.test",
      "--access",
      id,
      "--cursor",
      "YWJj",
      "--limit",
      "10",
    ];
  let called = null;
  await runAssistanceClient(
    options,
    { RMP_ASSISTANCE_TOKEN: "waho-rmp-ai_access_" + "a".repeat(43) },
    async (url, settings) => {
      called = { url, settings };
      return Response.json({ items: [], nextCursor: null });
    },
  );
  assert.equal(
    called.url,
    "https://example.test/api/admin/rmp/assistance/access/" +
      id +
      "?cursor=YWJj&limit=10",
  );
  assert.equal(called.settings.credentials, "omit");
  assert.equal(called.settings.redirect, "error");
  await assert.rejects(
    runAssistanceClient(options, {
      RMP_ASSISTANCE_TOKEN: "waho-rmp-ai_" + "a".repeat(43),
    }),
  );
  assert.throws(
    () =>
      parseAssistanceClient([
        "publish",
        "--base",
        "https://example.test",
        "--access",
        id,
      ]),
    /file/,
  );
});

test("independent CLI collects scoped sources and publishes through the dedicated endpoint", async (t) => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "rmp-assistance-client-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const id = "11111111-1111-4111-8111-111111111111",
    origin = "https://example.test";
  const env = { RMP_ASSISTANCE_TOKEN: "waho-rmp-ai_access_" + "c".repeat(43) };
  const source = {
    professorId: "1",
    campus: "COL",
    token: "1131",
    recordFingerprint: "a".repeat(64),
  };
  const mock = async (url, options) =>
    Response.json({ url, method: options.method, body: options.body ?? null });
  const args = [
    "--base",
    origin,
    "--access",
    id,
    "--file",
    join(dir, "input.json"),
  ];
  await writeFile(
    args.at(-1),
    JSON.stringify({ ...source, kind: "reviews", offset: 40, limit: 20 }),
  );
  const read = await runAssistanceClient(["source", ...args], env, mock);
  const url = new URL(read.url);
  assert.equal(url.pathname, `/api/admin/rmp/assistance/access/${id}/sources`);
  assert.equal(url.searchParams.get("offset"), "40");
  assert.equal(
    url.searchParams.get("recordFingerprint"),
    source.recordFingerprint,
  );
  assert.equal(read.method, "GET");
  const payload = {
    items: [
      {
        ...source,
        expectedVersion: 0,
        action: "bind",
        courseKey: "MATH1131",
        reason: "Published catalog reference",
        evidenceUrls: ["https://osu.edu/course"],
      },
    ],
  };
  await writeFile(args.at(-1), JSON.stringify(payload));
  const write = await runAssistanceClient(["publish", ...args], env, mock);
  assert.equal(
    write.url,
    origin + "/api/admin/rmp/assistance/access/" + id + "/publish",
  );
  assert.equal(write.method, "POST");
  assert.deepEqual(JSON.parse(write.body), payload);
  const issue = {
    professorId: "1",
    campus: "COL",
    token: "1131",
    code: "ai_teaching_target_unverified",
    reason: "No official teaching record",
  };
  await assert.rejects(
    runAssistanceClient(["publish", ...args], env, async () =>
      Response.json(
        {
          error: "batch_invalid",
          issues: [{ ...issue, privateField: "unrelated" }],
        },
        { status: 400 },
      ),
    ),
    (error) => {
      assert.deepEqual(JSON.parse(error.message), {
        error: "batch_invalid",
        issues: [issue],
      });
      return true;
    },
  );
});
