import {
  type S,
  type Game,
  type Catalog,
  range,
  near,
  flip,
  repetition,
  t,
  score,
  grid,
  btn,
  chip,
  cell,
  row,
  note,
  zeros,
  best,
  shuffle,
  path,
  parse,
} from "./core.ts";
const side = (s: S) => 1 - s.turn * 2;
const winner = (s: S) => {
  if (!s.over) s.over = score(side(s));
};
function darkMoves(s: S) {
  const a: string[] = [],
    b = s.board;
  for (const i of range(32)) {
    if (!s.face[i]) {
      a.push(String(i));
      continue;
    }
    if (b[i] * side(s) <= 0) continue;
    const r = Math.abs(b[i]);
    for (const j of near(i, 4, 32, false)) {
      if (!b[j]) a.push(path(i, j));
      const q = Math.abs(b[j]);
      if (r !== 2) {
        if (
          s.face[j] &&
          b[j] * side(s) < 0 &&
          (r === 1 ? q === 7 || q === 1 : r >= q && !(r === 7 && q === 1))
        )
          a.push(path(i, j));
      } else {
        let screens = 0;
        for (
          let x = j;
          x >= 0 && x < 32 && (Math.abs(i - j) === 4 || x >> 2 === i >> 2);
          x += j - i
        ) {
          if (b[x] && screens++ === 1) {
            if (s.face[x] && b[x] * side(s) < 0) a.push(path(i, x));
            break;
          }
        }
      }
    }
  }
  return a;
}
const banqi: Game = {
  title: ["暗棋", "Banqi"],
  rules: [
    "首翻决定颜色。正交走一格，大吃小或同级互吃，兵能吃将，将不能吃兵。炮隔一子吃任一明敌。无棋可走判负。",
    "Flip to pick your color. Move one step orthogonally. Capture equal or lower ranks. Pawns take generals and generals cannot take pawns. Cannons jump one screen to capture any revealed enemy. No moves loses.",
  ],
  init: () => ({
    board: shuffle(
      [1, -1].flatMap((p) =>
        [1, 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7].map((x) => x * p),
      ),
    ),
    face: zeros(32),
    red: 1,
    w: 4,
  }),
  moves: darkMoves,
  apply(s, m) {
    const [i, j] = parse(m);
    if (j == null) {
      s.face[i] = 1;
      if (s.ply === 1 && s.board[i] < 0) {
        s.red = -1;
        s.board = s.board.map((x) => -x);
      }
    } else {
      s.board[j] = s.board[i];
      s.board[i] = 0;
    }
    flip(s);
    if (!darkMoves(s).length) s.over = score(-side(s));
    else if (j != null) repetition(s);
    else s.seen = [];
  },
  bot(s, ms) {
    return best(
      ms,
      (m) => {
        const [i, j] = parse(m);
        return j == null
          ? 1
          : Math.abs(s.board[j]) * 4 +
              (s.board[j] ? 0 : -Math.abs(s.board[i]) * 0.1);
      },
      [10, 3, 0.6][s.level],
    );
  },
  status: (s) =>
    !s.ply
      ? t("翻一枚棋子", "Flip a tile")
      : s.red === 1
        ? t("你执红", "You are red")
        : t("你执黑", "You are black"),
  render: (s) =>
    grid(
      4,
      32,
      (i) => {
        const v = s.board[i] * s.red;
        return cell(
          s,
          i,
          s.face[i]
            ? chip(
                v,
                t(v > 0 ? " 兵炮馬俥相仕帥" : " 卒砲馬車象士將", " PCNREAG")[
                  Math.abs(v)
                ],
              )
            : chip(-1, "✦", "back"),
        );
      },
      "wood banqi",
    ) +
    note(t("将 › 士 › 象 › 车 › 马 › 炮 › 兵", "G › A › E › R › N › C › P")),
};
function sow(s: S, i: number) {
  const p = s.turn,
    b = s.board,
    end = 6 + 7 * p;
  let n = b[i];
  b[i] = 0;
  while (n) {
    i = (i + 1) % 14;
    if (i === 13 - 7 * p) continue;
    b[i]++;
    n--;
  }
  if (b[i] === 1 && i >= end - 6 && i < end && b[12 - i]) {
    b[end] += 1 + b[12 - i];
    b[i] = b[12 - i] = 0;
  }
  for (const base of [0, 7])
    if (b.slice(base, base + 6).every((x) => !x)) {
      for (const j of range(14))
        if (j % 7 !== 6) {
          b[j < 6 ? 6 : 13] += b[j];
          b[j] = 0;
        }
      s.over = score(b[6] - b[13]);
      return;
    }
  if (i !== end) flip(s);
}
const mancala: Game = {
  title: ["播棋", "Mancala"],
  rules: [
    "卡拉哈玩法。选下排一坑，逆时针逐坑播种，跳过对方仓。末粒落自己仓再走，落自己空坑且对面有子则收走两坑。任一侧清空后各收余子比总数。",
    "Kalah. Pick a lower pit to sow counterclockwise, skipping the rival store. End in your store for a bonus turn. Land in an empty home pit opposite seeds to collect both. When a row empties sweep each side and compare stores.",
  ],
  init: () => ({ board: range(14).map((i) => (i % 7 === 6 ? 0 : 4)) }),
  moves: (s) =>
    range(6)
      .map((i) => i + 7 * s.turn)
      .filter((i) => s.board[i])
      .map(String),
  apply: (s, m) => sow(s, +m),
  bot(s, ms) {
    return best(
      ms,
      (m) => {
        const a = { ...s, board: s.board.slice() };
        sow(a, +m);
        return a.board[6 + 7 * s.turn] + (a.turn === s.turn ? 4 : 0);
      },
      [8, 2, 0.5][s.level],
    );
  },
  render: (s) =>
    note(t("电脑", "AI") + "　←") +
    '<div class="kalah">' +
    [13, 12, 11, 10, 9, 8, 7, 6, 0, 1, 2, 3, 4, 5]
      .map((i) =>
        btn(i, String(s.board[i]), "cell pit " + (i % 7 === 6 ? "store" : "")),
      )
      .join("") +
    "</div>" +
    note(t("你", "You") + "　→"),
};
const lines = range(3)
  .flatMap((k) =>
    range(4).map((j) => [0, 1, 2].map((x) => 8 * k + ((j * 2 + x) % 8))),
  )
  .concat([1, 3, 5, 7].map((x) => [x, x + 8, x + 16]));
const mill = (b: number[], i: number, p: number) =>
  lines.some((l) => l.includes(i) && l.every((v) => b[v] === p));
function morrisMoves(s: S) {
  const b = s.board,
    p = side(s),
    ids = range(24),
    mine = ids.filter((i) => b[i] === p),
    empty = ids.filter((i) => !b[i]);
  if (s.take) {
    const opp = ids.filter((i) => b[i] === -p),
      open = opp.filter((i) => !mill(b, i, -p));
    return (open.length ? open : opp).map(String);
  }
  if (s.stock[s.turn]) return empty.map(String);
  if (mine.length < 3) return [];
  return mine.flatMap((i) =>
    empty
      .filter(
        (j) =>
          mine.length === 3 ||
          lines.some(
            (l) =>
              l.includes(i) &&
              l.includes(j) &&
              Math.abs(l.indexOf(i) - l.indexOf(j)) === 1,
          ),
      )
      .map((j) => path(i, j)),
  );
}
const point = (i: number) => {
  const r = 45 - 14 * Math.floor(i / 8);
  return [
    50 + r * [-1, 0, 1, 1, 1, 0, -1, -1][i % 8],
    50 + r * [-1, -1, -1, 0, 1, 1, 1, 0][i % 8],
  ];
};
const morris: Game = {
  title: ["九子棋", "Nine Men's Morris"],
  rules: [
    "各放九子。三子成直线可吃一枚，优先吃不在线上的棋子。布完沿线移动，剩三子能飞到任意空位。困住对方或让其少于三子即胜。",
    "Place nine stones apiece. Form a line of three to take a rival outside a mill if possible. Then slide along lines, or fly anywhere with three left. Trap your rival or reduce them to two.",
  ],
  init: () => ({ board: zeros(24), stock: [9, 9] }),
  moves: morrisMoves,
  apply(s, m) {
    const a = parse(m),
      j = a.at(-1)!;
    if (s.take) {
      s.board[j] = 0;
      s.take = false;
    } else {
      if (a.length === 1) s.stock[s.turn]--;
      else s.board[a[0]] = 0;
      s.board[j] = side(s);
      if (mill(s.board, j, side(s)) && s.board.includes(-side(s))) {
        s.take = true;
        return;
      }
    }
    flip(s);
    if (!morrisMoves(s).length) s.over = score(-side(s));
    else repetition(s);
  },
  bot(s, ms) {
    return best(
      ms,
      (m) => {
        const a = parse(m),
          j = a.at(-1)!,
          b = s.board.slice();
        if (a.length === 2) b[a[0]] = 0;
        const v = (p: number) => {
          b[j] = p;
          return +mill(b, j, p);
        };
        return (
          10 * v(side(s)) +
          7 * v(-side(s)) +
          lines.filter((l) => l.includes(j)).length
        );
      },
      [12, 4, 1][s.level],
    );
  },
  status: (s) =>
    s.take
      ? t("取走一子", "Remove a stone")
      : s.stock[0]
        ? t("放子 · 余 ", "Place · left ") + s.stock[0]
        : t("移动棋子", "Move a stone"),
  render: (s) =>
    '<div class="mills"><svg viewBox="0 0 100 100">' +
    lines
      .map(
        (l) =>
          '<polyline stroke="#614322" fill="none" stroke-width=".6" points="' +
          l.map(point).join(" ") +
          '"/>',
      )
      .join("") +
    "</svg>" +
    s.board
      .map((v, i) =>
        btn(
          i,
          chip(v),
          "peg",
          String(i + 1),
          "left:" + point(i)[0] + "%;top:" + point(i)[1] + "%",
        ),
      )
      .join("") +
    "</div>" +
    note(t("你执白", "You are white")),
};
function dist(b: number[], w: number, p: number) {
  const d = b.map(() => 999),
    line = (i: number) => (p === 1 ? Math.floor(i / w) : i % w),
    q = range(b.length).filter((i) => !line(i) && b[i] !== -p);
  for (const i of q) d[i] = +!b[i];
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    for (const k of [-1, 1, w, -w, w - 1, 1 - w]) {
      const j = i + k;
      if (
        j >= 0 &&
        j < b.length &&
        Math.abs((i % w) - (j % w)) <= 1 &&
        b[j] !== -p &&
        d[i] + +!b[j] < d[j]
      ) {
        d[j] = d[i] + +!b[j];
        q.push(j);
      }
    }
  }
  return Math.min(...d.filter((_, i) => line(i) === w - 1));
}
const hex: Game = {
  title: ["六角棋", "Hex"],
  rules: [
    "红方先行。沿六个方向相邻的同色棋子连成一条路。红连上下，蓝连左右。",
    "Red starts. Connect adjacent cells in any of six directions. Red links top to bottom, blue links left to right.",
  ],
  init(l) {
    const w = 7 + l * 2;
    return { board: zeros(w * w), w };
  },
  moves: (s) =>
    range(s.board.length)
      .filter((i) => !s.board[i])
      .map(String),
  apply(s, m) {
    s.board[+m] = side(s);
    if (!dist(s.board, s.w, side(s))) winner(s);
    else flip(s);
  },
  bot(s, ms) {
    return best(
      ms,
      (m) => {
        const i = +m,
          b = s.board.slice(),
          p = side(s);
        b[i] = p;
        const x = dist(b, s.w, p);
        b[i] = -p;
        const y = dist(b, s.w, -p);
        return x === 0 ? 100 : y === 0 ? 90 : -x - 0.8 * y;
      },
      [4, 1, 0.4][s.level],
    );
  },
  render: (s) =>
    '<div class="hex" style="--w:' +
    s.w +
    '">' +
    s.board
      .map((v, i) =>
        btn(
          i,
          "",
          "cell hexagon h" + v,
          String(i + 1),
          "left:" +
            (((i % s.w) + Math.floor(i / s.w) / 2) * 66.66) / s.w +
            "%;top:" +
            (Math.floor(i / s.w) * 100) / s.w +
            "%",
        ),
      )
      .join("") +
    "</div>" +
    note(t("红 ↕　·　蓝 ↔", "Red ↕　·　Blue ↔")),
};
export const classic: Catalog = { hex, banqi, mancala, morris };
// Backgammon points 1..24. White races down. 25 and 0 are bars.
function roll() {
  return 1 + Math.floor(Math.random() * 6);
}
function dice() {
  const a = roll(),
    b = roll();
  return a === b ? [a, a, a, a] : [a, b];
}
const bar = (p: number) => (p === 1 ? 25 : 0);
function one(b: number[], p: number, i: number, d: number) {
  const a = b.slice(),
    j = i - p * d;
  a[i] -= p;
  if (j > 0 && j < 25) {
    if (a[j] === -p) {
      a[bar(-p)] -= p;
      a[j] = 0;
    }
    a[j] += p;
  }
  return a;
}
function plays(b: number[], p: number, ds: number[]): [string, number][] {
  if (!ds.length) return [];
  const from = range(26).filter(
      (i) => b[i] * p > 0 && (!b[bar(p)] || i === bar(p)),
    ),
    far = p === 1 ? from.at(-1)! : 25 - from[0];
  const res: [string, number][] = [];
  for (const d of new Set(ds))
    for (const i of from) {
      const j = i - p * d,
        n = p === 1 ? i : 25 - i;
      if (n <= d ? far > 6 || (n < d && n !== far) : b[j] * p < -1) continue;
      const next = ds.slice();
      next.splice(next.indexOf(d), 1);
      const depth = plays(one(b, p, i, d), p, next)[0]?.[1] || 0;
      res.push([path(i, d + 30), depth + 1]);
    }
  const max = Math.max(0, ...res.map((a) => a[1]));
  return res.filter(
    (a) =>
      a[1] === max &&
      (max !== 1 || !res.some((x) => parse(x[0])[1] > parse(a[0])[1])),
  );
}
const off = (s: S, p: number) =>
  15 - s.board.reduce((n, v) => n + Math.max(v * p, 0), 0);
function toss(s: S) {
  flip(s);
  s.dice = dice();
}
classic.backgammon = {
  title: ["西洋双陆棋", "Backgammon"],
  rules: [
    "白子向 1 移动。先点起点，再点骰子。单子可被撞回，必须先从中栏返场。全部进入 1 至 6 才能出子。必须尽量用完骰子，只能用一枚时优先大点，双骰走四步。先出完 15 子胜。",
    "White moves toward 1. Pick a point and a die. Hit single checkers and re-enter from the bar first. Bring all home to points 1–6 before bearing off. Use both dice if possible, otherwise the higher if playable. Doubles play four times. Bear off all 15 to win.",
  ],
  init() {
    let a = roll(),
      b = roll();
    while (a === b) b = roll();
    const board = zeros(26);
    for (const [i, n] of [
      [24, 2],
      [13, 5],
      [8, 3],
      [6, 5],
    ]) {
      board[i] = n;
      board[25 - i] = -n;
    }
    return { board, turn: a > b ? 0 : 1, dice: [a, b] };
  },
  moves(s) {
    const a = plays(s.board, side(s), s.dice);
    return a.length ? a.map((v) => v[0]) : ["skip"];
  },
  apply(s, m) {
    if (m === "skip") return toss(s);
    const [i, d] = parse(m),
      v = d - 30;
    s.board = one(s.board, side(s), i, v);
    s.dice.splice(s.dice.indexOf(v), 1);
    if (off(s, side(s)) === 15) winner(s);
    else if (!s.dice.length || !plays(s.board, side(s), s.dice).length) toss(s);
  },
  bot(s, ms) {
    return best(
      ms,
      (m) => {
        if (m === "skip") return 0;
        const [i, d] = parse(m),
          j = i - (d - 30) * side(s);
        return (
          (j < 1 || j > 24
            ? 5
            : s.board[j] === -side(s)
              ? 7
              : s.board[j] === side(s)
                ? 3
                : 0) +
          (Math.abs(s.board[i]) === 2 ? -2 : 0) +
          (d - 30) / 5
        );
      },
      [7, 3, 1][s.level],
    );
  },
  render(s) {
    const pt = (i: number) =>
      btn(
        i,
        "<small>" +
          i +
          "</small>" +
          chip(s.board[i], String(Math.abs(s.board[i]))),
        "cell pt",
      );
    return (
      note(
        t("出子　白 ", "Off　White ") +
          off(s, 1) +
          t("　黑 ", "　Black ") +
          off(s, -1),
      ) +
      '<div class="gammon">' +
      range(12)
        .map((i) => pt(i + 13))
        .join("") +
      "</div>" +
      row(
        btn(25, t("白栏 ", "White bar ") + s.board[25]),
        ...Array.from(new Set<number>(s.dice)).map((d) =>
          btn(
            d + 30,
            "⚀⚁⚂⚃⚄⚅"[d - 1] +
              " " +
              d +
              (s.dice.length > 1 && s.dice[0] === s.dice[1]
                ? " ×" + s.dice.length
                : ""),
            "die",
          ),
        ),
        btn(0, t("黑栏 ", "Black bar ") + Math.abs(s.board[0])),
      ) +
      '<div class="gammon low">' +
      range(12)
        .map((i) => pt(12 - i))
        .join("") +
      "</div>" +
      row(btn("skip", t("无步可走 · 跳过", "No moves · Pass")))
    );
  },
};
