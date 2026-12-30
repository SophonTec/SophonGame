import assert from "node:assert/strict";
import { test } from "node:test";
import { create, advance, score } from "../src/core.ts";
import { games } from "../src/games.ts";
import { forecast, outcome } from "../src/forecast.ts";

test("outcome is always from the human seat", () => {
  for (const n of [-1, 0, 1])
    assert.equal(outcome({ over: score(n) }), (n + 1) / 2);
  assert.equal(outcome({}), undefined);
});
for (const [slug, g] of Object.entries(games)) {
  if (g.solo) continue;
  test(slug + " returns legal options without playing them", () => {
    const s = create(g);
    if (slug === "four-army") advance(g, s, "start");
    if (slug === "ludo") s.die = 6;
    if (slug === "backgammon") s.turn = 0;
    const original = structuredClone(s);
    const choices = forecast(slug, s, 2);
    assert.deepEqual(s, original);
    assert.ok(choices.length > 0 && choices.length <= 3);
    assert.equal(new Set(choices.map((c) => c.move)).size, choices.length);
    for (const c of choices) {
      assert.ok(g.moves(s).includes(c.move));
      assert.ok(c.n <= 2 && c.n >= c.wins + c.draws);
    }
  });
}
