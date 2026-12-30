// Also vendored in the six standalone frontends. No player identifiers in URLs.
export type Result = 0 | 0.5 | 1;
export type Standing = {
  alias: string;
  elo: number;
  w: number;
  d: number;
  l: number;
  delta: number;
  listed: number;
  rank?: number;
};
export type Ladder = {
  scope: string;
  role: "guest" | "guardian" | "student";
  me: Standing | null;
  top: { alias: string; elo: number; n: number }[];
};
export const inStudent =
  typeof window !== "undefined" &&
  (document.documentElement.dataset.authMode === "student" ||
    (location.pathname === "/student" && window.parent !== window));
const hostOrigin = inStudent
  ? document.documentElement.dataset.authMode === "student"
    ? location.origin
    : new URLSearchParams(location.search).get("host") === "apex"
      ? "https://sophontex.com"
      : "https://www.sophontex.com"
  : "";
export function roomKey(key: string) {
  if (!inStudent) return key;
  if (!/^room-[a-f0-9]{32}$/.test(window.name)) throw Error("No profile");
  return window.name + ":" + key;
}
if (inStudent) {
  document.documentElement.dataset.player = "student";
  window.addEventListener("click", (event) => {
    const a =
      event.target instanceof Element ? event.target.closest("a") : null;
    if (!a || !/^https:\/\/[a-z0-9-]+\.sophontex\.com$/.test(a.origin)) return;
    event.preventDefault();
    window.parent.postMessage(
      {
        type: "room:open",
        slug: a.hostname.split(".")[0],
        lang: new URL(a.href).searchParams.get("lang"),
        ladder: new URL(a.href).searchParams.get("ladder"),
      },
      hostOrigin,
    );
  });
}
export function requestRoom<T>(game: string, body?: object): Promise<T> {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => done(), 10000);
    function done(value?: T) {
      window.removeEventListener("message", receive);
      clearTimeout(timeout);
      if (value) resolve(value);
      else reject(Error("Unavailable"));
    }
    function receive(e: MessageEvent) {
      if (
        e.source === parent &&
        e.origin === hostOrigin &&
        e.data?.type === "room:response" &&
        e.data.id === id
      )
        done(e.data.value);
    }
    window.addEventListener("message", receive);
    window.parent.postMessage(
      { type: "room:request", game, body, id },
      hostOrigin,
    );
  });
}

export const hub = "https://boardgame.sophontex.com";
export async function table(game: string, body?: object): Promise<Ladder> {
  if (inStudent) return requestRoom<Ladder>(game, body);
  const base = location.hostname.endsWith(".sophontex.com") ? hub : "";
  const res = await fetch(base + "/league/" + game, {
    method: body ? "POST" : "GET",
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(8500),
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          keepalive: true,
        }
      : {}),
  });
  if (!res.ok) throw Error("Unavailable");
  const value: Ladder = await res.json();
  document.documentElement.dataset.player = value.role;
  return value;
}
export type Match = {
  nonce: string;
  assisted?: boolean;
  sent?: boolean;
  playerScope?: string;
};
export function fresh(): Match {
  return { nonce: crypto.randomUUID() };
}
export function levelId(level: string | number) {
  return typeof level === "number"
    ? level
    : ["beginner", "easy"].includes(level)
      ? 0
      : ["challenge", "hard"].includes(level)
        ? 2
        : 1;
}
export function ladder(game: string, english: () => boolean) {
  let data: Ladder | undefined,
    failed = false,
    pending = false,
    version = 0;
  const tx = (a: string, b: string) => (english() ? b : a);
  const text = (m?: Match) => {
    const me = data?.me;
    if (failed) return tx("积分暂不可用", "Rating unavailable");
    if (pending) return tx("计分中…", "Scoring…");
    const value = me?.elo ?? 1200,
      delta =
        m?.sent && me ? " (" + (me.delta > 0 ? "+" : "") + me.delta + ")" : "";
    return (
      "Elo " +
      (data ? value : "…") +
      delta +
      (m?.assisted
        ? tx(" · 练习", " · Practice")
        : me?.rank
          ? " · #" + me.rank
          : "")
    );
  };
  const link = () =>
    hub + "/?lang=" + (english() ? "en" : "zh") + "&ladder=" + game;
  const notice = () =>
    tx(
      "查看个人战绩和匿名榜。使用提示或悔棋后，本局不计分。",
      "View record and leaderboard. Hints or undo make this game unrated.",
    );
  let last: Match | undefined,
    onchange = () => {};
  // A game started by a signed-in player must never settle for a different player.
  function track(m?: Match) {
    if (!data || !m || m.sent) return;
    if (m.playerScope && m.playerScope !== data.scope) m.assisted = true;
    if (data.scope !== "guest") m.playerScope ??= data.scope;
  }
  function paint(m?: Match) {
    track(m);
    last = m;
    document
      .querySelectorAll<HTMLAnchorElement>("a[data-league]")
      .forEach((a) => {
        a.textContent = text(m);
        a.href = link();
        a.title = notice();
      });
    onchange();
  }
  async function refresh(body?: object) {
    const id = ++version;
    pending = !!body;
    failed = false;
    paint(last);
    try {
      let v: Ladder;
      try {
        v = await table(game, body);
      } catch (e) {
        if (!body) throw e;
        await new Promise((resolve) => setTimeout(resolve, 1200));
        v = await table(game, body);
      }
      if (id === version) data = v;
    } catch {
      if (id === version) failed = true;
    } finally {
      if (id === version) {
        pending = false;
        paint(last);
      }
    }
  }
  if (
    typeof window !== "undefined" &&
    document.documentElement.dataset.authMode !== "student"
  ) {
    const update = () => {
      if (data && !pending) void refresh();
    };
    window.addEventListener("focus", update);
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) update();
    });
  }
  function finish(m: Match, result: Result, level: number | string) {
    track(m);
    if (!m || m.sent || m.assisted) return;
    m.sent = true;
    last = m;
    void refresh({
      scope: data?.scope,
      nonce: m.nonce,
      result,
      level: levelId(level),
    });
  }
  return {
    paint,
    track,
    text,
    link,
    notice,
    finish,
    refresh,
    subscribe(fn: () => void) {
      onchange = fn;
    },
  };
}

export function accountURL(slug: string, en: boolean) {
  return (
    hub +
    "/?account=1&lang=" +
    (en ? "en" : "zh") +
    "&from=" +
    encodeURIComponent(slug)
  );
}
export function accountLink(slug: string, en: boolean) {
  if (inStudent) return "";
  return `<a class="room-join" href="${accountURL(slug, en)}" target="_blank" rel="noopener noreferrer"><span>${en ? "Sign up" : "注册 / 登录"}</span><span>${en ? "Account" : "我的账户"}</span></a>`;
}
export function watchAccount() {
  if (inStudent) return () => {};
  async function status() {
    try {
      const res = await fetch(
        (location.hostname.endsWith(".sophontex.com") ? hub : "") +
          "/account/status",
        {
          credentials: "include",
          cache: "no-store",
          signal: AbortSignal.timeout(6500),
        },
      );
      if (res.ok)
        document.documentElement.dataset.player = (await res.json()).role;
    } catch {}
  }
  void status();
  window.addEventListener("focus", status);
  return () => window.removeEventListener("focus", status);
}
