import test from "node:test";
import assert from "node:assert/strict";
import { create, start, play, modes } from "../src/game.ts";
import { analyse, decode, sample } from "../src/forecast.ts";
for (const mode of modes) {
  test(mode + " forecasts leave the live game intact", () => {
    let seed = 137;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const g = create(mode, "normal", random);
    if (g.setup) start(g);
    const before = structuredClone(g);
    const choices = analyse(g, 2);
    assert.deepEqual(g, before);
    assert.ok(choices.length > 0 && choices.length <= 3);
    assert.equal(new Set(choices.map((r) => r.move)).size, choices.length);
    for (const r of choices) {
      assert.ok(r.n >= r.wins + r.draws && r.n <= 2);
      play(structuredClone(g), decode(r.move));
    }
  });
}
