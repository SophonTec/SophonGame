import test from "node:test";
import assert from "node:assert/strict";
import { games } from "../src/games.ts";
import { create, advance, decide, range, zeros } from "../src/core.ts";
import { readFileSync } from "node:fs";
const { priority, classic } = JSON.parse(readFileSync("deploy/hosts.json"));
test("one table per published host", () =>
  assert.deepEqual(
    Object.keys(games).sort(),
    [...priority, ...classic].sort(),
  ));
test("Shogi pawn drops cannot double an existing pawn or hit a dead rank", () => {
  const g = games.shogi,
    s = create(g);
  s.hands[0][8] = 1;
  assert.equal(g.moves(s).filter((m) => m.startsWith("98.")).length, 0);
  s.board[54] = 0;
  assert(g.moves(s).includes("98.45"));
  assert(!g.moves(s).includes("98.46"));
});
test("Janggi cannon requires a non-cannon screen", () => {
  const g = games.janggi,
    s = create(g);
  s.board.fill(0);
  s.board[76] = 1;
  s.board[13] = -1;
  s.board[64] = 3;
  assert(!g.moves(s).includes("64.46"));
  s.board[55] = 3;
  assert(!g.moves(s).includes("64.46"));
  s.board[55] = 8;
  assert(g.moves(s).includes("64.46"));
  s.board[46] = -3;
  assert(!g.moves(s).includes("64.46"));
});
test("Backgammon re-entry first, larger die for a single move", () => {
  const g = games.backgammon,
    s = create(g);
  s.turn = 0;
  s.board = zeros(26);
  s.board[25] = 1;
  s.board[10] = 1;
  s.dice = [1, 2];
  assert(g.moves(s).every((m) => m.startsWith("25.")));
  s.board = zeros(26);
  s.board[1] = 1;
  assert.deepEqual(g.moves(s), ["1.32"]);
  advance(g, s, "1.32");
  assert(s.over);
});
test("Klondike and FreeCell can finish on a king", () => {
  for (const g of [games.freecell, games.solitaire]) {
    const s = create(g);
    s.piles = s.piles.map(() => []);
    s.down.fill(0);
    s.stock = [];
    s.up = [12, 13, 13, 13];
    s.piles[0] = [11];
    assert(g.moves(s).includes("s0_0.f0"));
    advance(g, s, "s0_0.f0");
    assert(s.over);
  }
});
test("Spider removes the eighth suited run", () => {
  const g = games.spider,
    s = create(g);
  s.piles = s.piles.map(() => []);
  s.down.fill(0);
  s.stock = [];
  s.sets = 7;
  s.piles[0] = range(12).reverse();
  s.piles[1] = [12];
  assert(g.moves(s).includes("s1_0.d0"));
  advance(g, s, "s1_0.d0");
  assert.equal(s.sets, 8);
  assert(s.over);
});
test("Tractor follows singles and pairs and preserves all 108 cards", () => {
  let seed = 42;
  Math.random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const g = games.tractor;
  for (let i = 0; i < 100; i++) {
    const s = create(g, i % 3);
    while (!s.over) {
      const m = decide(g, s, g.moves(s));
      if (m.startsWith("play:"))
        assert(g.manual(s, m.slice(5).split(",").map(Number)));
      advance(g, s, m);
    }
    assert.deepEqual(s.hands.flat(), []);
    assert.equal(s.kitty.length, 8);
  }
});
test("Bridge makes exactly 3NT non-vulnerable", () => {
  const g = games.bridge,
    s = create(g);
  advance(g, s, "b14");
  for (let i = 0; i < 3; i++) advance(g, s, "pass");
  assert.equal(s.decl, 0);
  assert.equal(s.dummy, 2);
  assert.equal(s.turn, 1);
  s.count = 12;
  s.won = [4, 2, 4, 2];
  s.hands = [[12], [2], [3], [5]];
  for (const c of [2, 3, 5, 12]) advance(g, s, String(c));
  assert.equal(s.total, 400);
});
test("Minesweeper protects the first click and its neighbors", () => {
  for (const l of range(3)) {
    const g = games.minesweeper,
      s = create(g, l);
    advance(g, s, "0");
    assert.equal(s.board[0], 1);
    assert.equal(s.mines.length, s.n);
  }
});
test("Four armies deploy 25 pieces each and each flag in HQ", () => {
  const g = games["four-army"],
    s = create(g);
  for (const p of range(4)) {
    const a = s.board.slice(30 * p, 30 * p + 30);
    assert.equal(a.filter(Boolean).length, 25);
    assert([1, 3].includes(a.indexOf(p * 16 + 12)));
  }
});
