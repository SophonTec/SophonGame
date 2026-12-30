import J from "@kobalab/majiang-core";
import {
  analyzeMcrHand,
  type McrStructureTile,
  type McrDeclaredMeld,
  type McrSuitedTile,
} from "miaoda-game-mcr-mahjong-analysis-core";
import { counts, types, win } from "./hand.ts";
import type { Game, Seat } from "./game.ts";

export type Rule = "classic" | "sichuan" | "riichi" | "mcr";
export interface Score {
  points: number;
  fan: number;
  fu?: number;
  names: string[];
  deltas?: number[];
}
export const suit = (t: number) => Math.floor(t / 9);
const jp = (t: number) =>
  t < 27 ? "mps"[suit(t)] + (1 + (t % 9)) : "z" + "1234765"[t - 27];
const direction = (from: number, i: number) => " +=-"[(from - i + 4) % 4];
function japanese(s: Seat, i: number, hand: number[]) {
  const packs = s.melds.map((m) => {
    const tile = jp(m.tiles[0]),
      dir = direction(m.from, i);
    if (m.kind === "chow")
      return (
        tile +
        "-" +
        m.tiles
          .slice(1)
          .map((t) => jp(t)[1])
          .join("")
      );
    const three = tile + tile[1].repeat(2);
    return m.kind === "concealed"
      ? three + tile[1]
      : m.kind === "kong"
        ? three + tile[1] + dir
        : m.kind === "added"
          ? three + dir + tile[1]
          : three + dir;
  });
  return J.Shoupai.fromString([hand.map(jp).join(""), ...packs].join(","));
}
export function waits(s: Seat, i: number, hand = s.hand) {
  const p = japanese(s, i, hand);
  if (J.Util.xiangting(p) !== 0) return [];
  const w = J.Util.tingpai(p);
  const c = counts([...hand, ...s.melds.flatMap((m) => m.tiles)]);
  return types.filter((t) => c[t] < 4 && w.includes(jp(t)));
}
export function indicators(g: Game, hidden = false) {
  return Array.from(
    { length: 1 + g.kongs },
    (_, i) => g.dead[4 + i * 2 + Number(hidden)],
  );
}
const mcrTile = (t: number) =>
  (t < 27
    ? String((t % 9) + 1) + "mps"[suit(t)]
    : "ESWNCFP"[t - 27]) as McrStructureTile;
export function scValue(s: Seat, hand: number[], extra: string[] = []): Score {
  const all = hand.concat(s.melds.flatMap((m) => m.tiles));
  const c = counts(hand),
    names: string[] = [];
  let fan = 0;
  if (!s.melds.length && c.every((n) => n % 2 === 0)) {
    fan += 2;
    names.push("七对");
  } else if (
    c.every((n) => n === 0 || n === 2 || n === 3) &&
    c.filter((n) => n === 2).length === 1
  ) {
    fan++;
    names.push("碰碰胡");
  }
  if (all.every((t) => suit(t) === suit(all[0]))) {
    fan += 2;
    names.push("清一色");
  }
  for (const n of counts(all))
    if (n === 4) {
      fan++;
      names.push("根");
    }
  fan += extra.length;
  names.push(...extra);
  return {
    points: 2 ** Math.min(fan, 4),
    fan,
    names: names.length ? names : ["平胡"],
  };
}
export function score(g: Game, i: number): Score | null {
  const s = g.seats[i],
    self = g.turn === i,
    tile = self ? s.hand.at(-1)! : g.last.tile;
  const full = self ? s.hand : [...s.hand, tile];
  const robbed = !self && g.last.kind === "added";
  if (g.rule === "mcr") {
    const declaredMelds = s.melds.map((m): McrDeclaredMeld => {
      const tile = mcrTile(m.tiles[0]);
      if (m.kind === "chow")
        return {
          kind: "sequence",
          tiles: m.tiles.map(mcrTile) as [
            McrSuitedTile,
            McrSuitedTile,
            McrSuitedTile,
          ],
        };
      if (m.kind === "pung") return { kind: "triplet", tile };
      return {
        kind: "kong",
        tile,
        exposure: m.kind === "concealed" ? "concealed" : "melded",
      };
    });
    const publicCount = g.seats
      .flatMap((p) =>
        p.river.concat(
          p.melds.flatMap((m) => (m.kind === "concealed" ? [] : m.tiles)),
        ),
      )
      .filter((t) => t === tile).length;
    const r = analyzeMcrHand({
      concealedTilesBeforeWin: full.slice(0, -1).map(mcrTile),
      winningTile: mcrTile(tile),
      declaredMelds,
      roundWind: "E",
      seatWind: (["E", "S", "W", "N"] as const)[i],
      event: {
        source: robbed
          ? "robbed-kong"
          : !self
            ? "discard"
            : g.replacement
              ? "kong-replacement"
              : g.flowerDraw
                ? "flower-replacement"
                : "wall",
        flowerCount: s.flowers.length,
        lastCopy: !robbed && publicCount === (self ? 3 : 4),
        lastWallEvent:
          !g.wall.length &&
          !robbed &&
          !(self && (g.replacement || g.flowerDraw)),
      },
    });
    if (!r.ok || r.analysis.nonFlowerTotal < 8) return null;
    return {
      points: r.analysis.total,
      fan: r.analysis.total,
      names: r.analysis.occurrences.map((o) => o.name),
    };
  }
  const shape = win(full, s.melds.length);
  if (!shape) return null;
  if (g.rule === "riichi") {
    if (!self && (s.furiten || waits(s, i).some((t) => s.thrown.includes(t))))
      return null;
    const param = J.Util.hule_param({
      menfeng: i,
      lizhi: s.reach,
      yifa: s.ippatsu,
      qianggang: robbed,
      lingshang: self && g.replacement,
      tianhu:
        self && !s.thrown.length && !g.seats.some((p) => p.melds.length)
          ? i === 0
            ? 1
            : 2
          : 0,
      haidi:
        g.wall.length || robbed || (self && g.replacement) ? 0 : self ? 1 : 2,
      baopai: indicators(g).map(jp),
      fubaopai: s.reach ? indicators(g, true).map(jp) : null,
      lizhibang: g.sticks,
    });
    const r = J.Util.hule(
      japanese(s, i, s.hand),
      self ? null : jp(tile) + direction(g.turn, i),
      param,
    );
    if (!r?.defen) return null;
    return {
      points: r.defen,
      fan: r.fanshu || 0,
      fu: r.fu,
      names: r.hupai.map((h) => h.name),
      deltas: r.fenpei,
    };
  }
  if (g.rule === "sichuan") {
    if (full.some((t) => suit(t) === s.missing)) return null;
    return scValue(
      s,
      full,
      robbed ? ["抢杠胡"] : g.replacement ? [self ? "杠上花" : "杠上炮"] : [],
    );
  }
  return {
    points: 1,
    fan: 0,
    names: [{ normal: "四组一对", orphans: "十三幺", pairs: "七对" }[shape]],
  };
}
export function transfer(g: Game, from: number, to: number, amount: number) {
  g.seats[from].points -= amount;
  g.seats[to].points += amount;
}
export function settle(g: Game, i: number, value: Score) {
  if (value.deltas) {
    g.seats.forEach((p, j) => (p.points += value.deltas![j]));
    g.sticks = 0;
    return;
  }
  for (let j = 0; j < 4; j++) {
    if (j === i || g.seats[j].won) continue;
    const pays = i === g.turn || j === g.turn;
    transfer(g, j, i, (g.rule === "mcr" ? 8 : 0) + (pays ? value.points : 0));
  }
}
export function settleDraw(g: Game) {
  if (g.rule === "riichi") {
    const ready = g.seats.map((s, i) => waits(s, i).length > 0);
    const n = ready.filter(Boolean).length;
    if (n && n < 4)
      g.seats.forEach(
        (s, i) => (s.points += ready[i] ? 3000 / n : -3000 / (4 - n)),
      );
  }
  if (g.rule !== "sichuan") return;
  const values = g.seats.map((s) => {
    if (s.won) return -2;
    if (s.hand.some((t) => suit(t) === s.missing)) return -1;
    const c = counts(s.hand.concat(s.melds.flatMap((m) => m.tiles)));
    let best = 0;
    for (let t = 0; t < 27; t++) {
      const full = [...s.hand, t];
      if (c[t] < 4 && suit(t) !== s.missing && win(full, s.melds.length))
        best = Math.max(best, scValue(s, full).points);
    }
    return best;
  });
  for (const [from, to, n] of g.kongPayments)
    if ([-1, 0].includes(values[to])) transfer(g, to, from, n);
  values.forEach((v, i) =>
    values.forEach((w, j) => {
      if (v === -1 && w >= 0) transfer(g, i, j, 16);
      if (v === 0 && w > 0) transfer(g, i, j, w);
    }),
  );
}
