import assert from "node:assert/strict";
import test from "node:test";
import { createTranslationProviders } from "../../src/lib/translation/providers.ts";
import { withDeadline } from "../../src/lib/translation/http.ts";

for (const id of ["bilibili-35b", "bilibili-9b"])
  test(
    `official public ${id} translates synthetic university text`,
    {
      skip: process.env.BILIBILI_TRANSLATION_TEST !== "1",
      timeout: 20000,
    },
    async () => {
      const provider = createTranslationProviders({}).find(
        (node) => node.id === id,
      );
      const result = await withDeadline(
        (signal) =>
          provider.translate(
            {
              id: "public-smoke",
              text: "Extra credit adds bonus points to your course grade.",
              target: "zh-CN",
              context: { kind: "syllabus", course: "University course" },
            },
            signal,
          ),
        15000,
      );
      assert.match(result, /额外加分/);
      assert.doesNotMatch(result, /额外学分|<think>/);
    },
  );
