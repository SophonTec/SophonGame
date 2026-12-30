import test from "node:test";
import assert from "node:assert/strict";
import { counts, types } from "../src/hand.ts";
import {
  deal,
  play,
  plays,
  resolve,
  claims,
  botPlay,
  botClaim,
  allowed,
} from "../src/game.ts";
import { score, waits } from "../src/scoring.ts";
import {
  exchange,
  exchangePick,
  missingPick,
  setMissing,
} from "../src/sichuan.ts";
function rng(seed) {
  return () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
const hand = [0, 1, 2, 3, 4, 5, 9, 10, 11, 18, 19, 20, 31];
function ron(rule, tiles, t) {
  const g = deal("normal", rng(7), rule);
  g.phase = "claim";
  g.turn = 1;
  g.last = { kind: "discard", tile: t, seat: 1 };
  g.seats[1].river = [t];
  g.seats[0].hand = tiles;
  return g;
}
test("riichi eligibility, 1000 point stick, automatic draw discard and furiten", () => {
  const g = deal("normal", rng(33), "riichi");
  g.seats[0].hand = [...hand, 24];
  const a = plays(g).find((a) => a.kind === "reach" && a.tiles[0] === 24);
  play(g, a);
  assert.equal(g.sticks, 1);
  assert.equal(g.seats[0].points, 24000);
  assert.deepEqual(waits(g.seats[0], 0), [31]);
  const f = ron("riichi", hand, 31);
  assert.ok(score(f, 0));
  f.seats[0].thrown = [31];
  assert.equal(score(f, 0), null);
  f.seats[0].thrown = [];
  resolve(f, []);
  assert.equal(f.seats[0].furiten, true);
});
test("open no-yaku rejected. MCR does not count flowers toward the 8 fan gate", () => {
  for (const rule of ["mcr", "riichi"]) {
    const g = ron(rule, [12, 13, 14, 2, 3, 4, 23, 24, 25, 27], 27);
    g.seats[0].melds = [{ tiles: [0, 1, 2], kind: "chow", from: 3 }];
    g.seats[0].flowers = types.slice(0, 8);
    assert.equal(score(g, 0), null);
  }
  const m = ron("mcr", hand, 31);
  assert.ok(score(m, 0)?.fan >= 8);
  assert.ok(
    score(ron("mcr", [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33], 0), 0)
      .fan >= 88,
  );
});
test("multiple winners share a discard and leave the Sichuan table", () => {
  const g = ron("sichuan", [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 12);
  g.seats[2].hand = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  g.seats[0].missing = 1;
  assert.equal(score(g, 0), null);
  assert.deepEqual(allowed(g.seats[0]), [9, 10, 11, 12]);
  g.seats[0].missing = 2;
  resolve(g, [claims(g, 0)[0], , claims(g, 2)[0]]);
  assert.equal(g.wins.length, 2);
  assert.equal(g.turn, 3);
  assert.equal(g.seats[1].points, -2);
});
for (const rule of ["riichi", "sichuan", "mcr"])
  test(rule + " complete simulated hands conserve all tiles and points", () => {
    let wins = 0;
    for (let n = 0; n < Number(process.env.GAMES || 12); n++) {
      const r = rng(1221 + n),
        g = deal("normal", r, rule);
      if (rule === "sichuan") {
        assert.throws(() => exchange(g, [0, 1, 10]));
        exchange(g, exchangePick(g.seats[0].hand));
        setMissing(g, missingPick(g.seats[0].hand));
      }
      for (let k = 0; g.phase !== "end"; k++) {
        assert.ok(k < 230);
        if (g.phase === "play") play(g, botPlay(g, r));
        else
          resolve(
            g,
            g.seats.map((_, i) => botClaim(g, i, r)),
          );
        assert.equal(
          g.seats.reduce((sum, s) => sum + s.points, 0) + g.sticks * 1000,
          rule === "riichi" ? 100000 : 0,
        );
      }
      const bag = [
        ...g.wall,
        ...g.dead,
        ...g.seats.flatMap((s) => [
          ...s.hand,
          ...s.river,
          ...s.flowers,
          ...s.melds.flatMap((m) => m.tiles),
        ]),
      ];
      assert.deepEqual(
        counts(bag.filter((t) => t < 34)),
        types.map((t) => (rule === "sichuan" && t >= 27 ? 0 : 4)),
      );
      if (rule === "mcr")
        assert.equal(new Set(bag.filter((t) => t >= 34)).size, 8);
      wins += g.wins.length;
    }
    console.log(rule, wins, "wins");
    assert.ok(wins > 0);
  });
test("ron on a riichi declaration cancels its deposit", () => {
  const g = ron("riichi", hand, 31);
  g.last.kind = "reach";
  g.seats[1].points -= 1000;
  g.seats[1].reach = 1;
  g.sticks = 1;
  resolve(g, [claims(g, 0)[0]]);
  assert.equal(g.seats[1].reach, 0);
  assert.equal(g.seats[1].points, 25000 - g.result.value.points);
  assert.equal(g.seats[0].points, 25000 + g.result.value.points);
});
