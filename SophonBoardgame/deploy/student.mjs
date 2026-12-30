import { createServer } from "node:http";
import { chmodSync, lstatSync, unlinkSync } from "node:fs";

// This listener is private to the local Home service user. Never mount it
// on the public HTTP server or forward a browser-provided identity here.
export function listenStudent(socket, student) {
  const existing = lstatSync(socket, { throwIfNoEntry:false });
  if (existing) {
    if (!existing.isSocket()) throw Error("Expected socket");
    unlinkSync(socket);
  }
  const server = createServer(async (req, res) => {
    const finish = (status, value = {}) => {
      res.writeHead(status, { "Content-Type":"application/json", "Cache-Control":"no-store" });
      res.end(JSON.stringify(value));
    };
    if (req.method !== "POST" || req.url !== "/student") return finish(404);
    let raw = "";
    try {
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 2048) return finish(413);
      }
      const {status, value} = student(JSON.parse(raw));
      finish(status, value);
    } catch (e) {
      finish(e instanceof SyntaxError ? 400 : 503);
    }
  });
  server.requestTimeout = 5000;
  server.listen(socket, () => chmodSync(socket, 0o600));
  return server;
}
