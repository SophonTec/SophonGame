import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { accounts, hall, digest, cookieValue } from "./account.mjs";
export const games =
  "go chess xiangqi mahjong army-chess gomoku reversi chinese-checkers ludo jungle checkers connect4 doudizhu guandan four-army banqi backgammon shogi janggi mancala morris hex tractor bridge hearts tictactoe".split(
    " ",
  );
const sites = new Set(
  [
    ...games,
    ..."sudoku minesweeper tangram hanoi sokoban klotski freecell solitaire spider".split(
      " ",
    ),
  ].map((slug) => "https://" + slug + ".sophontex.com"),
);
const cookie = "__Host-sophon-room";

export function change(game, rating, level, score) {
  const rivals = ["hearts", "mahjong", "ludo"].includes(game) ? 3 : 1;
  const expected =
    1 / (1 + rivals * 10 ** (([1000, 1200, 1400][level] - rating) / 400));
  return Math.round(32 * (score - expected));
}
export function league(path, platform) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL;
 PRAGMA busy_timeout=1000;
 CREATE TABLE IF NOT EXISTS players(
 owner TEXT NOT NULL, game TEXT NOT NULL, alias TEXT NOT NULL UNIQUE,
 elo INTEGER NOT NULL DEFAULT 1200,w INTEGER NOT NULL DEFAULT 0,d INTEGER NOT NULL DEFAULT 0,l INTEGER NOT NULL DEFAULT 0,
 delta INTEGER NOT NULL DEFAULT 0,listed INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(owner,game));
 CREATE INDEX IF NOT EXISTS leaders ON players(game,listed,elo DESC);
 CREATE TABLE IF NOT EXISTS reports(game TEXT,nonce TEXT,owner TEXT,stamp INTEGER, PRIMARY KEY(game,nonce));
 CREATE INDEX IF NOT EXISTS recent ON reports(owner,stamp)`);
  const account = accounts(db, platform);
  const info = db.prepare(
    "SELECT alias,elo,w,d,l,delta,listed FROM players WHERE owner=? AND game=?",
  );
  const leaders = db.prepare(
    "SELECT alias,elo,w+d+l AS n FROM players WHERE game=? AND listed=1 ORDER BY elo DESC,alias LIMIT 20",
  );
  const rank = db.prepare(
    "SELECT 1+count(*) AS pos FROM players WHERE game=? AND listed=1 AND elo>?",
  );
  const publish = db.prepare(
    "UPDATE players SET listed=? WHERE owner=? AND game=?",
  );
  const recent = db.prepare(
    "SELECT count(*) AS n FROM reports WHERE owner=? AND stamp>?",
  );
  const log = db.prepare("INSERT OR IGNORE INTO reports VALUES(?,?,?,?)");
  const create = db.prepare(
    "INSERT OR IGNORE INTO players(owner,game,alias) VALUES(?,?,?)",
  );
  const update = db.prepare(
    "UPDATE players SET elo=elo+?,delta=?,w=w+?,d=d+?,l=l+? WHERE owner=? AND game=?",
  );
  function record(game, owner, report) {
    const { nonce, result, level } = report;
    if (
      typeof nonce !== "string" ||
      !/^[a-f0-9-]{36}$/.test(nonce) ||
      ![0, 0.5, 1].includes(result) ||
      ![0, 1, 2].includes(level)
    )
      return 400;
    const now = Date.now();
    if (recent.get(owner, now - 60000).n >= 16) return 429;
    db.exec("BEGIN IMMEDIATE");
    try {
      if (log.run(game, nonce, owner, now).changes) {
        create.run(owner, game, randomBytes(5).toString("hex").toUpperCase());
        const delta = change(game, info.get(owner, game).elo, level, result);
        update.run(
          delta,
          delta,
          +(result === 1),
          +(result === 0.5),
          +(result === 0),
          owner,
          game,
        );
      }
      db.exec("COMMIT");
      return 200;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function student({ householdId, studentId, game, body } = {}) {
    if (
      ![householdId, studentId].every(
        (id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id),
      )
    )
      return { status: 400 };
    const owner = digest("student:" + householdId + ":" + studentId);
    if (game === "boardgame" && body === undefined) {
      const ratings = Object.fromEntries(
        games.map((g) => [g, info.get(owner, g)?.elo ?? 1200]),
      );
      return {
        status: 200,
        value: { namespace: digest("room:" + owner).slice(0, 32), ratings },
      };
    }
    if (!games.includes(game)) return { status: 404 };
    const scope = digest("frame:" + owner + ":" + game);
    if (body !== undefined) {
      if (body?.scope !== scope) return { status: 409 };
      if (typeof body.listed === "boolean") {
        if (!publish.run(+body.listed, owner, game).changes)
          return { status: 409 };
      } else {
        const status = record(game, owner, body);
        if (status !== 200) return { status };
      }
    }
    return { status: 200, value: standing(owner, game, scope, "student") };
  }
  function standing(owner, game, scope, role) {
    const me = info.get(owner, game);
    if (me?.listed) me.rank = rank.get(game, me.elo).pos;
    return { me: me || null, top: leaders.all(game), scope, role };
  }
  async function handle(req, res) {
    const origin = req.headers.origin,
      game = req.url.slice("/league/".length);
    function finish(status, data) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    }

    const view = req.url === "/account";
    const badge = req.url === "/account/status";
    if (!view && !badge && !games.includes(game)) return finish(404);
    if (view && origin !== hall) return finish(403);
    if (
      origin &&
      origin !== hall &&
      !(badge
        ? sites.has(origin)
        : origin === "https://" + game + ".sophontex.com")
    )
      return finish(403);
    const site = "https://" + game + ".sophontex.com";
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      return finish(204);
    }

    try {
      if (badge) {
        if (req.method !== "GET") return finish(405);
        return finish(200, {
          role: (await account.identify(req, res))?.role || "guest",
        });
      }
      const token = cookieValue(req, cookie);
      const existing =
        typeof token === "string" && /^[a-f0-9]{64}$/.test(token);
      const id = existing ? token : randomBytes(32).toString("hex");
      const guest = digest(id);
      function saveGuest() {
        const header =
          cookie +
          "=" +
          id +
          "; Max-Age=31536000; Path=/; HttpOnly; Secure; SameSite=Strict";
        const prior = res.getHeader("Set-Cookie");
        res.setHeader("Set-Cookie", prior ? [prior, header] : header);
      }
      if (view && req.method !== "POST") return finish(405);
      let r;
      if (req.method === "POST") {
        if (!origin || req.headers["content-type"] !== "application/json")
          return finish(403);
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 2048) return finish(413);
        }
        try {
          r = JSON.parse(raw);
        } catch {
          return finish(400);
        }
      } else if (req.method !== "GET") return finish(405);
      if (view) {
        const data = await account.handle(req, res, guest, r);
        if (!existing) saveGuest();
        return finish(200, data);
      }
      const actor = await account.identify(req, res);
      const owner = actor?.owner || guest;
      const scope = actor
        ? digest(cookieValue(req, "__Host-sophon-player") + ":" + game)
        : "guest";
      if (req.method === "POST") {
        if ((r?.scope ?? "guest") !== scope) return finish(409);
        if (origin === hall && typeof r?.listed === "boolean") {
          if (!publish.run(+r.listed, owner, game).changes) return finish(409);
        } else if (origin === site && r) {
          const status = record(game, owner, r);
          if (status !== 200) return finish(status);
        } else return finish(403);
      }
      if (!existing || req.method === "POST") saveGuest();
      finish(200, standing(owner, game, scope, actor?.role || "guest"));
    } catch (e) {
      finish(e.roomStatus || 503, {});
    }
  }
  return Object.assign(handle, { student });
}
