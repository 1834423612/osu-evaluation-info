import assert from "node:assert/strict";
import test from "node:test";
import { createTranslationProviders } from "../../src/lib/translation/providers.ts";
import { createTranslationGateway } from "../../src/lib/translation/gateway.ts";
import { createRemoteTranslationClient } from "../../src/lib/translation/client.ts";
import { createTranslationHandler } from "../../src/lib/translation/handler.ts";
import {
  parseTranslationBatch,
  parseTranslationResponse,
} from "../../src/lib/translation/service.ts";

const source = {
  id: "one",
  text: "The professor offers extra credit during office hours.",
  target: "zh-CN",
};
const response = (text = "教授在答疑时间提供额外加分机会。") =>
  Response.json({
    id: "completion",
    object: "chat.completion",
    created: 1,
    model: "Index-Translate-35B-A3B",
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: text },
        finish_reason: "stop",
      },
    ],
    usage: { prompt_tokens: 32, completion_tokens: 18, total_tokens: 50 },
  });

test("Bilibili uses the fixed official API and two documented model IDs before kjch", async () => {
  const calls = [];
  const nodes = createTranslationProviders(
    { KJCH_AI_SERVICES_API_URL: "https://nas.example" },
    async (url, init) => {
      calls.push({ url: String(url), init, body: JSON.parse(init.body) });
      return response();
    },
  );
  assert.deepEqual(
    nodes.map(({ id }) => id),
    ["bilibili-35b", "bilibili-9b", "ollama"],
  );
  const result = await createTranslationGateway(nodes).translate(source);
  assert.equal(result.provider, "bilibili-35b");
  assert.equal(
    calls[0].url,
    "https://index-translate.bilibili.com/v1/chat/completions",
  );
  assert.equal(calls[0].body.model, "Index-Translate-35B-A3B");
  assert.equal(calls[0].body.stream, false);
  assert.equal(calls[0].body.chat_template_kwargs.enable_thinking, false);
  assert.equal(calls[0].init.redirect, "manual");
  assert.equal(calls[0].init.headers.Authorization, undefined);
  assert.match(calls[0].body.messages[0].content, /extra credit/);
  assert.match(calls[0].body.messages[0].content, /额外加分/);
  assert.match(calls[0].body.messages[0].content, /university|大学/i);
});

test("rate-limited 35B falls through to 9B and respects its independent cooldown", async () => {
  const models = [];
  const gateway = createTranslationGateway(
    createTranslationProviders({}, async (_url, init) => {
      const body = JSON.parse(init.body);
      models.push(body.model);
      return body.model === "Index-Translate-35B-A3B"
        ? new Response(null, { status: 429, headers: { "Retry-After": "120" } })
        : response();
    }),
  );
  assert.equal((await gateway.translate(source)).provider, "bilibili-9b");
  assert.equal(
    (
      await gateway.translate({
        ...source,
        text: "Another professor offers extra credit.",
      })
    ).provider,
    "bilibili-9b",
  );
  assert.deepEqual(models, [
    "Index-Translate-35B-A3B",
    "Index-Translate-9B",
    "Index-Translate-9B",
  ]);
});

test("choosing 9B changes server order and never reuses a cached 35B result", async () => {
  const models = [];
  const gateway = createTranslationGateway(
    createTranslationProviders({}, async (_url, init) => {
      models.push(JSON.parse(init.body).model);
      return response();
    }),
  );
  assert.equal((await gateway.translate(source)).provider, "bilibili-35b");
  assert.equal(
    (await gateway.translate(source, { mode: "bilibili-9b" })).provider,
    "bilibili-9b",
  );
  assert.deepEqual(models, ["Index-Translate-35B-A3B", "Index-Translate-9B"]);
});

test("invalid and truncated Bilibili output fails over to kjch instead of displaying metadata", async () => {
  const models = [];
  const gateway = createTranslationGateway(
    createTranslationProviders(
      { KJCH_AI_SERVICES_API_URL: "https://nas.example" },
      async (_url, init) => {
        const body = JSON.parse(init.body);
        models.push(body.model);
        return body.model.startsWith("Index-")
          ? Response.json({
              choices: [
                { finish_reason: "length", message: { content: "不完整" } },
              ],
            })
          : Response.json({ response: "教授提供额外加分。", done: true });
      },
    ),
  );
  assert.equal((await gateway.translate(source)).provider, "ollama");
  assert.equal(models.length, 3);
  assert.equal(
    parseTranslationResponse(
      {
        choices: [
          {
            finish_reason: "stop",
            message: { content: "<think>reasoning</think>额外加分" },
          },
        ],
      },
      "bilibili-35b",
      "extra credit",
    ),
    "额外加分",
  );
  assert.equal(
    parseTranslationResponse(
      {
        choices: [
          { finish_reason: "stop", message: { content: "<think>unclosed" } },
        ],
      },
      "bilibili-9b",
      "extra credit",
    ),
    null,
  );
});

test("bounded university context is retained and malformed client hints reject the batch", () => {
  const item = {
    ...source,
    context: { kind: "syllabus", course: "PSYCH 1100", term: "Autumn 2026" },
  };
  assert.deepEqual(parseTranslationBatch({ items: [item] }), [item]);
  for (const context of [
    { kind: "unknown" },
    { kind: "syllabus", course: "x".repeat(161) },
    { kind: "syllabus", term: { text: "bad" } },
  ])
    assert.equal(
      parseTranslationBatch({ items: [{ ...source, context }] }),
      null,
    );
});

test("remote automatic requests always try Bilibili routing before browser Google under concurrent load", async () => {
  const requests = [];
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const client = createRemoteTranslationClient(async (url, init) => {
    requests.push(String(url));
    if (url === "/api/translate") {
      const { items } = JSON.parse(init.body);
      if (items[0].text === "First") await held;
      return Response.json({
        version: 1,
        results: [
          {
            ...items[0],
            status: "translated",
            provider: "bilibili-35b",
            translation: "译文",
            cache: "miss",
            durationMs: 1,
          },
        ],
      });
    }
    throw Error("Google should not precede the server");
  }, 0);
  const first = client.request("First", "zh-CN");
  const second = await client.request("Second", "zh-CN");
  release();
  assert.equal(second.provider, "bilibili-35b");
  await first;
  assert.deepEqual(requests, ["/api/translate", "/api/translate"]);
});

test("browser client, API validation and real provider routing keep the chosen 9B first and Google last", async () => {
  const calls = [];
  const gateway = createTranslationGateway(
    createTranslationProviders(
      { KJCH_AI_SERVICES_API_URL: "https://nas.example" },
      async (url, init) => {
        calls.push(JSON.parse(init.body).model);
        return String(url).startsWith("https://nas.example")
          ? Response.json({ response: "额外加分", done: true })
          : new Response(null, { status: 503 });
      },
    ),
  );
  const handler = createTranslationHandler(gateway.translateBatch);
  const client = createRemoteTranslationClient((url, init) => {
    assert.equal(url, "/api/translate");
    return handler(new Request("https://example.test/api/translate", init));
  }, 0);
  const result = await client.request(
    "extra credit",
    "zh-CN",
    "bilibili-9b",
    {},
    { kind: "student-review" },
  );
  assert.equal(result.provider, "ollama");
  assert.deepEqual(calls, [
    "Index-Translate-9B",
    "Index-Translate-35B-A3B",
    "HY-MT1.5-1.8B-GGUF:Q4_K_M",
  ]);
});
