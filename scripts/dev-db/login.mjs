import { POLICY_VERSION } from "../../src/content/legal/policy.ts";
import { validateSandbox } from "./environment.mjs";

// Installed only in the local Node dev ingress, never in a Next route.
export async function sampleLogin(req, res) {
  res.setHeader("cache-control", "no-store");
  res.setHeader("content-type", "application/json");
  function finish(status) {
    res.statusCode = status;
    res.end(JSON.stringify({ ok: status === 200 }));
  }
  try {
    validateSandbox(process.env);
    const host = req.headers.host;
    const peer = req.socket.remoteAddress?.replace(/^::ffff:/, "");
    const port = req.socket.localPort;
    if (
      !["127.0.0.1", "::1"].includes(peer) ||
      req.method !== "POST" ||
      !["localhost", "127.0.0.1", "[::1]"].some(
        (h) => host === h + ":" + port,
      ) ||
      req.headers.origin !== "http://" + host ||
      req.headers["content-type"] !== "application/json" ||
      !process.env.WAHO_SEED_LOGIN
    )
      return finish(403);
    const id = req.headers["x-waho-sample"];
    if (!["alex", "jordan", "sam", "guest"].includes(id)) return finish(400);
    const origin = "http://127.0.0.1:" + port;
    const result = await fetch(origin + "/api/auth/sign-in/email", {
      method: "POST",
      redirect: "error",
      headers: {
        origin,
        "content-type": "application/json",
        "x-waho-policy-version": POLICY_VERSION,
      },
      body: JSON.stringify({
        email: "dev-" + id + "@example.invalid",
        password: process.env.WAHO_SEED_LOGIN,
      }),
      signal: AbortSignal.timeout(45000),
    });
    const cookies = result.headers.getSetCookie();
    await result.body?.cancel();
    if (!result.ok || !cookies.length)
      return finish(result.status === 429 ? 429 : 503);
    res.setHeader("set-cookie", cookies);
    finish(200);
  } catch {
    finish(503);
  }
}
