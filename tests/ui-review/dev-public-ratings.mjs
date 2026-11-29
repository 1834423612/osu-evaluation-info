// Run in the repository root with Node 24. Next handles all other local traffic and HMR.
import http from "node:http";
import next from "next";
import { servePublicRatings } from "./public-ratings.mjs";

const port = Number(process.argv[2] ?? 3436);
const hostname = "127.0.0.1";
const server = http.createServer(async (req, res) => {
  try {
    if (!(await servePublicRatings(req, res))) await handle(req, res);
  } catch (error) {
    console.error(error.message);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
const app = next({
  dev: true,
  webpack: true,
  hostname,
  port,
  httpServer: server,
});
await app.prepare();
const handle = app.getRequestHandler();
server.listen(port, hostname, () =>
  console.log(
    "Local Next development with public ratings at http://localhost:" + port,
  ),
);
