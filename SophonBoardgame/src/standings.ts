import { table, type Ladder } from "./ladder.ts";
const games =
  "go chess xiangqi mahjong army-chess gomoku reversi chinese-checkers ludo jungle checkers connect4 doudizhu guandan four-army banqi backgammon shogi janggi mancala morris hex tractor bridge hearts tictactoe".split(
    " ",
  );
const trigger = document.querySelector<HTMLButtonElement>("#standings")!;
const modal = document.querySelector<HTMLDialogElement>("#results")!;
const en = () => document.documentElement.lang === "en";
const t = (a: string, b: string) => (en() ? b : a);
let game = "gomoku",
  serial = 0,
  scope = "guest";
function display({ me, top }: Ladder) {
  const rows = top
    .map(
      (v) =>
        `<li class="${v.alias === me?.alias ? "mine" : ""}"><b>${top.findIndex((a) => a.elo === v.elo) + 1}</b><span>${v.alias === me?.alias ? t("我", "You") : v.alias}</span><small>${v.n} ${t("局", "played")}</small><strong>${v.elo}</strong></li>`,
    )
    .join("");
  const delta = me?.delta || 0;
  return `<div class="myrating"><div><small>${t("我的练习等级分", "My practice Elo")}</small><div class="elo">${me?.elo ?? 1200} <small>${me ? (delta > 0 ? "+" : "") + delta : ""}</small></div></div>
 <div class="record"><strong>${me?.rank ? "#" + me.rank : t("未上榜", "Unlisted")}</strong><div>${me?.w || 0} ${t("胜", "W")} · ${me?.d || 0} ${t("和", "D")} · ${me?.l || 0} ${t("负", "L")}</div></div></div>
 ${me ? `<div class="alias"><span>${t("匿名编号", "Player")} ${me.alias}</span><button id="publish">${me.listed ? t("退出本榜", "Leave board") : t("匿名加入本榜", "Join anonymously")}</button></div>` : `<p>${t("完成一局不使用提示和悔棋的对战，即可选择匿名上榜。", "Finish a match without hints or undo to join this board.")}</p>`}
 <h3>${t("匿名练习榜", "Practice leaderboard")} <small>TOP 20</small></h3>
 ${rows ? "<ol>" + rows + "</ol>" : "<p>" + t("还没有玩家选择上榜。", "No players have opted in yet.") + "</p>"}
 <a class="playnow" href="https://${game}.sophontex.com/?lang=${en() ? "en" : "zh"}">${t("进入游戏", "Play")} →</a>
 <details><summary>${t("如何计分与保护隐私", "Scoring and privacy")}</summary>
 <p>${t("各游戏独立计分，初始 1200。本站练习分未与国际等级分校准。入门、标准、进阶 AI 的参考分为 1000、1200、1400。每局按 32 ×（实际得分 − 预期得分）四舍五入。胜、和、负分别计 1、0.5、0。预期得分 = 1 ÷（1 + 对手数 × 10^((AI 参考分 − 本人分) / 400)）。麻将、红心大战和飞行棋按 3 名对手计算，其他按 1 名计算。", "Each game starts at 1200. Practice ratings are not calibrated to international ratings. AI reference ratings are 1000, 1200 and 1400. The change is 32 × (score − expected score), rounded. A win, draw or loss counts as 1, 0.5 or 0. Expected score = 1 / (1 + opponents × 10^((AI rating − player rating) / 400)). Mahjong, Hearts and Ludo count three opponents. Other games count one.")}</p>
 <p>${t("战绩由浏览器上报，供练习参考，不作赛事认证。使用提示、悔棋或让子不计分。围棋仅贴 7.5 目时计分。游客依靠本浏览器的 Cookie 找回战绩。清除前请登录并导入战绩。上榜只显示随机编号、局数和分数，可随时退出。", "Browser-reported practice results are not tournament ratings. Hints, undo and handicap games are unranked. Rated Go uses 7.5 komi. Guest records rely on a browser cookie. Sign in and import them before clearing cookies. Only a random alias, games and rating appear if you opt in. You can leave at any time.")}</p></details>`;
}
async function load(listed?: boolean) {
  const target = modal.querySelector("section")!,
    id = ++serial;
  target.textContent = t("正在读取战绩…", "Loading…");
  try {
    const data = await table(
      game,
      listed === undefined ? undefined : { listed, scope },
    );
    if (id !== serial) return;
    scope = data.scope;
    target.innerHTML = display(data);
    if (data.role === "guest") {
      const join = document.createElement("button");
      join.textContent = t(
        "注册或登录，跨设备保存战绩",
        "Sign up or log in to keep ratings across devices",
      );
      join.className = "join-from-ranking";
      join.onclick = () => {
        modal.close();
        document.getElementById("player")!.click();
      };
      target.querySelector(".myrating")?.after(join);
    }
    const publish = modal.querySelector<HTMLButtonElement>("#publish");
    if (publish) publish.onclick = () => void load(!data.me?.listed);
  } catch {
    if (id === serial) {
      target.innerHTML =
        '<button id="retry">' +
        t("战绩暂不可用，点此重试", "Unavailable · Retry") +
        "</button>";
      target.querySelector("button")!.onclick = () => void load();
    }
  }
}
function open() {
  modal.innerHTML = `<div class="rankhead"><h2>${t("玩家排名", "Player ratings")}</h2><button aria-label="${t("关闭", "Close")}">✕</button></div><select aria-label="${t("选择游戏", "Select game")}">${[
    ...document.querySelectorAll<HTMLAnchorElement>("a.card"),
  ]
    .map((a) => {
      const k = a.hostname.split(".")[0];
      return games.includes(k)
        ? '<option value="' +
            k +
            '">' +
            a.querySelector("h2")!.textContent +
            "</option>"
        : "";
    })
    .join("")}</select><section></section>`;
  const select = modal.querySelector("select")!;
  select.value = game;
  select.onchange = () => {
    game = select.value;
    void load();
  };
  modal.querySelector("button")!.onclick = () => modal.close();
  modal.showModal();
  void load();
}
export function setup() {
  trigger.hidden = false;
  trigger.onclick = open;
  const url = new URL(location.href),
    slug = url.searchParams.get("ladder");
  if (slug && games.includes(slug)) {
    game = slug;
    open();
  }
  modal.onclose = () => {
    const u = new URL(location.href);
    u.searchParams.delete("ladder");
    history.replaceState(null, "", u);
  };
}
