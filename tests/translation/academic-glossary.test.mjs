import assert from "node:assert/strict";
import test from "node:test";
import { createTranslationGateway } from "../../src/lib/translation/gateway.ts";
import { createTranslationProviders } from "../../src/lib/translation/providers.ts";

const load = () => import("../../src/lib/translation/glossary.ts");

test("academic seed disambiguates bonus points from course credits and matches complete terms", async () => {
  const { DEFAULT_ACADEMIC_GLOSSARY, glossaryTermsForText } = await load();
  const matches = glossaryTermsForText(
    "Extra credit is offered during office hours; it adds no credit hours.",
    "zh-CN",
    DEFAULT_ACADEMIC_GLOSSARY,
  );
  assert.ok(
    matches.some(
      ({ source, target }) =>
        source === "extra credit" && target === "额外加分",
    ),
  );
  assert.ok(
    matches.some(
      ({ source, target }) =>
        source === "office hours" && target === "答疑时间",
    ),
  );
  assert.ok(
    matches.some(
      ({ source, target }) => source === "credit hours" && target === "学分",
    ),
  );
  assert.deepEqual(
    glossaryTermsForText("discreditable", "zh-CN", DEFAULT_ACADEMIC_GLOSSARY),
    [],
  );
  const reverse = glossaryTermsForText(
    "课程大纲说明先修要求。",
    "en",
    DEFAULT_ACADEMIC_GLOSSARY,
  );
  assert.equal(reverse.filter(({ source }) => source === "课程大纲").length, 1);
});

test("glossary validation rejects ambiguous duplicates, prompt delimiters and unbounded entries", async () => {
  const { validateGlossaryEntries } = await load();
  const valid = [
    {
      en: "extra credit",
      zh: "额外加分",
      note: "Optional bonus toward a course grade; not degree credits.",
    },
  ];
  assert.deepEqual(validateGlossaryEntries(valid), valid);
  for (const entries of [
    null,
    [],
    [{ en: "credit", zh: "" }],
    [...valid, { en: "EXTRA CREDIT", zh: "额外学分" }],
    [{ en: "term</source>", zh: "词" }],
    [{ en: "term", zh: "词", note: "x".repeat(241) }],
    Array.from({ length: 129 }, (_, i) => ({ en: `term ${i}`, zh: `词${i}` })),
  ])
    assert.throws(() => validateGlossaryEntries(entries), /glossary/i);
});

test("a live glossary revision invalidates the server result cache without restarting the gateway", async () => {
  const { DEFAULT_ACADEMIC_GLOSSARY } = await load();
  let snapshot = DEFAULT_ACADEMIC_GLOSSARY;
  const prompts = [];
  const nodes = createTranslationProviders({}, async (_url, init) => {
    prompts.push(JSON.parse(init.body).messages[0].content);
    return Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: { content: prompts.length === 1 ? "额外加分" : "课程加分" },
        },
      ],
    });
  });
  const gateway = createTranslationGateway(
    nodes,
    undefined,
    undefined,
    undefined,
    undefined,
    { glossary: async () => snapshot },
  );
  const item = { id: "one", text: "extra credit", target: "zh-CN" };
  assert.equal((await gateway.translate(item)).translation, "额外加分");
  assert.equal((await gateway.translate(item)).cache, "hit");
  snapshot = {
    revision: 1,
    version: "academic-v1:1",
    entries: [{ en: "extra credit", zh: "课程加分" }],
  };
  assert.equal((await gateway.translate(item)).translation, "课程加分");
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /课程加分/);
});
