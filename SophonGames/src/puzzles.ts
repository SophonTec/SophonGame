import { sokoban } from "./grove/game.ts";
import {
  type Catalog,
  type Game,
  t,
  done,
  lost,
  btn,
  cell,
  row,
  grid,
  range,
  zeros,
  near,
  shuffle,
  path,
  parse,
  note,
} from "./core.ts";
const hanoi: Game = {
  solo: true,
  title: ["汉诺塔", "Tower of Hanoi"],
  rules: [
    "点击源柱和目标柱。每次只移一个圆盘，小盘在上。把所有圆盘移到 C 柱。",
    "Tap a source and destination. Move one disk at a time, smaller above larger. Move the whole stack to C.",
  ],
  init(l) {
    const n = 3 + l * 2;
    return { board: zeros(n) };
  },
  moves: (s) =>
    range(3).flatMap((i) =>
      range(3)
        .filter((j) => i !== j && s.board.find((x) => x === i || x === j) === i)
        .map((j) => path(i, j)),
    ),
  apply(s, m) {
    const [a, b] = parse(m);
    s.board[s.board.indexOf(a)] = b;
    if (s.board.every((x) => x === 2)) s.over = done;
  },
  bot(s) {
    let target = 2;
    for (let i = s.board.length - 1; i >= 0; i--) {
      const a = s.board[i];
      if (a === target) continue;
      const tmp = 3 - a - target;
      if (s.board.slice(0, i).every((x) => x === tmp)) return path(a, target);
      target = tmp;
    }
    return "";
  },
  render: (s) =>
    '<div class="towers">' +
    range(3)
      .map((i) =>
        btn(
          i,
          "<div>" +
            s.board
              .map((x, j) =>
                x === i
                  ? '<i style="width:' +
                    (30 + (65 * j) / s.board.length) +
                    "%;background:hsl(" +
                    (12 + j * 37) +
                    ' 65% 61%)"></i>'
                  : "",
              )
              .join("") +
            "</div>" +
            "ABC"[i],
          "tower cell",
        ),
      )
      .join("") +
    "</div>" +
    note(t("最少步数 ", "Minimum moves ") + (2 ** s.board.length - 1)),
};
const mines: Game = {
  solo: true,
  title: ["扫雷", "Minesweeper"],
  rules: [
    "数字表示周围八格的雷数。先选翻开或插旗，再点格子。翻开全部安全格即胜。首格安全，提示会找出一个安全格。",
    "Numbers count mines in the eight surrounding cells. Choose reveal or flag, then tap a square. Reveal every safe square to win. The first tap and hints are safe.",
  ],
  init(l) {
    const w = 9 + l * 2;
    return { board: zeros(w * w), w, n: [10, 19, 32][l], flag: false };
  },
  moves: (s) => [
    "mode",
    ...range(s.board.length)
      .filter((i) => s.board[i] === 0 || (s.flag && s.board[i] === -1))
      .map(String),
  ],
  bot(s) {
    if (s.flag) {
      const wrong = s.board.findIndex(
        (v, i) => v === -1 && !s.mines?.includes(i),
      );
      return wrong >= 0 ? String(wrong) : "mode";
    }
    const i = s.board.findIndex((v, i) => !v && !s.mines?.includes(i));
    if (i < 0) return "mode";
    return String(i);
  },
  apply(s, m) {
    if (m === "mode") {
      s.flag = !s.flag;
      return;
    }
    const i = +m,
      b = s.board,
      adj = (j: number) => near(j, s.w, b.length);
    if (s.flag) {
      b[i] = b[i] ? 0 : -1;
      return;
    }
    s.mines ??= shuffle(
      range(b.length).filter((j) => j !== i && !adj(i).includes(j)),
    ).slice(0, s.n);
    if (s.mines.includes(i)) {
      s.over = lost;
      return;
    }
    const queue = [i];
    while (queue.length) {
      const j = queue.pop()!;
      if (b[j]) continue;
      const ns = adj(j);
      b[j] = 1 + ns.filter((k) => s.mines.includes(k)).length;
      if (b[j] === 1) queue.push(...ns);
    }
    if (b.filter((x) => x <= 0).length === s.n) s.over = done;
  },
  render: (s) =>
    grid(
      s.w,
      s.board.length,
      (i) =>
        cell(
          s,
          i,
          s.over && s.mines.includes(i)
            ? "✹"
            : s.board[i] < 0
              ? "⚑"
              : s.board[i] > 1
                ? String(s.board[i] - 1)
                : "",
          s.board[i] > 0 ? "open" : s.board[i] < 0 ? "flag" : "",
        ),
      "mine",
    ) +
    row(
      btn(
        "mode",
        s.flag
          ? t("⚑ 插旗中 · 切换翻开", "⚑ Flagging · Reveal instead")
          : t("◇ 翻开中 · 切换插旗", "◇ Revealing · Flag instead"),
      ),
      note("⚑ " + s.board.filter((x) => x === -1).length + " / " + s.n),
    ),
};
type Node = { a: number[]; moves: string[] };
function solve(
  start: number[],
  next: (a: number[]) => [string, number[]][],
  win: (a: number[]) => boolean,
  key: (a: number[]) => string,
) {
  const q: Node[] = [{ a: start, moves: [] }],
    seen = new Set([key(start)]);
  for (let i = 0; i < q.length && i < 70000; i++) {
    const { a, moves } = q[i];
    if (win(a)) return moves;
    for (const [m, b] of next(a)) {
      const id = key(b);
      if (!seen.has(id)) {
        seen.add(id);
        q.push({ a: b, moves: [...moves, m] });
      }
    }
  }
  return [];
}
const shape = [
  [0, 1, 4, 5],
  [0, 1],
  [0, 4],
  [0, 4],
  [0, 4],
  [0, 4],
  [0],
  [0],
  [0],
  [0],
];
function blocks(a: number[]): [string, number[]][] {
  const full = zeros(20),
    moves: [string, number[]][] = [];
  a.forEach((p, i) => {
    for (const d of shape[i]) full[p + d] = i + 1;
  });
  a.forEach((p, i) => {
    for (const d of [-4, 4, -1, 1]) {
      let legal = true;
      for (const offset of shape[i]) {
        const j = p + offset,
          k = j + d;
        if (
          k < 0 ||
          k >= 20 ||
          Math.abs((j % 4) - (k % 4)) > 1 ||
          (full[k] && full[k] !== i + 1)
        ) {
          legal = false;
          break;
        }
      }
      if (legal) {
        const b = a.slice();
        b[i] += d;
        moves.push([i + "." + { [-4]: "u", 4: "d", [-1]: "l", 1: "r" }[d], b]);
      }
    }
  });
  return moves;
}
const key = (a: number[]) =>
  String.fromCharCode(
    ...a.slice(0, 2),
    ...a.slice(2, 6).sort(),
    ...a.slice(6).sort(),
  );
const exit = (a: number[]) => a[0] === 13;
const cache = new Map<string, string>();
function route(a: number[]) {
  if (!cache.has(a.join())) {
    const ms = solve(a, blocks, exit, key);
    for (const m of ms) {
      cache.set(a.join(), m);
      a = blocks(a).find((x) => x[0] === m)![1];
    }
  }
}
const start = [1, 9, 0, 3, 8, 11, 13, 14, 16, 19];
const klotski: Game = {
  solo: true,
  title: ["华容道", "Klotski"],
  rules: [
    "先选棋块，再按箭头平移一格。把红色曹操移到底部正中的出口。三个难度分别从残局、中盘和横刀立马开始。",
    "Pick a piece and use an arrow to slide one step. Bring the large red square to the center exit at the bottom. Choose an endgame, a midgame or the full classic layout.",
  ],
  init(l) {
    let board = start.slice();
    if (l !== 2) {
      route(board);
      for (let i = 0; i < (l ? 60 : 100) && !exit(board); i++)
        board = blocks(board).find((x) => x[0] === cache.get(board.join()))![1];
    }
    return { board };
  },
  moves: (s) => blocks(s.board).map((x) => x[0]),
  bot(s) {
    route(s.board);
    return cache.get(s.board.join()) || "";
  },
  apply(s, m) {
    s.board = blocks(s.board).find((x) => x[0] === m)![1];
    if (exit(s.board)) s.over = done;
  },
  render: (s) =>
    '<div class="klot">' +
    s.board
      .map((p, i) =>
        btn(
          i,
          t(
            "曹操 关羽 张飞 赵云 马超 黄忠 兵 兵 兵 兵",
            "Cao Guan Fei Yun Ma Huang • • • •",
          ).split(" ")[i],
          "cell block",
          "",
          "grid-area:" +
            (1 + (p >> 2)) +
            "/" +
            (1 + (p % 4)) +
            "/span " +
            (shape[i].includes(4) ? 2 : 1) +
            "/span " +
            (i < 2 ? 2 : 1),
        ),
      )
      .join("") +
    "</div>" +
    note("▼") +
    row(...["u", "l", "r", "d"].map((v, i) => btn(v, "↑←→↓"[i]))),
};
export const puzzles: Catalog = { hanoi, minesweeper: mines, sokoban, klotski };
type P = number[][];
const pieces: P[] = [
  [
    [0, 0],
    [4, 0],
    [2, 2],
  ],
  [
    [0, 0],
    [2, 2],
    [0, 4],
  ],
  [
    [4, 4],
    [2, 4],
    [4, 2],
  ],
  [
    [2, 2],
    [3, 1],
    [4, 2],
    [3, 3],
  ],
  [
    [4, 0],
    [3, 1],
    [4, 2],
  ],
  [
    [2, 2],
    [3, 3],
    [1, 3],
  ],
  [
    [0, 4],
    [2, 4],
    [3, 3],
    [1, 3],
  ],
];
function norm(a: P) {
  return a.map(([x, y]) => [
    x - Math.min(...a.map((v) => v[0])),
    y - Math.min(...a.map((v) => v[1])),
  ]);
}
function orient(i: number, r: number): P {
  let a = pieces[i].map(([x, y]) => [r >= 4 ? -x : x, y]);
  for (let k = 0; k < r % 4; k++) a = a.map(([x, y]) => [-y, x]);
  return norm(a);
}
const match = (i: number, r: number, j: number) =>
  orient(i, r).sort().join() === norm(pieces[j]).sort().join();
const poly = (a: P, color: string) =>
  '<polygon points="' +
  a.map((p) => p.join()).join(" ") +
  '" fill="' +
  color +
  '" stroke="#12352d" stroke-width=".025"/>';
const shade = (i: number) =>
  ["#de6551", "#e59c43", "#a2c664", "#4da593", "#679ade", "#ce86b2", "#e5ca7a"][
    i
  ];
puzzles.tangram = {
  solo: true,
  title: ["七巧板", "Tangram"],
  rules: [
    "选下方拼片，旋转或翻面，与目标形状一致时点击对应位置放入。拼满七块。难度决定需要调整朝向的拼片数量。",
    "Pick a tile, turn or flip it, then tap the matching outline to snap it in place. Use all seven. Higher levels scramble more orientations.",
  ],
  init(l) {
    return {
      board: range(7).map((i) =>
        i <= 2 * l + 2 ? 1 + Math.floor(Math.random() * (l === 2 ? 7 : 3)) : 0,
      ),
      placed: zeros(7),
      order: shuffle(range(7)),
    };
  },
  moves: (s) =>
    range(7)
      .filter((i) => s.board[i] >= 0)
      .flatMap((i) => [
        i + ".turn",
        i + ".flip",
        ...range(7)
          .filter((j) => !s.placed[j] && match(i, s.board[i], j))
          .map((j) => i + ".p" + j),
      ]),
  apply(s, m) {
    const [k, v] = m.split("."),
      i = +k;
    if (v === "flip") s.board[i] ^= 4;
    else if (v === "turn")
      s.board[i] = (s.board[i] & 4) + ((s.board[i] + 1) % 4);
    else {
      s.board[i] = -1;
      s.placed[+v.slice(1)] = i + 1;
      if (s.placed.every(Boolean)) s.over = done;
    }
  },
  bot(s, ms) {
    return (
      ms.find((m) => m.includes(".p")) ||
      ms.find((m) => {
        const i = +m[0];
        return m.endsWith("flip") && i === 6 && s.board[i] >= 4;
      }) ||
      ms[0]
    );
  },
  render: (s) =>
    '<div class="tang"><svg viewBox="0 0 4 4">' +
    pieces
      .map((a, i) => poly(a, s.placed[i] ? shade(s.placed[i] - 1) : "#9bb6a3"))
      .join("") +
    "</svg>" +
    pieces
      .map((a, i) =>
        s.placed[i]
          ? ""
          : btn(
              "p" + i,
              String(i + 1),
              "pad",
              "",
              "left:" +
                a.reduce((n, v) => n + (v[0] * 25) / a.length, 0) +
                "%;top:" +
                a.reduce((n, v) => n + (v[1] * 25) / a.length, 0) +
                "%",
            ),
      )
      .join("") +
    "</div>" +
    row(
      ...s.order.map((i: number) =>
        s.board[i] < 0
          ? ""
          : btn(
              i,
              '<svg viewBox="-.1 -.1 4.2 4.2">' +
                poly(orient(i, s.board[i]), shade(i)) +
                "</svg>",
              "cell tile",
              String(i + 1),
            ),
      ),
    ) +
    row(btn("turn", t("↻ 旋转", "↻ Turn")), btn("flip", t("⇆ 翻面", "⇆ Flip"))),
};
