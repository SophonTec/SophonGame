import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "./route";

const request = (origin: string, headers = {}) => new Request("https://www.sophontex.com/api/platform/student/boardgame", {
  method: "POST",
  headers: { origin, "Content-Type": "application/json", ...headers },
  body: JSON.stringify({ game: "boardgame", householdId: "fake", studentId: "fake" }),
});

test("a body cannot select the player or replace device authorization", async () => {
  const response = await POST(request("https://www.sophontex.com"));
  assert.equal(response.status, 401);
  assert.match(response.headers.get("cache-control")!, /no-store/);
});

test("the standalone game cannot call Home as the student", async () => {
  const response = await POST(request("https://go.sophontex.com"));
  assert.equal(response.status, 403);
});
