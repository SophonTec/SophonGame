import { games } from "./games.ts";
import {
  advance,
  decide,
  shuffle,
  pick,
  range,
  type S,
  score,
  t,
} from "./core.ts";
import { simulate } from "./compare.ts";
import { face, suits, rank, suit } from "./deck.ts";
export function outcome(s: S) {
  if (!s.over) return;
  if (s.over[1] === score(1)[1]) return 1;
  if (s.over[1] === score(0)[1]) return 0.5;
  if (s.over[1] === "Passed out") return;
  return 0;
}
function conceal(b: number[], indices: number[]) {
  const shuffled = shuffle(indices.map((i) => b[i]).sort((a, b) => a - b));
  for (const i of indices) b[i] = shuffled.pop()!;
}
// Sample from the unseen pool. Preserve hand sizes, exposed dummy and revealed flags.
export function sample(slug: string, original: S) {
  const s = structuredClone(original);
  if (slug === "banqi")
    conceal(
      s.board,
      range(32).filter((i) => !s.face[i]),
    );
  if (slug === "four-army" && s.option !== 2) {
    for (const p of [1, 2, 3]) {
      if (!s.option && p === 2) continue;
      const cells = range(s.board.length).filter((i) => s.board[i] >> 4 === p);
      const home = cells.filter((i) => [1, 3].includes(i - p * 30));
      if (!s.revealed.includes(p)) conceal(s.board, home);
      conceal(
        s.board,
        cells.filter(
          (i) => !home.includes(i) && i >= 30 * p && i < 30 * p + 10,
        ),
      );
      conceal(
        s.board,
        cells.filter((i) => i < 30 * p || i >= 30 * p + 10),
      );
    }
    s.seen = [];
  }
  if (["bridge", "hearts", "tractor", "guandan", "doudizhu"].includes(slug)) {
    const known =
      slug === "bridge" && s.dummy != null && (s.count || s.trick.length)
        ? [s.dummy, s.decl === 0 || s.dummy === 0 ? s.decl : 0]
        : [];
    const hidden: number[][] = s.hands.filter(
      (_: number[], i: number) => i !== 0 && !known.includes(i),
    );
    if (s.bid === true || (slug === "tractor" && s.phase === "choose"))
      hidden.push(s.kitty);
    const pool = shuffle(hidden.flat().sort((a, b) => a - b));
    for (const h of hidden) h.splice(0, h.length, ...pool.splice(0, h.length));
  }
  return s;
}
function options(slug: string, s: S) {
  const g = games[slug],
    moves = g.moves(s).filter((m) => m !== "submit");
  if (
    (slug === "four-army" && !s.ready) ||
    (moves.length === 1 && moves[0] === "roll")
  )
    return [];
  const list: string[] = [];
  while (moves.length && list.length < 3) {
    const choice = decide(
      g,
      { ...s, level: slug === "tictactoe" ? 1 : 2 },
      moves,
    );
    const m = moves.includes(choice) ? choice : pick(moves);
    list.push(m);
    if (
      (m === "pass" && list.length === 1 && moves.length > 1) ||
      !g.manual ||
      !m.startsWith("play:")
    ) {
      moves.splice(moves.indexOf(m), 1);
    } else {
      const a = m.slice(5).split(",").map(Number).map(rank).sort().join();
      for (let i = moves.length - 1; i >= 0; i--)
        if (
          moves[i].startsWith("play:") &&
          moves[i].slice(5).split(",").map(Number).map(rank).sort().join() === a
        )
          moves.splice(i, 1);
    }
  }
  return list;
}
function reply(slug: string, s: S, ms: string[]) {
  const g = games[slug];
  if (slug === "shogi" || slug === "janggi") {
    // Favor captures, promotions and active moves in these expensive games.
    const captures = ms.filter(
      (m) => m.includes("promote") || s.board[+m.split(".")[1]],
    );
    return pick(captures.length && Math.random() < 0.88 ? captures : ms);
  }
  if (
    ["hex", "gomoku", "reversi", "tictactoe", "connect4"].includes(slug) &&
    Math.random() < (s.level === 0 ? 0.33 : 0.12)
  )
    return pick(ms);
  if (slug === "hex" && ms.length > 12)
    return decide(g, s, shuffle(ms).slice(0, 7));
  if (slug === "gomoku" && ms.length > 20) {
    const frontier = ms.filter((m) =>
      [1, -1, 15, -15, 16, -16, 14, -14].some((d) => s.board[+m + d]),
    );
    if (frontier.length) return decide(g, s, frontier);
  }
  if (slug === "tictactoe") return decide(g, { ...s, level: 1 }, ms);
  if (slug === "jungle" && Math.random() < 0.5) return pick(ms);
  return decide(g, s, ms);
}
export function forecast(slug: string, s: S, limit = 32) {
  const g = games[slug];
  const moves = options(slug, s);
  if (!moves.length) return [];
  return simulate(
    moves,
    () => sample(slug, s),
    (a, m) => {
      advance(g, a, m);
      let remaining = slug === "ludo" ? 1500 : 700;
      while (!a.over && remaining--) {
        const ms = g.moves(a).filter((k) => k !== "submit");
        if (!ms.length) return;
        const k = reply(slug, a, ms);
        if (!k || !ms.includes(k)) return;
        advance(g, a, k);
      }
      return outcome(a) ?? (a.over?.[1] === "Passed out" ? 0.5 : undefined);
    },
    limit,
  );
}
const card = (c: number) =>
  rank(c) > 12
    ? rank(c) === 14
      ? t("大王", "Joker+")
      : t("小王", "Joker")
    : face(rank(c)) + suits[suit(c)];
export function label(slug: string, s: S, m: string) {
  if (m === "pass") return t("过", "Pass");
  if (m === "double") return t("加倍", "Double");
  if (m === "skip") return t("跳过", "Skip");
  if (m.startsWith("trump")) return t("选主 ", "Trump ") + suits[+m.slice(5)];
  if (m.startsWith("bid"))
    return m === "bid0" ? t("不叫", "Pass") : t("叫 ", "Bid ") + m.slice(3);
  if (m.startsWith("play:"))
    return m
      .slice(5)
      .split(",")
      .map((x) => card(+x))
      .join(" ");
  if (slug === "bridge" || slug === "hearts")
    return m.startsWith("b")
      ? String(1 + Math.floor(+m.slice(1) / 5)) +
          (suits[+m.slice(1) % 5] || "NT")
      : card(+m);
  if (slug === "ludo") return t("飞机 ", "Plane ") + (+m + 1);
  if (slug === "connect4") return t("第 ", "Column ") + (+m + 1) + t(" 列", "");
  if (slug === "backgammon") {
    const [i, d] = m.split(".").map(Number);
    return (
      (i === 25 ? t("中栏", "Bar") : i) +
      " → " +
      Math.max(0, i - d + 30) +
      " (" +
      (d - 30) +
      ")"
    );
  }
  return m
    .split(".")
    .map((k) => {
      if (k === "promote") return t("升变", "Promote");
      if (k === "keep") return t("不升", "Keep");
      const i = +k;
      if (i >= 90 && slug === "shogi")
        return t("打入 ", "Drop ") + " KRBGSNLP"[i - 90];
      if (!s.w || slug === "mancala") return "#" + (i + 1);
      return String.fromCharCode(65 + (i % s.w)) + (1 + Math.floor(i / s.w));
    })
    .join(" → ");
}
