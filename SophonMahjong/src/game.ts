import {
  score,
  settle,
  settleDraw,
  suit,
  waits,
  transfer,
  indicators,
  type Rule,
  type Score,
} from "./scoring.ts";
import {
  advise,
  counts,
  shanten,
  sorted,
  types,
  unique,
  without,
  type Level,
  type View,
} from "./hand.ts";

export type Kind = "chow" | "pung" | "kong" | "concealed" | "added";
export interface Meld {
  kind: Kind;
  tiles: number[];
  from: number;
}
export interface Seat {
  hand: number[];
  melds: Meld[];
  river: number[];
  flowers: number[];
  points: number;
  won: boolean;
  missing: number;
  reach: number;
  ippatsu: boolean;
  thrown: number[];
  furiten: boolean;
  forbidden: number[];
}
export type Action = {
  kind: "win" | "pass" | "discard" | "reach" | Kind;
  tiles: number[];
};
export interface Event {
  seat: number;
  kind: Action["kind"] | "draw" | "empty";
  tile: number;
}
export interface Outcome {
  winner: number;
  from: number;
  tile: number;
  value: Score;
  self: boolean;
  robbed: boolean;
}
export interface Game {
  match?:import("./ladder.ts").Match;
  rule: Rule;
  direction: number;
  incoming: number[];
  dead: number[];
  sticks: number;
  kongs: number;
  replacement: boolean;
  flowerDraw: boolean;
  wins: Outcome[];
  kongPayments: number[][];
  seats: Seat[];
  wall: number[];
  turn: number;
  phase: "play" | "claim" | "end" | "exchange" | "missing";
  drawn: boolean;
  last: Event;
  result: Outcome | null;
  level: Level;
  log: Event[];
}
const act = (kind: Action["kind"], ...tiles: number[]): Action => ({
  kind,
  tiles,
});
export const indexOf = (options: Action[], a: Action) =>
  options.findIndex(
    (o) => o.kind === a.kind && o.tiles.join() === a.tiles.join(),
  );
export function deal(
  level: Level = "normal",
  random = Math.random,
  rule: Rule = "classic",
): Game {
  const wall = types
    .slice(0, rule === "sichuan" ? 27 : 34)
    .flatMap((t) => [t, t, t, t]);
  if (rule === "mcr") wall.push(34, 35, 36, 37, 38, 39, 40, 41);
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [wall[i], wall[j]] = [wall[j], wall[i]];
  }
  const dead = rule === "riichi" ? wall.splice(0, 14) : [];
  const seats: Seat[] = types
    .slice(0, 4)
    .map(() => ({
      hand: [],
      river: [],
      melds: [],
      flowers: [],
      points: rule === "riichi" ? 25000 : 0,
      won: false,
      missing: -1,
      reach: 0,
      ippatsu: false,
      thrown: [],
      furiten: false,
      forbidden: [],
    }));
  const g: Game = {
    rule,
    dead,
    kongs: 0,
    sticks: 0,
    replacement: false,
    flowerDraw: false,
    wins: [],
    kongPayments: [],
    direction: 1 + Math.floor(random() * 3),
    incoming: [],
    seats,
    wall,
    turn: 0,
    phase: "play",
    drawn: true,
    last: { seat: 0, kind: "draw", tile: -1 },
    result: null,
    level,
    log: [],
  };
  for (const p of seats) {
    while (p.hand.length < 13) {
      const t = wall.pop()!;
      if (t >= 34) p.flowers.push(t);
      else p.hand.push(t);
    }
    p.hand = sorted(p.hand);
  }
  draw(g, 0);
  if (rule === "sichuan") {
    g.phase = "exchange";
    g.seats[0].hand = sorted(g.seats[0].hand);
  }
  return g;
}
function record(g: Game, seat: number, kind: Event["kind"], tile: number) {
  g.last = { seat, kind, tile };
  if (kind !== "draw") g.log.push(g.last);
}
function draw(g: Game, seat: number, replacement = false) {
  while (g.seats[seat].won) seat = (seat + 1) % 4;
  g.turn = seat;
  const player = g.seats[seat];
  player.hand = sorted(player.hand);
  g.replacement = replacement;
  g.flowerDraw = false;
  if (!player.reach) player.furiten = false;
  player.forbidden = [];
  while (g.wall.length) {
    let t: number;
    if (replacement && g.rule === "riichi") {
      t = g.dead[g.kongs - 1];
      g.dead[g.kongs - 1] = g.wall.shift()!;
    } else t = (replacement || g.flowerDraw ? g.wall.shift() : g.wall.pop())!;
    if (t >= 34) {
      player.flowers.push(t);
      g.flowerDraw = true;
      g.replacement = false;
      continue;
    }
    player.hand.push(t);
    g.drawn = true;
    g.phase = "play";
    record(g, seat, "draw", -1);
    return;
  }
  g.phase = "end";
  record(g, seat, "empty", -1);
  settleDraw(g);
}
function kong(g: Game, seat: number, m: Meld) {
  g.kongs++;
  g.seats.forEach((s) => (s.ippatsu = false));
  if (g.rule === "sichuan") {
    g.seats.forEach((s, j) => {
      if (j === seat || s.won || (m.kind === "kong" && j !== m.from)) return;
      const n = m.kind === "added" ? 1 : 2;
      g.kongPayments.push([j, seat, n]);
      transfer(g, j, seat, n);
    });
  }
  draw(g, seat, true);
}
export function allowed(s: Seat) {
  const missing = s.hand.filter((t) => suit(t) === s.missing);
  return unique(
    missing.length
      ? missing
      : s.reach
        ? s.hand.slice(-1)
        : s.hand.filter((t) => !s.forbidden.includes(t)),
  );
}
function canKong(g: Game) {
  return !!g.wall.length && (g.rule !== "riichi" || g.kongs < 4);
}
export function plays(g: Game) {
  if (g.phase !== "play") return [];
  const { hand, melds } = g.seats[g.turn];
  const options: Action[] = [];
  if (g.drawn) {
    if (score(g, g.turn)) options.push(act("win"));
    const s = g.seats[g.turn];
    if (
      g.rule === "riichi" &&
      !s.reach &&
      s.points >= 1000 &&
      g.wall.length >= 4 &&
      melds.every((m) => m.kind === "concealed") &&
      shanten(hand, melds.length) <= 0
    ) {
      for (const t of unique(hand))
        if (waits(s, g.turn, without(hand, [t])).length)
          options.push(act("reach", t));
    }
    if (canKong(g) && !s.reach) {
      const c = counts(hand);
      for (const t of unique(hand)) {
        if (suit(t) === s.missing) continue;
        if (c[t] === 4) options.push(act("concealed", t, t, t, t));
        if (melds.some((m) => m.kind === "pung" && m.tiles[0] === t))
          options.push(act("added", t));
      }
    }
  }
  return options.concat(allowed(g.seats[g.turn]).map((t) => act("discard", t)));
}
export function claims(g: Game, i: number) {
  if (g.phase !== "claim" || g.turn === i || g.seats[i].won) return [];
  const { hand, reach, missing } = g.seats[i],
    t = g.last.tile;
  const options: Action[] = [];
  if (score(g, i)) options.push(act("win", t));
  if (
    g.last.kind !== "added" &&
    g.wall.length &&
    !reach &&
    suit(t) !== missing
  ) {
    const c = counts(hand);
    if (c[t] >= 3 && canKong(g)) options.push(act("kong", t, t, t));
    if (c[t] >= 2) options.push(act("pung", t, t));
    if (g.rule !== "sichuan" && (g.turn + 1) % 4 === i && t < 27) {
      for (let x = t - 2; x <= t; x++) {
        if (x < 0 || x % 9 > 6) continue;
        const rest = [x, x + 1, x + 2].filter((v) => v !== t);
        if (
          rest.every((v) => c[v]) &&
          (g.rule !== "riichi" ||
            without(hand, rest).some((v) => !swapBan(rest, t).includes(v)))
        )
          options.push(act("chow", ...rest));
      }
    }
  }
  return options;
}
function swapBan(rest: number[], t: number) {
  const banned = [t];
  if (rest[1] - rest[0] === 1) {
    const other = t === rest[0] - 1 ? t + 3 : t - 3;
    if (suit(t) === suit(other)) banned.push(other);
  }
  return banned;
}
function finish(g: Game, winners: number[]) {
  const self = winners[0] === g.turn,
    robbed = g.last.kind === "added";
  const tile = self ? g.seats[g.turn].hand.at(-1)! : g.last.tile;
  // Winning on the declaration discard prevents the riichi deposit.
  if (!self && g.rule === "riichi" && g.last.kind === "reach") {
    const source = g.seats[g.turn];
    source.reach = 0;
    source.ippatsu = false;
    source.points += 1000;
    g.sticks--;
  }
  const results = winners.map((winner) => ({
    winner,
    from: g.turn,
    tile,
    self,
    robbed,
    value: score(g, winner)!,
  }));
  if (!self) {
    if (!robbed) g.seats[g.turn].river.pop();
    else g.seats[g.turn].hand = without(g.seats[g.turn].hand, [tile]);
    // A shared discard has one physical owner. Other winners reference it by value.
    g.seats[winners[0]].hand.push(tile);
  }
  for (const result of results) {
    const i = result.winner;
    settle(g, i, result.value);
    g.seats[i].won = true;
    g.wins.push(result);
    g.result = result;
    record(g, i, "win", tile);
  }
  if (g.rule === "sichuan" && g.wins.length < 3)
    draw(g, ((winners.length === 1 ? winners[0] : g.turn) + 1) % 4);
  else g.phase = "end";
}
export function play(g: Game, a: Action) {
  if (indexOf(plays(g), a) < 0) throw new Error("Illegal play");
  const i = g.turn,
    s = g.seats[i],
    t = a.tiles[0];
  if (a.kind === "win") {
    finish(g, [i]);
    return;
  }
  if (a.kind === "reach") {
    s.reach = !s.thrown.length && !g.seats.some((p) => p.melds.length) ? 2 : 1;
    s.points -= 1000;
    g.sticks++;
    s.ippatsu = true;
  } else s.ippatsu = false;
  record(g, i, a.kind, t);
  if (a.kind === "added") {
    g.phase = "claim";
    return;
  }
  s.hand = sorted(without(s.hand, a.tiles));
  if (a.kind === "concealed") {
    s.melds.push({ kind: a.kind, tiles: a.tiles, from: i });
    kong(g, i, s.melds.at(-1)!);
  } else {
    s.river.push(t);
    s.thrown.push(t);
    g.phase = "claim";
  }
}

// Simultaneous invitations. Equal priorities go to the nearest seat in turn order.
export function resolve(g: Game, choices: (Action | undefined)[]) {
  if (g.phase !== "claim") throw new Error("No claim window");
  let best = 0,
    seat = -1;
  const winners: number[] = [];
  for (let n = 1; n <= 3; n++) {
    const i = (g.turn + n) % 4,
      a = choices[i];
    if (
      g.rule === "riichi" &&
      a?.kind !== "win" &&
      claims(g, i).some((o) => o.kind === "win")
    )
      g.seats[i].furiten = true;
    if (!a || a.kind === "pass") continue;
    if (indexOf(claims(g, i), a) < 0) throw new Error("Illegal claim");
    if (a.kind === "win") winners.push(i);
    const priority = a.kind === "win" ? 3 : a.kind === "chow" ? 1 : 2;
    if (priority > best) {
      best = priority;
      seat = i;
    }
  }
  const t = g.last.tile,
    source = g.seats[g.turn];
  if (best === 3) {
    finish(g, g.rule === "sichuan" ? winners : winners.slice(0, 1));
    return;
  }
  if (g.last.kind === "added") {
    source.hand = without(source.hand, [t]);
    const m = source.melds.find((m) => m.kind === "pung" && m.tiles[0] === t)!;
    m.kind = "added";
    m.tiles.push(t);
    kong(g, g.turn, m);
    return;
  }
  if (!best) {
    draw(g, (g.turn + 1) % 4);
    return;
  }
  const a = choices[seat]!,
    s = g.seats[seat];
  if (a.kind !== "chow" && a.kind !== "pung" && a.kind !== "kong")
    throw new Error("Invalid meld");
  g.seats.forEach((p) => (p.ippatsu = false));
  if (g.rule === "riichi")
    s.forbidden = a.kind === "chow" ? swapBan(a.tiles, t) : [t];
  g.replacement = false;
  source.river.pop();
  s.hand = without(s.hand, a.tiles);
  s.melds.push({ kind: a.kind, from: g.turn, tiles: sorted([...a.tiles, t]) });
  g.turn = seat;
  g.phase = "play";
  g.drawn = false;
  record(g, seat, a.kind, t);
  if (a.kind === "kong") kong(g, seat, s.melds.at(-1)!);
}

export function view(g: Game, i: number): View {
  const s = g.seats[i];
  const visible = counts([
    ...s.hand,
    ...(g.rule === "riichi" ? indicators(g) : []),
    ...g.seats.flatMap((p, j) => [
      ...p.river,
      ...p.melds.flatMap((m) =>
        m.kind === "concealed" && j !== i ? [] : m.tiles,
      ),
    ]),
  ]);
  if (g.rule === "sichuan")
    for (const t of types) if (t >= 27 || suit(t) === s.missing) visible[t] = 4;
  const risks = types.map((t) =>
    g.seats.reduce((sum, p, j) => {
      if (i === j || p.won || suit(t) === p.missing || p.thrown.includes(t))
        return sum;
      const danger = p.reach
        ? 3
        : Math.min(1, (p.melds.length * 3 + p.river.length) / 15);
      return sum + danger * (4 - visible[t]) * (t < 27 ? 1.1 : 0.6);
    }, 0),
  );
  return {
    hand: s.hand,
    open: s.melds.length,
    visible,
    risks,
    allowed: allowed(s),
  };
}
export function botPlay(g: Game, random = Math.random) {
  const options = plays(g);
  if (options[0].kind === "win") return options[0];
  if (options.length === 1) return options[0];
  const reach = options.filter((a) => a.kind === "reach");
  if (reach.length) {
    const tile = advise(
      { ...view(g, g.turn), allowed: reach.map((a) => a.tiles[0]) },
      g.level,
      random,
    ).tile;
    return act("reach", tile);
  }
  const v = view(g, g.turn),
    pick = advise(v, g.level, random);
  const kong = options.find(
    (a) =>
      a.kind !== "discard" &&
      shanten(
        without(v.hand, a.tiles),
        v.open + Number(a.kind === "concealed"),
      ) <= pick.distance,
  );
  return kong ?? act("discard", pick.tile);
}
export function botClaim(g: Game, i: number, random = Math.random) {
  const options = claims(g, i);
  if (!options.length || options[0].kind === "win") return options[0];
  const v = view(g, i);
  if ((g.rule === "riichi" || g.rule === "mcr") && !v.open) {
    const t = g.last.tile;
    const valueHonor = t >= 31 || t === 27 || t === i + 27;
    const flush = v.hand.every((x) => x >= 27 || suit(x) === suit(t));
    if (!valueHonor && !flush) return;
  }
  const before = shanten(v.hand, v.open);
  let best: Action | undefined,
    value = 0;
  for (const a of options) {
    const hand = without(v.hand, a.tiles);
    const after = shanten(hand, v.open + 1);
    const gain = before - after;
    const bonus = a.kind === "kong" ? 1 : a.kind === "pung" ? 0.5 : 0;
    const score =
      gain * 10 + bonus + (g.level === "easy" ? random() * 12 - 5 : 0);
    if (score > value) {
      value = score;
      best = a;
    }
  }
  return best;
}
export function respond(g: Game, human?: Action, random = Math.random) {
  resolve(g, [human, ...[1, 2, 3].map((i) => botClaim(g, i, random))]);
}
export function waiting(g: Game) {
  return (
    g.phase === "exchange" ||
    g.phase === "missing" ||
    (g.phase === "play"
      ? g.turn === 0
      : g.phase === "claim" && claims(g, 0).length > 0)
  );
}
