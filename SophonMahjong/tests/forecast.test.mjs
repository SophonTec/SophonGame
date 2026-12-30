import test from "node:test";
import assert from "node:assert/strict";
import { deal } from "../src/game.ts";
import { analyse, decode, sample } from "../src/forecast.ts";
for (const mode of ["classic", "sichuan", "riichi", "mcr"]) {
  test(mode + " forecasts leave the live game intact", () => {
    let seed = 137;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const g = deal("normal", random, mode);
    assert.deepEqual(sample(g).seats[0], g.seats[0]);
    const before = structuredClone(g);
    const choices = analyse(g, 2);
    assert.deepEqual(g, before);
    assert.ok(choices.length > 0 && choices.length <= 3);
    assert.equal(new Set(choices.map((r) => r.move)).size, choices.length);
    for (const r of choices) {
      assert.ok(r.n >= r.wins + r.draws && r.n <= 2);
      assert.ok(decode(r.move).kind);
    }
  });
}
