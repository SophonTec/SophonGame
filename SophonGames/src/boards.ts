import {
  type S,
  type Game,
  grid,
  cell,
  chip,
  btn,
  t,
  range,
  path,
  parse,
  near,
  zeros,
  best,
  flip,
  repetition,
  score,
} from "./core.ts";
const sign = Math.sign,
  abs = Math.abs;
function finish(g: Game, s: S) {
  flip(s);
  if (!g.moves(s).length) s.over = score(s.turn ? 1 : -1);
  repetition(s);
}
function draughts(s: S) {
  const b = s.board.slice(),
    c = s.turn ? -1 : 1;
  const quiet: string[] = [],
    jumps: number[][] = [];
  function walk(i: number, route: number[], taken: number[]) {
    const king = abs(b[i]) === 2;
    let more = false;
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) {
        let j = i,
          hit = -1;
        while (true) {
          const k = j + dx + dy * 10;
          if (
            k < 0 ||
            k > 99 ||
            abs((j % 10) - (k % 10)) > 1 ||
            taken.includes(k)
          )
            break;
          if (b[k]) {
            if (hit >= 0 || sign(b[k]) === c) break;
            hit = k;
          } else {
            if (hit >= 0) {
              more = true;
              b[k] = b[i];
              b[i] = 0;
              walk(k, [...route, k], [...taken, hit]);
              b[i] = b[k];
              b[k] = 0;
              if (!king) break;
            } else {
              if (route.length === 1 && (king || dy === -c))
                quiet.push(path(i, k));
              if (!king) break;
            }
          }
          j = k;
        }
      }
    if (!more && taken.length) jumps.push(route);
  }
  b.forEach((v, i) => {
    if (sign(v) === c) walk(i, [i], []);
  });
  const longest = Math.max(0, ...jumps.map((a) => a.length));
  return longest
    ? jumps.filter((a) => a.length === longest).map((a) => path(...a))
    : quiet;
}
export const checkers: Game = {
  title: ["国际跳棋", "International Draughts"],
  rules: [
    "你执白向上。兵斜走一步，前后都能跳吃，王可沿斜线远行。必须选吃子最多的路线，按顺序点每个落点。停在底线升王，无法行棋判负；三次重复或 500 步和棋。",
    "White moves up. Men step forward and jump either way. Kings slide. Capture the maximum number, selecting each landing in order. Crown on finishing at the far side. No move loses. Three repeats or 500 moves draws.",
  ],
  init: () => ({
    w: 10,
    board: range(100).map((i) =>
      ((i % 10) + Math.floor(i / 10)) % 2 ? (i < 40 ? -1 : i >= 60 ? 1 : 0) : 0,
    ),
  }),
  moves: draughts,
  apply(s, m) {
    const a = parse(m),
      b = s.board;
    let j = a.shift()!,
      v = b[j];
    b[j] = 0;
    for (const k of a) {
      const step = sign((k % 10) - (j % 10)) + sign(k - j) * 10;
      for (let i = j + step; i !== k; i += step) b[i] = 0;
      j = k;
    }
    b[j] = (j < 10 && v > 0) || (j >= 90 && v < 0) ? 2 * sign(v) : v;
    finish(checkers, s);
  },
  bot(s, ms) {
    return best(
      ms,
      (m) => {
        const a = parse(m),
          i = a.at(-1)!,
          c = s.turn ? -1 : 1;
        const g = { ...s, seen: [], board: s.board.slice() };
        checkers.apply(g, m);
        if (g.over) return 100;
        return (
          (abs(g.board[i]) === 2 ? 8 : 0) +
          (c * (a[0] - i)) / 15 -
          (draughts(g)[0]?.split(".").length || 0) * s.level * 4
        );
      },
      s.level === 0 ? 12 : 2,
    );
  },
  render: (s) =>
    grid(
      10,
      100,
      (i) =>
        cell(
          s,
          i,
          chip(s.board[i], abs(s.board[i]) === 2 ? "♛" : ""),
          ((i % 10) + Math.floor(i / 10)) % 2 ? "brown" : "tan",
        ),
      "draughts",
    ),
};
const river = (i: number) => i >= 21 && i < 42 && [1, 2, 4, 5].includes(i % 7);
const den = (i: number) => (i === 3 ? -1 : i === 59 ? 1 : 0);
const trap = (i: number) =>
  [2, 4, 10].includes(i) ? -1 : [52, 58, 60].includes(i) ? 1 : 0;
const beast = ["", "鼠", "猫", "狼", "狗", "豹", "虎", "狮", "象"],
  animals = ["", "Rat", "Cat", "Wolf", "Dog", "Pan", "Tig", "Lion", "Ele"];
function jungleMoves(s: S) {
  const b = s.board,
    c = s.turn ? -1 : 1,
    out: string[] = [];
  b.forEach((v, i) => {
    if (sign(v) !== c) return;
    const a = abs(v);
    for (let j of near(i, 7, 63, false)) {
      if (river(j) && (a === 6 || a === 7)) {
        const d = j - i;
        while (river(j) && !b[j]) j += d;
      }
      if (den(j) === c || (river(j) && a !== 1) || sign(b[j]) === c) continue;
      const f = abs(b[j]);
      if (f && river(i) !== river(j)) continue;
      if (
        !f ||
        trap(j) === c ||
        (a === 1 && f === 8) ||
        (a >= f && !(a === 8 && f === 1))
      )
        out.push(path(i, j));
    }
  });
  return out;
}
export const jungle: Game = {
  title: ["斗兽棋", "Jungle"],
  rules: [
    "红方向上，进入对方兽穴或使对方无棋可走获胜。象狮虎豹狗狼猫鼠依次变弱，同级可吃。鼠吃象，象不能吃鼠。鼠可入水，不隔岸吃子；狮虎可跳过无鼠的河道。敌子落入己方陷阱可被任意己子吃。",
    "Red moves up to the enemy den or blocks all moves. Higher or equal ranks capture, but rats beat elephants and not vice versa. Rats swim and cannot capture across the bank. Lions and tigers leap clear rivers. Any piece takes an enemy trapped on your side.",
  ],
  init() {
    const b = zeros(63);
    [7, 6, 4, 2, 1, 5, 3, 8].forEach((v, k) => {
      const i = [0, 6, 8, 12, 14, 16, 18, 20][k];
      b[i] = -v;
      b[62 - i] = v;
    });
    return { board: b, w: 7 };
  },
  moves: jungleMoves,
  apply(s, m) {
    const [i, j] = parse(m);
    s.board[j] = s.board[i];
    s.board[i] = 0;
    if (den(j)) s.over = score(s.board[j]);
    else finish(jungle, s);
  },
  bot(s, ms) {
    const c = s.turn ? -1 : 1;
    return best(
      ms,
      (m) => {
        const [i, j] = parse(m),
          b = s.board.slice(),
          eat = abs(b[j]);
        b[j] = b[i];
        b[i] = 0;
        if (den(j)) return 1000;
        const reply = jungleMoves({ ...s, turn: 1 - s.turn, board: b });
        const loss = reply.some((x) => +x.split(".")[1] === j);
        return (
          eat * 6 +
          (c * (i - j)) / 4 +
          2 -
          abs((j % 7) - 3) +
          abs((i % 7) - 3) -
          (loss ? abs(b[j]) * s.level * 3 : 0) -
          (reply.some((x) => den(+x.split(".")[1])) ? 90 : 0)
        );
      },
      s.level ? 1 : 11,
    );
  },
  render: (s) =>
    grid(
      7,
      63,
      (i) => {
        const v = s.board[i],
          r = abs(v);
        return cell(
          s,
          i,
          v
            ? chip(v, t(beast[r], animals[r]) + "<sub>" + r + "</sub>")
            : den(i)
              ? "⚑"
              : trap(i)
                ? "✧"
                : river(i)
                  ? "≈"
                  : "",
          river(i) ? "water" : den(i) || trap(i) ? "trap" : "",
        );
      },
      "jungle",
    ),
};
const star: number[][] = [];
for (let y = -8; y <= 8; y++) {
  const n = abs(y) > 4 ? 9 - abs(y) : 9 + abs(y);
  for (let x = 1 - n; x < n; x += 2) star.push([x, y]);
}
const find = (x: number, y: number) =>
  star.findIndex((a) => a[0] === x && a[1] === y);
const links = star.map(([x, y]) =>
  [
    [2, 0],
    [-2, 0],
    [-1, 1],
    [-1, -1],
    [1, 1],
    [1, -1],
  ].map(([a, b]) => [find(x + a, y + b), find(x + 2 * a, y + 2 * b)]),
);
function jumps(s: S) {
  const b = s.board,
    c = s.turn ? -1 : 1,
    out: string[] = [];
  b.forEach((v, i) => {
    if (c !== v) return;
    const set = new Set([i]);
    for (const j of set)
      for (const [mid, end] of links[j]) {
        if (mid < 0) continue;
        if (j === i && !b[mid]) out.push(path(i, mid));
        if (mid !== i && b[mid] && end >= 0 && !b[end] && !set.has(end)) {
          set.add(end);
          out.push(path(i, end));
        }
      }
  });
  return [...new Set(out)];
}
export const chinese: Game = {
  title: ["跳棋", "Chinese Checkers"],
  rules: [
    "双人短跳。红方向上，占满对面三角区获胜。可向六个方向走一格或隔一子连续跳跃，直接点击最终落点。三次重复或 500 步和棋。",
    "Two players. Fill the opposite triangle with red. Take one step in six directions, or chain jumps over adjacent pegs. Tap the final landing hole. Three repeats or 500 moves draws.",
  ],
  init: () => ({ board: star.map(([, y]) => (abs(y) > 4 ? sign(y) : 0)) }),
  moves: jumps,
  apply(s, m) {
    const [i, j] = parse(m),
      b = s.board;
    b[j] = b[i];
    b[i] = 0;
    if (b.every((v, k) => v !== b[j] || v * star[k][1] < -4))
      s.over = score(b[j]);
    else {
      flip(s);
      repetition(s);
    }
  },
  bot(s, ms) {
    const c = s.turn ? -1 : 1,
      b = s.board;
    const gaps = star.filter(([, y], i) => !b[i] && c * y < -4);
    const dist = (i: number) => {
      const [x, y] = star[i];
      return Math.min(
        30,
        ...gaps.map(([a, d]) =>
          Math.max(abs(d - y), (abs(a - x) + abs(y - d)) / 2),
        ),
      );
    };
    return best(
      ms,
      (m) => {
        const [i, j] = parse(m);
        return (
          c * (star[i][1] - star[j][1]) * 2 +
          (dist(i) - dist(j)) * 4 +
          (c * star[i][1] < -4 ? -9 : 0) +
          (c * star[j][1] < -4 ? 7 : 0) -
          abs(star[j][0]) * 0.18
        );
      },
      s.level ? 1.7 : 7,
    );
  },
  render: (s) =>
    '<div class="star">' +
    star
      .map(([x, y], i) =>
        btn(
          i,
          chip(s.board[i]),
          "peg " +
            (y > 4 ? "south" : y < -4 ? "north" : "") +
            (s.last?.endsWith("." + i) ? " last" : ""),
          String(i + 1),
          "left:" + (50 + x * 3.84) + "%;top:" + (50 + y * 5.84) + "%",
        ),
      )
      .join("") +
    "</div>",
};
