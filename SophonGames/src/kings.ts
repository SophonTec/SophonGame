import {
  type Game,
  type S,
  type Catalog,
  range,
  zeros,
  cell,
  btn,
  row,
  grid,
  flip,
  chip,
  t,
  parse,
  best,
  score,
  note,
} from "./core.ts";
// Positive pieces start at the bottom. 1 king, 2 rook, 3 bishop/cannon,
// 4 gold/guard, 5 silver/elephant, 6 knight, 7 lance, 8 pawn. +10 promoted.
const orth = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ],
  diag = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ],
  around = orth.concat(diag);
function palace(x: number, y: number) {
  return x >= 3 && x <= 5 && (y <= 2 || y >= 7);
}
function attacks(b: number[], i: number, jang: boolean) {
  const x = i % 9,
    y = Math.floor(i / 9),
    p = Math.sign(b[i]),
    r = Math.abs(b[i]),
    a: number[] = [];
  function at(dx: number, dy: number) {
    const u = x + dx,
      v = y + dy;
    return u < 0 || u >= 9 || v < 0 || v >= (jang ? 10 : 9) ? -1 : v * 9 + u;
  }
  function step(dx: number, dy: number) {
    const j = at(dx, dy);
    if (j >= 0 && b[j] * p <= 0) a.push(j);
  }
  const palaceLine = (dx: number, dy: number) =>
    palace(x, y) &&
    palace(x + dx, y + dy) &&
    ((x === 4 && (y === 1 || y === 8)) ||
      (x + dx === 4 && [1, 8].includes(y + dy)));
  function ray(dx: number, dy: number, n = 10) {
    let screen = !(jang && r === 3);
    for (let k = 1; k <= n; k++) {
      const j = at(dx * k, dy * k);
      if (j < 0) break;
      if (!screen) {
        if (Math.abs(b[j]) === 3) break;
        if (b[j]) screen = true;
        continue;
      }
      if (b[j] * p > 0 || (jang && r === 3 && Math.abs(b[j]) === 3)) break;
      a.push(j);
      if (b[j]) break;
    }
  }
  if (!jang) {
    if (r === 2 || r === 12) for (const [u, v] of orth) ray(u, v);
    if (r === 3 || r === 13) for (const [u, v] of diag) ray(u, v);
    if (r === 7) ray(0, -p);
    if (r === 6) {
      step(1, -2 * p);
      step(-1, -2 * p);
    }
    for (const [u, v] of around) {
      const d = u * v !== 0;
      if (
        r === 1 ||
        (r === 12 && d) ||
        (r === 13 && !d) ||
        (r === 5 && (d || v === -p)) ||
        ((r === 4 || r >= 15) && (!d || v === -p)) ||
        (r === 8 && !u && v === -p)
      )
        step(u, v);
    }
  } else if (r === 2 || r === 3) {
    for (const [u, v] of orth) ray(u, v);
    for (const [u, v] of diag) if (palaceLine(u, v)) ray(u, v, 2);
  } else if (r === 5 || r === 6) {
    for (const [u, v] of orth)
      if (b[at(u, v)] === 0)
        for (const k of [-1, 1]) {
          const dx = u + v * k,
            dy = v + u * k;
          if (r === 6) step(u + dx, v + dy);
          else if (b[at(u + dx, v + dy)] === 0) step(u + 2 * dx, v + 2 * dy);
        }
  } else
    for (const [u, v] of around) {
      if (u * v && !palaceLine(u, v)) continue;
      if (r === 8 ? v * p <= 0 : palace(x + u, y + v)) step(u, v);
    }
  return a;
}
const checked = (b: number[], p: number, jang: boolean) => {
  const k = b.indexOf(p);
  return (
    k < 0 || b.some((v, i) => v * p < 0 && attacks(b, i, jang).includes(k))
  );
};
function moves(s: S, noDrops = false) {
  const b = s.board,
    p = 1 - s.turn * 2,
    jang = !!s.jang,
    out: string[] = [],
    depth = (i: number) =>
      p === 1 ? Math.floor(i / 9) : 8 - Math.floor(i / 9);
  const forced = (r: number, j: number) =>
    depth(j) < (r === 6 ? 2 : r === 7 || r === 8 ? 1 : 0);
  for (const i of range(b.length)) {
    if (b[i] * p <= 0) continue;
    const r = Math.abs(b[i]);
    for (const j of attacks(b, i, jang)) {
      const a = b.slice();
      a[j] = a[i];
      a[i] = 0;
      if (checked(a, p, jang)) continue;
      const id = i + "." + j;
      if (
        !jang &&
        [2, 3, 5, 6, 7, 8].includes(r) &&
        Math.min(depth(i), depth(j)) < 3
      ) {
        if (!forced(r, j)) out.push(id + ".keep");
        out.push(id + ".promote");
      } else out.push(id);
    }
  }
  if (jang) {
    if (!checked(b, p, true)) out.push("pass");
  } else if (!noDrops)
    for (const r of range(9))
      if (s.hands[s.turn][r])
        for (const j of range(81)) {
          if (
            b[j] ||
            forced(r, j) ||
            (r === 8 && range(9).some((y) => b[y * 9 + (j % 9)] === 8 * p))
          )
            continue;
          const a = b.slice();
          a[j] = p * r;
          if (checked(a, p, false)) continue;
          if (
            r === 8 &&
            a[j - p * 9] === -p &&
            !moves({ ...s, board: a, turn: 1 - s.turn }, true).length
          )
            continue;
          out.push(90 + r + "." + j);
        }
  return out;
}
function kings(jang: boolean): Game {
  const names = () =>
    jang
      ? t(" 空車包士象馬空卒", " KRCGEN P")
      : t(" 王飛角金銀桂香歩   龍馬 成圭杏と", " KRBGSNLP   DH SNLT");
  const text = (v: number) => {
    const i = Math.abs(v);
    return (
      (jang && i === 1 ? t(v > 0 ? "楚" : "漢", "K") : names()[i]) +
      (i > 14 ? "+" : "")
    );
  };
  return {
    title: jang ? ["韩国将棋", "Janggi"] : ["日本将棋", "Shogi"],
    rules: jang
      ? [
          "你执楚。将士走九宫，车炮可走宫内斜线。炮必须隔一子，不能隔炮或吃炮。象走一正两斜，马象都会被堵。可停着，双方连续停着或三次重复判和。本练习采用固定开局，省略照面和棋申请。",
          "You play Cho. Kings and guards stay in the palace. Rooks and cannons also use palace diagonals. Cannons require one non-cannon screen and cannot take cannons. Horse and elephant paths can be blocked. Two passes or three occurrences draw. Fixed setup without bikjang claims.",
        ]
      : [
          "你执先手。进入、离开或在敌阵三行内移动可升变。被吃子还原后归入手牌，可点选打入。禁止二步、打步诘和无路可走的打入。将死获胜，四次重复和棋。",
          "You move first. Promote when starting or landing in the far three rows. Captures return unpromoted to your hand. Tap one to drop it. No double pawns, immobile drops or pawn-drop mate. Mate wins and four occurrences draw.",
        ],
    init() {
      const home = jang
        ? [
            2, 5, 6, 4, 0, 4, 6, 5, 2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 3, 0, 0, 0,
            0, 0, 3, 0, 8, 0, 8, 0, 8, 0, 8, 0, 8,
          ]
        : [
            7,
            6,
            5,
            4,
            1,
            4,
            5,
            6,
            7,
            0,
            2,
            0,
            0,
            0,
            0,
            0,
            3,
            0,
            ...range(9).fill(8),
          ];
      return {
        board: [
          ...home.map((x) => -x),
          ...zeros(jang ? 18 : 27),
          ...home.reverse(),
        ],
        w: 9,
        hands: [zeros(9), zeros(9)],
        seen: [],
        jang,
      };
    },
    moves: (s) => moves(s),
    apply(s, m) {
      const p = 1 - s.turn * 2;
      if (m === "pass") {
        if (s.pass) s.over = score(0);
        s.pass = true;
      } else {
        const [i, j] = parse(m),
          v = Math.abs(s.board[j]);
        s.pass = false;
        if (!jang && v) s.hands[s.turn][v % 10]++;
        if (i >= 90) {
          s.hands[s.turn][i - 90]--;
          s.board[j] = p * (i - 90);
        } else {
          s.board[j] = s.board[i] + (m.endsWith("promote") ? 10 * p : 0);
          s.board[i] = 0;
        }
      }
      flip(s);
      const id = [s.turn, ...s.board, ...s.hands.flat()].join();
      s.seen.push(id);
      if (!moves(s).length) s.over = score(p);
      else if (
        s.seen.filter((x: string) => x === id).length >= (jang ? 3 : 4) ||
        s.ply >= 500
      )
        s.over = score(0);
    },
    bot(s, ms) {
      const p = 1 - s.turn * 2,
        v = [0, 200, 12, 9, 5, 4, 4, 3, 2, 0, 0, 0, 16, 14, 0, 6, 6, 6, 6];
      return best(
        ms,
        (m) => {
          if (m === "pass") return -10;
          const [i, j] = parse(m),
            b = s.board.slice(),
            r = i >= 90 ? i - 90 : Math.abs(b[i]),
            victim = v[Math.abs(b[j])];
          const promote = m.endsWith("promote");
          b[j] = p * (r + (promote ? 10 : 0));
          if (i < 90) b[i] = 0;
          const risk =
            s.level &&
            b.some((x, k) => x * p < 0 && attacks(b, k, jang).includes(j));
          return (
            victim * 2 +
            (promote ? 4 : 0) +
            (risk ? -v[r] * 1.2 : 0) +
            (checked(b, -p, jang) ? 2 : 0) +
            (i >= 90 ? 1 : (p * (i - j)) / 30)
          );
        },
        [10, 3, 1][s.level],
      );
    },
    status: (s) =>
      checked(s.board, 1, jang)
        ? t("被将军", "In check")
        : t("你执浅色", "You play light"),
    render(s) {
      const held = (i: number) =>
        row(
          ...range(9)
            .filter((r) => s.hands[i][r])
            .map((r) =>
              btn((i ? 110 : 90) + r, text(r) + " ×" + s.hands[i][r]),
            ),
        );
      return (
        (jang ? "" : held(1)) +
        grid(
          9,
          s.board.length,
          (i) =>
            cell(
              s,
              i,
              chip(s.board[i], text(s.board[i])),
              jang && palace(i % 9, Math.floor(i / 9)) ? "palace" : "",
            ),
          "royal wood",
        ) +
        (jang
          ? row(btn("pass", t("停着", "Pass")))
          : held(0) +
            row(
              btn("promote", t("升变", "Promote")),
              btn("keep", t("不升变", "Keep")),
            )) +
        note(
          jang
            ? t(
                "将 士 车 炮 象 马 卒",
                "K King · G Guard · R Rook · C Cannon · E Elephant · N Horse · P Soldier",
              )
            : t(
                "王 飛 角 金 銀 桂 香 歩",
                "K King · R Rook · B Bishop · G Gold · S Silver · N Knight · L Lance · P Pawn",
              ),
        )
      );
    },
  };
}
export const royals: Catalog = { shogi: kings(false), janggi: kings(true) };
