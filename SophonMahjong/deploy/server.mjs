// Read a single immutable build at startup. No file paths come from requests.
import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { extname } from "node:path";
import { gzipSync } from "node:zlib";
const files = new Map();
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};
for (const path of [
  "index.html",
  "mark.svg",
  "landscape.svg",
  "felt.svg",
  "tiles.woff2",
  "licenses.txt",
  "font-license.txt",
  ...readdirSync("dist/assets").map((n) => "assets/" + n),
]) {
  const data = readFileSync("dist/" + path),
    type = mime[extname(path)];
  if (!type || !data.length) throw new Error("Invalid asset " + path);
  files.set(path === "index.html" ? "/" : "/" + path, {
    type,
    data,
    gzip: gzipSync(data),
  });
}
for (const [, url] of files
  .get("/")
  .data.toString()
  .matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
  if (!files.has(url)) throw new Error("Missing build asset " + url);
}
const server = createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  const student = req.url.split("?")[0] === "/student";
  if (!student) res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; connect-src 'self' https://boardgame.sophontex.com; worker-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors " +
      (student ? "https://www.sophontex.com https://sophontex.com" : "'none'") +
      "; form-action 'none'",
  );
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    res.end();
    return;
  }
  const path = req.url.split("?")[0];
  if (path === "/health/ready") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end('{"status":"ready"}');
    return;
  }
  if (path === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
    return;
  }
  const file = files.get(student ? "/" : path);
  if (!file) {
    res.writeHead(404);
    res.end();
    return;
  }
  if (path.startsWith("/assets/"))
    res.setHeader("Cache-Control", "public,max-age=31536000,immutable");
  const compress =
    /\bgzip\b/.test(req.headers["accept-encoding"] || "") &&
    file.gzip.length < file.data.length;
  const body = compress ? file.gzip : file.data;
  if (compress) res.setHeader("Content-Encoding", "gzip");
  res.writeHead(200, {
    "Content-Type": file.type,
    "Content-Length": body.length,
    Vary: "Accept-Encoding",
  });
  res.end(body);
});
server.maxConnections = 200;
server.headersTimeout = 12000;
server.requestTimeout = 15000;
server.listen(Number(process.env.PORT || 18640), "127.0.0.1");
