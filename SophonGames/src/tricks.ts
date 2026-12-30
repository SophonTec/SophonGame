import {
  type Game,
  type S,
  type Catalog,
  range,
  zeros,
  best,
  btn,
  row,
  note,
  t,
  score,
} from "./core.ts";
import { suits, suit, rank, deck, hand, remove } from "./deck.ts";
const seats = () => t("南 西 北 东", "South West North East").split(" ");
const cost = (i: number) => (i === 49 ? 13 : +(suit(i) === 2));
const sort = (a: number[]) => a.sort((x, y) => x - y);
function show(b: number) {
  return b < 0
    ? t("不叫", "Pass")
    : String(1 + Math.floor(b / 5)) + (suits[b % 5] || "NT");
}
function strength(c: number, s: S) {
  return (
    (suit(c) === s.trump ? 40 : suit(c) === suit(s.trick[0]) ? 20 : 0) + rank(c)
  );
}
function turn(s: S, p: number) {
  s.seat = p;
  s.turn =
    s.dummy != null && p % 2 === s.decl % 2
      ? s.decl % 2 === 0
        ? 0
        : s.decl
      : p;
}
function playMoves(s: S) {
  const a: number[] = s.hands[s.seat];
  if (s.phase === "pass") return a.map(String);
  if (s.phase === "bid") {
    const ms = range(35)
      .filter((i) => i > s.bid)
      .map((i) => "b" + i);
    if (s.bid >= 0 && (s.high + s.turn) % 2 !== s.doubled && s.doubled < 2)
      ms.push("double");
    return ["pass", ...ms];
  }
  if (s.hearts && !s.count && !s.trick.length) return ["0"];
  const follow = a.filter((c) => suit(c) === suit(s.trick[0]));
  if (follow.length) return follow.map(String);
  const legal = a.filter(
    (c) =>
      !s.hearts ||
      ((s.count || !cost(c)) && (s.broken || s.trick.length || suit(c) !== 2)),
  );
  return (legal.length ? legal : a).map(String);
}
function contract(s: S) {
  const n = 1 + Math.floor(s.bid / 5),
    tricks = s.won[s.decl] + s.won[s.dummy],
    over = tricks - 6 - n,
    d = 2 ** s.doubled;
  let points = 0;
  if (over < 0) {
    const k = -over;
    points = -(d === 1
      ? 50 * k
      : ((100 + 200 * Math.min(2, k - 1) + 300 * Math.max(0, k - 3)) * d) / 2);
  } else {
    const unit = s.trump < 2 ? 20 : 30,
      base = (n * unit + (s.trump === 4 ? 10 : 0)) * d;
    points =
      base +
      (base >= 100 ? 300 : 50) +
      (d === 1 ? 0 : 25 * d) +
      over * (d === 1 ? unit : d * 50) +
      (n === 6 ? 500 : n === 7 ? 1000 : 0);
  }
  s.total = points * (s.decl % 2 ? -1 : 1);
  s.over = score(s.total);
}
function play(s: S, m: string) {
  const p = s.seat;
  if (s.phase === "bid") {
    if (m === "pass") s.passes++;
    else {
      if (m === "double") s.doubled++;
      else {
        s.bid = +m.slice(1);
        s.high = p;
        s.doubled = 0;
        s.bids.push([p, s.bid]);
      }
      s.passes = 0;
    }
    s.auction.push([p, m]);
    turn(s, (p + 1) % 4);
    if (s.bid < 0 && s.passes === 4) s.over = ["全不叫", "Passed out"];
    if (s.bid >= 0 && s.passes === 3) {
      s.phase = "play";
      s.trump = s.bid % 5;
      s.decl = s.bids.find(
        ([j, b]: number[]) => j % 2 === s.high % 2 && b % 5 === s.trump,
      )[0];
      s.dummy = (s.decl + 2) % 4;
      turn(s, (s.decl + 1) % 4);
    }
    return;
  }
  const c = +m;
  s.hands[p] = remove(s.hands[p], [c]);
  if (s.phase === "pass") {
    s.selected.push(c);
    if (s.selected.length === 3) {
      const passes = s.hands.map((a: number[], i: number) =>
        i
          ? a
              .slice()
              .sort((x, y) => danger(y) - danger(x))
              .slice(0, 3)
          : s.selected,
      );
      s.hands = s.hands.map((a: number[], i: number) =>
        sort(remove(a, passes[i]).concat(passes[(i + 3) % 4])),
      );
      s.phase = "play";
      s.received = passes[3];
      turn(
        s,
        s.hands.findIndex((a: number[]) => a.includes(0)),
      );
    }
    return;
  }
  if (suit(c) === 2) s.broken = true;
  s.trick.push(c);
  if (s.trick.length < 4) {
    turn(s, (p + 1) % 4);
    return;
  }
  const win = best(s.trick as number[], (i) => strength(i, s)),
    leader = (p + 1 + s.trick.indexOf(win)) % 4;
  s.won[leader] += s.hearts
    ? s.trick.reduce((n: number, i: number) => n + cost(i), 0)
    : 1;
  s.previous = s.trick;
  s.trick = [];
  s.count++;
  turn(s, leader);
  if (s.count === 13) {
    if (s.hearts) {
      if (s.won.includes(26))
        s.won = s.won.map((n: number) => (n === 26 ? 0 : 26));
      s.over = score(Math.min(...s.won.slice(1)) - s.won[0]);
    } else contract(s);
  }
}
const danger = (c: number) =>
  rank(c) + cost(c) + +(suit(c) === 3 && rank(c) > 10) * 7;
function bot(s: S, ms: string[]) {
  if (s.phase === "bid") {
    const a: number[] = s.hands[s.seat],
      hcp = a.reduce((n, c) => n + Math.max(0, rank(c) - 8), 0);
    const suitList = range(4).map((i) => a.filter((c) => suit(c) === i).length);
    const k = Math.max(...suitList),
      tr = k <= 4 && hcp >= 15 ? 4 : suitList.lastIndexOf(k);
    const bid = Math.floor((hcp - 12) / 5) * 5 + tr;
    if (hcp >= 12 && ms.includes("b" + bid) && s.high !== s.turn)
      return "b" + bid;
    return "pass";
  }
  if (s.phase === "pass") return String(best(ms.map(Number), danger));
  if (!s.trick.length)
    return String(
      best(ms.map(Number), (c) => -rank(c) - cost(c), [15, 6, 1][s.level]),
    );
  const lead = best(s.trick as number[], (c) => strength(c, s)),
    partner = s.trick.indexOf(lead) === s.trick.length - 2;
  return String(
    best(
      ms.map(Number),
      (c) => {
        const take = strength(c, s) > strength(lead, s);
        if (s.hearts) return take ? -danger(c) : danger(c) + 20;
        return (
          (take && !partner ? 20 : 0) - rank(c) - (suit(c) === s.trump ? 4 : 0)
        );
      },
      [20, 5, 0.5][s.level],
    ),
  );
}
function tricks(hearts: boolean): Game {
  return {
    title: hearts ? ["红心大战", "Hearts"] : ["桥牌", "Bridge"],
    rules: hearts
      ? [
          "单局练习。开局依次选三张传给左家。梅花 2 先出，有同花须跟，首墩尽量不出分牌。红心破门后才能领出，除非只剩红心。每张红心 1 分，黑桃 Q 13 分，分低胜。收齐 26 分则其余各得 26 分。",
          "One deal. Pick three cards to pass left. Lead with 2♣. Follow suit. Avoid points on trick one. Do not lead hearts before they break unless forced. Each heart costs one and Q♠ costs 13. Low wins. Take all 26 to give each rival 26 instead.",
        ]
      : [
          "无局方单副定约桥牌。南北搭档，轮流叫更高定约或不叫，可加倍和再加倍。三次连续不叫后首攻，明手摊牌，庄家方需取得 6 加阶数的墩数。有同花须跟，王牌优先。南北坐庄时你操控两手。",
          "Single non-vulnerable deal. North and South partner. Bid higher, pass, double or redouble. Three passes close a bid. Dummy is exposed after the opening lead. Win six plus the level. Follow suit. Trump outranks plain suits. You play both hands when your side declares.",
        ],
    init() {
      const a = deck();
      return {
        hands: range(4).map(() => sort(a.splice(0, 13))),
        hearts,
        seat: 0,
        phase: hearts ? "pass" : "bid",
        auction: [],
        bids: [],
        passes: 0,
        high: -1,
        bid: -1,
        doubled: 0,
        count: 0,
        trick: [],
        previous: [],
        won: zeros(4),
        selected: [],
      };
    },
    moves: playMoves,
    apply: play,
    bot,
    status: (s) =>
      s.phase === "pass"
        ? t("选三张传给左家 ", "Pass three left ") + s.selected.length + "/3"
        : s.phase === "bid"
          ? t("轮到你叫牌", "Your bid")
          : seats()[s.seat] + t(" 出牌", " to play"),
    render(s) {
      const ns = seats(),
        auction = s.phase === "bid",
        revealed = s.dummy != null && (s.count || s.trick.length),
        active = s.turn === 0 && s.phase === "play" ? s.seat : 0;
      const bid = (m: string) =>
        m === "double" ? "×" : m === "pass" ? show(-1) : show(+m.slice(1));
      const table = s.trick.length ? s.trick : s.previous;
      let html = note(ns.map((v, i) => v + " " + s.won[i]).join("　"));
      if (!hearts)
        html += auction
          ? note(
              s.auction
                .slice(-8)
                .map(([p, m]: [number, string]) => ns[p] + " " + bid(m))
                .join("　") || t("南北搭档", "North & South"),
            )
          : note(
              ns[s.decl] +
                " " +
                show(s.bid) +
                "×".repeat(s.doubled) +
                (s.total == null ? "" : "　NS " + s.total),
            );
      if (revealed && s.dummy !== active)
        html +=
          note(t("明手 · ", "Dummy · ") + ns[s.dummy]) + hand(s.hands[s.dummy]);
      if (!auction && table.length)
        html +=
          note(
            s.trick.length
              ? ns[(s.seat - s.trick.length + 4) % 4] + t(" 领出", " leads")
              : t("上一墩", "Last trick"),
          ) + hand(table);
      if (s.phase === "pass") html += hand(s.selected);
      if (hearts && s.phase === "play" && !s.count)
        html += note(t("收到", "Received")) + hand(s.received);
      if (revealed && s.decl % 2 === 0 && active !== s.decl)
        html += note(ns[s.decl]) + hand(s.hands[s.decl]);
      html +=
        "<hr>" +
        note(ns[active]) +
        hand(s.hands[active], (c) => (auction ? "none" : String(c)));
      if (auction)
        html +=
          '<div class="bids">' +
          range(35)
            .map((i) => btn("b" + i, show(i)))
            .join("") +
          "</div>" +
          row(
            btn("pass", show(-1)),
            btn(
              "double",
              s.doubled ? t("再加倍", "Redouble") : t("加倍", "Double"),
            ),
          );
      return html;
    },
  };
}
export const trickGames: Catalog = {
  bridge: tricks(false),
  hearts: tricks(true),
};
