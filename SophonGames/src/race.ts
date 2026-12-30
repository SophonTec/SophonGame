import {
  type Game,
  type S,
  btn,
  note,
  t,
  range,
  zeros,
  best,
  rnd,
  score,
  who,
  row,
} from "./core.ts";
const colors = ["红蓝黄绿".split(""), ["Red", "Blue", "Gold", "Green"]];
function pos(p: number, i: number) {
  return (13 * p + i) % 52;
}
function dest(s: S, k: number) {
  const a = s.planes[s.turn][k];
  if (a === -1) return s.die === 6 ? 0 : -1;
  if (a === 57) return -1;
  let b = a + s.die;
  if (b > 57) b = 114 - b;
  if (b === 18) b = 30;
  if (b <= 46 && b % 4 === 2) b += 4;
  if (b === 18) b = 30;
  return b;
}
function planeMoves(s: S) {
  return range(4)
    .filter((i) => dest(s, i) >= 0)
    .map(String);
}
function next(s: S) {
  if (s.die !== 6) s.turn = (s.turn + 1) % 4;
  s.die = 0;
}
export const ludo: Game = {
  title: ["飞行棋", "Aeroplane Chess"],
  rules: [
    "四人竞速，你执红。掷六起飞或移动并再掷一次。点击编号飞机移动，撞回敌机，落在同色格跳四格，经过本方飞行点可飞越十二格。走完 52 格绕道进入本色跑道，终点多余步数反弹，四架最先抵达获胜。",
    "Race three AI pilots as red. A six launches a plane or moves one and grants another roll. Choose a plane by number. Send opponents home by landing on them. Matching colors jump four spaces and the flight mark skips twelve. After the circuit, finish all four planes on your runway, bouncing back on an overshoot.",
  ],
  init: () => ({
    die: 0,
    planes: range(4).map(() => zeros(4).fill(-1)),
    roll: 0,
  }),
  moves: (s) => (s.die ? planeMoves(s) : ["roll"]),
  apply(s, m) {
    if (m === "roll") {
      s.roll = s.die = 1 + rnd(6);
      s.roller = s.turn;
      if (!planeMoves(s).length) next(s);
      return;
    }
    const p = s.turn,
      d = dest(s, +m);
    s.planes[p][+m] = d;
    if (d < 52)
      for (let a = 0; a < 4; a++)
        if (a !== p)
          s.planes[a] = s.planes[a].map((v: number) =>
            v >= 0 && v < 52 && pos(a, v) === pos(p, d) ? -1 : v,
          );
    if (s.planes[p].every((v: number) => v === 57))
      s.over =
        p === 0 ? score(1) : [colors[0][p] + "方获胜", colors[1][p] + " wins"];
    next(s);
  },
  bot(s, ms) {
    return !s.die
      ? "roll"
      : best(
          ms,
          (m) => {
            const d = dest(s, +m);
            return d === 57
              ? 200
              : d -
                  s.planes[s.turn][+m] +
                  (s.planes[s.turn][+m] < 0 ? 8 : 0) +
                  s.planes.reduce(
                    (v: number, a: number[], p: number) =>
                      v +
                      (p !== s.turn &&
                      d < 52 &&
                      a.some(
                        (x) => x >= 0 && x < 52 && pos(p, x) === pos(s.turn, d),
                      )
                        ? 30
                        : 0),
                    0,
                  );
          },
          s.level ? 2 : 35,
        );
  },
  status: (s) =>
    s.die
      ? t("选择一架飞机", "Pick a plane")
      : t("轮到你掷骰子", "Roll the die"),
  render(s) {
    const sq = (n: number, a: number, b: number, c: number) => {
      let x = "",
        j = "";
      s.planes.forEach((v: number[], p: number) =>
        v.forEach((k, i) => {
          if (k < 0 || (k < 52 ? pos(p, k) : 52 + 6 * p + k - 52) !== n) return;
          x += '<b class="p' + p + '">✈' + (i + 1) + "</b>";
          if (!p) j = String(i);
        }),
      );
      return btn(
        j || "none",
        x ||
          (n >= 52
            ? n % 6 === 3
              ? "⚑"
              : "·"
            : n % 13 === 5
              ? "»"
              : String(n + 1)),
        "pad p" + c,
        "",
        "left:" + (3.57 + a * 7.14) + "%;top:" + (3.57 + b * 7.14) + "%",
      );
    };
    let html = "";
    for (let n = 0; n < 52; n++) {
      const k = n % 13;
      let x = k,
        y = 13;
      for (let a = 0; a < Math.floor(n / 13); a++) [x, y] = [y, 13 - x];
      html += sq(n, x, y, (n + 2) % 4);
    }
    for (let p = 0; p < 4; p++)
      for (let i = 0; i < 6; i++) {
        let x = 6,
          y = 12 - i;
        for (let j = 0; j < p; j++) [x, y] = [y, 13 - x];
        html += sq(52 + p * 6 + i, x, y, p);
      }
    return (
      note(
        range(4)
          .map(
            (i) =>
              who(i) +
              " " +
              s.planes[i].filter((k: number) => k === 57).length +
              "/4",
          )
          .join("　"),
      ) +
      '<div class="air">' +
      html +
      "</div>" +
      row(
        btn(
          "roll",
          (s.roll ? "⚀⚁⚂⚃⚄⚅"[s.roll - 1] + " " : "") +
            (s.die ? String(s.die) : t("掷骰", "Roll")),
          "die",
        ),
        ...s.planes[0].map((v: number, i: number) =>
          btn(
            i,
            "✈" + (i + 1) + " " + (v === -1 ? "⌂" : v === 57 ? "⚑" : v + 1),
          ),
        ),
      )
    );
  },
};
