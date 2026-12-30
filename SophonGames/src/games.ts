import { tractor } from "./tractor.ts";
import { trickGames } from "./tricks.ts";
import { army } from "./army.ts";
import { royals } from "./kings.ts";
import { patienceGames } from "./patience.ts";
import { classic } from "./classic.ts";
import { puzzles } from "./puzzles.ts";
import { guandan, doudizhu } from "./shed.ts";
import type { Catalog } from "./core.ts";
import { gomoku, reversi, connect, ttt } from "./lines.ts";
import { chinese, checkers, jungle } from "./boards.ts";
import { ludo } from "./race.ts";
import { sudoku } from "./sudoku.ts";
export const games: Catalog = {
  ...puzzles,
  tractor,
  ...trickGames,
  "four-army": army,
  ...royals,
  ...patienceGames,
  ...classic,
  guandan,
  doudizhu,
  gomoku,
  reversi,
  connect4: connect,
  tictactoe: ttt,
  "chinese-checkers": chinese,
  checkers,
  jungle,
  ludo,
  sudoku,
};
