import { roomKey } from "./ladder";
import "./room.css";
import { accountLink } from "./ladder.ts";
import { ladder, fresh as matchId } from "./ladder.ts";
import { Advisor } from "./compare.ts";
import "./compare.css";
import { decode } from "./forecast.ts";
import "./style.css";
import {
  arrange,
  at,
  camp,
  cells,
  create,
  destinations,
  DOWN,
  FLAG,
  hq,
  levels,
  MINE,
  modes,
  placement,
  play,
  rank,
  sideOf,
  start,
  swap,
  UNKNOWN,
  validSave,
  view,
  type Game,
  type Mode,
  type Level,
  type Move,
  type Side,
} from "./game.ts";
import { suggest } from "./strategy.ts";
import {
  en,
  t,
  language,
  piece,
  army,
  modeName,
  modeDesc,
  describe,
  difficulty,
  ending,
  instructions,
} from "./text.ts";
import { rails, x, y, scene, insignia, icon } from "./art.ts";

const root = document.querySelector<HTMLElement>("#app")!;
const modal = document.querySelector<HTMLDialogElement>("dialog")!;
const base = "sophon-junqi-v1-";
function get(key: string) {
  try {
    return localStorage.getItem(roomKey(base + key));
  } catch {
    return null;
  }
}
function store(key: string, data: string) {
  try {
    localStorage.setItem(roomKey(base + key), data);
  } catch {
    /* private browsing */
  }
}
function saved() {
  try {
    const g = JSON.parse(get("game") || "null");
    if (validSave(g)) return g as Game;
  } catch {
    /* discard malformed saves */
  }
  return create();
}
const url = new URL(location.href);
language((url.searchParams.get("lang") || get("lang")) === "en");
let game = saved(),
  sound = get("sound") !== "off",
  previous: Game | undefined;
let selected = -1,
  notice = "",
  hint: Move | undefined,
  tab: "units" | "log" = "units";
let panel: "new" | "rules" | "result" | "resign" | "more" | "log" | null = null;
let preset = game.mode,
  skill = game.level,
  clock = 0;
let audio: AudioContext | undefined;
function clack(battle = false) {
  if (!sound) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
    const start = audio.currentTime;
    for (const f of battle ? [280, 560, 155] : [520, 930]) {
      const o = audio.createOscillator(),
        gain = audio.createGain();
      o.type = "triangle";
      o.frequency.value = f;
      gain.gain.setValueAtTime(0.13, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.115);
      o.connect(gain).connect(audio.destination);
      o.start();
      o.stop(start + 0.125);
    }
  } catch {
    /* optional */
  }
}
function button(
  id: string,
  content: string,
  cls = "",
  label = "",
  disabled = false,
) {
  return (
    '<button type="button" data-id="' +
    id +
    '" class="' +
    cls +
    '" ' +
    (disabled ? "disabled" : "") +
    (label ? ' aria-label="' + label + '" title="' + label + '"' : "") +
    ">" +
    content +
    "</button>"
  );
}
const title = () =>
  game.finish
    ? game.winner === 0
      ? t("和棋", "Draw")
      : game.winner === 1
        ? t("你赢了", "Victory")
        : t("蓝方获胜", "Blue wins")
    : game.setup
      ? t("战前布阵", "Deployment")
      : game.turn === 1
        ? t("轮到你了", "Your move")
        : t("蓝方思考中", "Blue is thinking");
const block = () => game.finish || game.turn === -1;
function header() {
  return (
    '<header><div class="head-row"><a class="brand lobby-link" aria-label="' +
    t("返回游戏大厅", "Back to Game Room") +
    '" href="https://boardgame.sophontex.com/?lang=' +
    (en ? "en" : "zh") +
    '"><img alt="" src="/mark.svg"><div>' +
    t("智子军棋", "Army Chess") +
    "<small>" +
    t("← 游戏大厅", "← Game Room") +
    '</small></div></a><nav aria-label="' +
    t("选择玩法", "Game mode") +
    '">' +
    modes
      .map((m) => button("mode-" + m, modeName(m), game.mode === m ? "on" : ""))
      .join("") +
    '</nav><div class="tools">' +
    accountLink("army-chess", en) +
    button("zh", "中文", en ? "" : "active") +
    "<span>/</span>" +
    button("en", "English", en ? "active" : "") +
    "<i></i>" +
    button(
      "sound",
      icon(sound ? "sound" : "mute"),
      "round",
      sound ? t("静音", "Mute") : t("开启声音", "Unmute"),
    ) +
    button(
      "rules",
      icon("book") + "<span>" + t("规则", "Rules") + "</span>",
      "round",
      t("游戏规则", "Rules"),
    ) +
    "</div></div></header>"
  );
}
function board() {
  const visible = game.finish ? game.board : view(game, 1);
  const options =
    selected < 0
      ? []
      : game.setup
        ? cells.filter(
            (i) =>
              visible[i] > 0 &&
              i !== selected &&
              placement(visible[selected], i) &&
              placement(visible[i], selected),
          )
        : destinations(visible, selected, game.mode);
  const last = game.log.at(-1);
  return (
    '<section aria-label="' +
    t("军棋棋盘", "Army Chess board") +
    '" class="map">' +
    rails +
    cells
      .map((i) => {
        const v = visible[i],
          r = rank(v),
          hidden = r === UNKNOWN || r === DOWN;
        const name =
          r === DOWN
            ? piece(r)
            : v
              ? army(sideOf(v)) + " " + piece(r, true)
              : camp(i)
                ? t("行营", "Camp")
                : hq(i)
                  ? t("大本营", "Headquarters")
                  : t("兵站", "Station");
        const legal = options.includes(i);
        const cls = [
          "square",
          i === selected ? "selected" : "",
          legal ? (game.setup ? "swap" : v ? "target" : "legal") : "",
          hint?.to === i ? "advised" : "",
          last?.to === i ? "last" : "",
          last?.from === i ? "origin" : "",
        ].join(" ");
        const content = !v
          ? ""
          : '<span class="stone ' +
            (r === DOWN ? "down" : v > 0 ? "red" : "blue") +
            '">' +
            (hidden
              ? insignia()
              : "<strong>" +
                piece(r) +
                "</strong>" +
                (r < 10 ? "<small>" + r + "</small>" : "")) +
            "</span>";
        return (
          '<button type="button" class="' +
          cls +
          '" data-id="cell-' +
          i +
          '" style="left:' +
          x(i) / 6 +
          "%;top:" +
          y(i) / 7.96 +
          '%" title="' +
          at(i) +
          " · " +
          name +
          '" aria-label="' +
          at(i) +
          " " +
          name +
          '" aria-pressed="' +
          (i === selected) +
          '" ' +
          (block() ? "disabled" : "") +
          ">" +
          content +
          "</button>"
        );
      })
      .join("") +
    "</section>"
  );
}
function status() {
  if (notice) return notice;
  if (game.finish) return ending(game.finish);
  if (game.setup)
    return selected < 0
      ? t("选择两枚红棋，交换位置", "Select two red pieces to swap")
      : t("选择另一枚红棋换位", "Pick a second piece");
  if (game.turn === -1) {
    const own = game.log.at(-1);
    return own
      ? describe(own, game.mode)
      : t("等待对手走棋…", "Waiting for the opponent…");
  }
  if (selected >= 0)
    return (
      piece(game.board[selected]) +
      " · " +
      t("点选亮起的落点", "Select a highlighted stop")
    );
  const last = game.log.at(-1);
  return last
    ? describe(last, game.mode)
    : game.mode === "flip"
      ? t("点击任意暗子翻开", "Tap any piece to flip")
      : t("选择一枚红棋开始行动", "Select a red piece to move");
}
function team(s: Side) {
  const count = game.board.filter((p) => p * s > 0).length;
  return (
    '<div class="team ' +
    (s === 1 ? "red" : "blue") +
    '"><div class="patch">' +
    icon("star") +
    "</div><div><b>" +
    army(s) +
    "</b><span>" +
    (s === 1 ? t("你", "You") : "AI") +
    "</span></div><strong>" +
    count +
    "</strong></div>"
  );
}
function selector(value: Level) {
  return (
    '<div class="pick"><label for="level">' +
    t("AI 难度", "AI level") +
    '</label><div class="select"><select id="level">' +
    levels
      .map(
        (l) =>
          '<option value="' +
          l +
          '" ' +
          (value === l ? "selected" : "") +
          ">" +
          difficulty(l) +
          "</option>",
      )
      .join("") +
    "</select>" +
    icon("chevron") +
    "</div></div>"
  );
}
function controls() {
  const more = button(
    "more",
    icon("menu"),
    "squareBtn",
    t("更多操作", "More actions"),
  );
  if (game.finish)
    return (
      '<div class="actions">' +
      button("summary", t("查看结果", "Results")) +
      button("new", icon("refresh") + t("新对局", "New game"), "primary") +
      more +
      "</div>"
    );
  if (game.setup)
    return (
      selector(game.level) +
      '<div class="actions">' +
      button("shuffle", icon("swap") + t("随机布阵", "Shuffle")) +
      button("start", icon("flag") + t("开始对局", "Start game"), "primary") +
      "</div>"
    );
  return (
    '<div class="actions">' +
    button("undo", icon("undo") + t("悔棋", "Undo"), "", "", !previous) +
    button(
      "hint",
      icon("hint") + t("提示", "Hint"),
      "primary",
      "",
      game.turn !== 1,
    ) +
    more +
    "</div>"
  );
}
function historyRows() {
  return game.log.length
    ? game.log
        .map(
          (e, i) =>
            "<li><small>" +
            (i + 1) +
            '</small><i class="' +
            (e.side === 1 ? "red" : "blue") +
            '"></i>' +
            describe(e, game.mode) +
            "</li>",
        )
        .reverse()
        .join("")
    : '<div class="empty">' +
        t("开局后可在这里查看每一步。", "Moves will appear here.") +
        "</div>";
}
function guide() {
  return (
    '<div class="ladder">' +
    [9, 8, 7, 6, 5, 4, 3, 2, 1]
      .map(
        (r) =>
          '<div title="' +
          piece(r, true) +
          '"><b>' +
          r +
          "</b>" +
          piece(r) +
          "</div>",
      )
      .join("") +
    '</div><div class="notes">' +
    [
      t(
        "工兵可排雷，也可沿铁路转弯。",
        "Engineers clear mines and turn on rails.",
      ),
      t("炸弹与任何棋子同归于尽。", "Bombs remove both pieces."),
      t("行营内的棋子不会被攻击。", "Pieces in camps are safe."),
    ]
      .map((s) => "<div><i></i>" + s + "</div>")
      .join("") +
    "</div>"
  );
}
function panelHtml() {
  const fight = !game.setup;
  return (
    '<aside><div class="command"><div class="art">' +
    scene +
    '<div class="tag"><span></span>' +
    modeName(game.mode) +
    (fight ? " · " + difficulty(game.level) : "") +
    "</div><h1>" +
    title() +
    '</h1></div><div class="below"><div class="score">' +
    team(1) +
    "<i>VS</i>" +
    team(-1) +
    '</div><div class="status" role="status">' +
    status() +
    "</div>" +
    controls() +
    '<div class="ratingline"><a data-league></a><small>' +
    t("提示或悔棋后不计分", "Hints or undo make it unrated") +
    "</small></div>" +
    '</div></div><section class="reference"><div class="tabs">' +
    button(
      "units",
      icon("layers") + t("军衔大小", "Ranks"),
      tab === "units" ? "current" : "",
    ) +
    button(
      "log",
      icon("list") + t("对局记录", "Moves"),
      tab === "log" ? "current" : "",
    ) +
    "</div>" +
    (tab === "units" ? guide() : "<ol>" + historyRows() + "</ol>") +
    "</section></aside>"
  );
}
function optionLabel(m: string) {
  const { from, to } = decode(m);
  return (
    (from === to
      ? t("翻开 ", "Flip ")
      : piece(game.board[from]) + " " + at(from) + " → ") + at(to)
  );
}
function preview(m: string) {
  hint = decode(m);
  selected = hint.from === hint.to ? -1 : hint.from;
  notice = optionLabel(m);
}
const league = ladder("army-chess", () => en),
  advisor = new Advisor();
game.match ??= matchId();
void league.refresh();
const comparison = document.createElement("dialog");
comparison.className = "forecast";
document.body.append(comparison);
function showComparison() {
  comparison.innerHTML =
    '<div class="forecast-head"><small>' +
    t(
      "选择走法可在棋盘上预览。本局不计分。",
      "Choose a move to preview it. This game is unrated.",
    ) +
    '</small><button type="button" aria-label="' +
    (en ? "Close" : "关闭") +
    '">✕</button></div>' +
    advisor.html(optionLabel, en);
  if (!comparison.open) comparison.showModal();
}
function simulateChoices() {
  game.match!.assisted = true;
  store("game", JSON.stringify(game));
  advisor.run(
    new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
    game,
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
  const before = (document.activeElement as HTMLElement)?.dataset.id;
  clearTimeout(clock);
  root.innerHTML =
    header() +
    '<main class="' +
    (game.setup ? "setup" : "playing") +
    '">' +
    board() +
    panelHtml() +
    "</main>";
  league.paint(game.match);
  if (panel) {
    show();
    return;
  }
  if (
    before &&
    document.documentElement.matches(":focus-within") === false &&
    before.startsWith("cell-")
  )
    root
      .querySelector<HTMLButtonElement>('[data-id="' + before + '"]')
      ?.focus({ preventScroll: true });
  if (!game.setup && !game.finish && game.turn === -1)
    clock = window.setTimeout(
      () => move(suggest(game)),
      game.log.at(-1)?.target ? 1350 : 780,
    );
}
function reset() {
  selected = -1;
  notice = "";
  hint = undefined;
}
function commit() {
  if (game.finish && game.winner !== undefined)
    league.finish(
      game.match!,
      game.winner === 0 ? 0.5 : game.winner === 1 ? 1 : 0,
      game.level,
    );

  reset();
  store("game", JSON.stringify(game));
  render();
}
function move(m: Move) {
  if (game.turn === 1) previous = structuredClone(game);
  play(game, m);
  clack(!!game.log.at(-1)?.target);
  if (game.finish) panel = "result";
  commit();
  if (!game.finish && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const { from, to } = m;
    const b = root.querySelector<HTMLElement>(
      '[data-id="cell-' + to + '"] .stone',
    );
    if (from === to)
      b?.animate(
        [{ transform: "rotateY(90deg)" }, { transform: "rotateY(0deg)" }],
        { duration: 220 },
      );
    else if (!game.log.at(-1)?.target && b) {
      const area = root.querySelector(".map")!.getBoundingClientRect();
      const dx = ((x(from) - x(to)) * area.width) / 600,
        dy = ((y(from) - y(to)) * area.height) / 796;
      const parent = b.parentElement!;
      parent.style.zIndex = "2";
      const animation = b.animate(
        [{ translate: dx + "px " + dy + "px" }, { translate: "0px 0px" }],
        { duration: 220, easing: "ease-out" },
      );
      animation.onfinish = () => {
        parent.style.zIndex = "";
      };
    } else
      b?.animate([{ scale: 0.8 }, { scale: 1.1 }, { scale: 1 }], {
        duration: 275,
      });
  }
}
function fresh(mode: Mode, level = game.level) {
  panel = null;
  modal.close();
  previous = undefined;
  tab = "units";
  game = create(mode, level);
  game.match = matchId();
  commit();
}
function select(i: number) {
  if (block()) return;
  const a = game.board[i];
  notice = "";
  hint = undefined;
  if (selected === i) {
    reset();
    render();
    return;
  }
  if (game.setup) {
    if (a <= 0) {
      notice = t("请选择红方棋子", "Choose a red piece");
    } else if (selected < 0) selected = i;
    else if (swap(game, selected, i)) {
      clack();
      commit();
      return;
    } else {
      const r = placement(game.board[selected], i) ? a : game.board[selected];
      notice =
        r === FLAG
          ? t("军旗只能放在大本营", "Flags belong in headquarters")
          : r === MINE
            ? t("地雷只能放在最后两排", "Mines stay in the back two rows")
            : t("炸弹不能放在第一排", "No bombs on the front row");
    }
  } else if (game.down[i]) {
    move({ from: i, to: i });
    return;
  } else if (a > 0) {
    const legal = destinations(view(game, 1), i, game.mode);
    if (legal.length) selected = i;
    else {
      selected = -1;
      notice =
        a >= MINE
          ? piece(a) + t("不可移动", " cannot move")
          : hq(i) && game.mode !== "flip"
            ? t("不可离开大本营", "Cannot leave headquarters")
            : t("这枚棋子暂时无路可走", "This piece has no legal move");
    }
  } else if (
    selected >= 0 &&
    destinations(view(game, 1), selected, game.mode).includes(i)
  ) {
    move({ from: selected, to: i });
    return;
  } else
    notice =
      camp(i) && a
        ? t("行营内不能攻击", "Camps protect their occupants")
        : selected < 0
          ? t("先选一枚红棋", "Select a red piece first")
          : t("不能走到这里", "Illegal destination");
  render();
}
function open(next: typeof panel, mode = game.mode) {
  clearTimeout(clock);
  preset = mode;
  skill = game.level;
  panel = next;
  show();
}
function close() {
  modal.close();
  panel = null;
  render();
}
function show() {
  let heading = "",
    html = "";
  if (panel === "new") {
    heading = t("新对局", "New game");
    html =
      '<div class="choices">' +
      modes
        .map((m) =>
          button(
            "pick-" + m,
            "<b>" + modeName(m) + "</b><small>" + modeDesc(m) + "</small>",
            preset === m ? "chosen" : "",
          ),
        )
        .join("") +
      "</div>" +
      selector(skill) +
      (game.finish
        ? ""
        : "<p>" +
          t("新对局将替换当前棋局。", "This will replace your current game.") +
          "</p>") +
      button(
        "confirm",
        t("开始新对局", "New game") + icon("start"),
        "primary wide",
      );
  } else if (panel === "rules") {
    heading = t("军棋规则", "How to play");
    html =
      instructions(game.mode)
        .map(([a, b]) => "<h3>" + a + "</h3><p>" + b + "</p>")
        .join("") +
      guide() +
      button("new", t("切换玩法", "Change mode"), "wide");
  } else if (panel === "result") {
    heading = title();
    html =
      '<div class="score">' +
      team(1) +
      "<i>VS</i>" +
      team(-1) +
      "</div><p>" +
      ending(game.finish!) +
      " · " +
      game.log.length +
      t(" 步", " moves") +
      "</p>" +
      button("again", t("再来一局", "Play again"), "primary wide") +
      button("close", t("查看终局", "Review board"), "wide");
  } else if (panel === "resign") {
    heading = t("确认认输？", "Resign?");
    html =
      button("quit", t("认输并结束对局", "Resign and end game"), "wide") +
      button("close", t("继续对局", "Keep playing"), "primary wide");
  } else if (panel === "log") {
    heading = t("对局记录", "Move history");
    html = "<ol>" + historyRows() + "</ol>";
  } else {
    heading = modeName(game.mode);
    html =
      button("new", icon("refresh") + t("新对局", "New game"), "wide") +
      button("history", icon("list") + t("对局记录", "Move history"), "wide") +
      button("rules", icon("book") + t("游戏规则", "Rules"), "wide") +
      (!game.finish
        ? button("resign", icon("flag") + t("认输", "Resign"), "wide")
        : "");
  }
  modal.innerHTML =
    '<div class="dialogHead"><h2 id="heading">' +
    heading +
    "</h2>" +
    button("close", icon("close"), "round", t("关闭", "Close")) +
    '</div><div class="body">' +
    html +
    "</div>";
  if (!modal.open) modal.showModal();
}
function act(id: string) {
  const [cmd, arg] = id.split("-");
  if (cmd === "cell") return select(Number(arg));
  if (cmd === "zh" || cmd === "en") {
    language(cmd === "en");
    store("lang", cmd);
    url.searchParams.set("lang", cmd);
    history.replaceState(null, "", url);
    notice = "";
  } else if (cmd === "sound") {
    sound = !sound;
    store("sound", sound ? "on" : "off");
    clack();
  } else if (cmd === "mode") {
    const mode = arg as Mode;
    if (
      mode === game.mode ||
      (game.log.length && !game.finish) ||
      mode === "flip"
    )
      return open("new", mode);
    if (game.setup) {
      game.mode = mode;
      return commit();
    }
    return fresh(mode);
  } else if (cmd === "shuffle" && game.setup) {
    game.board.splice(30, 30, ...arrange(Math.random, false).reverse());
    clack();
    return commit();
  } else if (cmd === "start" && game.setup) {
    start(game);
    clack();
    return commit();
  } else if (cmd === "hint" && !block()) {
    if (game.setup) return;
    simulateChoices();
    hint = suggest(game, "hard");
    selected = hint.from === hint.to ? -1 : hint.from;
    notice =
      hint.from === hint.to
        ? t("建议翻开 ", "Flip ") + at(hint.to)
        : piece(game.board[hint.from]) +
          " · " +
          at(hint.from) +
          " → " +
          at(hint.to);
  } else if (cmd === "undo" && previous) {
    game = previous;
    game.match!.assisted = true;
    previous = undefined;
    return commit();
  } else if (cmd === "log" || cmd === "units") tab = cmd;
  else if (
    cmd === "rules" ||
    cmd === "new" ||
    cmd === "more" ||
    cmd === "resign"
  )
    return open(cmd);
  else if (cmd === "summary") return open("result");
  else if (cmd === "history") return open("log");
  else if (cmd === "quit") {
    game.finish = "resign";
    game.winner = -1;
    panel = "result";
    return commit();
  } else if (cmd === "again") return fresh(game.mode);
  else if (cmd === "pick") {
    preset = arg as Mode;
    return show();
  } else if (cmd === "confirm") return fresh(preset, skill);
  else if (cmd === "close") return close();
  render();
}
document.addEventListener("change", (e) => {
  const select = e.target as HTMLSelectElement;
  if (select.id !== "level") return;
  if (panel === "new") skill = select.value as Level;
  else if (game.setup) {
    game.level = select.value as Level;
    game.board.splice(
      0,
      30,
      ...arrange(Math.random, game.level !== "easy").map((x) => (x ? -x : 0)),
    );
    commit();
  }
});
document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>("button[data-id]");
  if (b && !b.disabled) act(b.dataset.id!);
});
modal.addEventListener("cancel", (e) => {
  e.preventDefault();
  close();
});
document.addEventListener("keydown", (e) => {
  if (comparison.open) return;
  if (panel) return;
  if (e.key === "Escape") {
    reset();
    render();
  }
  const id = (document.activeElement as HTMLElement)?.dataset.id;
  if (!id?.startsWith("cell-")) return;
  const d = (
    { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 } as Record<
      string,
      number
    >
  )[e.key];
  if (d) {
    e.preventDefault();
    root
      .querySelector<HTMLButtonElement>(
        '[data-id="cell-' + (Number(id.slice(5)) + d) + '"]',
      )
      ?.focus();
  }
});
commit();
