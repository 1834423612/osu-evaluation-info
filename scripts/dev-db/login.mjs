import { localDevOrigin } from "../../src/lib/development/hosts.ts";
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
    const port = req.socket.localPort;
    const incoming = localDevOrigin(
      req.headers,
      req.socket,
      process.env.NEXT_PUBLIC_WAHO_DEV_NAMES,
    );
    if (
      !incoming ||
      req.method !== "POST" ||
      req.headers.origin !== incoming ||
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
    if (result.status === 429) {
      // Better Auth reports the remaining sign-in window in seconds.
      // Do not forward the error body, session cookies or arbitrary headers.
      const seconds = Number(result.headers.get("x-retry-after"));
      res.setHeader(
        "retry-after",
        Number.isInteger(seconds) && seconds >= 1 && seconds <= 60
          ? String(seconds)
          : "60",
      );
      return finish(429);
    }
    if (!result.ok || !cookies.length) return finish(503);
    res.setHeader("set-cookie", cookies);
    finish(200);
  } catch {
    finish(503);
  }
}
