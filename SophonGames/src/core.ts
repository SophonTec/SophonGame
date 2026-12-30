export type S = {
  turn: number;
  board: number[];
  ply: number;
  over?: string[];
  level: number;
  [k: string]: any;
};
export type Game = {
  title: string[];
  rules: string[];
  players?: number;
  solo?: boolean;
  options?: string[][];
  init: (level: number, option: number) => Partial<S>;
  moves: (s: S) => string[];
  apply: (s: S, m: string) => void;
  bot?: (s: S, m: string[]) => string;
  manual?: (s: S, ids: number[]) => string | undefined;
  render: (s: S) => string;
  status?: (s: S) => string;
};
export type Catalog = Record<string, Game>;
export let en = false;
export function lang(x: boolean) {
  en = x;
}
export const t = (a: string, b: string) => (en ? b : a);
export const tr = (a: string[]) => a[+en];
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const zeros = (n: number) => range(n).fill(0);
export const rnd = (n: number) => Math.floor(Math.random() * n);
export const pick = <T>(a: T[]) => a[rnd(a.length)];
export function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function best<T>(a: T[], value: (x: T) => number, noise = 0) {
  let score = -Infinity,
    c = a[0];
  for (const v of a) {
    let n = value(v) + Math.random() * noise;
    if (n > score) {
      c = v;
      score = n;
    }
  }
  return c;
}
export const score = (n: number) =>
  n > 0
    ? ["你赢了", "You win"]
    : n < 0
      ? ["电脑获胜", "AI wins"]
      : ["和局", "Draw"];
export const done = ["挑战成功", "Solved!"];
export const lost = ["本局结束", "Game over"];
export const who = (i: number) => (i ? t("电脑 ", "AI ") + i : t("你", "You"));
export function create(game: Game, level = 1, option = 0): S {
  return {
    turn: 0,
    board: [],
    ply: 0,
    level,
    option,
    ...game.init(level, option),
  };
}
export function advance(game: Game, s: S, m: string) {
  s.ply++;
  s.last = m;
  game.apply(s, m);
}
export function decide(g: Game, s: S, ms: string[]) {
  return g.bot?.(s, ms) ?? pick(ms);
}
export const path = (...cells: number[]) => cells.join(".");
export const parse = (m: string) => m.split(".").map(Number);
export const flip = (s: S) => {
  s.turn = 1 - s.turn;
};
export function near(i: number, w: number, n: number, diags = true) {
  const a: number[] = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++) {
      const j = i + x + y * w;
      if (
        j >= 0 &&
        j < n &&
        (i % w) + x >= 0 &&
        (i % w) + x < w &&
        (x || y) &&
        (diags || !x || !y)
      )
        a.push(j);
    }
  return a;
}
let choices = new Set<string>(),
  selected: string[] = [],
  hinted = "",
  enabled = true,
  multi: number[] = [];
export function ui(
  ms: string[],
  sel: string[],
  hint: string,
  active: boolean,
  ids: number[] = [],
) {
  choices = new Set(
    ms
      .filter((m) => sel.every((p, i) => m.split(".")[i] === p))
      .map((m) => m.split(".")[sel.length]),
  );
  selected = sel;
  hinted = hint.split(".")[sel.length];
  enabled = active;
  multi = ids;
}
export function destination(source: string, target: string) {
  return selected.length && choices.has(target) ? target : source;
}
export function btn(
  id: string | number,
  label: string,
  cls = "",
  title = "",
  style = "",
) {
  const k = String(id),
    on =
      selected.includes(k) ||
      (k.startsWith("c:") && multi.includes(+k.slice(2))),
    legal = choices.has(k) || k.startsWith("c:");
  return `<button type="button" data-k="${k}" class="${cls} ${on ? "sel" : ""} ${legal && selected.length ? "legal" : ""} ${hinted === k ? "hinted" : ""}" ${!enabled || (!legal && !on) ? "disabled" : ""} ${title ? 'aria-label="' + title + '" title="' + title + '"' : ""} ${style ? 'style="' + style + '"' : ""}>${label}</button>`;
}
export function grid(
  w: number,
  n: number,
  make: (i: number) => string,
  cls = "",
) {
  return `<div class="grid ${cls}" style="--w:${w}">${range(n).map(make).join("")}</div>`;
}
export function chip(v: number, txt = "", cls = "") {
  return v
    ? `<span class="chip ${v > 0 ? "light" : "dark"} ${cls}">${txt}</span>`
    : "";
}
export function cell(s: S, i: number, art: string, cls = "", title = "") {
  return btn(
    i,
    art,
    "cell " + cls + (s.last?.split(".").at(-1) === String(i) ? " last" : ""),
    title ||
      String.fromCharCode(65 + (i % (s.w || 10))) +
        (1 + Math.floor(i / (s.w || 10))),
  );
}
export const row = (...a: string[]) =>
  '<div class="row">' + a.join("") + "</div>";
export const note = (a: string) => '<div class="note">' + a + "</div>";
export function repetition(s: S) {
  const k = s.turn + ":" + s.board.join(",");
  const seen = (s.seen ??= []);
  seen.push(k);
  if (
    !s.over &&
    (seen.filter((x: string) => x === k).length >= 3 || s.ply >= 500)
  )
    s.over = score(0);
}
