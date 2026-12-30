import {
  cells,
  positions,
  moves,
  play,
  totals,
  UNKNOWN,
  FLAG,
  type Game,
  type Move,
} from "./game.ts";
import { choose, observe } from "./strategy.ts";
import { simulate } from "./compare.ts";
const id = ({ from, to }: Move) => from + "." + to;
export const decode = (m: string) => {
  const [from, to] = m.split(".").map(Number);
  return { from, to };
};
function shuffle(a: number[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function sample(g: Game) {
  const a = structuredClone(g);
  if (a.mode === "flip") {
    const hidden = shuffle(
      a.board.filter((_, i) => a.down[i]).sort((x, y) => x - y),
    );
    a.board = a.board.map((x, i) => (a.down[i] ? hidden.pop()! : x));
  } else if (a.mode === "hidden") {
    const { board, intel } = observe(g, 1);
    const pool = totals.flatMap((n, i) => Array(n).fill(i));
    for (const x of board)
      if (x < 0 && x !== -UNKNOWN) pool.splice(pool.indexOf(-x), 1);
    const empty = cells.filter((i) => board[i] === -UNKNOWN);
    if (pool.includes(FLAG)) {
      const home = shuffle(empty.filter((i) => intel[i].includes(FLAG)))[0];
      if (home != null) {
        board[home] = -FLAG;
        pool.splice(pool.indexOf(FLAG), 1);
      }
    }
    for (const i of shuffle(empty).sort(
      (x, y) => intel[x].length - intel[y].length,
    )) {
      if (board[i] !== -UNKNOWN) continue;
      const j = shuffle(pool).findIndex((r) => intel[i].includes(r));
      board[i] = -pool.splice(Math.max(j, 0), 1)[0];
    }
    a.board = board;
    a.seen = [];
  }
  return a;
}
export function analyse(g: Game, n = 32) {
  const info = observe(g, 1),
    picks: string[] = [];
  for (let k = 0; k < 3; k++) {
    const legal = moves(info.board, 1, info.mode).filter(
      (m) => !picks.includes(id(m)),
    );
    if (!legal.length) break;
    picks.push(id(choose(info, "normal", Math.random, legal)));
  }
  return simulate(
    picks,
    () => sample(g),
    (a, m) => {
      play(a, decode(m));
      for (let i = 0; i < 400 && !a.finish; i++) {
        const options = moves(positions(a), a.turn, a.mode);
        const captures = options.filter(
          (m) => m.from !== m.to && a.board[m.to],
        );
        const list =
          captures.length && Math.random() < 0.82 ? captures : options;
        play(a, list[Math.floor(Math.random() * list.length)]);
      }
      return a.winner === undefined
        ? undefined
        : a.winner === 0
          ? 0.5
          : a.winner === 1
            ? 1
            : 0;
    },
    n,
  );
}
