import assert from "node:assert/strict";
import test from "node:test";
import {
  commentLanguage,
  refineCommentLanguage,
} from "../../src/lib/translation/comment-language.ts";

test("course identifiers and numbers do not trigger translation by themselves", () => {
  for (const value of [
    "",
    "   ",
    "😍 10/10!!!",
    "CSE 2221 · A+",
    "RMP 5/5",
    "https://osu.edu/abc",
    "GPA 4.0",
    "ACCTMIS2200",
  ]) {
    assert.equal(commentLanguage(value), null, value);
  }
});

test("short and mixed reviews use the language of the prose", () => {
  for (const value of [
    "好",
    "难！",
    "ACCTMIS 2200 推荐",
    "这门课的 midterm 和 final 都不难，TA 很认真",
    "CSE 2221 lecture 很棒",
  ]) {
    assert.equal(commentLanguage(value), "zh", value);
  }
  for (const value of [
    "Great!",
    "OK",
    "No.",
    "OSU CSE2221 difficult",
    "Great professor, helpful and kind. 推荐",
  ]) {
    assert.equal(commentLanguage(value), "en", value);
  }
});

test("recognizes other scripts and common third language reviews", () => {
  for (const value of [
    "先生の説明は分かりやすい",
    "Muy buena clase",
    "Très bon professeur",
    "Спасибо",
    "추천합니다",
    "رائع",
  ]) {
    assert.equal(commentLanguage(value), "other", value);
  }
});

test("local refinement never starts downloads and ignores uncertain results", async () => {
  const source = "De inhoud was duidelijk";
  assert.equal(await refineCommentLanguage(source), null);
  let created = 0;
  try {
    globalThis.LanguageDetector = {
      availability: async () => "downloadable",
      create: async () => {
        created++;
      },
    };
    assert.equal(await refineCommentLanguage(source), null);
    assert.equal(created, 0);
    const fresh =
      await import("../../src/lib/translation/comment-language.ts?ready");
    globalThis.LanguageDetector = {
      availability: async () => "available",
      create: async () => ({
        detect: async (text) => [
          { detectedLanguage: "nl", confidence: text === source ? 0.93 : 0.1 },
        ],
      }),
    };
    assert.equal(await fresh.refineCommentLanguage(source), "other");
    assert.equal(await fresh.refineCommentLanguage("A short message"), null);
  } finally {
    delete globalThis.LanguageDetector;
  }
});
