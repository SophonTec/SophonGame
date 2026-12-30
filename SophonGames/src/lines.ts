import {
  type Game,
  type S,
  t,
  range,
  zeros,
  score,
  flip,
  grid,
  chip,
  cell,
  best,
  note,
  pick,
} from "./core.ts";
const dirs = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];
function lineGame(
  w: number,
  h: number,
  n: number,
  title: string[],
  rules: string[],
): Game {
  const drop = h !== w;
  function target(s: S, i: number) {
    if (!drop) return i;
    let j = i % w;
    while (j + w < w * h && !s.board[j + w]) j += w;
    return j;
  }
  function lines(s: S, i: number, c: number) {
    return dirs.map(([x, y]) => {
      const cells = [i];
      let free = 0;
      for (const d of [1, -1]) {
        let a = (i % w) + d * x,
          b = Math.floor(i / w) + d * y;
        while (a >= 0 && a < w && b >= 0 && b < h) {
          if (s.board[b * w + a] !== c) {
            if (!s.board[b * w + a]) free++;
            break;
          }
          cells.push(b * w + a);
          a += d * x;
          b += d * y;
        }
      }
      return { cells, free };
    });
  }
  function points(s: S, i: number, c: number) {
    return lines(s, i, c).reduce(
      (v, l) =>
        v +
        (l.cells.length >= n
          ? 1e7
          : !l.free
            ? 0
            : Math.pow(12, l.cells.length) * (l.free === 2 ? 3 : 1)),
      0,
    );
  }
  function exact(b: number[], c: number, depth: number): number {
    let v = -20;
    for (const i of range(9))
      if (!b[i]) {
        b[i] = c;
        const win = lines({ board: b } as S, i, c).some(
          (l) => l.cells.length >= 3,
        );
        v = Math.max(v, win ? 10 - depth : -exact(b, -c, depth + 1));
        b[i] = 0;
        if (v === 10 - depth) break;
      }
    return v === -20 ? 0 : v;
  }
  return {
    title,
    rules,
    init: () => ({ w, board: zeros(w * h) }),
    moves: (s) =>
      range(drop ? w : w * h)
        .filter((i) => !s.board[i])
        .map(String),
    apply(s, m) {
      const i = target(s, +m),
        c = s.turn ? -1 : 1;
      s.board[i] = c;
      s.last = String(i);
      s.win = lines(s, i, c).find((l) => l.cells.length >= n)?.cells;
      if (s.win) s.over = score(c);
      else if (!s.board.includes(0)) s.over = score(0);
      else flip(s);
    },
    bot(s, ms) {
      const c = s.turn ? -1 : 1;
      if (s.level === 0 && Math.random() < 0.32) return pick(ms);
      const valued = ms.map((m) => {
        const i = target(s, +m);
        let v =
          points(s, i, c) * 1.08 +
          points(s, i, -c) -
          Math.abs((i % w) - w / 2 + 0.5) -
          Math.abs(Math.floor(i / w) - h / 2 + 0.5);
        if (w === 3 && s.level === 2 && v < 1e7) {
          s.board[i] = c;
          v = -exact(s.board, -c, 1) * 10000 + v / 1e6;
          s.board[i] = 0;
        }
        if (drop && s.level && i >= w) {
          s.board[i] = c;
          if (points(s, i - w, -c) >= 1e7) v -= 5e6;
          s.board[i] = 0;
        }
        return { m, v };
      });
      return best(valued, (z) => z.v, s.level === 0 ? 120 : 2).m;
    },
    render: (s) =>
      grid(
        w,
        w * h,
        (i) =>
          cell(
            { ...s, last: "" },
            drop ? i % w : i,
            chip(-s.board[i], w === 3 ? (s.board[i] > 0 ? "×" : "○") : ""),
            (s.win?.includes(i) ? "win " : "") +
              (Number(s.last) === i ? "last " : ""),
          ),
        drop ? "holes" : w === 3 ? "ttt" : "wood intersections",
      ),
    status: (s) =>
      s.turn
        ? ""
        : t("你先手 · ", "Your turn · ") +
          (drop
            ? t("点击一列落子", "Pick a column")
            : w === 3
              ? t("你执叉", "You are X")
              : t("你执黑", "Black")),
  };
}
export const gomoku = lineGame(
  15,
  15,
  5,
  ["五子棋", "Gomoku"],
  [
    "自由五子棋。黑先白后，横、竖、斜连成五子或更多即胜，不设禁手。",
    "Play black first. Make five or more stones in a row, column or diagonal. No forbidden moves.",
  ],
);
export const ttt = lineGame(
  3,
  3,
  3,
  ["井字棋", "Tic-Tac-Toe"],
  [
    "你执叉，抢先横、竖或斜连成三个。",
    "Play X. Line up three marks horizontally, vertically or diagonally.",
  ],
);
export const connect = lineGame(
  7,
  6,
  4,
  ["四子连珠", "Four in a Row"],
  [
    "你执红，点击一列将棋子落到底部。横、竖或斜连成四枚获胜。",
    "Drop a red disc into any column. Connect four horizontally, vertically or diagonally.",
  ],
);
function captures(b: number[], i: number, c: number) {
  const out: number[] = [];
  if (b[i]) return out;
  for (const [a, d] of dirs)
    for (const z of [-1, 1]) {
      let x = (i % 8) + a * z,
        y = (i >> 3) + d * z;
      const v: number[] = [];
      while (x >= 0 && x < 8 && y >= 0 && y < 8) {
        const j = y * 8 + x;
        if (b[j] !== -c) {
          if (b[j] === c) out.push(...v);
          break;
        }
        v.push(j);
        x += a * z;
        y += d * z;
      }
    }
  return out;
}
const available = (b: number[], c: number) =>
  range(64).filter((i) => captures(b, i, c).length);
export const reversi: Game = {
  title: ["黑白棋", "Reversi"],
  rules: [
    "你执黑。夹住对方连续棋子才能落子，被夹的棋子翻色。无棋可下自动跳过，双方均不能行动时子多者胜。",
    "You are black. Bracket opposing discs to flip them. A player without a move passes automatically. Most discs wins once neither can move.",
  ],
  init() {
    const board = zeros(64);
    board[27] = board[36] = -1;
    board[28] = board[35] = 1;
    return { board, w: 8 };
  },
  moves: (s) => available(s.board, s.turn ? -1 : 1).map(String),
  apply(s, m) {
    const c = s.turn ? -1 : 1;
    for (const i of [+m, ...captures(s.board, +m, c)]) s.board[i] = c;
    if (available(s.board, -c).length) flip(s);
    else if (!available(s.board, c).length)
      s.over = score(s.board.reduce((a, b) => a + b, 0));
  },
  bot(s, ms) {
    const c = s.turn ? -1 : 1;
    return best(
      ms,
      (m) => {
        const i = +m,
          b = s.board.slice(),
          a = captures(b, i, c);
        for (const j of [...a, i]) b[j] = c;
        const corners = [0, 7, 56, 63];
        const next = available(b, -c);
        return (
          a.length +
          (s.level
            ? corners.includes(i)
              ? 120
              : -(next.some((j) => corners.includes(j)) ? 60 : 0) -
                next.length * s.level
            : 0)
        );
      },
      s.level === 2 ? 1 : 7,
    );
  },
  render: (s) =>
    note(
      t("黑", "Black") +
        " " +
        s.board.filter((x) => x > 0).length +
        "　·　" +
        t("白", "White") +
        " " +
        s.board.filter((x) => x < 0).length,
    ) +
    grid(
      8,
      64,
      (i) => cell(s, i, chip(-s.board[i]), !s.board[i] ? "empty" : ""),
      "felt",
    ),
};
