import { createServer, request } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

// A private loopback transport isolates the cost of the database-backed
// reader plus Node serialization/HTTP. It does not include Next or a CDN.
// Clients can dispatch only one-use, pre-registered scenarios.
async function transport() {
  const jobs = new Map();
  const server = createServer(async (req, res) => {
    const job = jobs.get(req.url);
    if (!job) {
      res.writeHead(404);
      res.end();
      return;
    }
    jobs.delete(req.url);
    try {
      const { payload, row } = await job.read();
      job.row = row;
      res.writeHead(row.ok ? 200 : 503, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(payload);
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  return {
    async send(read) {
      const path = "/" + randomUUID();
      const job = { read };
      jobs.set(path, job);
      const start = performance.now();
      try {
        const result = await new Promise((resolve, reject) => {
          const client = request(
            { host: "127.0.0.1", path, port },
            (response) => {
              let size = 0;
              response.on("data", (chunk) => {
                size += chunk.length;
              });
              response.on("error", reject);
              response.on("end", () =>
                resolve({ size, status: response.statusCode }),
              );
            },
          );
          client.on("error", reject);
          client.end();
        });
        const { row } = job;
        assert(row, "Loopback handler failed");
        row.http = performance.now() - start;
        if (row.ok && (result.size !== row.bytes || result.status !== 200))
          Object.assign(row, { ok: false, error: "transport" });
        return row;
      } finally {
        jobs.delete(path);
      }
    },
    async close() {
      server.close();
      await once(server, "close");
    },
  };
}

export async function loadSuite({
  cases,
  builds,
  db,
  record,
  observe,
  delay,
  warm,
}) {
  const api = await transport();
  const card = (n) => cases.find((c) => c.name === "COL-card" + n);
  const detail = cases.find((c) => c.name === "COL-detail");
  const reorder = {
    ...card(200),
    name: "reversed",
    query: { ...card(200).query, codes: card(200).query.codes.toReversed() },
  };
  try {
    for (const driver of builds) {
      const shared = db.domain();
      const read = (s, mode, warmup = false, domain = shared) =>
        observe(driver, db, domain, s, { mode, round: 1, warmup });
      // Concurrent misses in one cache domain, followed by a proven hit.
      const batch = await Promise.all(
        Array.from({ length: 6 }, () => read(card(50), "first-wave")),
      );
      for (const { row } of batch) record(row);
      record((await read(card(50), "hot")).row);
      record((await read(card(200), "cold")).row);
      record((await read(reorder, "reverse")).row);
      const rotate = db.domain();
      for (let i = 0; i < 34; i++) {
        const query = { ...detail.query, from: String(1002 + (i % 33) * 10) };
        record(
          (
            await read(
              { name: "rotate-" + (i % 33), query },
              "cold",
              false,
              rotate,
            )
          ).row,
        );
      }
    }
    for (const users of [1, 6, 24, 48, 200]) {
      // 200 simulated students in bounded groups, not 200 DB connections.
      const concurrency = Math.min(users, 48);
      const queries = [detail, card(1), card(10), card(50), detail, card(200)];
      const domains = new Map(builds.map((d) => [d, db.domain()]));
      for (
        let wave = -warm;
        wave < (users === 200 ? 1 : Math.ceil(100 / users));
        wave++
      ) {
        for (const driver of wave % 2 ? builds.toReversed() : builds) {
          delay.reset();
          const size = wave < 0 ? Math.min(users, queries.length) : users;
          for (let i = 0; i < size; i += concurrency) {
            const count = Math.min(size - i, concurrency);
            const reads = Array.from({ length: count }, (_, j) => {
              const s =
                queries[
                  (wave < 0
                    ? (wave + warm) * size + i + j
                    : wave * users + i + j) % queries.length
                ];
              return api.send(() =>
                observe(driver, db, domains.get(driver), s, {
                  mode: "http" + users,
                  round: 1,
                  warmup: wave < 0,
                  wave,
                  concurrency,
                }),
              );
            });
            const results = await Promise.all(reads);
            results.forEach(record);
          }
        }
      }
      console.log("loopback users", users);
    }
  } finally {
    await api.close();
  }
}
