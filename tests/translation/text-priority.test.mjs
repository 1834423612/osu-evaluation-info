import assert from "node:assert/strict";
import test from "node:test";
import { requestTextTranslation } from "../../src/lib/translation/text-client.ts";
import { DEFAULT_ACADEMIC_GLOSSARY } from "../../src/lib/translation/glossary.ts";

test("automatic text translation uses the ready device model before sending text to Bilibili routing", async () => {
  const previousWindow = globalThis.window,
    previousFetch = globalThis.fetch;
  let ready = true;
  const postedText = [];
  globalThis.window = {
    isSecureContext: true,
    Translator: {
      availability: async () => (ready ? "available" : "unavailable"),
      create: async () => ({ translate: async () => "本机译文", destroy() {} }),
    },
  };
  globalThis.fetch = async (url, init) => {
    if (url === "/api/translate/glossary")
      return Response.json(DEFAULT_ACADEMIC_GLOSSARY);
    assert.equal(url, "/api/translate");
    const { items } = JSON.parse(init.body);
    postedText.push(items[0].text);
    return Response.json({
      version: 1,
      results: [
        {
          id: items[0].id,
          target: items[0].target,
          status: "translated",
          translation: "云端译文",
          provider: "bilibili-35b",
          cache: "miss",
          durationMs: 1,
        },
      ],
    });
  };
  try {
    assert.equal(
      (await requestTextTranslation("Ready device", "auto", true)).provider,
      "chrome",
    );
    assert.deepEqual(postedText, []);
    ready = false;
    assert.equal(
      (await requestTextTranslation("Unavailable device", "auto", true))
        .provider,
      "bilibili-35b",
    );
    assert.deepEqual(postedText, ["Unavailable device"]);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  }
});
