// Signed pieces, red at the bottom. IDs 1 through 9 are in increasing rank order.
export const ENGINEER = 1,
  MARSHAL = 9,
  BOMB = 10,
  MINE = 11,
  FLAG = 12,
  UNKNOWN = 13,
  DOWN = 14;
export const totals = [0, 3, 3, 3, 2, 2, 2, 2, 1, 1, 2, 3, 1];
export const modes = ["hidden", "open", "flip"] as const;
export const levels = ["easy", "normal", "hard"] as const;
export type Mode = (typeof modes)[number];
export type Level = (typeof levels)[number];
export type Side = 1 | -1;
export type Move = { from: number; to: number };
export type Finish = "flag" | "blocked" | "repeat" | "quiet" | "resign";
export interface Entry extends Move {
  side: Side;
  piece: number;
  target: number;
  result: number;
  reveal: Side[];
}
export interface Game {
  match?:import("./ladder.ts").Match;
  mode: Mode;
  level: Level;
  setup: boolean;
  board: number[];
  down: boolean[];
  turn: Side;
  log: Entry[];
  seen: string[];
  quiet: number;
  finish?: Finish;
  winner?: Side | 0;
}
export const cells = Array.from({ length: 60 }, (_, i) => i);
export const col = (i: number) => i % 5;
export const row = (i: number) => Math.floor(i / 5);
export const at = (i: number) => "ABCDE"[col(i)] + (12 - row(i));
export const camp = (i: number) =>
  [11, 13, 17, 21, 23, 36, 38, 42, 46, 48].includes(i);
export const hq = (i: number) => [1, 3, 56, 58].includes(i);
export const opposite = (s: Side): Side => (s === 1 ? -1 : 1);
export const sideOf = (v: number): Side => (v > 0 ? 1 : -1);
export const rank = Math.abs;
export const tracks: number[][] = cells.map(() => []);
export const roads: number[][] = cells.map(() => []);
export const edges: { i: number; j: number; rail: boolean }[] = [];
for (const i of cells)
  for (let j = i + 1; j < 60; j++) {
    const dr = row(j) - row(i),
      dc = Math.abs(col(i) - col(j));
    if (dr > 1 || dc > 1) continue;
    if (dr && dc && !camp(i) && !camp(j)) continue;
    if (row(i) === 5 && row(j) === 6 && col(i) % 2) continue;
    const rail =
      (!dr && [1, 5, 6, 10].includes(row(i))) ||
      (!dc &&
        row(i) >= 1 &&
        row(j) <= 10 &&
        ([0, 4].includes(col(i)) || row(i) === 5));
    edges.push({ i, j, rail });
    roads[i].push(j);
    roads[j].push(i);
    if (rail) {
      tracks[i].push(j);
      tracks[j].push(i);
    }
  }
export function destinations(b: number[], from: number, mode: Mode): number[] {
  const man = b[from],
    r = rank(man);
  if (!man || r >= MINE || (mode !== "flip" && hq(from))) return [];
  const ok = (j: number) =>
    !b[j] || (b[j] !== DOWN && man * b[j] < 0 && !camp(j));
  const out = roads[from].filter(ok);
  if (!tracks[from].length) return out;
  if (r === ENGINEER) {
    const visited = new Set([from]),
      queue = [from];
    for (const i of queue)
      for (const j of tracks[i]) {
        if (visited.has(j)) continue;
        visited.add(j);
        if (ok(j) && !out.includes(j)) out.push(j);
        if (!b[j]) queue.push(j);
      }
  } else {
    for (const first of tracks[from]) {
      const step = first - from;
      for (let i = first; !b[i] && tracks[i].includes(i + step); i += step) {
        if (ok(i + step)) out.push(i + step);
      }
    }
  }
  return out;
}
export function moves(b: number[], side: Side, mode: Mode) {
  const all: Move[] = [];
  for (const from of cells) {
    if (b[from] === DOWN) all.push({ from, to: from });
    else if (side * b[from] > 0)
      for (const to of destinations(b, from, mode)) all.push({ from, to });
  }
  return all;
}
// Returns the signed survivor on the contested square.
export function duel(a: number, d: number) {
  if (!d) return a;
  const x = rank(a),
    y = rank(d);
  if (x === BOMB || y === BOMB || x === y) return 0;
  if (y === FLAG || (y === MINE && x === ENGINEER)) return a;
  return x > y ? a : d;
}
export function placement(r: number, i: number) {
  const depth = Math.min(row(i), 11 - row(i));
  if (camp(i)) return false;
  if (r === FLAG) return hq(i);
  if (r === MINE) return depth < 2;
  if (r === BOMB) return depth !== 5;
  return true;
}
function shuffle<T>(a: T[], rng: () => number) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const units = totals.flatMap((count, r) => Array<number>(count).fill(r));
export function arrange(rng = Math.random, guard = true) {
  const a = Array<number>(30).fill(0);
  const put = (r: number, spots: number[]) => {
    const i = shuffle(
      spots.filter((i) => !a[i] && !camp(i) && placement(r, i)),
      rng,
    )[0];
    a[i] = r;
    return i;
  };
  const home = put(FLAG, [1, 3]);
  const all = cells.slice(0, 30);
  if (guard) {
    a[home + 5] = MINE;
    put(MINE, [home - 1, home + 1]);
    put(MINE, all);
  } else for (let i = 0; i < 3; i++) put(MINE, all);
  const reserve = 4 - home;
  if (!a[reserve]) a[reserve] = 2;
  put(BOMB, all);
  put(BOMB, all);
  if (guard) {
    put(9, [10, 15, 20, 14, 19, 24, 25, 26, 28, 29]);
    put(8, [10, 15, 20, 14, 19, 24, 25, 26, 28, 29]);
  }
  const rest = shuffle(
    totals.flatMap((n, r) =>
      Array<number>(r ? n - a.filter((x) => x === r).length : 0).fill(r),
    ),
    rng,
  );
  for (const i of all) if (!camp(i) && !a[i]) a[i] = rest.pop()!;
  return a;
}
export function create(
  mode: Mode = "hidden",
  level: Level = "normal",
  rng = Math.random,
): Game {
  const flip = mode === "flip";
  const bag = shuffle(units.concat(units.map((x) => -x)), rng);
  const board = flip
    ? cells.map((i) => (camp(i) ? 0 : bag.pop()!))
    : arrange(rng, level !== "easy")
        .map((x) => (x ? -x : 0))
        .concat(arrange(rng).reverse());
  const g: Game = {
    mode,
    level,
    setup: !flip,
    turn: 1,
    board,
    down: cells.map((i) => flip && !camp(i)),
    log: [],
    seen: [],
    quiet: 0,
  };
  if (flip) g.seen = [key(g)];
  return g;
}
export function swap(g: Game, i: number, j: number) {
  if (!g.setup || !(g.board[i] > 0 && g.board[j] > 0)) return false;
  if (!placement(g.board[i], j) || !placement(g.board[j], i)) return false;
  [g.board[i], g.board[j]] = [g.board[j], g.board[i]];
  return true;
}
export function start(g: Game) {
  if (!g.setup) throw Error("Already started");
  g.setup = false;
  g.seen = [key(g)];
}
export function positions(g: Game) {
  return g.mode === "flip"
    ? g.board.map((x, i) => (g.down[i] ? DOWN : x))
    : g.board.slice();
}
export function view(g: Game, side: Side): number[] {
  const b = positions(g);
  if (g.mode === "flip" || (!g.setup && g.mode === "open")) return b;
  const revealed = !b.includes(-side * MARSHAL);
  return b.map((v) =>
    side * v >= 0 || (revealed && rank(v) === FLAG) ? v : -side * UNKNOWN,
  );
}
function key(g: Game) {
  return g.turn + "|" + positions(g).join(",");
}
export function play(g: Game, m: Move) {
  const { from, to } = m,
    side = g.turn;
  if (
    g.finish ||
    g.setup ||
    !moves(positions(g), side, g.mode).some(
      (x) => x.from === from && x.to === to,
    )
  )
    throw Error("Illegal move");
  const piece = g.board[from],
    target = from === to ? 0 : g.board[to];
  const result = duel(piece, target);
  const reveal = [piece, target]
    .filter((x) => rank(x) === MARSHAL && x !== result)
    .map(sideOf);
  if (from === to) g.down[to] = false;
  else {
    g.board[from] = 0;
    g.board[to] = result;
  }
  g.log.push({ from, to, side, piece, target, result, reveal });
  g.turn = opposite(side);
  if (target || from === to) {
    g.quiet = 0;
    g.seen = [];
  } else g.quiet++;
  const stamp = key(g);
  g.seen.push(stamp);
  if (rank(target) === FLAG) {
    g.finish = "flag";
    g.winner = side;
  } else if (!moves(positions(g), g.turn, g.mode).length) {
    g.finish = "blocked";
    g.winner = side;
  } else if (g.seen.filter((x) => x === stamp).length >= 3) {
    g.finish = "repeat";
    g.winner = 0;
  } else if (g.quiet >= 80) {
    g.finish = "quiet";
    g.winner = 0;
  }
}
export function validSave(g: Game) {
  if (
    !g ||
    !modes.includes(g.mode) ||
    !levels.includes(g.level) ||
    ![1, -1].includes(g.turn) ||
    typeof g.setup !== "boolean" ||
    (g.setup && g.mode === "flip")
  )
    return false;
  if (
    g.board.length !== 60 ||
    g.down.length !== 60 ||
    !Array.isArray(g.log) ||
    !Array.isArray(g.seen) ||
    !Number.isInteger(g.quiet)
  )
    return false;
  if (
    g.finish !== undefined &&
    (!["blocked", "flag", "resign", "quiet", "repeat"].includes(g.finish) ||
      ![-1, 0, 1].includes(g.winner!))
  )
    return false;
  const unit = (v: number) => Number.isInteger(v) && rank(v) <= FLAG;
  return (
    cells.every(
      (i) =>
        unit(g.board[i]) &&
        typeof g.down[i] === "boolean" &&
        (!g.down[i] || (g.mode === "flip" && !!g.board[i])),
    ) &&
    g.log.every(
      (e) =>
        cells.includes(e.from) &&
        cells.includes(e.to) &&
        unit(e.piece) &&
        unit(e.target) &&
        unit(e.result) &&
        [1, -1].includes(e.side) &&
        Array.isArray(e.reveal) &&
        e.reveal.every((v) => [1, -1].includes(v)),
    )
  );
}
