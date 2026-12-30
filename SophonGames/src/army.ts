import {
  type S,
  type Game,
  range,
  zeros,
  path,
  parse,
  t,
  best,
  score,
  shuffle,
  btn,
  row,
  note,
} from "./core.ts";
const n = 129,
  ids = range(n),
  local = (i: number) => i % 30,
  camp = (i: number) => i < 120 && [11, 13, 17, 21, 23].includes(local(i)),
  base = (i: number) => i < 120 && [1, 3].includes(local(i)),
  owner = (v: number) => v >> 4,
  r = (v: number) => v % 16;
const points = ids.map((i) => {
  if (i >= 120)
    return [6 + 2 * ((i - 120) % 3), 6 + 2 * Math.floor((i - 120) / 3)];
  let x = 6 + (i % 5),
    y = 16 - Math.floor(local(i) / 5);
  for (let k = 0; k < Math.floor(i / 30); k++) [x, y] = [y, 16 - x];
  return [x, y];
});
const roads = ids.map(() => [] as number[]),
  tracks = ids.map(() => [] as number[]);
const rail = ids.map(
  (i) =>
    i >= 120 ||
    (local(i) >= 5 &&
      (local(i) <= 9 || local(i) >= 25 || i % 5 === 0 || i % 5 === 4)),
);
let map = "";
for (const i of ids)
  for (let j = i + 1; j < n; j++) {
    const [x, y] = points[i],
      [u, v] = points[j],
      dx = Math.abs(x - u),
      dy = Math.abs(y - v),
      same = Math.floor(i / 30) === Math.floor(j / 30);
    if (
      i >= 120
        ? dx + dy !== 2 || dx * dy
        : same
          ? dx + dy !== 1 && !(dx === 1 && dy === 1 && (camp(i) || camp(j)))
          : j >= 120
            ? dx + dy !== 1
            : dx !== 1 || dy !== 1
    )
      continue;
    const tr = rail[i] && rail[j];
    roads[i].push(j);
    roads[j].push(i);
    if (tr) {
      tracks[i].push(j);
      tracks[j].push(i);
    }
    map +=
      '<line x1="' +
      x +
      '" y1="' +
      y +
      '" x2="' +
      u +
      '" y2="' +
      v +
      '" stroke="' +
      (tr ? "#553021" : "#926b49") +
      '" stroke-width="' +
      (tr ? 0.15 : 0.055) +
      '"/>';
  }
function valid(k: number, i: number) {
  return k === 12
    ? base(i)
    : k === 11
      ? local(i) < 10
      : k !== 10 || local(i) < 25;
}
function layout(p: number) {
  const a = zeros(30);
  const put = (k: number) => {
    const i = shuffle(
      range(30).filter((i) => !a[i] && !camp(i) && valid(k, i)),
    )[0];
    a[i] = k + 16 * p;
  };
  for (const k of [
    12, 11, 11, 11, 10, 10, 9, 8, 7, 7, 6, 6, 5, 5, 4, 4, 3, 3, 3, 2, 2, 2, 1,
    1, 1,
  ])
    put(k);
  return a;
}
function moves(s: S) {
  const b = s.board,
    ms: string[] = [];
  if (!s.ready) {
    ms.push("start", "mix");
    for (const i of range(30))
      for (const j of range(30))
        if (
          b[i] &&
          b[j] &&
          b[i] !== b[j] &&
          valid(r(b[i]), j) &&
          valid(r(b[j]), i)
        )
          ms.push(path(i, j));
    return ms;
  }
  for (const i of ids) {
    if (!b[i] || owner(b[i]) !== s.turn || base(i) || r(b[i]) > 10) continue;
    const reach = new Set(roads[i]);
    const q = [i],
      seen = new Set(q);
    for (const k of q)
      for (const j of tracks[k]) {
        if (seen.has(j)) continue;
        if (
          r(b[i]) !== 1 &&
          k !== i &&
          !(
            (points[i][0] === points[k][0] && points[j][0] === points[i][0]) ||
            (points[i][1] === points[k][1] && points[j][1] === points[i][1])
          )
        )
          continue;
        reach.add(j);
        seen.add(j);
        if (!b[j]) q.push(j);
      }
    for (const j of reach)
      if (!b[j] || (!camp(j) && owner(b[j]) % 2 !== s.turn % 2))
        ms.push(path(i, j));
  }
  return ms;
}
const labels = () =>
  t(
    "空 工 排 连 营 团 旅 师 军 司 炸 雷 旗",
    "0 E 2 3 4 5 6 7 8 9 B M F",
  ).split(" ");
function out(s: S, p: number) {
  s.out.push(p);
  s.board = s.board.map((v) => (v && owner(v) === p ? 0 : v));
  if (s.out.includes((p + 2) % 4)) s.over = score(p % 2 ? 1 : -1);
}
const names = () => t("红 蓝 金 绿", "Red Blue Gold Green").split(" ");
export const army: Game = {
  title: ["四国军棋", "Four-Player Army Chess"],
  options: [
    ["双明", "Allies visible"],
    ["四暗", "Hidden ranks"],
    ["全明", "Open ranks"],
  ],
  rules: [
    "你执红，与金色对家合作。开局可换位。行营内安全，大本营不能走。粗线铁路可直行，工兵可转弯、排雷。司军师旅团营连排工依次减小，炸弹同归于尽。司令阵亡亮旗，夺旗或困死一方将其淘汰。消灭两名对手获胜。练习局 80 步无战斗判和。",
    "Red partners Gold. Swap before starting. Camps protect and HQ freezes occupants. Travel straight on thick rails. Engineers can turn and defuse mines. Rank 9 beats 8 and so on down to E. Bombs destroy both. Losing a marshal reveals the flag. Capture flags or immobilize both rivals. Draw after 80 quiet moves.",
  ],
  init: () => ({
    board: [...range(4).flatMap(layout), ...zeros(9)],
    out: [],
    revealed: [],
    quiet: 0,
  }),
  moves,
  apply(s, m) {
    const b = s.board,
      [i, j] = parse(m);
    if (!s.ready) {
      if (m === "start") s.ready = true;
      else if (m === "mix") b.splice(0, 30, ...layout(0));
      else [b[i], b[j]] = [b[j], b[i]];
      return;
    }
    const x = b[i],
      y = b[j],
      a = r(x),
      d = r(y);
    b[i] = 0;
    b[j] =
      !d || d === 12
        ? x
        : a === 10 || d === 10 || a === d
          ? 0
          : a > d || (a === 1 && d === 11)
            ? x
            : y;
    if (a === 9 && b[j] !== x) s.revealed.push(owner(x));
    if (d === 9 && b[j] !== y) s.revealed.push(owner(y));
    if (d === 12) out(s, owner(y));
    s.quiet = d ? 0 : s.quiet + 1;
    if (!s.over && (s.quiet >= 80 || s.ply >= 650)) s.over = score(0);
    while (!s.over) {
      s.turn = (s.turn + 1) % 4;
      if (s.out.includes(s.turn)) continue;
      if (moves(s).length) break;
      out(s, s.turn);
    }
  },
  bot(s, ms) {
    if (!s.ready) return "start";
    return best(
      ms,
      (m) => {
        const [i, j] = parse(m),
          v = s.board[j],
          target = base(j) ? 30 : v ? 7 : 0;
        const [x, y] = points[j];
        const dist = Math.min(
          ...range(4)
            .filter((p) => p % 2 !== s.turn % 2 && !s.out.includes(p))
            .map(
              (p) =>
                Math.abs(x - points[30 * p + 2][0]) +
                Math.abs(y - points[30 * p + 2][1]),
            ),
        );
        return (
          target -
          dist * 0.5 +
          (camp(j) ? 1 : 0) +
          (v ? r(s.board[i]) * 0.45 : 0)
        );
      },
      [12, 5, 2][s.level],
    );
  },
  status: (s) =>
    s.ready
      ? t("红与金组队", "Red & Gold")
      : t("布阵 · 选两子交换", "Swap two pieces to deploy"),
  render(s) {
    const l = labels();
    return (
      note(
        names()
          .map(
            (v, p) => v + (s.out.includes(p) ? " ×" : p === s.turn ? " ●" : ""),
          )
          .join("　"),
      ) +
      '<div class="army"><svg viewBox="-.5 -.5 17 17">' +
      map +
      "</svg>" +
      ids
        .map((i) => {
          const v = s.board[i],
            p = owner(v),
            [x, y] = points[i],
            known =
              !p ||
              (!s.option && p === 2) ||
              s.option === 2 ||
              s.over ||
              (r(v) === 12 && s.revealed.includes(p));
          return btn(
            i,
            v ? (known ? l[r(v)] : "✦") : base(i) ? "⚑" : "",
            "peg " +
              (v ? "p" + p : camp(i) ? "camp" : "post") +
              (parse(s.last || "-1")[1] === i ? " landed" : ""),
            String(i + 1),
            "left:" +
              ((x + 0.5) * 100) / 17 +
              "%;top:" +
              ((y + 0.5) * 100) / 17 +
              "%",
          );
        })
        .join("") +
      "</div>" +
      (s.ready
        ? ""
        : row(
            btn("mix", t("重新布阵", "Shuffle")),
            btn("start", t("开始", "Start")),
          ))
    );
  },
};
