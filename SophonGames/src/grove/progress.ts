import { create, advance } from "../core.ts";
import { step } from "./paths.ts";
import { sokoban, solved, type Position } from "./game.ts";
import { levels } from "./levels.ts";
export type Snapshot = { board: number[]; ply: number; pushes: number };
export type Save = { history: Snapshot[]; best?: number };
export type Book = { index: number; records: Record<number, Save> };
export const start = (n: number) => create(sokoban, 1, n) as Position;
export const snap = ({ board, ply, pushes }: Position): Snapshot => ({
  board,
  ply,
  pushes,
});
export function setPosition(s: Position, v: Snapshot) {
  Object.assign(s, v);
  s.over = solved(s) ? ["挑战成功", "Solved!"] : undefined;
}
function valid(s: Position, v: Snapshot) {
  return (
    v &&
    Number.isSafeInteger(v.ply) &&
    v.ply >= 0 &&
    Number.isSafeInteger(v.pushes) &&
    v.pushes >= 0 &&
    v.pushes <= v.ply &&
    Array.isArray(v.board) &&
    v.board.length === s.board.length &&
    new Set(v.board).size === v.board.length &&
    v.board.every((i) => Number.isInteger(i) && [" ", "."].includes(s.floor[i]))
  );
}
export function restore(raw: string | null, old: string | null): Book {
  const book: Book = { index: 0, records: {} };
  try {
    if (raw) {
      const a = JSON.parse(raw);
      if (Number.isInteger(a.index) && levels[a.index]) book.index = a.index;
      for (const [k, value] of Object.entries(a.records as Book["records"])) {
        const n = Number(k);
        if (!levels[n] || !value || !Array.isArray(value.history)) continue;
        const s = start(n),
          best = value.best;
        const history = value.history
          .slice(-512)
          .filter((x) => valid(s, x))
          .map((x) => ({ board: x.board, ply: x.ply, pushes: x.pushes }));
        book.records[n] = {
          history,
          best:
            best && Number.isSafeInteger(best) && best > 0 ? best : undefined,
        };
      }
    } else if (old) {
      const a = JSON.parse(old),
        n = [0, 12, 19][a.level];
      if (levels[n] && a.ply > 0 && a.floor === levels[n].join("")) {
        const s = start(n),
          v = { board: a.board, ply: a.ply, pushes: 0 };
        if (valid(s, v)) {
          book.index = n;
          setPosition(s, v);
          book.records[n] = { history: [v], best: s.over ? v.ply : undefined };
        }
      }
    }
  } catch {
    /* An unreadable local record should never prevent a new game. */
  }
  return book;
}
export function play(s: Position, v: Save, j: number) {
  if (s.over || !step(s, j)) return false;
  advance(sokoban, s, String(j));
  v.history.push(snap(s));
  if (v.history.length > 512) v.history.shift();
  if (s.over) v.best = Math.min(v.best ?? Infinity, s.ply);
  return true;
}
