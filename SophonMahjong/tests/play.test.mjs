import test from "node:test";
import assert from "node:assert/strict";
import {
  types,
  win,
  shanten,
  advise,
  sorted,
  counts,
  advances,
} from "../src/hand.ts";
import {
  deal,
  play,
  plays,
  resolve,
  claims,
  botPlay,
  botClaim,
  view,
} from "../src/game.ts";
function rng(seed) {
  return () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
const ready = [0, 1, 2, 3, 4, 5, 9, 9, 9, 21, 22, 23, 30];
test("hand patterns, edge sequences, open melds and useful draws", () => {
  assert.equal(win([...ready, 30]), "normal");
  assert.equal(shanten(ready), 0);
  assert.equal(win([...ready, 29]), null);
  assert.equal(win([7, 8, 9, ...ready.slice(3), 30]), null);
  assert.equal(win([...ready.slice(3), 30], 1), "normal");
  assert.equal(win([1, 1, 1, 1, 2, 2, 5, 5, 9, 9, 10, 10, 13, 13]), "pairs");
  assert.equal(
    win([0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33, 32]),
    "orphans",
  );
  assert.deepEqual(advances(ready, 0, counts(ready)), {
    distance: 0,
    improvements: [30],
    amount: 3,
  });
});
function windowFor(t) {
  const g = deal();
  g.turn = 0;
  g.phase = "claim";
  g.last = { seat: 0, kind: "discard", tile: t };
  g.seats[0].river = [t];
  return g;
}
test("only next seat may chow, pung wins over chow, next player discards without drawing", () => {
  const g = windowFor(3);
  g.seats[1].hand = [1, 2, 4, 5];
  g.seats[2].hand = [3, 3, 1, 2];
  assert.equal(claims(g, 1).length, 3);
  assert.deepEqual(
    claims(g, 2).map((a) => a.kind),
    ["pung"],
  );
  resolve(g, [, claims(g, 1)[0], claims(g, 2)[0]]);
  assert.equal(g.turn, 2);
  assert.equal(g.drawn, false);
  assert.deepEqual(g.seats[2].melds[0].tiles, [3, 3, 3]);
  assert.deepEqual(g.seats[0].river, []);
});
test("nearest winner takes priority, including over a kong", () => {
  const g = windowFor(30);
  for (let i of [2, 3]) g.seats[i].hand = [...ready];
  g.seats[1].hand = [30, 30, 30];
  resolve(g, [, claims(g, 1)[0], claims(g, 2)[0], claims(g, 3)[0]]);
  assert.equal(g.result.winner, 2);
  assert.equal(g.result.from, 0);
});
test("concealed, exposed and added kongs draw replacements. Added kong can be robbed", () => {
  const g = deal();
  g.seats[0].hand = [1, 1, 1, 1, ...ready.slice(3)];
  play(
    g,
    plays(g).find((a) => a.kind === "concealed"),
  );
  assert.equal(g.wall.length, 82);
  assert.equal(g.seats[0].hand.length, 11);
  const c = windowFor(8);
  c.seats[2].hand = [8, 8, 8, ...ready.slice(3)];
  resolve(c, [, , claims(c, 2).find((a) => a.kind === "kong")]);
  assert.equal(c.turn, 2);
  assert.equal(c.wall.length, 82);
  for (const rob of [false, true]) {
    const k = deal();
    k.seats[0].melds = [{ kind: "pung", tiles: [2, 2, 2], from: 1 }];
    k.seats[0].hand = [0, 2, 4, 5, 7, 10, 11, 12, 16, 22, 30];
    k.seats[1].hand = [0, 1, 3, 4, 5, 9, 9, 9, 21, 22, 23, 30, 30];
    play(
      k,
      plays(k).find((a) => a.kind === "added"),
    );
    assert.deepEqual(
      claims(k, 1).map((a) => a.kind),
      ["win"],
    );
    resolve(k, rob ? [, claims(k, 1)[0]] : []);
    assert.equal(k.seats[0].melds[0].tiles.length, rob ? 3 : 4);
    assert.equal(k.phase, rob ? "end" : "play");
  }
});
test("empty wall permits a final discard win but no meld or replacement", () => {
  const g = windowFor(30);
  g.wall = [];
  g.seats[1].hand = [...ready];
  assert.equal(claims(g, 1)[0].kind, "win");
  resolve(g, []);
  assert.equal(g.phase, "end");
  assert.equal(g.result, null);
});
test("AI and advisor cannot see hidden hands or wall order", () => {
  const g = deal("hard", rng(4));
  const v = view(g, 0);
  const a = advise(v);
  g.wall.reverse();
  g.seats[1].hand.fill(24);
  assert.deepEqual(view(g, 0), v);
  assert.deepEqual(advise(view(g, 0)), a);
});
test("full games conserve 136 physical tiles and produce valid winning hands", () => {
  let wins = 0;
  for (let n = 0; n < Number(process.env.GAMES || 36); n++) {
    const r = rng(n + 17),
      g = deal(["easy", "normal", "hard"][n % 3], r);
    for (let step = 0; ; step++) {
      assert.ok(step <= 220);
      const bag = [
        ...g.wall,
        ...g.seats.flatMap((s) => [
          ...s.hand,
          ...s.river,
          ...s.melds.flatMap((m) => m.tiles),
        ]),
      ];
      assert.deepEqual(
        counts(bag),
        types.map(() => 4),
      );
      if (g.phase === "end") {
        if (g.result) {
          wins++;
          const s = g.seats[g.result.winner];
          assert.ok(win(s.hand, s.melds.length));
        }
        break;
      }
      for (let i = 0; i < 4; i++) {
        const s = g.seats[i];
        assert.equal(
          s.hand.length + 3 * s.melds.length,
          13 +
            Number(
              g.turn === i && (g.phase === "play" || g.last.kind === "added"),
            ),
        );
      }
      if (g.phase === "play") play(g, botPlay(g, r));
      else
        resolve(
          g,
          g.seats.map((_, i) => botClaim(g, i, r)),
        );
    }
  }
  assert.ok(wins > 0);
});
test("independent exhaustive decomposition agrees on random standard waits", () => {
  function matches(h, head = false) {
    if (!h.length) return head;
    const [x, ...rest] = h;
    const rem = (a, b) => {
      let list = [...rest];
      for (const t of [a, b]) {
        let at = list.indexOf(t);
        if (at < 0) return false;
        list.splice(at, 1);
      }
      return matches(list, head);
    };
    return (
      (!head && rest[0] === x && matches(rest.slice(1), true)) ||
      rem(x, x) ||
      (x < 27 && x % 9 < 7 && rem(x + 1, x + 2))
    );
  }
  const random = rng(83);
  for (let i = 0; i < 5000; i++) {
    const h = sorted(
      Array.from({ length: 14 }, () => Math.floor(random() * 10)),
    );
    const c = counts(h);
    if (c.some((n) => n > 4) || c.every((n) => n % 2 === 0)) continue;
    assert.equal(!!win(h), matches(h));
  }
});
