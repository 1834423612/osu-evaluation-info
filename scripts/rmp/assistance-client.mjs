import { readFile, stat } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { isIP } from "node:net";
import { z } from "zod";
import { adminDetailSchema } from "../../src/lib/rmp/admin-input.ts";
import { assistanceProposalInput } from "../../src/lib/rmp/assistance-types.ts";
import {
  accessPageInput,
  accessPublishInput,
} from "../../src/lib/rmp/assistance-access-input.ts";
import { accessSourceInput } from "../../src/lib/rmp/assistance-sources.ts";

export function parseAssistanceClient(args) {
  const command = args[0];
  const independent = ["bindings", "source", "publish"].includes(command);
  if (!independent && !["export", "submit"].includes(command))
    throw Error("Use export, submit, bindings, source or publish");
  const result = {
    command,
    base: "",
    job: "",
    access: "",
    independent,
    file: "",
    allowLocalHttp: false,
    allowPrivateHttp: false,
  };
  const seen = new Set();
  for (let index = 1; index < args.length; index++) {
    const flag = args[index];
    if (seen.has(flag)) throw Error("Duplicate option");
    seen.add(flag);
    if (flag === "--allow-local-http") result.allowLocalHttp = true;
    else if (flag === "--allow-private-http") result.allowPrivateHttp = true;
    else if (
      [
        "--base",
        independent ? "--access" : "--job",
        "--file",
        ...(command === "bindings" ? ["--limit", "--cursor"] : []),
      ].includes(flag) &&
      args[index + 1] &&
      !args[index + 1].startsWith("--")
    )
      result[flag.slice(2)] = args[++index];
    else throw Error("Invalid option");
  }
  let base;
  try {
    base = new URL(result.base);
  } catch {
    throw Error("An explicit base origin is required");
  }
  const hostname = base.hostname.replace(/^\[|\]$/g, "");
  const octets = hostname.split(".").map(Number);
  const loopback =
    hostname === "localhost" ||
    hostname === "::1" ||
    (isIP(hostname) === 4 && octets[0] === 127);
  const tailnet =
    isIP(hostname) === 4 &&
    octets[0] === 100 &&
    octets[1] >= 64 &&
    octets[1] <= 127;
  if (
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    (base.protocol !== "https:" &&
      !(
        base.protocol === "http:" &&
        ((result.allowLocalHttp && loopback) ||
          (result.allowPrivateHttp && (loopback || tailnet)))
      ))
  )
    throw Error(
      "Use an HTTPS base origin; loopback or Tailscale HTTP needs explicit opt-in",
    );
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      independent ? result.access : result.job,
    )
  )
    throw Error("A job or access UUID is required");
  if (["submit", "publish", "source"].includes(command) && !result.file)
    throw Error("Submission requires --file");
  if (command === "bindings")
    accessPageInput.parse({ limit: result.limit, cursor: result.cursor });
  return {
    ...result,
    base: base.origin,
    job: result.job.toLowerCase(),
    access: result.access.toLowerCase(),
  };
}
async function boundedJson(response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("Empty response");
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) {
        await reader.cancel();
        throw Error("Response exceeded byte limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
const publicationFailure = z.object({
  error: z.enum(["batch_invalid", "batch_conflict"]),
  issues: z
    .array(
      adminDetailSchema.extend({
        code: z.string().regex(/^[a-z_]{1,80}$/),
        reason: z.string().max(400).optional(),
        actualVersion: z.number().int().nonnegative().optional(),
      }),
    )
    .min(1)
    .max(100),
});
class PublicationError extends Error {}
export async function runAssistanceClient(
  args,
  env = process.env,
  fetcher = fetch,
) {
  const input = parseAssistanceClient(args),
    token = env.RMP_ASSISTANCE_TOKEN;
  const pattern = input.independent
    ? /^waho-rmp-ai_access_[A-Za-z0-9_-]{43}$/
    : /^waho-rmp-ai_[A-Za-z0-9_-]{43}$/;
  if (!pattern.test(token ?? ""))
    throw Error(
      "Set RMP_ASSISTANCE_TOKEN to the credential issued for this operation",
    );
  let body;
  let path =
    "/api/admin/rmp/assistance/" +
    (input.independent ? "access/" + input.access : "job/" + input.job);
  let params = new URLSearchParams();
  if (input.command === "bindings") {
    if (input.cursor) params.set("cursor", input.cursor);
    if (input.limit) params.set("limit", input.limit);
  } else if (["submit", "source", "publish"].includes(input.command)) {
    const information = await stat(input.file);
    if (information.size > 2_000_000) throw Error("Input exceeded byte limit");
    const data = JSON.parse(await readFile(input.file, "utf8"));
    if (input.command === "source") {
      path += "/sources";
      params = new URLSearchParams(accessSourceInput.parse(data));
    } else if (input.command === "publish") {
      path += "/publish";
      body = accessPublishInput.parse(data);
    } else {
      body = assistanceProposalInput.parse(data);
      if (body.jobId !== input.job)
        throw Error("Proposal job does not match the requested job");
    }
  }
  const response = await fetcher(
    input.base + path + (params.size ? "?" + params : ""),
    {
      method: body ? "POST" : "GET",
      redirect: "error",
      credentials: "omit",
      headers: {
        Authorization: "Bearer " + token,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
  );
  if (!response.ok) {
    if (input.command === "publish" && [400, 409].includes(response.status)) {
      const failure = publicationFailure.safeParse(
        await boundedJson(response).catch(() => null),
      );
      if (failure.success)
        throw new PublicationError(JSON.stringify(failure.data));
    }
    throw Error("Assistance request failed (" + response.status + ")");
  }
  return boundedJson(response);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    console.log(
      JSON.stringify(await runAssistanceClient(process.argv.slice(2)), null, 2),
    );
  } catch (error) {
    console.error(
      error instanceof PublicationError
        ? error.message
        : "Assistance client failed. Check the explicit base origin, job, scoped token and input file.",
    );
    process.exitCode = 1;
  }
}
