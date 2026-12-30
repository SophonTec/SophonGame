import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { league, change } from "../deploy/league.mjs";

test("Practice games and anonymous opt-in", async (t) => {
  const server = createServer(league(":memory:"));
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  const send = async (game, from, token = "", body) => {
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/league/" + game,
      {
        method: body ? "POST" : "GET",
        headers: {
          Origin: "https://" + from + ".sophontex.com",
          cookie: token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    return {
      status: r.status,
      token: r.headers.get("set-cookie")?.split(";")[0],
      data: r.ok ? await r.json() : null,
    };
  };
  const game = "gomoku",
    hub = "boardgame";
  const win = { nonce: crypto.randomUUID(), result: 1, level: 1 };
  const { token, data } = await send(game, game);
  assert.ok(token);
  assert.equal(data.me, null);
  assert.equal((await send(game, hub, token, win)).status, 403);
  assert.equal((await send(game, "chess", token, win)).status, 403);
  assert.equal(
    (await send(game, game, token, { ...win, result: 20 })).status,
    400,
  );
  assert.equal((await send("sokoban", hub)).status, 404);
  for (let i = 0; i < 2; i++) {
    const r = await send(game, game, token, win);
    assert.equal(r.data.me.elo, 1216);
    assert.equal(r.data.me.w, 1);
    assert.equal(r.data.top.length, 0);
  }
  assert.equal((await send("chess", hub, token)).data.me, null);
  const join = await send(game, hub, token, { listed: true });
  assert.equal(join.data.me.rank, 1);
  const guest = await send(game, hub);
  assert.equal(guest.data.me, null);
  assert.deepEqual(Object.keys(guest.data.top[0]).sort(), [
    "alias",
    "elo",
    "n",
  ]);
  await send(game, game, guest.token, {
    ...win,
    nonce: crypto.randomUUID(),
    level: 2,
  });
  await send(game, hub, guest.token, { listed: true });
  assert.equal((await send(game, hub, token)).data.me.rank, 2);
  assert.equal(
    (await send(game, hub, token, { listed: false })).data.top.length,
    1,
  );
  assert.equal(change(game, 1200, 1, 0), -16);
  assert.equal(change(game, 1200, 1, 0.5), 0);
  assert.equal(change("mahjong", 1200, 1, 1), 24);
});
