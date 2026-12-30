import {
  type S,
  type Game,
  range,
  who,
  btn,
  row,
  note,
  score,
  t,
  best,
} from "./core.ts";
import { suit, rank, face, deck, hand, remove } from "./deck.ts";
interface Shape {
  kind: string;
  value: number;
  size: number;
  power: number;
}
const strength = (r: number, g: boolean, l: number) =>
  r > 12 ? r + 1 : g ? (r === l ? 13 : r) : r === 0 ? 13 : r;
const wild = (c: number, l: number) => suit(c) === 2 && rank(c) === l;
function shapes(cards: number[], g: boolean, l: number) {
  const out: Shape[] = [];
  const n = cards.length;
  const add = (k: string, v: number, power = 0) =>
    out.push({ kind: k, size: n, value: v, power });
  const plain = cards.filter((c) => !g || !wild(c, l) || n === 1);
  const ranks = plain.map(rank);
  const flush = g && new Set(plain.map(suit)).size === 1;
  function check() {
    const a = [...ranks].sort((x, y) => x - y);
    const groups = [...new Set(a)]
      .map((r) => ({ r, n: a.filter((i) => i === r).length }))
      .sort((x, y) => y.n - x.n || y.r - x.r);
    const first = groups[0],
      v = strength(first.r, g, l);
    if (groups.length === 1) {
      if (n <= 3) add("set", v);
      else if (n >= 4) add("bomb", v, n * 2);
    }
    if (
      (!g && n === 2 && a[0] === 13 && a[1] === 14) ||
      (g && n === 4 && a[0] === 13 && a[3] === 14)
    )
      add("rocket", 100, 100);
    if (first.n === 3 && ((n === 5 && groups[1].n === 2) || (!g && n === 4)))
      add("triple", v);
    if (
      !g &&
      first.n === 4 &&
      (n === 6 ||
        (n === 8 &&
          groups.length === 3 &&
          groups[1].n === 2 &&
          groups[2].n === 2))
    )
      add("four", v);
    if ((n >= 5 && !g) || (g && [5, 6].includes(n))) {
      for (const times of [1, 2, 3]) {
        if (
          n % times ||
          groups.length * times !== n ||
          groups.some((x) => x.n !== times)
        )
          continue;
        if (
          g ? n !== (times === 1 ? 5 : 6) : groups.length < [0, 5, 3, 2][times]
        )
          continue;
        const max = a[n - 1];
        if (max > 12 || (!g && a[0] === 0)) continue;
        const lowAce =
          g &&
          max === 12 &&
          a[0] === 0 &&
          a[n - times - 1] === groups.length - 2;
        if (max - a[0] + 1 === groups.length || lowAce) {
          const top = lowAce ? groups.length - 2 : max;
          add("run" + times, top);
          if (flush && n === 5) add("flush", top, 11);
        }
      }
    }
    if (!g && n >= 8)
      for (const each of [4, 5]) {
        const len = n / each;
        if (len % 1 || len < 2) continue;
        for (let start = 1; start + len <= 13; start++) {
          const body = groups.filter((x) => x.r >= start && x.r < start + len);
          if (
            body.length === len &&
            body.every((x) => x.n === 3) &&
            (each === 4 ||
              groups.filter((x) => !body.includes(x)).every((x) => x.n === 2))
          )
            add("plane" + each, start + len - 1);
        }
      }
  }
  function assign(min: number) {
    if (ranks.length === n) {
      check();
      return;
    }
    for (let r = min; r < 13; r++) {
      ranks.push(r);
      assign(r);
      ranks.pop();
    }
  }
  if (n) assign(0);
  return out;
}
function beats(a: Shape, b?: Shape) {
  return (
    !b ||
    a.power > b.power ||
    (a.power === b.power &&
      a.kind === b.kind &&
      a.size === b.size &&
      a.value > b.value)
  );
}
export function classify(cards: number[], g: boolean, l = 0, prev?: Shape) {
  return shapes(cards, g, l)
    .filter((v) => beats(v, prev))
    .sort((a, b) => b.power - a.power || b.value - a.value)[0];
}
function proposals(s: S) {
  const h: number[] = s.hands[s.turn],
    g = s.g,
    l = s.option;
  const groups = range(15).map((i) => h.filter((c) => rank(c) === i));
  const wilds = g ? h.filter((c) => wild(c, l)) : [];
  const out = new Map<string, Shape>();
  function add(cards: number[]) {
    if (!cards.length || new Set(cards).size !== cards.length) return;
    const k = "play:" + cards.join(",");
    if (out.has(k)) return;
    const a = classify(cards, g, l, s.prev);
    if (a) out.set(k, a);
  }
  add(h);
  for (const a of groups) {
    if (!a.length) continue;
    for (let n = 1; n <= a.length; n++) add(a.slice(0, n));
    if (g && rank(a[0]) < 13)
      for (let i = 1; i <= wilds.length; i++) add([...a, ...wilds.slice(0, i)]);
    if (a.length >= 3) {
      for (const b of groups)
        if (b !== a && b.length) {
          if (!g) add([...a.slice(0, 3), b[0]]);
          if (b.length >= 2) add([...a.slice(0, 3), ...b.slice(0, 2)]);
        }
    }
  }
  add(groups[13].concat(groups[14]));
  for (const times of [1, 2, 3]) {
    for (let i = g ? -1 : 1; i < 13; i++) {
      let run: number[] = [];
      for (let j = i; j < 13; j++) {
        const a = groups[j === -1 ? 12 : j];
        if (a.length < times) break;
        run.push(...a.slice(0, times));
        if (g && run.length > 6) break;
        if (run.length >= 5 || times === 3) add(run);
        if (!g && times === 3 && run.length >= 6) {
          const left = groups.filter((_, k) => k < i || k > j),
            len = run.length / 3;
          for (const n of [1, 2]) {
            const wings = left
              .filter((a) => a.length >= n)
              .slice(0, len)
              .flatMap((a) => a.slice(0, n));
            if (wings.length === len * n) add(run.concat(wings));
          }
        }
      }
    }
  }
  return out;
}
const ids = (m: string) => m.slice(5).split(",").map(Number);
const next = (s: S, p: number) => {
  do {
    p = (p + 1) % s.hands.length;
  } while (!s.hands[p].length);
  return p;
};
function ally(s: S, p: number, j: number) {
  return s.g ? p % 2 === j % 2 : (p === s.landlord) === (j === s.landlord);
}
function sort(s: S, h: number[]) {
  return h.sort(
    (a, b) =>
      strength(rank(a), s.g, s.option) - strength(rank(b), s.g, s.option) ||
      suit(a) - suit(b),
  );
}
const bidText = (i: number) => (i ? i + t(" 分", " pts") : t("不叫", "Pass"));
function shed(g: boolean): Game {
  return {
    title: g ? ["掼蛋", "Guandan"] : ["斗地主", "Dou Dizhu"],
    players: g ? 4 : 3,
    options: g
      ? range(13).map((i) => ["打 " + face(i), "Level " + face(i)])
      : undefined,
    rules: g
      ? [
          "双副牌单局，电脑 2 是队友。级牌大于 A，红桃级牌可配非王。出单、对、三张、三带对、五张顺子、三连对、两连三或炸弹。同花顺压五炸，六炸及以上压同花顺，四王最大。头游方胜，搭档名次决定升级数；不进贡。",
          "One deal, two decks. AI 2 partners you. Level cards beat aces. Heart level cards substitute for non-jokers. Play groups, a full house, a five-card straight, three pairs or two triples in sequence. Straight flush beats five of a kind, loses to six. Four jokers top all. First out wins for the team. No tribute.",
        ]
      : [
          "三人一副牌。最高叫分者拿三张底牌当地主，与两名农民对抗。出单、对、三、三带一或对、顺子、连对、飞机、四带二、炸弹或王炸。顺子不含 2 和王。相同牌型同长度比大小，炸弹可跨牌型。先有人出完的一方获胜。",
          "Highest bidder takes three bottom cards as landlord against the two farmers. Match type and size with a higher group, run, consecutive pairs or triples, triple with a single or pair, airplane with wings, or four with two singles or pairs. Runs exclude twos and jokers. Bombs beat ordinary plays. Both jokers beat all. First side out wins.",
        ],
    init(_, l) {
      const a = deck(g ? 108 : 54),
        n = g ? 27 : 17;
      const state = { g, option: l, turn: 0, board: [], ply: 0, level: 1 };
      return {
        g,
        hands: range(g ? 4 : 3).map(() => sort(state, a.splice(0, n))),
        kitty: a,
        bid: !g,
        high: 0,
        landlord: -1,
        leader: 0,
        passed: [],
        finish: [],
        pile: [],
        times: 1,
      };
    },
    moves(s) {
      if (s.bid)
        return [
          "bid0",
          ...range(3)
            .map((n) => n + 1)
            .filter((v) => v > s.high)
            .map((n) => "bid" + n),
        ];
      const choices = [...proposals(s).keys()];
      return [
        ...choices,
        ...(s.prev ? ["pass"] : []),
        ...(!s.turn ? ["submit"] : []),
      ];
    },
    manual(s, ids) {
      if (
        !s.bid &&
        ids.length &&
        ids.every((i) => s.hands[0].includes(i)) &&
        classify(ids, g, s.option, s.prev)
      )
        return "play:" + ids.join(",");
    },
    apply(s, m) {
      const p = s.turn;
      if (s.bid) {
        const v = +m.slice(-1);
        if (v) {
          s.landlord = p;
          s.high = v;
        }
        s.turn = (p + 1) % 3;
        if (v === 3 || !s.turn) {
          if (s.landlord < 0) {
            const a = deck(54);
            s.hands = range(3).map(() => sort(s, a.splice(0, 17)));
            s.kitty = a;
            return;
          }
          s.bid = false;
          s.turn = s.landlord;
          s.hands[s.turn] = sort(s, s.hands[s.turn].concat(s.kitty));
        }
        return;
      }
      if (m === "pass") {
        s.passed.push(p);
        s.turn = next(s, p);
        if (
          s.hands.every(
            (a: number[], i: number) =>
              !a.length || i === s.leader || s.passed.includes(i),
          )
        ) {
          const mate = (s.leader + 2) % 4;
          s.turn = s.hands[s.leader].length
            ? s.leader
            : s.hands[mate]?.length
              ? mate
              : next(s, s.leader);
          s.prev = null;
          s.pile = [];
          s.passed = [];
        }
        return;
      }
      s.pile = ids(m);
      s.prev = classify(s.pile, g, s.option, s.prev);
      s.leader = p;
      s.passed = [];
      if (s.prev.power) s.times *= 2;
      s.hands[p] = remove(s.hands[p], s.pile);
      if (!s.hands[p].length) {
        s.finish.push(p);
        if (!g) {
          s.over = score(ally(s, 0, p) ? 1 : -1);
          return;
        }
        if (s.finish.length === 3 || s.finish.includes((s.finish[0] + 2) % 4)) {
          s.up = 4 - s.finish.length;
          s.over = score(s.finish[0] % 2 ? -1 : 1);
          return;
        }
      }
      s.turn = next(s, p);
    },
    bot(s, ms) {
      if (s.bid) {
        const v = s.hands[s.turn].filter(
          (c: number) => strength(rank(c), false, 0) >= 12,
        ).length;
        return ms.includes("bid3") && v >= 6
          ? "bid3"
          : v >= 3 && ms.length > 1
            ? ms[1]
            : "bid0";
      }
      const plays = ms.filter((m) => m.startsWith("play:"));
      const size = s.hands[s.turn].length;
      if (!plays.length) return "pass";
      const win = plays.find((m) => ids(m).length === size);
      if (win) return win;
      if (s.prev && ally(s, s.turn, s.leader) && s.level) return "pass";
      return best(
        plays,
        (m) => {
          const a = classify(ids(m), g, s.option, s.prev)!;
          return a.size * 6 - a.value - (a.power ? 50 : 0);
        },
        s.level === 0 ? 18 : s.level === 1 ? 4 : 0.5,
      );
    },
    status: (s) =>
      s.bid
        ? t("叫分抢地主", "Bid for landlord")
        : g
          ? t("级牌 ", "Level ") +
            face(s.option) +
            t(" · 队友 2", " · Partner 2")
          : s.landlord === 0
            ? t("你是地主", "Landlord")
            : t("你是农民", "Farmer"),
    render(s) {
      const role = (p: number) =>
        g ? (p === 2 ? "◆ " : "") : p === s.landlord ? "♛ " : "";
      return (
        note(
          s.hands
            .map(
              (h: number[], i: number) =>
                role(i) +
                who(i) +
                " " +
                h.length +
                (s.passed.includes(i) ? t(" 过", " pass") : ""),
            )
            .join("　"),
        ) +
        (!g
          ? note(
              s.bid
                ? t("目前叫分 ", "High bid ") + s.high
                : t("底牌", "Bottom cards") + " · ×" + s.times,
            ) + (!s.bid ? hand(s.kitty) : "")
          : note(
              "♥ " +
                face(s.option) +
                (s.up ? t(" · 升级 +", " · Advance +") + s.up : ""),
            )) +
        (s.pile.length
          ? note(who(s.leader)) + hand(s.pile)
          : note(
              s.bid
                ? t("选择叫分", "Place your bid")
                : t("自由出牌", "Lead any combination"),
            )) +
        "<hr>" +
        hand(
          s.hands[0],
          (c) => (s.bid ? "none" : "c:" + c),
          (c) => (g && wild(c, s.option) ? "wild" : ""),
        ) +
        (s.bid
          ? row(...range(4).map((i) => btn("bid" + i, bidText(i))))
          : row(
              btn("pass", t("过", "Pass")),
              btn("submit", t("出牌", "Play"), "gold"),
            ))
      );
    },
  };
}
export const guandan = shed(true),
  doudizhu = shed(false);
