import { roomKey } from "../ladder";
import { accountLink } from "../ladder.ts";
import { t, tr, lang, en, range } from "../core.ts";
import { definitions, sprite, landscape } from "./illustrations.ts";
import { chapters, sokoban } from "./game.ts";
import {
  restore,
  start,
  play,
  setPosition,
  snap,
  type Save,
} from "./progress.ts";
import { hint, walk, solution } from "./paths.ts";
import "./page.css";

const app = document.querySelector<HTMLDivElement>("#app")!,
  modal = document.querySelector("dialog")!;
const url = new URL(location.href);
const read = (k: string) => {
  try {
    return localStorage.getItem(roomKey(k));
  } catch {
    return null;
  }
};
const save = (k: string, x: string) => {
  try {
    localStorage.setItem(roomKey(k), x);
  } catch {
    /* Private browsing */
  }
};
const key = "sophon-sokoban-grove-v2";
const book = restore(read(key), read("sophon-sokoban-v1"));
const persist = () => save(key, JSON.stringify(book));
lang((url.searchParams.get("lang") || read("lang")) === "en");
document.body.classList.add("grove");
const paths: Record<string, string> = {
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 5 2.3Q12 13 12 14M12 17h.01",
  list: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  undo: "M9 5l-6 6 6 6M4 11h10q7 0 7 8",
  reset: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  hint: "M9 17c0-5-4-4-4-9a7 7 0 0 1 14 0c0 5-4 4-4 9zM10 21h4",
  close: "M5 5l14 14M5 19L19 5",
  back: "M20 12H4M10 6l-6 6 6 6",
  next: "M4 12h16M14 6l6 6-6 6",
  up: "M12 20V4M5 11l7-7 7 7",
  check: "M4 12l5 5L20 6",
};
const icon = (name: string) =>
  `<svg aria-hidden="true" class="symbol" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
const btn = (k: string, text: string, symbol = "", cls = "") =>
  `<button type="button" class="${cls}" data-action="${k}">${symbol ? icon(symbol) : ""}${text}</button>`;
const pad = (x: number) => String(x).padStart(2, "0");
const get = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!;
const chapter = () => Math.floor(book.index / 20);
const heading = (i = book.index) =>
  t("第 " + pad(i + 1) + " 关", "Level " + pad(i + 1));
const complete = () => Object.values(book.records).filter((x) => x.best).length;
let s = start(0),
  record: Save,
  timer = 0,
  walkQueue: number[] = [],
  category = 0;
let tip = -1;
const arrows = ["up", "right", "down", "left"];
const labels = () => [
  t("上", "Up"),
  t("右", "Right"),
  t("下", "Down"),
  t("左", "Left"),
];
const directions = () => [-s.w, 1, s.w, -1];
const stop = () => {
  clearTimeout(timer);
  walkQueue = [];
};
function load(n: number, fresh = false) {
  stop();
  book.index = n;
  tip = -1;
  s = start(n);
  record = book.records[n] ??= { history: [] };
  if (fresh || !record.history.length) record.history = [snap(s)];
  else setPosition(s, record.history.at(-1)!);
  persist();
  mount();
}
function mount() {
  const ch = chapter();
  document.documentElement.lang = en ? "en" : "zh-CN";
  document.title =
    tr(sokoban.title) +
    " · " +
    heading() +
    " · " +
    t("智子桌游", "Sophon Games");
  app.dataset.region = String(ch);
  app.innerHTML =
    definitions(ch) +
    landscape() +
    `
 <div class="mast"><div class="mast-inner">
 <a href="https://boardgame.sophontex.com/?lang=${en ? "en" : "zh"}" class="home">${icon("back")}${t("游戏大厅", "Game Room")}</a>
 <h1>${sprite("crate")}${tr(sokoban.title)}</h1>
 <div class="extras">${accountLink("sokoban", en)}<div class="languages">${btn("zh", "中文", "", en ? "" : "active")}<span>/</span>${btn("en", "English", "", en ? "active" : "")}</div>
 <button data-action="help" aria-label="${t("玩法说明", "How to play")}">${icon("help")}</button></div>
 </div></div>
 <main class="play">
 <section class="scene" aria-label="${tr(sokoban.title)}">${sokoban.render(s)}</section>
 <section class="journal">
 <div class="summary">
 <div class="levelhead"><div><div class="chapter"><i></i>${t("第" + ["一", "二", "三", "四", "五"][ch] + "章", "Chapter " + (ch + 1))} · ${chapters()[ch]}</div>
 <h2>${heading()}</h2></div>${btn("list", t("选关", "Levels"), "list")}</div>
 <div class="stats">${[t("步数", "Moves"), t("推动", "Pushes"), t("已归位", "Delivered")].map((x, i) => `<div><strong id="stat${i}"></strong><span>${x}</span></div>`).join("")}</div>
 </div>
 <div class="actions">${btn("undo", t("撤销", "Undo"), "undo")}${btn("reset", t("重来", "Restart"), "reset")}${btn("hint", t("提示", "Hint"), "hint", "sun")}</div>
 <div class="guide" aria-live="polite"></div>
 <div class="padbox">
 <div class="directions">${arrows.map((k, i) => `<button data-action="${k}" aria-label="${labels()[i]}" style="--angle:${90 * i}deg">${icon("up")}</button>`).join("")}</div>
 <span class="keys">${t("方向键或 WASD 移动", "Move with arrows or WASD")}</span></div>
 </section>
 </main>`;
  paint();
}
function paint() {
  const finished = !!s.over;
  const boxes = s.board.slice(1).filter((i) => s.goals.includes(i)).length;
  [s.ply, s.pushes, boxes + " / " + s.goals.length].forEach(
    (v, i) => (get("#stat" + i).textContent = String(v)),
  );
  const actors = document.querySelectorAll<HTMLElement>(".actor");
  s.board.forEach((v, i) => {
    const el = actors[i];
    el.style.transform = `translate(${(v % s.w) * 100}%,${Math.floor(v / s.w) * 100}%)`;
    el.classList.toggle("delivered", i !== 0 && s.goals.includes(v));
  });
  const undo = get("[data-action=undo]") as HTMLButtonElement;
  undo.disabled = record.history.length < 2;
  const guide = get(".guide");
  guide.classList.toggle("warn", !finished && !solution(s));
  let text = t("把木箱推到红色靶心上", "Push the crates onto the red targets");
  if (record.best)
    text = t("最佳纪录  ", "Best  ") + record.best + t(" 步", " moves");
  if (tip >= 0)
    text =
      t("试试向", "Move ") +
      labels()[directions().indexOf(tip - s.board[0])] +
      t("走一步", "");
  if (!solution(s))
    text = t("这一步走不通了，试试撤销", "No solution from here. Try Undo.");
  if (finished) text = heading() + t(" · 已完成", " · Complete");
  guide.textContent = text;
  document.querySelector(".places .suggest")?.classList.remove("suggest");
  if (tip >= 0) get('[data-tile="' + tip + '"]').classList.add("suggest");
  const actions = get(".actions");
  actions.querySelector("[data-action=next]")?.remove();
  get("[data-action=hint]").hidden = finished;
  if (finished)
    actions.insertAdjacentHTML(
      "beforeend",
      btn(
        "next",
        book.index === 99 ? t("选关", "Levels") : t("下一关", "Next"),
        "next",
        "sun",
      ),
    );
}
function move(j: number) {
  if (!play(s, record, j)) return;
  tip = -1;
  persist();
  paint();
  if (s.over) {
    stop();
    timer = window.setTimeout(victory, 350);
  }
}
function travel() {
  const j = walkQueue.shift();
  if (j === undefined) return;
  move(j);
  if (walkQueue.length) timer = window.setTimeout(travel, 115);
}
function tap(j: number) {
  if (s.over) return;
  stop();
  if (directions().includes(j - s.board[0])) return move(j);
  walkQueue = walk(s, j);
  travel();
}
function panel(title: string, body: string) {
  stop();
  modal.innerHTML = `<div class="dialoghead"><h2>${title}</h2><button data-action="close" aria-label="${t("关闭", "Close")}">${icon("close")}</button></div>${body}`;
  modal.setAttribute("aria-label", title);
  if (!modal.open) modal.showModal();
}
function victory() {
  panel(
    t("全部归位！", "All delivered!"),
    `<div class="victory">${sprite("stored")}<h3>${heading()} · ${s.ply} ${t("步", "moves")}</h3><p>${t("最佳纪录 ", "Best ")}${record.best} ${t("步", "moves")}　·　${t("已完成 ", "Cleared ")}${complete()} / 100</p></div><div class="dialogactions">${btn("retry", t("再玩一次", "Replay"), "reset")}${btn("next", book.index === 99 ? t("选择关卡", "Levels") : t("下一关", "Next level"), "next", "sun")}</div>`,
  );
}
function picker(ch: number) {
  category = ch;
  panel(
    t("选择关卡", "Choose a level"),
    `<div class="total">${t("已完成 ", "Cleared ")}${complete()} / 100</div>
 <div class="tabs">${chapters()
   .map((_, i) =>
     btn(
       "tab" + i,
       pad(i * 20 + 1) + "–" + (i + 1) * 20,
       "",
       i === category ? "active" : "",
     ),
   )
   .join("")}</div>
 <h3>${chapters()[category]}</h3>
 <div class="collection">${range(20)
   .map((j) => {
     const n = ch * 20 + j,
       save = book.records[n],
       best = save?.best;
     return btn(
       "room" + n,
       pad(n + 1) +
         (best
           ? `<small>${icon("check")}${best}</small>`
           : save?.history.at(-1)?.ply
             ? " ·"
             : ""),
       "",
       (best ? "cleared " : "") + (book.index === n ? "current" : ""),
     );
   })
   .join(
     "",
   )}</div><small>${t("对勾旁是最佳步数，圆点表示进行中", "A check shows your best move count. A dot means in progress.")}</small>`,
  );
}
function help() {
  panel(
    t("玩法说明", "How to play"),
    `<div class="examples">${sprite("panda")}${sprite("crate")}${icon("next")}${sprite("target")}${sprite("stored")}</div><p>${tr(sokoban.rules)}</p>
 <p>${t("点空地自动走过去，点身旁的箱子推动。也可以滑动棋盘、点方向按钮，或用键盘方向键和 WASD。", "Tap a clear tile to walk there, or tap an adjacent crate to push it. You can also swipe, use the arrow pad or press the arrow keys or WASD.")}</p>
 <p>${t("按 Z 撤销，H 提示。每关进度和最佳步数保存在本机浏览器中。", "Press Z to undo, H for a hint. Your progress and best moves are saved in this browser.")}</p>`,
  );
}

function act(k: string) {
  stop();
  if (k === "close") return modal.close();
  if (k === "help") return help();
  if (k === "list") return picker(chapter());
  if (k.startsWith("tab")) return picker(+k.slice(3));
  if (k.startsWith("room")) {
    modal.close();
    return load(+k.slice(4));
  }
  if (k === "retry") {
    modal.close();
    return load(book.index, true);
  }
  if (k === "next") {
    modal.close();
    return book.index === 99 ? picker(chapter()) : load(book.index + 1);
  }
  if (k === "reset") {
    if (!s.ply || s.over) return load(book.index, true);
    return panel(
      t("重新开始本关？", "Restart this level?"),
      `<p>${t("当前走法将清空，最佳纪录会保留。", "This resets your current moves and keeps your best score.")}</p><div class="dialogactions">${btn("close", t("取消", "Cancel"))}${btn("retry", t("重来", "Restart"), "reset", "sun")}</div>`,
    );
  }
  if (k === "zh" || k === "en") {
    lang(k === "en");
    save("lang", k);
    url.searchParams.set("lang", k);
    history.replaceState(null, "", url);
    mount();
    return;
  }
  if (arrows.includes(k))
    return move(s.board[0] + directions()[arrows.indexOf(k)]);
  if (k === "undo" && record.history.length > 1) {
    record.history.pop();
    setPosition(s, record.history.at(-1)!);
    tip = -1;
    persist();
  }
  if (k === "hint" && !s.over) tip = hint(s) ?? -1;
  paint();
}
let swipe: { x: number; y: number } | undefined;

document.addEventListener("pointerdown", (e) => {
  if (e.isPrimary && e.button === 0 && (e.target as Element).closest(".yard"))
    swipe = { x: e.clientX, y: e.clientY };
});
document.addEventListener("pointercancel", () => {
  swipe = undefined;
});
document.addEventListener("pointerup", (e) => {
  if (!swipe || !e.isPrimary) return;
  const x = e.clientX - swipe.x,
    y = e.clientY - swipe.y;
  swipe = undefined;
  if (Math.max(Math.abs(x), Math.abs(y)) < 16) {
    const tile = (e.target as Element).closest<HTMLButtonElement>(
      "[data-tile]",
    );
    if (tile?.dataset.tile) tap(+tile.dataset.tile);
    return;
  }
  act(
    Math.abs(x) > Math.abs(y)
      ? x < 0
        ? "left"
        : "right"
      : y < 0
        ? "up"
        : "down",
  );
});
document.addEventListener("click", (e) => {
  const button = (e.target as Element).closest("button");
  if (!button || button.disabled) return;
  if (button.dataset.action) act(button.dataset.action);
  // Pointer gestures have already been handled. Keep keyboard and assistive clicks.
  else if (button.dataset.tile && e.detail === 0) tap(+button.dataset.tile);
});
const keys: Record<string, string> = {
  arrowup: "up",
  arrowright: "right",
  arrowdown: "down",
  arrowleft: "left",
  w: "up",
  a: "left",
  s: "down",
  d: "right",
  z: "undo",
  h: "hint",
};
document.addEventListener("keydown", (e) => {
  if (modal.open || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = keys[e.key.toLowerCase()];
  if (k) {
    e.preventDefault();
    act(k);
  }
});
load(book.index);
