import { roomKey } from "./ladder";
import "./room.css";
import { accountLink, watchAccount } from "./ladder.ts";
import { fresh, ladder } from "./ladder.ts";
import { label, outcome } from "./forecast.ts";
import { Advisor } from "./compare.ts";
import "./compare.css";
import { games } from "./games.ts";
import {
  create,
  advance,
  decide,
  ui,
  t,
  tr,
  lang,
  en,
  who,
  type S,
} from "./core.ts";
const url = new URL(location.href),
  slug = location.hostname.endsWith(".sophontex.com")
    ? location.hostname.split(".")[0]
    : url.searchParams.get("game") || "gomoku";
const game = Object.hasOwn(games, slug) ? games[slug] : games.gomoku;
const league = game.solo ? null : ladder(slug, () => en);
const advisor = new Advisor();
const key = "sophon-" + slug + "-v1";
function read(k: string) {
  try {
    return localStorage.getItem(roomKey(k));
  } catch {
    return null;
  }
}
function write(k: string, v: string) {
  try {
    localStorage.setItem(roomKey(k), v);
  } catch {
    /* Storage is optional */
  }
}
lang((url.searchParams.get("lang") || read("lang")) === "en");
const app = document.querySelector("#app")!,
  modal = document.querySelector("dialog")!;
let s: S;
function restore(): S {
  try {
    const g = JSON.parse(read(key) || "null");
    if (
      g &&
      Array.isArray(g.board) &&
      Number.isInteger(g.turn) &&
      !/[<>&"']/.test(JSON.stringify(g).replaceAll('"', "")) &&
      (g.over || game.moves(g).length)
    )
      return g;
  } catch {}
  return create(game);
}
let undo: S[] = [],
  sel: string[] = [],
  hint = "",
  notice = "",
  clock = 0,
  ids: number[] = [],
  moves: string[] = [];
function reset() {
  advisor.clear();
  sel = [];
  ids = [];
  hint = notice = "";
}
const cmd = (k: string, v: string, cls = "", disabled = false) =>
  `<button class="${cls}" data-do="${k}" ${disabled ? "disabled" : ""}>${v}</button>`;
const levels = () => [
  t("入门", "Easy"),
  t("标准", "Normal"),
  t("进阶", "Hard"),
];
function render() {
  clearTimeout(clock);
  const end = s.over,
    bot = s.turn !== 0 && !end;
  moves = end ? [] : game.moves(s);
  ui(moves, sel, hint, !bot && !end, ids);
  document.title = tr(game.title) + " · " + t("智子桌游", "Sophon Games");
  document.documentElement.lang = en ? "en" : "zh-CN";
  const status = end
    ? tr(end)
    : bot
      ? who(s.turn) + t(" 思考中…", " is thinking…")
      : game.status?.(s) ||
        (game.solo ? t("请开始操作", "Your move") : t("轮到你了", "Your move"));
  const color = slug === "guandan" || slug === "doudizhu" ? "cards" : "";
  app.innerHTML = `<header><div><a class="home" href="https://boardgame.sophontex.com/?lang=${en ? "en" : "zh"}"><img src="/mark.svg" alt="">← ${t("游戏大厅", "Game Room")}</a><span>${cmd("zh", "中文", en ? "" : "chosen")} / ${cmd("en", "English", en ? "chosen" : "")}</span>${accountLink(slug, en)}</div></header>
 <main class="${color}"><div class="bar"><h1>${tr(game.title)}</h1><div>${cmd("rules", t("规则", "Rules"))}${cmd("new", "＋ " + t("新对局", "New game"), "solid")}</div></div>
 ${league ? '<div class="leagueLine"><a data-league></a><small>' + t("提示或悔棋后本局不计分", "Hints or undo make this game unrated") + "</small></div>" : ""}
 <section class="table"><div class="status" role="status"><strong>${status}</strong><small>${game.solo ? "" : "AI · "}${levels()[s.level]}　·　${s.ply} ${t("步", "moves")}</small></div>
 <div class="stage">${game.render(s)}</div>
 <div class="controls">${cmd("undo", "↶ " + t("悔棋", "Undo"), "", !undo.length)}${cmd("hint", "✧ " + t("提示", "Hint"), "", !!bot || !!end)}${end ? cmd("again", t("再来一局", "Play again"), "gold") : sel.length || ids.length ? cmd("clear", t("取消", "Clear")) : ""}<span>${notice || (end ? tr(end) : "")}</span></div>
 ${advisor.html((m) => label(slug, s, m), en)}</section>
 <details><summary>${t("玩法说明", "How to play")}</summary><p>${tr(game.rules)}</p></details></main>`;
  league?.paint(s.match);
  if (bot && !modal.open)
    clock = window.setTimeout(
      () => step(decide(game, s, moves)),
      slug === "four-army" && s.out?.includes(0) ? 100 : 515,
    );
}
function save() {
  write(key, JSON.stringify(s));
  render();
}
function step(m: string) {
  if (!m) return;
  if (!s.turn) {
    undo.push(structuredClone(s));
    if (undo.length > 40) undo.shift();
  }
  reset();
  advance(game, s, m);
  const result = outcome(s);
  if (league && result != null) league.finish(s.match, result, s.level);
  save();
}
function panel(newGame: boolean) {
  clearTimeout(clock);
  modal.innerHTML =
    `<div class="bar"><h2>${newGame ? t("新对局", "New game") : tr(game.title)}</h2>${cmd("close", "✕")}</div><p>${tr(game.rules)}</p>` +
    (newGame
      ? `<label>${t("难度", "Difficulty")}<select id="difficulty">${levels()
          .map(
            (a, i) =>
              "<option " +
              (s.level === i ? "selected" : "") +
              ">" +
              a +
              "</option>",
          )
          .join("")}</select></label>` +
        (game.options
          ? `<label>${t("玩法", "Variant")}<select id="option">${game.options.map((a, i) => "<option " + (s.option === i ? "selected" : "") + ">" + tr(a) + "</option>").join("")}</select></label>`
          : "") +
        cmd("start", t("开始新对局", "Start new game"), "solid")
      : "");
  modal.showModal();
}
function action(k: string) {
  if (k === "new" || k === "rules") return panel(k === "new");
  if (k === "start" || k === "again") {
    s = create(
      game,
      document.querySelector<HTMLSelectElement>("#difficulty")?.selectedIndex ??
        s.level,
      document.querySelector<HTMLSelectElement>("#option")?.selectedIndex ??
        s.option,
    );
    undo = [];
    if (league) s.match = fresh();
    modal.close();
    modal.innerHTML = "";
    reset();
    return save();
  }
  if (k === "close") {
    modal.close();
    modal.innerHTML = "";
  }
  if (k === "zh" || k === "en") {
    lang(k === "en");
    url.searchParams.set("lang", k);
    history.replaceState(null, "", url);
    write("lang", k);
    notice = "";
  }
  if (k === "undo" && undo.length) {
    s = undo.pop()!;
    if (league) s.match.assisted = true;
    reset();
    return save();
  }
  if (k === "clear") reset();
  if (k === "hint" && !s.over && !s.turn) {
    reset();
    if (league) {
      s.match.assisted = true;
      write(key, JSON.stringify(s));
    }
    if (
      league &&
      !(slug === "four-army" && !s.ready) &&
      !moves.includes("roll")
    ) {
      advisor.run(
        new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
        { slug, s },
        () => {
          if (!sel.length && hint && advisor.rows.length) selectOption(0);
          render();
        },
      );
    }
    hint = decide(game, { ...s, level: 2 }, moves);
    if (game.manual && hint.startsWith("play:"))
      ids = hint.slice(5).split(",").map(Number);
    notice = !hint
      ? t(
          "当前局面没有找到解法，请尝试悔棋",
          "No solution found here. Try Undo.",
        )
      : ids.length
        ? s.phase === "bury"
          ? t("建议扣下选中的八张牌", "Bury the selected eight cards")
          : t("建议打出选中的牌", "Play the selected cards")
        : t("试试金色标记的操作", "Try the gold highlight");
  }
  render();
  if (k === "hint")
    document.querySelector(".odds")?.scrollIntoView({ block: "nearest" });
}
function selectOption(index: number) {
  const r = advisor.rows[index];
  if (!r) return;
  sel = [];
  hint = r.move;
  ids =
    game.manual && hint.startsWith("play:")
      ? hint.slice(5).split(",").map(Number)
      : [];
  notice = ids.length
    ? t("已选中，确认后出牌", "Selected · confirm to play")
    : t("按金色标记操作", "Follow the gold highlight");
}
function startTable() {
  document.addEventListener("click", (event) => {
    const el = (event.target as Element).closest<HTMLButtonElement>("button");
    if (!el || el.disabled) return;
    if (el.dataset.option != null) {
      selectOption(+el.dataset.option);
      render();
      document
        .querySelector(".hinted,.card.sel")
        ?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (el.dataset.do) return action(el.dataset.do);
    const k = el.dataset.k;
    if (!k || s.turn || s.over) return;
    notice = "";
    if (game.manual && k.startsWith("c:")) {
      const id = +k.slice(2);
      ids = ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
      hint = "";
    } else if (k === "submit" && game.manual) {
      const m = game.manual(s, ids);
      if (m) return step(m);
      notice = t("请选符合规则的牌", "Choose a legal combination");
    } else {
      const a = [...sel, k].join(".");
      if (moves.includes(a)) return step(a);
      if (moves.some((m) => m.startsWith(a + "."))) {
        sel.push(k);
        if (!hint.startsWith(a + ".")) hint = "";
      } else reset();
    }
    render();
  });
  modal.addEventListener("cancel", (e) => {
    e.preventDefault();
    action("close");
  });
  document.addEventListener("keydown", (e) => {
    if (!modal.open && e.key === "Escape") action("clear");
  });
  s = restore();
  if (league) {
    s.match ??= fresh();
    void league.refresh();
  }
  try {
    save();
  } catch {
    s = create(game);
    if (league) s.match = fresh();
    reset();
    save();
  }
}
if (game.solo) watchAccount();
if (slug === "sokoban") void import("./grove/page.ts");
else startTable();
