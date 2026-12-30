import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { games } from "../SophonBoardgame/deploy/league.mjs";
import { boardgameCatalog } from "../integration/home/app/student/student-module-navigation.ts";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const hosts = JSON.parse(read("SophonGames/deploy/hosts.json"));
const expected = ["xiangqi", "go", "chess", "mahjong", "army-chess", ...hosts.priority, ...hosts.classic];

test("the standalone hall and student menu expose the same 35 games", () => {
  const html = read("SophonBoardgame/index.html");
  const links = [...html.matchAll(/href="https:\/\/([a-z0-9-]+)\.sophontex\.com\/\?lang=zh"/g)].map(m => m[1]);
  assert.equal(new Set(expected).size, 35);
  assert.deepEqual(links, expected);
  assert.deepEqual(boardgameCatalog.map(item => item.id), ["boardgame", ...expected]);
  assert.equal(new Set(boardgameCatalog.map(item => item.href)).size, 36);
});

test("only the 26 competitive games are rated", () => {
  const solo = "sudoku minesweeper tangram hanoi sokoban klotski freecell solitaire spider".split(" ");
  assert.deepEqual([...games].sort(), expected.filter(id => !solo.includes(id)).sort());
});

test("all game clients use the same student transport and scoring rules", () => {
  for (const dir of ["Games", "ArmyChess", "Mahjong", "Go/frontend", "Xiangqi/frontend", "Chess/frontend"]) {
    assert.equal(read("Sophon" + dir + "/src/ladder.ts"), read("SophonBoardgame/src/ladder.ts"));
  }
});
