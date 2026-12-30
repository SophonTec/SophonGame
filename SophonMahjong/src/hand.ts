// 0–8 characters, 9–17 circles, 18–26 bamboo, then E S W N red green white.
export const types = Array.from({ length: 34 }, (_, t) => t);
export const sorted = (tiles: number[]) => [...tiles].sort((a, b) => a - b);
export const unique = (tiles: number[]) => [...new Set(tiles)];
export function counts(tiles: number[]) {
  const n = types.map(() => 0);
  for (const t of tiles) n[t]++;
  return n;
}
export function without(hand: number[], tiles: number[]) {
  const left = hand.slice();
  for (const t of tiles) {
    const i = left.indexOf(t);
    if (i < 0) throw new Error("Missing tile");
    left.splice(i, 1);
  }
  return left;
}
const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

// A suited block can contribute completed groups, partial groups and up to
// one head. Cache the Pareto frontier for each block, independent of seat.
type Form = [sets: number, partial: number, pair: number];
const cache = new Map<number, Form[]>();
function blocks(c: number[]): Form[] {
  let key = c.length;
  for (const v of c) key = key * 5 + v;
  const memo = cache.get(key);
  if (memo) return memo;
  const i = c.findIndex((x) => x > 0);
  if (i < 0) return [[0, 0, 0]];
  const result: Form[] = [];
  function use(idx: number[], m: number, p: number, h: number) {
    for (const j of idx) c[j]--;
    for (const [a, b, d] of blocks(c)) {
      const x = a + m,
        y = b + p,
        z = d + h;
      if (
        z > 1 ||
        x > 4 ||
        y > 4 ||
        result.some(([u, v, w]) => w === z && u >= x && v >= y)
      )
        continue;
      for (let j = result.length - 1; j >= 0; j--) {
        const [u, v, w] = result[j];
        if (w === z && u <= x && v <= y) result.splice(j, 1);
      }
      result.push([x, y, z]);
    }
    for (const j of idx) c[j]++;
  }
  if (c[i] >= 3) use([i, i, i], 1, 0, 0);
  if (c[i] >= 2) {
    use([i, i], 0, 1, 0);
    use([i, i], 0, 0, 1);
  }
  if (c.length === 9) {
    if (c[i + 1] && c[i + 2]) use([i, i + 1, i + 2], 1, 0, 0);
    if (c[i + 1]) use([i, i + 1], 0, 1, 0);
    if (c[i + 2]) use([i, i + 2], 0, 1, 0);
  }
  use([i], 0, 0, 0);
  if (cache.size > 40000) cache.clear();
  cache.set(key, result);
  return result;
}

function distance(c: number[], open: number) {
  let best = 8;
  if (!open) {
    const pairs = c.reduce((s, n) => s + Math.floor(n / 2), 0);
    const singles = orphans.filter((t) => c[t] > 0).length;
    best = Math.min(
      6 - pairs,
      13 - singles - Number(orphans.some((t) => c[t] >= 2)),
    );
  }
  const forms = [0, 9, 18, 27].map((i) => blocks(c.slice(i, i + 9)));
  function merge(i: number, m: number, p: number, h: number) {
    if (i === 4) {
      best = Math.min(best, 8 - 2 * m - Math.min(p, 4 - m) - h);
      return;
    }
    for (const [a, b, d] of forms[i])
      if (h + d < 2 && m + a <= 4) merge(i + 1, m + a, p + b, h + d);
  }
  merge(0, open, 0, 0);
  return best;
}
export const shanten = (hand: number[], open = 0) =>
  distance(counts(hand), open);
export function win(hand: number[], open = 0) {
  if (hand.length !== 14 - 3 * open || shanten(hand, open) !== -1) return null;
  const c = counts(hand);
  if (!open && orphans.every((t) => c[t])) return "orphans";
  if (!open && c.every((n) => n % 2 === 0)) return "pairs";
  return "normal";
}

export type Level = "easy" | "normal" | "hard";
export interface View {
  allowed?: number[];
  hand: number[];
  open: number;
  visible: number[]; // public exposed tiles, discards and this player's own tiles
  risks: number[]; // discard risk estimate from public information only
}
export function advances(hand: number[], open: number, visible: number[]) {
  const c = counts(hand);
  const before = distance(c, open);
  const improvements = types.filter((t) => {
    if (visible[t] >= 4) return false;
    c[t]++;
    const after = distance(c, open);
    c[t]--;
    return after < before;
  });
  return {
    distance: before,
    improvements,
    amount: improvements.reduce((sum, t) => sum + 4 - visible[t], 0),
  };
}
export function advise(v: View, level: Level = "hard", random = Math.random) {
  const c = counts(v.hand);
  return (v.allowed ?? unique(v.hand))
    .map((tile) => {
      const left = without(v.hand, [tile]);
      const details = advances(left, v.open, v.visible);
      const middle = tile < 27 ? 4 - Math.abs((tile % 9) - 4) : -2;
      const isolation = Number(c[tile] === 1);
      const value =
        -details.distance * 100 +
        details.amount +
        isolation * 0.3 -
        middle * 0.04;
      const score =
        level === "easy"
          ? value * 0.24 + random() * 33
          : level === "normal"
            ? value + random() * 6
            : value - v.risks[tile];
      return { tile, ...details, score };
    })
    .sort((a, b) => b.score - a.score)[0];
}
