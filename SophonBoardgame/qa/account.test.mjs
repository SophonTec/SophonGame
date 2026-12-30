import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { league } from "../deploy/league.mjs";
import { platform, fixture } from "./family.mjs";
test("Account binding, ownership, disclosure and revocation", async (t) => {
  const server = createServer(league(":memory:", platform));
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  function browser(name = "") {
    const jar = new Map();
    if (name) jar.set("sophon_admin_session", name);
    const send = async (path, data, origin = "boardgame", expected = 200) => {
      const response = await fetch(
        "http://127.0.0.1:" + server.address().port + path,
        {
          method: data ? "POST" : "GET",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://" + origin + ".sophontex.com",
            Cookie: [...jar].map((p) => p.join("=")).join("; "),
          },
          body: data ? JSON.stringify(data) : undefined,
        },
      );
      assert.equal(
        response.status,
        expected,
        path + " " + data?.op + " status " + response.status,
      );
      for (const c of response.headers.getSetCookie()) {
        assert.match(c, /Secure/);
        assert.match(c, /HttpOnly/);
        assert.doesNotMatch(c, /Domain=/);
        const [k, v] = c.split(";")[0].split("=");
        if (v) jar.set(k, v);
        else jar.delete(k);
      }
      const raw = await response.text();
      assert.doesNotMatch(
        raw,
        /sessionToken|householdId|studentId|claimToken|private@sophontex/,
      );
      return raw && JSON.parse(raw);
    };
    return {
      send,
      jar,
      act: (op, x = {}, status = 200) =>
        send("/account", { op, ...x }, "boardgame", status),
      table: () => send("/league/chess", null, "chess"),
      win: (scope, status) =>
        send(
          "/league/chess",
          { nonce: crypto.randomUUID(), result: 1, level: 1, scope },
          "chess",
          status,
        ),
    };
  }
  const a = browser("fixture"),
    b = browser("fixture2"),
    child = browser();
  await a.send("/account", { op: "view" }, "chess", 403);
  await a.send("/account/status", null, "untrusted", 403);
  assert.equal((await a.win()).me.elo, 1216);
  await a.send("/league/chess", { listed: true });
  const picks = (await a.act("view")).students;
  assert.equal(picks.length, 2);
  await a.act("student", { key: "no" }, 403);
  await a.act("student", picks[0]);
  const view = await a.act("view");
  assert.equal(view.name, "甲");
  assert.equal(view.students, undefined);
  assert.equal(view.available.length, 1);
  await a.act("import", { scope: view.scope, games: ["chess", "go"] }, 409);
  assert.equal((await a.table()).me, null);
  await a.act("import", { scope: view.scope, games: ["chess"] });
  const player = await a.table();
  assert.equal(player.me.elo, 1216);
  assert.equal(player.me.listed, 0);
  await a.win("guest", 409);
  await a.win(player.scope);
  const score = (await a.table()).me.elo;
  assert.ok(score > 1216);
  const other = (await b.act("view")).students;
  await b.act("student", other[1]);
  assert.equal((await b.table()).me, null);
  assert.equal((await b.act("view")).name, "乙");
  await b.act("disconnect");
  assert.equal((await b.act("view")).reauth, true);
  b.jar.set("sophon_admin_session", "fixture3");
  const remote = await child.act("start");
  assert.ok((await child.act("claim", remote)).waiting);
  await b.act("claim", remote, 410);
  const family = (await b.act("view")).students;
  await b.act("approve", { code: remote.code, key: family[0].key });
  await b.act("approve", { code: remote.code, key: family[0].key }, 410);
  await child.act("claim", remote);
  assert.equal((await child.table()).me.elo, score);
  await b.act("guardian");
  assert.equal((await b.table()).me, null);
  await b.win((await b.table()).scope);
  fixture.fail = true;
  await a.send("/league/chess", null, "chess", 503);
  fixture.fail = false;
  fixture.revoked = true;
  assert.equal((await child.table()).me, null);
  assert.equal((await a.table()).me, null);
  assert.equal((await b.table()).me.elo, 1216);
  b.jar.delete("sophon_admin_session");
  assert.equal((await b.table()).me, null);
});
