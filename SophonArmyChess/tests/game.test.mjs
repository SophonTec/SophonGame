import test from "node:test";
import assert from "node:assert/strict";
import {
  create,
  start,
  play,
  duel,
  destinations,
  moves,
  positions,
  view,
  cells,
  totals,
  rank,
  placement,
  swap,
  validSave,
  arrange,
  modes,
  levels,
  tracks,
  roads,
  camp,
  UNKNOWN,
  DOWN,
} from "../src/game.ts";
import { observe, suggest } from "../src/strategy.ts";
function rng(s) {
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}
const random = rng(418);
function fixture(pieces, mode = "hidden") {
  const g = create(mode);
  g.setup = false;
  g.board.fill(0);
  g.down.fill(false);
  for (const [i, v] of Object.entries(pieces)) g.board[i] = v;
  return g;
}
test("board geometry, five safe camps per side and only three rail crossings", () => {
  assert.equal(cells.filter(camp).length, 10);
  assert.deepEqual(
    roads[11].slice().sort((a, b) => a - b),
    [5, 6, 7, 10, 12, 15, 16, 17],
  );
  assert.deepEqual(tracks[27], [26, 28, 32]);
  assert.ok(!roads[26].includes(31));
  const b = fixture({ 25: 8, 27: -5, 20: 1 }).board;
  const reach = destinations(b, 25, "hidden");
  assert.ok(reach.includes(26) && reach.includes(27) && !reach.includes(28));
  assert.ok(reach.includes(50) && !reach.includes(55));
  assert.ok(!reach.includes(15) && !reach.includes(51) && !reach.includes(54));
  b[25] = 1;
  assert.ok(destinations(b, 25, "hidden").includes(54));
  b[30] = -3;
  assert.ok(!destinations(b, 25, "hidden").includes(54));
});
test("headquarters, protected camps and immobile ranks", () => {
  const g = fixture({ 56: 7, 11: -5, 5: 9, 6: 12, 7: 11 });
  for (const i of [56, 6, 7])
    assert.deepEqual(destinations(g.board, i, "hidden"), []);
  assert.ok(destinations(g.board, 56, "flip").length > 0);
  assert.ok(!destinations(g.board, 5, "open").includes(11));
  assert.ok(destinations(g.board, 11, "open").includes(5));
  g.board[11] = 0;
  assert.ok(destinations(g.board, 5, "open").includes(11));
});
test("deployment inventories and swap restrictions", () => {
  for (let n = 0; n < 500; n++) {
    const a = arrange(random, n % 2 === 0);
    for (let r = 1; r <= 12; r++)
      assert.equal(a.filter((x) => x === r).length, totals[r]);
    a.forEach((r, i) => assert.ok(r ? placement(r, i) : camp(i)));
  }
  const g = create();
  const flag = g.board.indexOf(12);
  assert.ok(
    !swap(g, flag, 30) &&
      !swap(g, g.board.indexOf(10), 31) &&
      !swap(g, g.board.indexOf(11), 40),
  );
  assert.ok(swap(g, 56, 58));
  assert.ok(!swap(g, 0, 30) && !swap(g, 30, 36));
  start(g);
  assert.ok(!swap(g, 56, 58));
});
test("rank comparisons, explosives, mines, engineer and flag", () => {
  for (const sign of [-1, 1])
    for (let a = 1; a <= 10; a++)
      for (let d = 1; d <= 12; d++) {
        const winner = duel(sign * a, -sign * d);
        if (a === 10 || d === 10 || a === d) assert.equal(winner, 0);
        else if (d === 11) assert.equal(winner, a === 1 ? sign : -sign * 11);
        else if (d === 12 || a > d) assert.equal(winner, sign * a);
        else assert.equal(winner, -sign * d);
      }
});
test("even a bomb that takes the flag wins, stalemate loses", () => {
  const g = fixture({ 1: -12, 2: 10, 7: -9, 15: 6 });
  play(g, { from: 2, to: 1 });
  assert.equal(g.finish, "flag");
  assert.equal(g.winner, 1);
  assert.equal(g.board[1], 0);
  const h = fixture({ 1: -12, 3: -6, 35: 2, 30: -1 });
  play(h, { from: 35, to: 30 });
  assert.equal(h.finish, "blocked");
});
test("marshal tie exposes both flags only", () => {
  const g = fixture({ 1: -12, 3: -2, 25: -9, 30: 9, 56: 12, 10: -1, 35: 3 });
  assert.equal(view(g, 1)[1], -UNKNOWN);
  play(g, { from: 30, to: 25 });
  assert.equal(view(g, 1)[1], -12);
  assert.equal(view(g, -1)[56], 12);
  assert.equal(view(g, 1)[3], -UNKNOWN);
  assert.equal(view(g, 1)[10], -UNKNOWN);
  assert.deepEqual(g.log.at(-1).reveal, [1, -1]);
});
test("hidden and flip AI produce identical decisions when secret identities change", () => {
  for (const mode of ["hidden", "flip"]) {
    const g = create(mode);
    if (g.setup) start(g);
    const h = structuredClone(g);
    if (mode === "flip") h.board.reverse();
    else h.board.splice(0, 30, ...arrange(random).map((r) => (r ? -r : 0)));
    assert.deepEqual(observe(g, 1), observe(h, 1));
    assert.deepEqual(suggest(g, "hard", rng(16)), suggest(h, "hard", rng(16)));
  }
  const g = fixture({ 25: -7, 30: 4, 35: 5, 1: -12, 3: -2, 56: 12, 10: -1 });
  const h = structuredClone(g);
  h.board[25] = -8;
  for (const b of [g, h]) play(b, { from: 30, to: 25 });
  assert.deepEqual(observe(g, 1), observe(h, 1));
});
test("flip reveals exactly one and consumes a turn, cannot move into covered spaces", () => {
  const g = create("flip");
  assert.equal(positions(g).filter((x) => x === DOWN).length, 50);
  assert.equal(moves(positions(g), 1, g.mode).length, 50);
  play(g, { from: 0, to: 0 });
  assert.ok(!g.down[0] && g.turn === -1);
  assert.throws(() => play(g, { from: 0, to: 0 }));
  const b = fixture({ 25: -3, 30: 1 }, "flip");
  b.down[25] = true;
  assert.throws(() => play(b, { from: 30, to: 25 }));
});
test("threefold repetition and quiet move draw", () => {
  const g = fixture({ 25: -4, 30: 4 });
  for (let n = 0; n < 3 && !g.finish; n++)
    for (const [from, to] of [
      [30, 35],
      [25, 20],
      [35, 30],
      [20, 25],
    ]) {
      if (!g.finish) play(g, { from, to });
    }
  assert.equal(g.finish, "repeat");
  const h = fixture({ 25: -4, 30: 4 });
  h.quiet = 79;
  play(h, { from: 30, to: 35 });
  assert.equal(h.finish, "quiet");
});
for (const mode of modes)
  test(
    mode +
      " complete games preserve inventories, legal moves and the save format",
    () => {
      const n = Number(process.env.GAMES || 12);
      const ends = {};
      for (let i = 0; i < n; i++) {
        const r = rng(47 + i);
        const g = create(mode, levels[i % 3], r);
        if (g.setup) start(g);
        assert.ok(validSave(g));
        const inventory = Array(25).fill(0);
        g.board.forEach((v) => inventory[v + 12]++);
        while (!g.finish) {
          assert.ok(g.log.length < 4200);
          const m = suggest(g, g.level, r);
          play(g, m);
          const last = g.log.at(-1);
          for (const v of [last.piece, last.target])
            if (v && last.result !== v) inventory[v + 12]--;
          const count = Array(25).fill(0);
          g.board.forEach((v) => count[v + 12]++);
          count[12] = inventory[12];
          assert.deepEqual(count, inventory);
          assert.ok(cells.every((j) => !g.down[j] || g.board[j]));
        }
        assert.ok(validSave(JSON.parse(JSON.stringify(g))));
        ends[g.finish] = (ends[g.finish] ?? 0) + 1;
      }
      console.log(mode, ends);
    },
  );
