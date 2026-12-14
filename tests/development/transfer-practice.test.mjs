import assert from "node:assert/strict";
import test from "node:test";
import { transferPractice } from "../../src/components/debug/transfer-practice.ts";

test("device pairing guide only exposes the local receiver route in DEV", (t) => {
  const env = {
    ...process.env,
    NODE_ENV: "development",
    NEXT_PUBLIC_WAHO_SANDBOX: "1",
    NEXT_PUBLIC_WAHO_PREVIEW_PORT: "3912",
    NEXT_PUBLIC_WAHO_DEV_NAMES: "",
  };
  const originalEnv = process.env;
  process.env = env;
  t.after(() => {
    process.env = originalEnv;
  });
  assert.equal(transferPractice("en"), null);
  const visit = (url) => {
    globalThis.window = { location: new URL(url) };
  };
  t.after(() => {
    delete globalThis.window;
  });
  visit("http://localhost:3912");
  assert.equal(transferPractice("en"), null);
  visit("https://example.invalid");
  assert.equal(transferPractice("zh"), null);
  visit("http://127.0.0.1:3911/transfer/old?source=private#secret");
  for (const [key, value] of [
    ["NODE_ENV", "production"],
    ["NEXT_PUBLIC_WAHO_SANDBOX", "0"],
  ]) {
    const original = env[key];
    env[key] = value;
    assert.equal(transferPractice("en"), null);
    env[key] = original;
  }
  for (const locale of ["en", "zh"]) {
    const guide = transferPractice(locale);
    assert.equal(guide.receiver, "http://127.0.0.1:3911/transfer");
    assert.equal(guide.steps.length, 4);
    assert.match(guide.steps[0], /Alex/);
    assert.match(guide.steps[1], /Jordan/);
    assert.match(
      guide.steps[2],
      locale === "en" ? /Approve this device/ : /允许此设备接收/,
    );
    assert.match(
      guide.steps[3],
      locale === "en" ? /Save selected/ : /转存所选/,
    );
    assert.match(guide.expiry, /10/);
  }
});
