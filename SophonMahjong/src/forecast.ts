import {
  claims,
  plays,
  play,
  resolve,
  botClaim,
  view,
  type Action,
  type Game,
} from "./game.ts";
import { advise, shanten, without, sorted } from "./hand.ts";
import {
  bySuit,
  exchange,
  exchangePick,
  setMissing,
  missingPick,
} from "./sichuan.ts";
import { simulate } from "./compare.ts";
export function result(g: Game) {
  if (g.rule === "sichuan") {
    const high = Math.max(...g.seats.slice(1).map((s) => s.points));
    return g.seats[0].points > high ? 1 : g.seats[0].points === high ? 0.5 : 0;
  }
  return g.wins.some((x) => !x.winner) ? 1 : g.wins.length ? 0 : 0.5;
}
function shuffle(a: number[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function sample(g: Game) {
  const a = structuredClone(g);
  const others = a.seats.slice(1).filter((s) => !s.won);
  const unknown = a.dead
    .map((_, i) => i)
    .filter((i) => i < 4 || i % 2 === 1 || i > 4 + 2 * a.kongs);
  const pool = shuffle(
    [
      ...others.flatMap((s) => s.hand),
      ...a.wall.filter((x) => x < 34),
      ...unknown.map((i) => a.dead[i]),
    ].sort((x, y) => x - y),
  );
  for (const s of others) s.hand = sorted(pool.splice(0, s.hand.length));
  for (const i of unknown) a.dead[i] = pool.pop()!;
  a.wall = shuffle(pool.concat(a.wall.filter((x) => x >= 34)));
  return a;
}
type Choice = Action | { kind: "missing" | "exchange"; tiles: number[] };
export const decode = (m: string) => JSON.parse(m) as Choice;
function options(g: Game): Choice[] {
  if (g.phase === "claim")
    return [...claims(g, 0).slice(0, 2), { kind: "pass", tiles: [] }];
  if (g.phase === "missing")
    return [0, 1, 2].map((i) => ({ kind: "missing", tiles: [i] }));
  if (g.phase === "exchange") {
    const h = g.seats[0].hand,
      sets = [exchangePick(h)];
    for (const a of bySuit(h))
      for (let i = 0; i <= a.length - 3; i++)
        if (!sets.some((x) => x.join() === a.slice(i, i + 3).join()))
          sets.push(a.slice(i, i + 3));
    return sets.slice(0, 3).map((tiles) => ({ kind: "exchange", tiles }));
  }
  const all = plays(g),
    v = view(g, 0),
    list = all.filter((a) => a.kind !== "discard").slice(0, 2);
  while (list.length < 3 && v.allowed?.length) {
    const { tile } = advise(v);
    list.push({ kind: "discard", tiles: [tile] });
    v.allowed = v.allowed.filter((x) => x !== tile);
  }
  return list;
}
function claim(g: Game, first?: Action) {
  const choices = g.seats.map((_, i) =>
    i === 0 && first
      ? first.kind === "pass"
        ? undefined
        : first
      : botClaim(g, i),
  );
  resolve(g, choices);
}
function next(g: Game) {
  const all = plays(g),
    s = g.seats[g.turn];
  if (all[0].kind !== "discard") return all[0];
  return all
    .map((a) => ({
      a,
      value:
        shanten(without(s.hand, a.tiles), s.melds.length) +
        Math.random() * 0.95,
    }))
    .sort((a, b) => a.value - b.value)[0].a;
}
export function analyse(g: Game, n = 32) {
  return simulate(
    options(g).map((a) => JSON.stringify(a)),
    () => sample(g),
    (a, m) => {
      const first = decode(m);
      if (first.kind === "exchange") exchange(a, first.tiles);
      if (a.phase === "missing")
        setMissing(
          a,
          first.kind === "missing"
            ? first.tiles[0]
            : missingPick(a.seats[0].hand),
        );
      else if (a.phase === "claim") claim(a, first as Action);
      else play(a, first as Action);
      for (let i = 0; i < 340 && a.phase !== "end"; i++) {
        if (a.phase === "claim") claim(a);
        else play(a, next(a));
      }
      return a.phase === "end" ? result(a) : undefined;
    },
    n,
  );
}
