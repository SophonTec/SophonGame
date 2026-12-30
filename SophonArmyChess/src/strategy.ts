import {
  BOMB,
  ENGINEER,
  FLAG,
  MINE,
  UNKNOWN,
  camp,
  cells,
  col,
  duel,
  hq,
  moves,
  opposite,
  placement,
  rank,
  row,
  totals,
  view,
  type Game,
  type Level,
  type Mode,
  type Move,
  type Side,
} from "./game.ts";

// Only information available from this side of the table enters the evaluation.
// Track possible ranks by following each opposing counter through public battles.
export function observe(g: Game, side: Side) {
  const board = view(g, side);
  const intel = cells.map((i) =>
    totals.flatMap((n, r) => (n && placement(r, i) ? [r] : [])),
  );
  if (g.mode === "hidden")
    for (const e of g.log) {
      const { from, to } = e;
      if (e.side !== side) {
        const bent =
          row(from) !== row(to) &&
          col(from) !== col(to) &&
          !(camp(from) || camp(to));
        intel[to] = intel[from].filter(
          (r) =>
            r < MINE &&
            (!bent || r === ENGINEER) &&
            (!e.target || duel(-side * r, e.target) * side < 0),
        );
        intel[from] = [];
      } else if (e.target && e.result * side < 0) {
        intel[to] = intel[to].filter(
          (r) => duel(e.piece, -side * r) * side < 0,
        );
      }
    }
  const recent = g.log
    .slice(-12)
    .filter((e) => e.side === side)
    .map(({ from, to }) => ({ from, to }));
  return { board, intel, mode: g.mode, recent, side };
}
type Info = ReturnType<typeof observe>;
const value = [0, 26, 13, 18, 24, 34, 45, 58, 76, 100, 51, 27, 10000];
function exchange(a: number, d: number) {
  const survivor = duel(a, d);
  return (
    (survivor !== d ? value[rank(d)] : 0) -
    (survivor !== a ? value[rank(a)] : 0)
  );
}
function advance(b: number[], s: Side) {
  const flag = b.indexOf(-s * FLAG);
  const targets = flag >= 0 ? [flag] : s === 1 ? [1, 3] : [56, 58];
  return (i: number) =>
    Math.min(
      ...targets.map(
        (j) => Math.abs(row(j) - row(i)) + Math.abs(col(j) - col(i)),
      ),
    );
}
function apply(b: number[], m: Move) {
  const copy = b.slice();
  copy[m.to] = duel(copy[m.from], copy[m.to]);
  copy[m.from] = 0;
  return copy;
}
// Bounded recapture search. Face-down pieces stay opaque and block movement.
function reply(b: number[], side: Side, mode: Mode, depth: number): number {
  let best = 0;
  for (const m of moves(b, side, mode)) {
    const { from, to } = m;
    if (from === to || !b[to]) continue;
    let score = exchange(b[from], b[to]);
    if (score <= best) continue;
    if (score > 9000) return score;
    if (depth > 1)
      score -= reply(apply(b, m), opposite(side), mode, depth - 1) * 0.8;
    best = Math.max(best, score);
  }
  return best;
}
function riskMap(info: Info) {
  const b = info.board.map((v, i) =>
    rank(v) === UNKNOWN
      ? -info.side * (info.intel[i].length === 1 ? info.intel[i][0] : 2)
      : v,
  );
  const risks = cells.map(() => [] as number[]);
  for (const { from, to } of moves(b, opposite(info.side), info.mode)) {
    if (from !== to) risks[to].push(from);
  }
  return risks;
}
export function choose(info: Info, level: Level, rng = Math.random, subset?:Move[]) {
  const { mode, board: b, side, recent, intel } = info;
  const options = subset ?? moves(b, side, mode);
  if (!options.length) throw Error("No available moves");
  const distance = advance(b, side);
  const risks = riskMap(info);
  const hard = level === "hard";
  const unknown = mode === "hidden";
  function scoreMove(m: Move) {
    const { from, to } = m;
    if (from === to) return level === "easy" ? 35 + rng() * 10 : 6 + rng() * 6;
    const a = b[from],
      r = rank(a),
      d = b[to];
    if (rank(d) === FLAG) return 100000;
    const attack = !!d;
    let score =
      (distance(from) - distance(to)) * 1.5 +
      (camp(to) ? 2 : 0) -
      (camp(from) ? 1 : 0);
    if (mode !== "flip" && hq(to) && !attack) score -= value[r] * 0.7;
    if (distance(to) === 1) score += 9;
    if (distance(from) === 1) score -= 8;
    if (rank(d) === UNKNOWN) {
      const possible = intel[to].length
        ? intel[to].filter((x) => x !== FLAG || !b.includes(-side * FLAG))
        : [2, 3, 4, 5, 6];
      let avg = 0,
        weight = 0;
      for (const x of possible) {
        const n = totals[x];
        weight += n;
        avg += n * (x === FLAG ? 230 : exchange(a, -side * x));
      }
      score += avg / weight + 6;
      if (possible.includes(MINE) && r === ENGINEER) score += 16;
      if (
        possible.length === 1 &&
        possible[0] === MINE &&
        r !== ENGINEER &&
        r !== BOMB
      )
        score -= 80;
    } else if (attack) score += exchange(a, d);
    if (unknown) {
      const exposure = (i: number) =>
        risks[i].reduce((danger, j) => {
          const possible = intel[j].filter((x) => x < MINE);
          const take =
            possible.reduce(
              (n, x) => n + Math.max(0, exchange(-side * x, a)),
              0,
            ) / Math.max(1, possible.length);
          return Math.max(danger, take);
        }, 0);
      score += (exposure(from) - exposure(to)) * (hard ? 0.7 : 0.35);
      if (r === BOMB && !attack) score -= 2;
    } else if (level !== "easy") {
      score -=
        reply(apply(b, m), opposite(side), mode, hard ? 2 : 1) *
        (hard ? 0.98 : 0.72);
    }
    for (const prev of recent) {
      if (prev.to === from && prev.from === to) score -= 12;
      if (prev.from === from && prev.to === to) score -= 18;
    }
    return score + rng() * (level === "easy" ? 48 : level === "normal" ? 9 : 2);
  }
  return options
    .map((m) => ({ m, value: scoreMove(m) }))
    .sort((x, y) => y.value - x.value)[0].m;
}
export function suggest(g: Game, level: Level = g.level, random = Math.random) {
  return choose(observe(g, g.turn), level, random);
}
