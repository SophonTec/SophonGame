import "./account.css";
import { hub, watchAccount } from "./ladder";

type Row = { game: string; elo: number; matches: number };
type View = {
  role: "guest" | "guardian" | "student";
  students?: { label: string; key: string }[];
  name?: string;
  scope: string;
  current: Row[];
  available: Row[];
  guestCount: number;
  reauth?: boolean;
};
const dialog = document.querySelector<HTMLDialogElement>("#account")!;
const button = document.querySelector<HTMLButtonElement>("#player")!;
const english = () => document.documentElement.lang === "en";
const t = (a: string, b: string) => (english() ? b : a);
const language = () => (english() ? "en" : "zh");
const home = "https://www.sophontex.com";
const url = new URL(location.href);
const cards = () => [...document.querySelectorAll<HTMLAnchorElement>("a.card")];
const gameCard = (game: string) =>
  cards().find((a) => a.hostname === game + ".sophontex.com");
const from = gameCard(url.searchParams.get("from") || "");
let scan = /^#approve=(\d{8})$/.exec(url.hash)?.[1] || "";
let revision = 0,
  waiting = false,
  writing = false,
  guest = false;
const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const action = (id: string, label: string, primary = false) =>
  `<button type="button" data-op="${id}" class="${primary ? "solid" : ""}">${label}</button>`;
async function post<T = unknown>(op: string, values: object = {}): Promise<T> {
  const result = await fetch("/account", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15500),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, ...values }),
  });
  if (!result.ok) throw result.status;
  return result.json();
}
function frame(title: string, content: string) {
  dialog.innerHTML = `<div class="account-head"><h2>${title}</h2><button type="button" data-op="close" aria-label="${t("关闭", "Close")}">×</button></div>${content}<p role="alert"></p>`;
  if (!dialog.open) dialog.showModal();
}
function error(code: unknown) {
  const text =
    code === 410
      ? t(
          "授权码已过期或无效，请重新获取。",
          "Invalid or expired code. Request another one.",
        )
      : code === 429
        ? t("操作频繁，请稍后再试。", "Please wait a little and try again.")
        : code === 401 || code === 409
          ? t(
              "账户已变化，请刷新后再试。",
              "Your account changed. Refresh and try again.",
            )
          : t(
              "暂时无法完成，请刷新后重试。",
              "Could not complete this. Refresh and retry.",
            );
  const alert = dialog.querySelector("[role=alert]")!;
  alert.textContent = text;
  alert.insertAdjacentHTML("beforeend", action("view", t("刷新", "Refresh")));
}
function rows(items: Row[], choose = false) {
  return items
    .map((r) => {
      const name = gameCard(r.game)?.querySelector("h2")?.textContent;
      if (!name) return "";
      return `<label class="score-row">${choose ? `<input type="checkbox" name="save" value="${esc(r.game)}">` : ""}<span>${esc(name)}</span><small>${r.matches} ${t("局", "games")}</small><b>${r.elo}</b></label>`;
    })
    .join("");
}
function render(v: View) {
  guest = v.role === "guest";
  document.documentElement.dataset.player = v.role;
  let html = "";
  const loggedIn = !guest;
  if (loggedIn) {
    const name =
      v.role === "student"
        ? t("学生", "Student") + (v.name ? " · " + esc(v.name) : "")
        : t("家长本人", "Guardian");
    html += `<p class="signed">${name} · ${t("已连接 SophonTex", "Connected to SophonTex")}</p>`;
    if (from)
      html += action(
        "back",
        t("返回", "Back to ") + esc(from.querySelector("h2")!.textContent!),
        true,
      );
    if (v.available.length) {
      html += `<section><h3>${t("保存游客战绩", "Keep guest ratings")}</h3><p>${t("请只勾选自己的游戏。导入后将从游客档案移走，默认不公开，不覆盖账户已有分数。", "Select only your own games. Imported records leave the guest profile and start private. Existing ratings stay unchanged.")}</p>${rows(v.available, true)}${action("import", t("导入选中战绩", "Import selected records"))}</section>`;
    }
    html += `<section><h3>${t("我的站内练习分", "My practice ratings")}</h3>${rows(v.current) || `<p>${t("完成一局计分对战即可在这里查看战绩。", "Finish a rated game to see your record here.")}</p>`}</section>`;
  } else {
    html += `<p>${t("登录后可跨设备保留 26 款对战游戏的 Elo 和胜负记录。单人闯关进度仍保存在当前浏览器。", "Keep ratings and results for 26 competitive games across devices. Solo progress stays in this browser.")}</p>`;
    if (v.guestCount)
      html += `<p class="signed">${t("此浏览器有游客战绩，登录后可选择导入。", "You can import guest results after signing in.")}</p>`;
    if (!v.students) {
      const back =
        "/boardgame-return?lang=" +
        language() +
        (from ? "&from=" + from.hostname.split(".")[0] : "");
      const link = (path: string, label: string, primary = false) =>
        `<a class="${primary ? "solid" : ""}" href="${home}/${path}?lang=${language()}&amp;next=${encodeURIComponent(back)}">${label} ↗</a>`;
      if (v.reauth)
        html += `<p>${t("从学生切换到家长需要重新登录。请在主站退出之前的家长账号后再登录。", "To switch from a student, sign out on the main site and sign in again as a guardian.")}</p>${link("guardian", t("前往主站", "Open SophonTex"))}`;
      html += `<div class="account-pair">${link("signup", t("注册家庭账户", "Create family account"), true)}${link("login", t("家长登录", "Guardian login"))}</div><p>${t("注册或登录后将自动返回这里，请选择玩家。", "After signing up or logging in, you’ll return here to select a player.")}</p>${action("view", t("已登录，刷新账户", "Refresh after login"))}`;
    } else if (!scan)
      html += action(
        "guardian",
        t("使用家长本人账户", "Play as guardian"),
        true,
      );
  }
  if (v.students?.length) {
    const options = v.students
      .map((s) => `<option value="${esc(s.key)}">${esc(s.label)}</option>`)
      .join("");
    html += `<section><h3>${t("家长授权", "Guardian approval")}</h3><label>${t("选择学生", "Select student")}<select id="student"><option value="">${t("请选择", "Choose a student")}</option>${options}</select></label>`;
    if (guest && !scan)
      html += action("student", t("授权此设备并进入", "Approve this device"));
    html += `<details ${scan ? "open" : ""}><summary>${t("为另一台设备授权", "Approve another device")}</summary>
 <p>${t("只授权你认识的设备。请核对学生屏幕上的 8 位码。", "Only approve a device you recognize. Check the eight digits on the student’s screen.")}</p>
 <input id="code" inputmode="numeric" maxlength="8" autocomplete="off" aria-label="${t("授权码", "Approval code")}" value="${scan}" placeholder="00000000">
 ${action("approve", t("核对无误，确认授权", "Confirm device approval"), true)}</details></section>`;
  }
  if (guest && !scan)
    html += `<section>${action("start", t("学生登录 · 请家长扫码", "Student login · Ask a guardian to scan"))}</section>`;
  if (loggedIn)
    html += action(
      "disconnect",
      t("断开桌游账户，切回游客", "Disconnect and play as guest"),
    );
  else html += action("back", t("继续游客体验", "Continue as guest"));
  frame(
    guest
      ? t("注册与登录", "Join or sign in")
      : t("我的桌游账户", "My game account"),
    html,
  );
  const save = dialog.querySelector<HTMLButtonElement>("[data-op=import]");
  if (save) {
    save.disabled = true;
    dialog.onchange = () => {
      save.disabled = !dialog.querySelector("input[name=save]:checked");
    };
    save.dataset.scope = v.scope;
  }
}
async function load() {
  const id = ++revision;
  waiting = false;
  frame(
    t("桌游账户", "Game account"),
    `<p role="status">${t("正在确认登录状态…", "Checking sign-in…")}</p>`,
  );
  try {
    const v = await post<View>("view");
    if (id === revision && dialog.open) render(v);
  } catch (e) {
    if (id === revision) error(e);
  }
}
async function pair() {
  const rev = ++revision;
  waiting = true;
  const attempt = await post<{ code: string; until: number; proof: string }>(
    "start",
  );
  if (!dialog.open || rev !== revision) return;
  const { code, proof } = attempt;
  frame(
    t("请家长授权", "Ask a guardian"),
    `<div class="pairing"><canvas hidden aria-label="${t("家长授权二维码", "Guardian QR code")}"></canvas><strong>${code.slice(0, 4)} ${code.slice(4)}</strong></div><p>${t("家长可扫码，或在自己的桌游大厅打开「注册 / 登录」，登录后选择学生，在「为另一台设备授权」中输入上方数字。授权码 5 分钟内有效。", "Scan the QR code or open the Game Room on a guardian’s device. Sign in, select a student and enter these digits under Approve another device. Valid for five minutes.")}</p>${action("view", t("取消", "Cancel"))}`,
  );
  const canvas = dialog.querySelector("canvas")!;
  void import("qrcode")
    .then((q) =>
      q.toCanvas(
        canvas,
        hub + "/?account=1&lang=" + language() + "#approve=" + code,
        { width: 188, margin: 2 },
      ),
    )
    .then(() => (canvas.hidden = false))
    .catch(() => {});
  while (rev === revision && dialog.open) {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    if (rev !== revision || !dialog.open) return;
    try {
      const result = await post<{ waiting?: boolean }>("claim", {
        code,
        proof,
      });
      if (!result.waiting) {
        if (rev === revision) await load();
        return;
      }
    } catch (e) {
      if (rev === revision) error(e);
      return;
    }
  }
}
export function setupAccount() {
  const pending = "room-approval";
  try {
    const value = JSON.parse(sessionStorage.getItem(pending) || "null");
    sessionStorage.removeItem(pending);
    if (
      !scan &&
      url.searchParams.has("account") &&
      value?.until > Date.now() &&
      /^\d{8}$/.test(value.code)
    )
      scan = value.code;
  } catch {}
  dialog.addEventListener("click", (e) => {
    if (
      !scan ||
      !(e.target instanceof Element) ||
      !e.target.closest('a[href*="next="]')
    )
      return;
    try {
      sessionStorage.setItem(
        pending,
        JSON.stringify({ code: scan, until: Date.now() + 300000 }),
      );
    } catch {}
  });
  watchAccount();
  button.hidden = false;
  button.onclick = () => void load();
  window.addEventListener("focus", () => {
    if (
      dialog.open &&
      !waiting &&
      !writing &&
      (!guest || !dialog.querySelector("#student"))
    )
      void load();
  });
  dialog.onclose = () => {
    revision++;
    waiting = false;
    scan = "";
  };
  dialog.onclick = async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("[data-op]"),
      op = b?.dataset.op;
    if (!op || !b) return;
    if (op === "close" || op === "back") {
      dialog.close();
      if (op === "back" && from) {
        window.close();
        setTimeout(() => {
          if (!window.closed) location.assign(from.href);
        }, 200);
      }
      return;
    }
    if (writing) return;
    if (op === "view") return void load();
    writing = true;
    b.disabled = true;
    try {
      if (op === "start") {
        void pair().catch(error);
        return;
      }
      const key = dialog.querySelector<HTMLSelectElement>("#student")?.value;
      const code = dialog.querySelector<HTMLInputElement>("#code")?.value;
      if ((op === "approve" || op === "student") && !key) {
        dialog.querySelector<HTMLSelectElement>("#student")?.focus();
        dialog.querySelector("[role=alert]")!.textContent = t(
          "请先选择学生。",
          "Choose a student first.",
        );
        return;
      }
      if (op === "approve" && !/^\d{8}$/.test(code || "")) {
        dialog.querySelector("[role=alert]")!.textContent = t(
          "请输入 8 位授权码。",
          "Enter all eight digits.",
        );
        return;
      }
      const games = [
        ...dialog.querySelectorAll<HTMLInputElement>(
          "input[name=save]:checked",
        ),
      ].map((i) => i.value);
      await post(op, { key, code, games, scope: b.dataset.scope });
      scan = "";
      if (!dialog.open) return;
      if (op === "approve")
        frame(
          t("授权成功", "Device approved"),
          `<p>${t("请在学生设备上继续游戏。", "Continue on the student’s device.")}</p>${action("close", t("完成", "Done"))}`,
        );
      else await load();
    } catch (e) {
      error(e);
    } finally {
      writing = false;
      b.disabled = false;
    }
  };
  if (
    (url.searchParams.has("account") || scan) &&
    !url.searchParams.has("ladder")
  ) {
    history.replaceState(null, "", "/?lang=" + language());
    void load();
  }
}
