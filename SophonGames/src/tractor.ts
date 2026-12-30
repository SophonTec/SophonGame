import {
  type S,
  type Game,
  range,
  btn,
  row,
  note,
  t,
  score,
  best,
  who,
} from "./core.ts";
import { deck, suits, suit, rank, hand, remove } from "./deck.ts";
const points = (c: number) =>
  rank(c) === 3 ? 5 : [8, 11].includes(rank(c)) ? 10 : 0;
const sum = (a: number[]) => a.reduce((n, c) => n + points(c), 0);
const color = (s: S, c: number) =>
  suit(c) === s.trump || rank(c) === 0 ? 4 : suit(c);
function power(s: S, c: number) {
  if (rank(c) > 12) return rank(c) + 2;
  if (!rank(c)) return suit(c) === s.trump ? 14 : 13;
  return rank(c);
}
function by(s: S, a: number[]) {
  return a.sort(
    (x, y) =>
      color(s, x) - color(s, y) ||
      power(s, x) - power(s, y) ||
      suit(x) - suit(y),
  );
}
function pairs(a: number[]) {
  const seen = new Map<number, number>(),
    p: number[][] = [];
  for (const c of a) {
    const k = c % 54;
    if (seen.has(k)) p.push([seen.get(k)!, c]);
    seen.set(k, c);
  }
  return p;
}
function runs(s: S, a: number[]) {
  const ps = pairs(by(s, a.slice())),
    all: number[][] = [];
  function grow(x: number[]) {
    all.push(x);
    for (const p of ps)
      if (
        color(s, p[0]) === color(s, x[0]) &&
        power(s, p[0]) === power(s, x.at(-1)!) + 1
      )
        grow([...x, ...p]);
  }
  for (const p of ps) grow(p);
  return all;
}
function group(s: S, a: number[]) {
  return a.length === 1 || runs(s, a).some((k) => k.length === a.length);
}
const encode = (a: number[]) => "play:" + a.join(",");
function valid(s: S, a: number[]) {
  const h: number[] = s.hands[s.turn],
    lead = s.trick[0];
  if (
    !a.length ||
    new Set(a).size !== a.length ||
    !a.every((c) => h.includes(c))
  )
    return false;
  if (s.phase === "bury") return a.length === 8;
  if (!lead) return group(s, a);
  if (a.length !== lead.length) return false;
  const follows = (c: number) => color(s, c) === color(s, lead[0]),
    pool = h.filter(follows),
    given = a.filter(follows);
  if (given.length !== Math.min(pool.length, lead.length)) return false;
  if (lead.length === 1 || pool.length <= lead.length) return true;
  const need = Math.min(pairs(pool).length, lead.length / 2);
  if (pairs(given).length !== need) return false;
  const longest = (v: number[]) =>
    Math.min(lead.length, Math.max(0, ...runs(s, v).map((k) => k.length)));
  return longest(pool) === longest(given);
}
const low = (s: S, c: number) =>
  power(s, c) + points(c) * 1.5 + +(color(s, c) === 4) * 20;
function options(s: S) {
  const h: number[] = s.hands[s.turn],
    lead = s.trick[0],
    all = [...h.map((c) => [c]), ...runs(s, h)];
  if (!lead) return all;
  const pool = h.filter((c) => color(s, c) === color(s, lead[0]));
  if (!pool.length && lead.length === 1) return h.map((c) => [c]);
  const n = lead.length,
    out = all.filter((a) => a.length === n && valid(s, a));
  for (const sign of [1, -1]) {
    const sorted = (a: number[]) =>
      a.slice().sort((x, y) => sign * (low(s, x) - low(s, y)));
    const have = sorted(pool);
    const run =
      runs(s, have)
        .filter((x) => x.length <= n)
        .sort((x, y) => y.length - x.length)[0] || [];
    const v = n === 1 ? have : [...run, ...pairs(remove(have, run)).flat()];
    const a = [...new Set([...v, ...have, ...sorted(h)])].slice(0, n);
    if (valid(s, a)) out.push(a);
  }
  return out;
}
function value(s: S, a: number[]) {
  if (!group(s, a)) return -1;
  const c = color(s, a[0]);
  return (
    (c === 4 ? 40 : c === color(s, s.trick[0][0]) ? 20 : -40) +
    Math.max(...a.map((x) => power(s, x)))
  );
}
export const tractor: Game = {
  title: ["升级", "Tractor"],
  rules: [
    "双副牌打 2 的单局练习。你坐庄，与电脑 2 搭档。直接选主花色，拿底后选 8 张扣底。大小王、所有 2 和主花色为主牌。可领单张、对子或连续对子，不甩牌。先跟够同花，能跟拖拉机和对子必须跟。断门可用同型主牌毙牌。5、10、K 计分，闲家满 80 分胜。抠底按单张 2 倍、对子 4 倍、拖拉机每多一对再翻倍。",
    "Two decks, twos high. You deal with AI 2 as partner. Choose trump, pick up the kitty and bury eight cards. Jokers, twos and your chosen suit are trump. Lead a single, pair or consecutive pairs. No mixed throws. Follow suit, matching runs and pairs where possible. Trump with matching shape when void. Opponents need 80 from fives, tens and kings. Last trick doubles kitty points for singles, quadruples for pairs, doubling again per extra pair.",
  ],
  init() {
    const a = deck(108);
    return {
      phase: "choose",
      hands: range(4).map(() => a.splice(0, 25)),
      kitty: a,
      trick: [],
      total: 0,
      trump: -1,
      previous: [],
      lead: 0,
    };
  },
  moves(s) {
    if (s.phase === "choose") return range(4).map((i) => "trump" + i);
    const a: number[] = s.hands[s.turn];
    const moves =
      s.phase === "bury"
        ? [
            a
              .slice()
              .sort((x, y) => low(s, x) - low(s, y))
              .slice(0, 8),
          ]
        : options(s);
    return [...moves.map(encode), ...(!s.turn ? ["submit"] : [])];
  },
  manual: (s, a) => (valid(s, a) ? encode(a) : undefined),
  bot(s, ms) {
    if (s.phase === "choose")
      return (
        "trump" +
        best(
          range(4),
          (i) => s.hands[0].filter((c: number) => suit(c) === i).length,
        )
      );
    return best(
      ms.filter((m) => m.startsWith("play:")),
      (m) => {
        const a = m.slice(5).split(",").map(Number);
        if (!s.trick.length) return a.length * 12 - low(s, a[0]);
        const top = best(s.trick as number[][], (k) => value(s, k)),
          partner = (s.trick.length - s.trick.indexOf(top)) % 2 === 0;
        return (
          (partner ? sum(a) * 3 : value(s, a) > value(s, top) ? 50 : 0) -
          low(s, a[0])
        );
      },
      [32, 8, 2][s.level],
    );
  },
  apply(s, m) {
    if (s.phase === "choose") {
      s.trump = +m.at(-1)!;
      s.phase = "bury";
      s.hands[0].push(...s.kitty);
      s.hands.forEach((a: number[]) => by(s, a));
      return;
    }
    const a = by(s, m.slice(5).split(",").map(Number));
    s.hands[s.turn] = remove(s.hands[s.turn], a);
    if (s.phase === "bury") {
      s.kitty = a;
      s.phase = "play";
      return;
    }
    s.trick.push(a);
    if (s.trick.length < 4) {
      s.turn = (s.turn + 1) % 4;
      return;
    }
    const win = best(s.trick as number[][], (a) => value(s, a));
    s.turn = (s.lead + s.trick.indexOf(win)) % 4;
    s.lead = s.turn;
    if (s.turn % 2) s.total += sum(s.trick.flat());
    s.previous = s.trick;
    s.trick = [];
    if (!s.hands[0].length) {
      if (s.turn % 2)
        s.total +=
          sum(s.kitty) * 2 ** (win.length === 1 ? 1 : 1 + win.length / 2);
      s.over = score(s.total >= 80 ? -1 : 1);
    }
  },
  status: (s) =>
    s.phase === "choose"
      ? t("选择主花色", "Pick trump")
      : s.phase === "bury"
        ? t("选 8 张扣底", "Bury eight cards")
        : s.trick.length
          ? t("跟牌", "Follow suit")
          : t("领出", "Lead"),
  render(s) {
    const cards = s.trick.length ? s.trick : s.previous;
    return (
      note(
        t("闲家 ", "Opponents ") +
          s.total +
          " / 80　" +
          t("搭档 ", "Partner ") +
          who(2) +
          "　" +
          t("级牌 ", "Level ") +
          (suits[s.trump] || "") +
          " 2",
      ) +
      (cards.length
        ? note(
            s.trick.length
              ? who(s.lead) + t(" 领出", " leads")
              : t("上一墩", "Last trick"),
          ) + cards.map((a: number[]) => hand(a)).join("")
        : "") +
      "<hr>" +
      hand(
        by(s, s.hands[0].slice()),
        (c) => (s.phase === "choose" ? "none" : "c:" + c),
        (c) => (color(s, c) === 4 ? "wild" : ""),
      ) +
      row(
        ...(s.phase === "choose"
          ? range(4).map((i) => btn("trump" + i, suits[i], "die"))
          : [
              btn(
                "submit",
                s.phase === "bury" ? t("扣底", "Bury") : t("出牌", "Play"),
              ),
            ]),
      )
    );
  },
};
