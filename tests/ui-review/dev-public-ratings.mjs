// Pass --built after the port to review an existing Next build.
import http from "node:http";
import next from "next";
import { servePublicRatings } from "./public-ratings.mjs";

const port = Number(process.argv[2] ?? 3436);
const hostname = "127.0.0.1";
const publicCatalog = process.argv.includes("--public-catalog");
const server = http.createServer(async (req, res) => {
  try {
    if (!(await servePublicRatings(req, res, fetch, { publicCatalog })))
      await handle(req, res);
  } catch (error) {
    console.error(error.message);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
const app = next({
  dev: !process.argv.includes("--built"),
  webpack: true,
  hostname,
  port,
  httpServer: server,
});
await app.prepare();
const handle = app.getRequestHandler();
server.listen(port, hostname, () =>
  console.log("Local preview with public ratings at http://localhost:" + port),
);
