import { games } from "../src/games.ts";
import { create, advance, decide, ui } from "../src/core.ts";
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const { priority, classic } = JSON.parse(readFileSync("deploy/hosts.json"));
for (const k of priority.concat(classic))
  test(k, () => {
    let seed = 211;
    Math.random = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const g = games[k];
    for (let i = 0; i < 3; i++) {
      const s = create(g, i);
      const patience = ["spider", "solitaire", "freecell"].includes(k);
      while (!s.over && s.ply < (patience ? 120 : 1000)) {
        const ms = g.moves(s);
        assert(ms.length);
        const m = decide(g, s, ms);
        assert(ms.includes(m), k + " " + m);
        if (s.ply < 4) {
          ui(ms, [], m, true);
          assert(g.render(s).includes("button"));
        }
        advance(g, s, m);
      }
      if (patience)
        assert.equal(
          s.stock.length +
            s.piles.flat().length +
            s.up.reduce((a, b) => a + b) +
            13 * s.sets,
          k === "spider" ? 104 : 52,
        );
      else assert(s.over, k);
    }
  });
