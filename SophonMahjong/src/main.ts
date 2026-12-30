import { roomKey } from "./ladder";
import "./room.css";
import { accountLink } from "./ladder.ts";
import { ladder, fresh as matchId } from "./ladder.ts";
import { Advisor } from "./compare.ts";
import "./compare.css";
import { decode, result as matchResult } from "./forecast.ts";
import "./style.css";
import { art, icon, portrait, tile } from "./art.ts";
import {
  deal,
  claims,
  plays,
  botClaim,
  waiting,
  botPlay,
  play,
  respond,
  allowed,
  view,
  type Game,
  type Action,
  type Seat,
} from "./game.ts";
import { advise, sorted, advances, type Level } from "./hand.ts";
import { suit, indicators, score, type Rule } from "./scoring.ts";
import { exchange, exchangePick, missingPick, setMissing } from "./sichuan.ts";
import {
  en,
  L,
  language,
  modes,
  modesText,
  summary,
  difficulty,
  levels,
  name,
  wind,
  suitName,
  action,
  label,
  rules,
  term,
} from "./labels.ts";

const app = document.querySelector<HTMLElement>("#app")!;
const dialog = document.querySelector<HTMLDialogElement>("#dialog")!;
const key = "sophon-mj-1";
function get(k: string) {
  try {
    return localStorage.getItem(roomKey(key + k));
  } catch {
    return null;
  }
}
function save(k: string, val: string) {
  try {
    localStorage.setItem(roomKey(key + k), val);
  } catch {
    /* Session-only mode. */
  }
}
function restore(): Game {
  try {
    const g = JSON.parse(get("game") || "null");
    if (
      g &&
      modes.includes(g.rule) &&
      levels.includes(g.level) &&
      g.seats.length === 4 &&
      Array.isArray(g.wall)
    )
      return g;
  } catch {
    /* An invalid save must not block a new game. */
  }
  return deal();
}
const link = new URL(location.href);
language((link.searchParams.get("lang") || get("lang")) === "en");
let g = restore();
let sound = get("sound") !== "off",
  fast = get("fast") === "on";
let mode = g.rule,
  level = g.level;
let panel: "new" | "rules" | "history" | "result" | null = null;
let selected: number[] = [],
  hint = "",
  undo: Game | null = null;
let timer = 0,
  audio: AudioContext | undefined,
  auto = false;
function clickSound(high = false) {
  if (!sound) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    for (const [f, t] of [
      [high ? 1050 : 680, 0],
      [high ? 1460 : 490, 0.035],
    ]) {
      const o = audio.createOscillator(),
        gain = audio.createGain(),
        start = audio.currentTime + t;
      o.type = "sine";
      o.frequency.value = f;
      gain.gain.setValueAtTime(0.085, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.085);
      o.connect(gain).connect(audio.destination);
      o.start(start);
      o.stop(start + 0.09);
    }
  } catch {
    /* Audio is optional. */
  }
}
const isTurn = () => g.phase === "play" && g.turn === 0;
const isEnd = () => g.phase === "end";
const human = () => g.seats[0];
const sign = (n: number) => (n > 0 ? "+" + n : String(n));
function button(
  cmd: string,
  html: string,
  cls = "",
  disabled = false,
  title = "",
) {
  return `<button type="button" data-do="${cmd}" class="${cls}" ${disabled ? "disabled" : ""} ${title ? `title="${title}" aria-label="${title}"` : ""}>${html}</button>`;
}
function header() {
  return `<header><a class="brand lobby-link" aria-label="${L("返回游戏大厅", "Back to Game Room")}" href="https://boardgame.sophontex.com/?lang=${en ? "en" : "zh"}"><img src="/mark.svg" alt=""><div>${L("智子麻将", "Mahjong")}<small>← ${L("游戏大厅", "Game Room")}</small></div></a>
 <nav aria-label="${L("选择规则", "Choose rules")}">${modes.map((m) => button("mode-" + m, modesText(m), m === g.rule ? "current" : "")).join("")}</nav>
 <div class="tools">
 ${button("lang-zh", "中文", en ? "lang" : "lang active")}<span>/</span>${button("lang-en", "English", en ? "lang active" : "lang")}
 <em></em>
 ${button("sound", icon(sound ? "sound" : "mute"), "tool", false, sound ? L("关闭声音", "Mute") : L("开启声音", "Unmute"))}
 ${button("rules", icon("rules") + "<span>" + L("规则", "Rules") + "</span>", "tool", false, L("游戏规则", "Rules"))}
 ${button("new", icon("plus") + L("新对局", "New game"), "new")}
 </div></header>`;
}
function melds(s: Seat, show = false) {
  return s.melds
    .map(
      (m) =>
        `<span class="meld">${m.tiles.map((t, j) => tile(m.kind === "concealed" && !show && (j === 0 || j === 3) ? -1 : t)).join("")}</span>`,
    )
    .join("");
}
function badges(s: Seat) {
  return [
    s.reach ? L("立直", "Riichi") : "",
    s.flowers.length ? L("花", "✿") + " " + s.flowers.length : "",
    s.missing !== -1 ? L("缺", "Void ") + suitName(s.missing) : "",
    s.won ? L("已胡", "Won") : "",
  ]
    .filter(Boolean)
    .map((t) => `<b class="badge">${t}</b>`)
    .join("");
}
function opponent(i: number) {
  const s = g.seats[i];
  const visible = s.won || isEnd();
  const active = g.turn === i && !isEnd();
  return `<section class="seat seat-${i} ${active ? "thinking" : ""}" aria-label="${name(i)}">
 <div class="who">${portrait(i)}<div><strong>${name(i)} <small>AI</small></strong><div><span class="seatwind">${wind(i)}</span> ${s.points}${badges(s)}</div></div></div>
 <div class="rack">${s.hand.map((t) => tile(visible ? t : -1)).join("")}${melds(s, visible)}</div></section>`;
}
function rivers() {
  return g.seats
    .map((s, i) => {
      const last =
        g.phase === "claim" && g.turn === i && g.last.kind !== "added";
      return `<div class="river river-${i} ${s.river.length > 18 ? "dense" : ""}" aria-label="${name(i)}">${s.river.map((t, j) => tile(t, last && j === s.river.length - 1 ? "recent" : "")).join("")}</div>`;
    })
    .join("");
}
function compass() {
  return `<div class="compass"><div class="dial">${g.seats.map((s, i) => `<span class="wind w${i} ${!isEnd() && g.turn === i ? "lit" : ""} ${s.won ? "won" : ""}">${wind(i)}</span>`).join("")}<strong>${g.wall.length}</strong><small>${L("余牌", "Tiles left")}</small></div></div>`;
}
function hand(options: Action[]) {
  const s = human(),
    ex = g.phase === "exchange";
  const can = allowed(s);
  const draw =
    (g.drawn && isTurn() && g.rule !== "sichuan") ||
    (isTurn() && g.drawn && s.thrown.length > 0);
  return `<div class="hand" aria-label="${L("我的手牌", "My hand")}">${s.hand
    .map((t, i) => {
      const chosen = selected.includes(i);
      const locked = ex
        ? !chosen &&
          (selected.length >= 3 ||
            (selected.length > 0 && suit(t) !== suit(s.hand[selected[0]])))
        : !isTurn() ||
          !can.includes(t) ||
          (!!s.reach && i !== s.hand.length - 1);
      const canReach = options.some(
        (a) => a.kind === "reach" && a.tiles[0] === t,
      );
      return `<button data-do="tile-${i}" class="piece ${chosen ? "selected" : ""} ${draw && i === s.hand.length - 1 ? "drawn" : ""} ${canReach ? "can-reach" : ""}" aria-label="${label(t)}" aria-pressed="${chosen}" title="${label(t)}" ${locked ? "disabled" : ""}>${tile(t)}</button>`;
    })
    .join("")}${melds(s, true)}</div>`;
}
function lastAction() {
  const ev = g.log.at(-1);
  if (!ev) return L("东家先出牌", "East starts");
  return `${name(ev.seat)} · ${action(ev.kind)} ${label(ev.tile)}`;
}
function status() {
  if (isEnd())
    return g.wins.length ? L("本局结束", "Hand complete") : action("empty");
  if (g.phase === "exchange")
    return (
      L("选择三张同花色的牌", "Pick three of one suit") +
      " · " +
      selected.length +
      "/3"
    );
  if (g.phase === "missing") return L("选择定缺花色", "Choose a suit to void");
  if (g.phase === "claim" && waiting(g)) return lastAction();
  if (human().won) return L("已胡牌 · 观战中", "You won · Watching");
  if (!isTurn())
    return g.phase === "claim"
      ? lastAction()
      : name(g.turn) + L(" 正在思考…", " is thinking…");
  if (human().reach)
    return L("立直中 · 摸切或胡牌", "Riichi · Discard the draw or win");
  return selected.length
    ? L("已选 ", "Selected ") + label(human().hand[selected[0]])
    : L("轮到你出牌", "Your turn");
}
function controls(options: Action[]) {
  const t = human().hand[selected[0]];
  if (isEnd())
    return (
      button("result", L("查看结算", "Results")) +
      button("again", L("再来一局", "Play again"), "primary")
    );
  if (g.phase === "exchange")
    return button(
      "give",
      L("换三张", "Exchange"),
      "primary",
      selected.length !== 3,
    );
  if (g.phase === "missing")
    return [0, 1, 2]
      .map((i) =>
        button(
          "miss-" + i,
          suitName(i),
          hint && missingPick(human().hand) === i ? "primary" : "",
        ),
      )
      .join("");
  if (g.phase === "claim" && options.length)
    return (
      button("pass", action("pass")) +
      options
        .map((a, j) =>
          button(
            "act-" + j,
            action(a.kind) +
              (a.kind === "chow"
                ? '<span class="mini">' +
                  sorted([...a.tiles, g.last.tile])
                    .map((t) => tile(t))
                    .join("") +
                  "</span>"
                : ""),
            a.kind === "win" ? "primary win" : "call",
          ),
        )
        .join("")
    );
  if (human().won)
    return button("skip", L("快进至结算", "Finish hand"), "primary");
  if (!isTurn()) return "";
  const calls = options
    .map((a, j) =>
      a.kind === "discard" || (a.kind === "reach" && a.tiles[0] !== t)
        ? ""
        : button(
            "act-" + j,
            action(a.kind) +
              (a.tiles.length && a.kind !== "reach"
                ? " " + label(a.tiles[0])
                : ""),
            a.kind === "win" ? "primary win" : "call",
          ),
    )
    .join("");
  return (
    calls +
    button(
      "discard",
      L("出牌", "Discard") + icon("arrow"),
      "primary",
      !selected.length,
    )
  );
}
function progress() {
  if (g.phase === "exchange")
    return L("点提示可自动选出三张牌", "Use Hint to select three tiles");
  if (isEnd())
    return (
      L("本局得分 · ", "Your score · ") +
      sign(human().points - (g.rule === "riichi" ? 25000 : 0))
    );
  if (human().won)
    return L("可快进查看最终得分", "Fast-forward to see the final scores");
  const v = view(g, 0);
  const a = advances(v.hand, v.open, v.visible);
  return (
    (a.distance === 0
      ? L("牌型听牌", "Ready shape")
      : a.distance + L(" 向听", " shanten")) +
    " · " +
    a.improvements.length +
    L(" 种进张", " useful types")
  );
}
function optionLabel(m: string) {
  const a = decode(m);
  return a.kind === "missing"
    ? L("定缺 ", "Void ") + suitName(a.tiles[0])
    : (a.kind === "exchange" ? L("换出", "Trade") : action(a.kind)) +
        " " +
        a.tiles.map(label).join(" ");
}
function preview(m: string) {
  const a = decode(m);
  hint = optionLabel(m);
  selected = [];
  if (["discard", "reach", "exchange"].includes(a.kind))
    for (const tile of a.tiles)
      selected.push(
        human().reach
          ? human().hand.length - 1
          : human().hand.findIndex(
              (v, i) => v === tile && !selected.includes(i),
            ),
      );
}
const league = ladder("mahjong", () => en),
  advisor = new Advisor();
g.match ??= matchId();
void league.refresh();
const comparison = document.createElement("dialog");
comparison.className = "forecast";
document.body.append(comparison);
function showComparison() {
  comparison.innerHTML =
    '<div class="forecast-head"><small>' +
    (g.rule === "sichuan"
      ? L(
          "按终局最高分估算，平分计和。",
          "Win by finishing with the most points. Ties count as draws.",
        )
      : L(
          "按本局和牌估算，流局计和。",
          "Win by completing your hand. An exhaustive draw counts as a tie.",
        )) +
    '</small><button type="button" aria-label="' +
    (en ? "Close" : "关闭") +
    '">✕</button></div>' +
    advisor.html(optionLabel, en);
  if (!comparison.open) comparison.showModal();
}
function simulateChoices() {
  g.match!.assisted = true;
  save("game", JSON.stringify(g));
  advisor.run(
    new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
    g,
    () => {
      if (comparison.open) showComparison();
    },
  );
  showComparison();
}
comparison.addEventListener("click", (e) => {
  const el = (e.target as Element).closest("button");
  if (!el) return;
  const row = advisor.rows[Number(el.dataset.option)];
  if (row) preview(row.move);
  comparison.close();
  render();
});
comparison.addEventListener("close", () => advisor.clear());
function render() {
  clearTimeout(timer);
  const options = isTurn() ? plays(g) : g.phase === "claim" ? claims(g, 0) : [];
  const msg =
    hint ||
    (g.phase === "missing"
      ? L("换入 ", "Received ") + g.incoming.map(label).join(" · ")
      : isTurn() && options.some((a) => a.kind === "win")
        ? L("可以自摸了", "You can win by self-draw")
        : isTurn() && options.some((a) => a.kind === "reach")
          ? L("选带金点的牌可立直", "Select a gold-marked tile for riichi")
          : isTurn() && human().hand.some((t) => suit(t) === human().missing)
            ? L("先打完定缺花色", "Discard your void suit first")
            : isTurn()
              ? selected.length
                ? L("再点一次打出", "Tap again to discard")
                : L(
                    "点选手牌，再点一次打出",
                    "Select a tile, tap again to discard",
                  )
              : g.phase === "claim" && options.length
                ? L("选择操作或过牌", "Choose a call or pass")
                : progress());
  app.innerHTML =
    art() +
    header() +
    `<div class="ratingline"><a data-league></a>${accountLink("mahjong", en)}<small>${L("提示或悔牌后不计分", "Hints or undo make it unrated")}</small></div><main>
 <div class="felt">
 <div class="scenery"></div><div class="edge"></div>
 <div class="table-info"><div class="round"><i></i>${L("东一局", "East 1")}</div>${button("new", difficulty(g.level) + " " + icon("down"), "level")}
 ${
   g.rule === "riichi"
     ? `<div class="dora">${L("宝牌指示", "Indicators")}<div class="mini">${indicators(
         g,
       )
         .map((t) => tile(t))
         .join("")}</div></div>`
     : ""
 }</div>
 <div class="utilities">${button("history", icon("history") + "<span>" + L("牌局记录", "Moves") + "</span>", "ghost", false, L("牌局记录", "Moves"))}${button("speed", icon("speed") + (fast ? "2×" : "1×"), "ghost", false, L("切换速度", "Change speed"))}</div>
 <div class="board">${opponent(2)}${opponent(3)}${opponent(1)}${compass()}${rivers()}</div>
 <div class="south"><div class="player"><span class="seatwind">${wind(0)}</span> ${name(0)} <b class="dealer">${L("庄", "Dealer")}</b> <span>${human().points}</span> ${badges(human())}</div>
 <div class="status" role="status"><i></i>${status()}</div>
 <div class="last">${g.phase !== "claim" && g.log.length ? lastAction() : ""}</div></div>
 ${hand(options)}
 </div>
 <div class="bar">
 <div class="assist">${button("undo", icon("undo") + "<span>" + L("悔牌", "Undo") + "</span>", "secondary", !undo || isEnd(), L("悔牌", "Undo"))}
 ${button("hint", icon("hint") + L("提示", "Hint"), "secondary hint", !waiting(g), L("提示", "Hint"))}</div>
 <span class="guide ${hint ? "advice" : ""}">${msg}</span>
 <div class="actions">${controls(options)}</div></div>
 </main>`;
  league.paint(g.match);
  if (panel) {
    showPanel();
    return;
  }
  if (!isEnd() && !waiting(g))
    timer = window.setTimeout(
      step,
      g.phase === "claim" ? (fast ? 140 : 480) : fast ? 200 : 660,
    );
}
function resetSelection() {
  selected = [];
  hint = "";
}
function commit() {
  if (isEnd()) league.finish(g.match!, matchResult(g), g.level);

  resetSelection();
  save("game", JSON.stringify(g));
  if (isEnd()) {
    panel = "result";
    auto = false;
  }
  render();
}
function step() {
  if (waiting(g) || isEnd() || panel) return;
  if (g.phase === "claim") respond(g);
  else {
    play(g, botPlay(g));
    clickSound();
  }
  if (auto && !isEnd()) {
    timer = window.setTimeout(step, 10);
    return;
  }
  commit();
}
function open(p: typeof panel) {
  clearTimeout(timer);
  auto = false;
  panel = p;
  mode = g.rule;
  level = g.level;
  showPanel();
}
function close() {
  dialog.close();
  panel = null;
  render();
}
function start() {
  dialog.close();
  panel = null;
  undo = null;
  auto = false;
  g = deal(level, Math.random, mode);
  g.match = matchId();
  clickSound(true);
  commit();
}
function showPanel() {
  let content = "",
    title = "";
  if (panel === "new") {
    title = L("新对局", "New game");
    content = `<h3>${L("选择玩法", "Ruleset")}</h3><div class="choices">${modes.map((m) => button("pick-" + m, "<strong>" + modesText(m) + "</strong><small>" + summary(m) + "</small>", m === mode ? "chosen" : "")).join("")}</div>
 <h3>${L("AI 难度", "AI difficulty")}</h3><div class="levels">${levels.map((d) => button("level-" + d, difficulty(d), d === level ? "chosen" : "")).join("")}</div>
 <p>${L("和三位 AI 对局。开局将替换本机当前牌局。", "Play three AI opponents. Starting replaces the current hand on this device.")}</p>
 ${button("start", L("开始对局", "Start game") + icon("arrow"), "primary full")}`;
  } else if (panel === "rules") {
    title = modesText(g.rule);
    content =
      "<h3>" +
      summary(g.rule) +
      "</h3>" +
      rules(g.rule)
        .map((t) => "<p>" + t + "</p>")
        .join("") +
      `<p>${L("牌局自动保存在此浏览器。", "Hands are saved automatically in this browser.")}</p>` +
      button("new", L("切换玩法", "Switch rules"), "primary full");
  } else if (panel === "history") {
    title = L("牌局记录", "Move history");
    content = g.log.length
      ? g.log
          .map(
            (e, j) =>
              `<div class="entry"><small>${j + 1}</small><b>${wind(e.seat)} · ${name(e.seat)}</b><span>${action(e.kind)}</span>${e.tile >= 0 ? `<span class="mini">${tile(e.tile)}</span>${label(e.tile)}` : ""}</div>`,
          )
          .reverse()
          .join("")
      : "<p>" +
        L("出牌后可在这里回看。", "Your moves will appear here.") +
        "</p>";
  } else if (panel === "result") {
    title = g.wins.length
      ? g.wins.map((w) => name(w.winner)).join(" · ") + L(" 胡牌", " won")
      : action("empty");
    content =
      g.wins
        .map((w) => {
          const s = g.seats[w.winner],
            val = w.value;
          const h =
            s.hand.length + 3 * s.melds.length === 14
              ? s.hand
              : [...s.hand, w.tile];
          return `<section class="winner"><strong>${name(w.winner)} · ${w.self ? L("自摸", "Self-draw") : w.robbed ? L("抢杠胡", "Robbed kong") : name(w.from) + L("点炮", " dealt in")} · ${label(w.tile)}</strong>
 <div class="revealed">${h.map((t) => tile(t)).join("")}${melds(s, true)}</div>
 <p>${val.names.map((n) => term(n, g.rule)).join(" · ")} ${g.rule === "classic" ? "" : (val.fan ? " · " + val.fan + L("番", g.rule === "riichi" ? " han" : " fan") : "") + (val.fu ? " " + val.fu + L("符", " fu") : "") + " · " + val.points + L(" 分", " pts")}</p></section>`;
        })
        .join("") +
      g.seats
        .map(
          (s, i) =>
            `<div class="entry"><b>${wind(i)} · ${name(i)}</b><span>${badges(s)}</span><b>${sign(s.points - (g.rule === "riichi" ? 25000 : 0))}</b></div>`,
        )
        .join("") +
      button("again", L("再来一局", "Play again"), "primary full");
  }
  dialog.innerHTML = `<div class="modal-head"><h2 id="title">${title}</h2>${button("close", icon("close"), "tool", false, L("关闭", "Close"))}</div><div class="modal-body">${content}</div>`;
  if (!dialog.open) dialog.showModal();
}
function suggest() {
  const s = human();
  if (g.phase === "exchange") {
    const pick = exchangePick(s.hand);
    selected = [];
    for (const t of pick)
      selected.push(
        s.hand.findIndex((v, j) => v === t && !selected.includes(j)),
      );
    hint = L("建议换出同一门的三张牌", "Trade these three tiles of one suit");
  } else if (g.phase === "missing") {
    hint = L("建议定缺 ", "Void ") + suitName(missingPick(s.hand));
  } else if (g.phase === "claim") {
    const best = botClaim(g, 0, () => 0.5);
    hint = best
      ? L("建议", "Suggested move · ") +
        action(best.kind) +
        (best.kind === "chow" ? " " + best.tiles.map(label).join(" + ") : "")
      : L(
          "吃碰后须打一张，也可过牌保留手牌",
          "Call to form a group, or pass to stay closed",
        );
  } else if (g.drawn && score(g, 0))
    hint = L("建议自摸", "Take the self-draw win");
  else {
    const a = advise(view(g, 0));
    selected = [s.reach ? s.hand.length - 1 : s.hand.indexOf(a.tile)];
    hint =
      L("建议打", "Discard ") +
      label(a.tile) +
      " · " +
      (a.distance === 0
        ? L("牌型听牌", "Ready shape")
        : a.distance + L(" 向听", " shanten")) +
      " · " +
      a.improvements.length +
      L(" 种进张", " useful types");
  }
  render();
}
function input(cmd: string) {
  if (auto) return;
  const [op, arg] = cmd.split("-");
  const i = Number(arg),
    s = human();
  if (op === "lang") {
    language(arg === "en");
    save("lang", arg);
    link.searchParams.set("lang", arg);
    history.replaceState(null, "", link);
    hint = "";
    render();
    return;
  }
  if (op === "mode") {
    if (arg === g.rule) {
      open("new");
      return;
    }
    if (!isEnd() && (g.log.length || g.incoming.length)) {
      open("new");
      mode = arg as Rule;
      showPanel();
    } else {
      mode = arg as Rule;
      level = g.level;
      start();
    }
    return;
  }
  if (op === "pick") {
    mode = arg as Rule;
    showPanel();
    return;
  }
  if (op === "level") {
    level = arg as Level;
    showPanel();
    return;
  }
  if (op === "new" || op === "history" || op === "rules" || op === "result") {
    open(op);
    return;
  }
  if (op === "close") {
    close();
    return;
  }
  if (op === "start") {
    start();
    return;
  }
  if (op === "again") {
    mode = g.rule;
    level = g.level;
    start();
    return;
  }
  if (op === "sound") {
    sound = !sound;
    save("sound", sound ? "on" : "off");
    clickSound();
    render();
    return;
  }
  if (op === "speed") {
    fast = !fast;
    save("fast", fast ? "on" : "off");
    render();
    return;
  }
  if (op === "undo" && undo) {
    g = undo;
    g.match!.assisted = true;
    undo = null;
    commit();
    return;
  }
  if (op === "skip" && s.won) {
    clearTimeout(timer);
    auto = true;
    step();
    return;
  }
  if (!waiting(g)) return;
  if (op === "hint") {
    simulateChoices();
    suggest();
    return;
  }
  if (op === "tile") {
    hint = "";
    if (g.phase === "exchange") {
      selected = selected.includes(i)
        ? selected.filter((j) => j !== i)
        : [...selected, i];
      render();
      return;
    }
    if (!isTurn()) return;
    if (selected[0] !== i) {
      selected = [i];
      render();
      app
        .querySelector<HTMLButtonElement>(".selected")
        ?.focus({ preventScroll: true });
      return;
    }
  }
  const options = isTurn() ? plays(g) : claims(g, 0);
  const a: Action | undefined = options[i];
  undo = structuredClone(g);
  if (op === "give")
    exchange(
      g,
      selected.map((j) => s.hand[j]),
    );
  else if (op === "miss") setMissing(g, i);
  else if (op === "tile" || op === "discard")
    play(g, { kind: "discard", tiles: [s.hand[selected[0]]] });
  else if (op === "pass") respond(g);
  else if (op === "act" && a) {
    if (isTurn()) play(g, a);
    else respond(g, a);
  } else return;
  clickSound(op === "act");
  commit();
}
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-do]");
  if (b && !b.disabled) input(b.dataset.do!);
});
dialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  close();
});
document.addEventListener("keydown", (e) => {
  if (comparison.open) return;
  if (panel || auto) return;
  if (e.key === "Escape") {
    resetSelection();
    render();
  }
  if (!isTurn()) return;
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const buttons = [
      ...app.querySelectorAll<HTMLButtonElement>(".piece:enabled"),
    ];
    const at = buttons.findIndex((b) => b.classList.contains("selected"));
    const idx =
      at < 0
        ? 0
        : (at + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) %
          buttons.length;
    if (idx !== at) buttons[idx]?.click();
  }
});
save("game", JSON.stringify(g));
render();
