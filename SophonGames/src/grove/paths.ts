// Every level is enclosed by walls. Crates have no individual identity.
export type Room = {
  w: number;
  floor: string;
  board: number[];
  goals: number[];
};
export function parseRoom(rows: string[]): Room {
  const grid = rows.join(""),
    board = [grid.indexOf("@")],
    goals: number[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === "$") board.push(i);
    if (grid[i] === ".") goals.push(i);
  }
  return { w: rows[0].length, board, goals, floor: grid.replace(/[@$]/g, " ") };
}
const dirs = (w: number) => [1, w, -1, -w];
export function step(room: Room, j: number) {
  const { board: b, w, floor } = room;
  if (!dirs(w).includes(j - b[0]) || floor[j] === "#") return;
  const next = b.slice(),
    i = b.indexOf(j);
  if (i > 0) {
    const k = j + j - b[0];
    if (floor[k] === "#" || b.includes(k)) return;
    next[i] = k;
  }
  next[0] = j;
  return next;
}
export function walk(room: Room, to: number): number[] {
  const { board: b, w, floor } = room;
  if (b.includes(to)) return [];
  const prev = new Int16Array(floor.length).fill(-1),
    q = [b[0]],
    d = dirs(w);
  prev[b[0]] = b[0];
  for (const i of q)
    for (const x of d) {
      const j = i + x;
      if (floor[j] === "#" || prev[j] >= 0 || b.includes(j)) continue;
      prev[j] = i;
      q.push(j);
      if (j === to) {
        const route = [];
        for (let k = j; k !== b[0]; k = prev[k]) route.push(k);
        return route.reverse();
      }
    }
  return [];
}
export type Push = { at: number; delta: number; count: number };
function flood(room: Room, boxes: number[], p: number) {
  const { w, floor } = room,
    q = [p],
    used = new Uint8Array(floor.length),
    d = dirs(w);
  let first = p;
  used[p] = 1;
  for (const i of q)
    for (const x of d) {
      const j = i + x;
      if (used[j] || floor[j] === "#" || boxes.includes(j)) continue;
      used[j] = 1;
      first = Math.min(first, j);
      q.push(j);
    }
  return { used, key: String.fromCharCode(first, ...boxes) };
}
// A reversed edge pulls one crate towards the worker. The stored forward
// push goes back toward a solved position. Merge equivalent walking regions.
export function indexRoom(room: Room, limit = 24000) {
  const { goals, floor, w } = room,
    d = dirs(w);
  const index = new Map<string, Push>(),
    pending: {
      boxes: number[];
      zone: ReturnType<typeof flood>;
      count: number;
    }[] = [];
  function visit(boxes: number[], p: number, push: Push) {
    const zone = flood(room, boxes, p);
    if (index.has(zone.key)) return;
    index.set(zone.key, push);
    pending.push({ boxes, zone, count: push.count });
  }
  for (let i = 0; i < floor.length; i++)
    if (floor[i] === " ") visit(goals, i, { at: -1, delta: 0, count: 0 });
  for (const { boxes, zone, count } of pending) {
    if (index.size > limit) throw new Error("Room too large");
    for (const i of boxes)
      for (const x of d) {
        if (!zone.used[i + x] || !zone.used[i + 2 * x]) continue;
        const next = boxes
          .map((j) => (j === i ? i + x : j))
          .sort((a, b) => a - b);
        visit(next, i + 2 * x, { at: i + x, delta: -x, count: count + 1 });
      }
  }
  return index;
}
let last = "",
  routes: Map<string, Push>;
export function solution(room: Room) {
  const key = room.w + ":" + room.floor;
  if (last !== key) {
    routes = indexRoom(room);
    last = key;
  }
  const boxes = room.board.slice(1).sort((a, b) => a - b);
  return routes.get(flood(room, boxes, room.board[0]).key);
}
export function hint(room: Room) {
  const push = solution(room);
  if (!push?.count) return;
  return walk(room, push.at - push.delta)[0] ?? push.at;
}
