import test from "node:test";
import assert from "node:assert/strict";
import { sokoban, solved } from "../src/grove/game.ts";
import { levels } from "../src/grove/levels.ts";
import { parseRoom, step, walk, solution, hint } from "../src/grove/paths.ts";
import {
  play,
  snap,
  restore,
  start,
  setPosition,
} from "../src/grove/progress.ts";

test("100 different enclosed levels have valid solutions from the hints", () => {
  assert.equal(levels.length, 100);
  const seen = new Set();
  let total = 0;
  for (const [n, rows] of levels.entries()) {
    const s = start(n),
      v = { history: [snap(s)] };
    assert(!seen.has(s.floor));
    seen.add(s.floor);
    assert.equal(s.goals.length, s.board.length - 1);
    assert.equal(rows.join("").split("@").length, 2);
    for (const row of rows) assert(row.length === s.w && /^#.*#$/.test(row));
    assert(/^#+$/.test(rows[0] + rows.at(-1)));
    const min = solution(s).count;
    assert(min >= 2);
    while (!s.over && s.ply < 400) {
      const j = hint(s);
      assert(sokoban.moves(s).includes(String(j)), "Invalid hint in " + n);
      assert(play(s, v, j));
      assert.equal(new Set(s.board).size, s.board.length);
    }
    assert(solved(s));
    assert.equal(v.best, s.ply);
    assert.equal(s.pushes, min);
    total += s.ply;
  }
  console.log("Solved all levels in", total, "steps");
});
test("two boxes cannot move together and blocked targets cannot be walked through", () => {
  const room = parseRoom(["#######", "#@$$..#", "#######"]);
  assert(!step(room, 9));
  assert.deepEqual(walk(room, 11), []);
  assert(!solution(room));
});
test("progress resumes per level, preserves best records and allows undo", () => {
  const s = start(0),
    v = { history: [snap(s)] };
  while (!s.over) play(s, v, hint(s));
  const b = restore(JSON.stringify({ index: 0, records: { 0: v } }), null);
  assert.deepEqual(b.records[0], v);
  const best = v.best;
  v.history.pop();
  setPosition(s, v.history.at(-1));
  assert(!s.over);
  assert.equal(s.ply, best - 1);
  assert.equal(v.best, best);
  assert(play(s, v, hint(s)));
  assert(s.over);
});
test("legacy game saves migrate to three separate levels without reusing invalid data", () => {
  for (const [level, n] of [0, 12, 19].entries()) {
    const s = start(n);
    play(s, { history: [] }, hint(s));
    const b = restore(
      null,
      JSON.stringify({
        level,
        board: s.board,
        ply: s.ply,
        floor: levels[n].join(""),
      }),
    );
    assert.equal(b.index, n);
    assert.deepEqual(b.records[n].history[0].board, s.board);
  }
  assert.deepEqual(restore("invalid", null), { index: 0, records: {} });
});
