import {
  type Game,
  cell,
  grid,
  row,
  btn,
  range,
  shuffle,
  done,
  t,
} from "./core.ts";
const group = (i: number) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
const peers = range(81).map((i) =>
  range(81).filter(
    (j) =>
      i !== j &&
      (group(i) === group(j) ||
        i % 9 === j % 9 ||
        Math.floor(i / 9) === Math.floor(j / 9)),
  ),
);
function candidates(b: number[], i: number) {
  return range(9)
    .map((x) => x + 1)
    .filter((x) => !peers[i].some((j) => b[j] === x));
}
function count(b: number[]): number {
  let idx = -1,
    a: number[] = [];
  for (let i = 0; i < 81; i++)
    if (!b[i]) {
      const x = candidates(b, i);
      if (!x.length) return 0;
      if (idx === -1 || x.length < a.length) {
        a = x;
        idx = i;
        if (x.length === 1) break;
      }
    }
  if (idx === -1) return 1;
  let total = 0;
  for (const n of a) {
    b[idx] = n;
    total += count(b);
    b[idx] = 0;
    if (total >= 2) break;
  }
  return total;
}
function bands() {
  return shuffle(range(3)).flatMap((i) =>
    shuffle(range(3)).map((j) => 3 * i + j),
  );
}
export const sudoku: Game = {
  solo: true,
  title: ["数独", "Sudoku"],
  rules: [
    "选空格再选数字，每行、列和九宫都需要 1 至 9 各一次。红色表示冲突。每题均有唯一解。",
    "Select a cell and a digit. Every row, column and box must contain 1 to 9 exactly once. Conflicts appear in red. Each puzzle has a unique solution.",
  ],
  init(level) {
    const rows = bands(),
      cols = bands(),
      ns = shuffle(range(9));
    const answer = rows.flatMap((r) =>
      cols.map((c) => 1 + ns[(r * 3 + Math.floor(r / 3) + c) % 9]),
    );
    const board = answer.slice();
    let left = [36, 45, 52][level];
    for (const i of shuffle(range(81))) {
      board[i] = 0;
      if (count(board) !== 1) board[i] = answer[i];
      else if (!--left) break;
    }
    return { board, w: 9, answer, clue: board.slice() };
  },
  moves: (s) =>
    range(81).flatMap((i) =>
      s.clue[i] ? [] : range(10).map((x) => i + ".n" + x),
    ),
  apply(s, m) {
    const [i, n] = m.split(".n").map(Number);
    s.board[i] = n;
    if (s.board.join() === s.answer.join()) s.over = done;
  },
  bot(s) {
    const i = s.board.findIndex((v, i) => v !== s.answer[i]);
    return i + ".n" + s.answer[i];
  },
  render: (s) =>
    grid(
      9,
      81,
      (i) =>
        cell(
          s,
          i,
          String(s.board[i] || ""),
          (s.clue[i] ? "given " : "") +
            (s.board[i] && peers[i].some((j) => s.board[j] === s.board[i])
              ? "bad"
              : ""),
        ),
      "sudoku",
    ) +
    row(
      ...range(9).map((n) => btn("n" + (n + 1), String(n + 1))),
      btn("n0", "⌫"),
    ),
  status: (s) =>
    s.board.filter(Boolean).length + " / 81 · " + t("选格填数", "Pick a cell"),
};
