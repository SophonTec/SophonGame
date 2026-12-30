import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomInt,
} from "node:crypto";
import { paths } from "./platform-paths.mjs";

export const digest = (v) => createHash("sha256").update(v).digest("hex");
const sessionCookie = "__Host-sophon-player";
const guardianCookie = "sophon_admin_session";
export const hall = "https://boardgame.sophontex.com";
export const cookieValue = (req, key) =>
  req.headers.cookie
    ?.split(/; */)
    .find((entry) => entry.startsWith(key + "="))
    ?.slice(key.length + 1);
const guardianToken = (req) => {
  const token = cookieValue(req, guardianCookie) || "";
  return /^[A-Za-z0-9._~-]{1,8192}$/.test(token) ? token : "";
};
const validId = (value) =>
  typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
const month = 30 * 86400;
const secret = () => randomBytes(32).toString("hex");
const abort = (status) => {
  throw Object.assign(new Error("Room account unavailable"), {
    roomStatus: status,
  });
};
const check = (condition, status = 403) => {
  if (!condition) abort(status);
};
const codePath = (path, id) => path.replace(":pairingRequestId", id);

// The random key lives only in a host-only HttpOnly cookie. SQLite holds a
// verifier and encrypted session data. Never persist the Home guardian cookie.
function seal(key, value) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  const data = Buffer.concat([
    c.update(JSON.stringify(value), "utf8"),
    c.final(),
  ]);
  return Buffer.concat([iv, c.getAuthTag(), data]);
}
function open(key, bytes) {
  const c = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(key, "hex"),
    bytes.slice(0, 12),
  );
  c.setAuthTag(bytes.slice(12, 28));
  return JSON.parse(
    Buffer.concat([c.update(bytes.slice(28)), c.final()]).toString(),
  );
}

export function accounts(db, request = fetch) {
  db.exec(`CREATE TABLE IF NOT EXISTS room_sessions(
 verifier TEXT PRIMARY KEY, payload BLOB NOT NULL, expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS room_expiry ON room_sessions(expires);
 CREATE TABLE IF NOT EXISTS room_switches(guardian TEXT PRIMARY KEY,expires INTEGER NOT NULL)`);
  const find = db.prepare(
    "SELECT payload FROM room_sessions WHERE verifier=? AND expires>?",
  );
  const remove = db.prepare("DELETE FROM room_sessions WHERE verifier=?");
  const insert = db.prepare("INSERT INTO room_sessions VALUES(?,?,?)");
  const stats = db.prepare(
    "SELECT game,elo,w+d+l AS matches FROM players WHERE owner=? ORDER BY game",
  );
  const pending = new Map(),
    limits = new Map();
  function limit(key, max) {
    const now = Date.now();
    for (const [k, v] of limits) if (v.end < now) limits.delete(k);
    if (!limits.has(key)) {
      check(limits.size < 4000, 429);
      limits.set(key, { n: 0, end: now + 300000 });
    }
    check(++limits.get(key).n <= max, 429);
  }
  function prune() {
    for (const [code, p] of pending)
      if (p.until <= Date.now()) pending.delete(code);
    db.prepare("DELETE FROM room_sessions WHERE expires<=?").run(Date.now());
    db.prepare("DELETE FROM room_switches WHERE expires<=?").run(Date.now());
  }
  const housekeeping = setInterval(prune, 300000);
  housekeeping.unref();
  async function platform(path, body, guardian = "") {
    const response = await request("http://127.0.0.1:13000" + path, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      headers: {
        "Content-Type": "application/json",
        ...(guardian ? { Cookie: guardianCookie + "=" + guardian } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok)
      abort(
        response.status === 429
          ? 429
          : response.status >= 500
            ? 503
            : response.status,
      );
    return response.json();
  }
  async function family(req, includeStudents) {
    const token = guardianToken(req);
    if (!token) return null;
    const hash = digest(token);
    if (
      db
        .prepare("SELECT 1 FROM room_switches WHERE guardian=? AND expires>?")
        .get(hash, Date.now())
    )
      return { reauth: true };
    try {
      const { user } = await platform("/api/auth/me", null, token);
      check(validId(user?.id));
      const owner = digest("guardian:" + user.id);
      const result = { hash, owner };
      if (includeStudents) {
        const { household, students } = await platform(
          paths.guardianStudents,
          null,
          token,
        );
        check(
          validId(household?.id) &&
            household.status === "active" &&
            Array.isArray(students),
        );
        result.household = household.id;
        result.students = students
          .filter(
            (s) =>
              validId(s.id) &&
              s.status === "active" &&
              s.loginEnabled !== false &&
              s.householdId === household.id &&
              ["owner", "manager"].includes(s.guardianPermissionLevel),
          )
          .map((s) => ({
            id: s.id,
            label: s.displayName,
            key: digest(hash + ":" + s.id).slice(0, 24),
          }));
      }
      return result;
    } catch (e) {
      if (e.roomStatus === 401) return null;
      throw e;
    }
  }
  function verifyStudent(data, expected) {
    const s = data.session;
    check(
      s &&
        validId(s.id) &&
        s.studentId === expected.studentId &&
        s.householdId === expected.householdId &&
        s.deviceId === expected.deviceId &&
        (!expected.sessionId || s.id === expected.sessionId) &&
        s.clientAppId === "web" &&
        s.status === "active" &&
        ["guardian_device", "student_device"].includes(s.sessionKind) &&
        Date.parse(s.expiresAt) > Date.now(),
      401,
    );
    return s;
  }
  const keyFor = (req) => cookieValue(req, sessionCookie);
  const clear = (res) =>
    res.setHeader(
      "Set-Cookie",
      sessionCookie + "=; Max-Age=0; Secure; HttpOnly; SameSite=Strict; Path=/",
    );
  function disconnect(req, res) {
    const key = keyFor(req);
    if (key) remove.run(digest(key));
    clear(res);
  }
  function connect(req, res, actor, ttl = month) {
    const key = secret();
    check(ttl > 0, 401);
    if (actor.role === "student" && guardianToken(req)) {
      db.prepare("INSERT OR REPLACE INTO room_switches VALUES(?,?)").run(
        digest(guardianToken(req)),
        Date.now() + month * 1000,
      );
    }
    insert.run(digest(key), seal(key, actor), Date.now() + ttl * 1000);
    res.setHeader(
      "Set-Cookie",
      sessionCookie +
        "=" +
        key +
        "; Max-Age=" +
        ttl +
        "; Path=/; Secure; HttpOnly; SameSite=Strict",
    );
  }
  async function identify(req, res) {
    const key = keyFor(req);
    if (!key) return null;
    const record =
      /^[a-f0-9]{64}$/.test(key) && find.get(digest(key), Date.now());
    if (!record) {
      clear(res);
      return null;
    }
    const actor = open(key, record.payload);
    try {
      if (actor.role === "guardian") {
        const current = await family(req, false);
        check(
          current?.owner === actor.owner && current.hash === actor.hash,
          401,
        );
      } else {
        const data = await platform(paths.studentLoginSessionTouch, {
          studentId: actor.studentId,
          deviceId: actor.deviceId,
          sessionToken: actor.sessionToken,
          channel: "web",
        });
        verifyStudent(data, actor);
        check(
          data.student?.id === actor.studentId &&
            data.student.householdId === actor.householdId,
          401,
        );
        actor.name = data.student.displayName;
      }
      check(find.get(digest(key), Date.now()), 401);
      return actor;
    } catch (e) {
      if ([400, 401, 403, 404].includes(e.roomStatus)) {
        disconnect(req, res);
        return null;
      }
      throw e;
    }
  }
  function choices(owner, guest) {
    const current = stats.all(owner);
    const existing = new Set(current.map((s) => s.game));
    return {
      current,
      available: stats.all(guest).filter((s) => !existing.has(s.game)),
    };
  }
  function transfer(actor, guest, selected) {
    check(
      Array.isArray(selected) && selected.length && selected.length <= 26,
      400,
    );
    db.exec("BEGIN IMMEDIATE");
    try {
      const available = choices(actor.owner, guest).available;
      for (const game of selected) {
        check(
          available.some((s) => s.game === game),
          409,
        );
        check(
          db
            .prepare(
              "UPDATE players SET owner=?,listed=0 WHERE owner=? AND game=?",
            )
            .run(actor.owner, guest, game).changes === 1,
          409,
        );
        db.prepare("UPDATE reports SET owner=? WHERE owner=? AND game=?").run(
          actor.owner,
          guest,
          game,
        );
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  async function start(guest) {
    prune();
    limit("create:" + guest, 6);
    check(pending.size < 256, 429);
    const deviceId = "boardgame-" + digest("device:" + guest).slice(0, 32);
    const data = await platform(paths.studentLoginPairingRequests, {
      channel: "web",
      clientAppId: "web",
      deviceLabel: "Sophon Board Games",
      deviceId,
      ttlMinutes: 5,
    });
    const id = data.pairingRequest?.id;
    const until = Math.min(
      Date.parse(data.pairingRequest?.expiresAt),
      Date.now() + 300000,
    );
    check(
      validId(id) && until > Date.now() && data.pairingCode && data.claimToken,
      503,
    );
    let code;
    do {
      code = String(randomInt(10000000, 100000000));
    } while (pending.has(code));
    pending.set(code, {
      id,
      until,
      guest,
      deviceId,
      proof: secret(),
      pairingCode: data.pairingCode,
      claimToken: data.claimToken,
    });
    return { code, until, proof: pending.get(code).proof };
  }
  async function approve(req, fam, student, code) {
    limit("approve:" + fam.hash, 10);
    const p = pending.get(code);
    check(p && !p.approved && !p.lock && p.until > Date.now(), 410);
    p.lock = true;
    try {
      const data = await platform(
        codePath(paths.studentLoginPairingRequestApprove, p.id),
        {
          studentId: student.id,
          pairingCode: p.pairingCode,
          deviceLabel: "Sophon Board Games",
        },
        guardianToken(req),
      );
      check(
        data.pairing?.studentId === student.id &&
          data.pairing.householdId === fam.household &&
          data.pairing.deviceId === p.deviceId,
      );
      p.approved = { householdId: fam.household, studentId: student.id };
    } finally {
      p.lock = false;
    }
  }
  async function claim(req, res, guest, body) {
    const p = pending.get(body.code);
    check(
      p && p.guest === guest && p.proof === body.proof && p.until > Date.now(),
      410,
    );
    if (!p.approved) return { waiting: true };
    pending.delete(body.code);
    const data = await platform(
      codePath(paths.studentLoginPairingRequestClaim, p.id),
      { deviceId: p.deviceId, claimToken: p.claimToken },
    );
    const s = verifyStudent(data, { ...p.approved, deviceId: p.deviceId });
    check(
      typeof data.sessionToken === "string" && data.sessionToken.length > 0,
      401,
    );
    const actor = {
      role: "student",
      ...p.approved,
      sessionId: s.id,
      sessionToken: data.sessionToken,
      deviceId: p.deviceId,
      owner: digest("student:" + s.householdId + ":" + s.studentId),
    };
    connect(
      req,
      res,
      actor,
      Math.min(
        month,
        Math.floor((Date.parse(s.expiresAt) - Date.now()) / 1000),
      ),
    );
    return { ok: true };
  }
  async function handle(req, res, guest, body) {
    const op = body?.op;
    if (op === "disconnect") {
      disconnect(req, res);
      return { ok: true };
    }
    const actor = await identify(req, res);
    if (op === "view" && actor)
      return {
        students:
          actor.role === "guardian"
            ? (await family(req, true)).students.map(({ label, key }) => ({
                label,
                key,
              }))
            : undefined,
        role: actor.role,
        name: actor.name,
        scope: digest("import:" + keyFor(req)),
        ...choices(actor.owner, guest),
      };
    if (op === "import") {
      check(actor && digest("import:" + keyFor(req)) === body.scope, 409);
      transfer(actor, guest, body.games);
      return { ok: true };
    }
    if (op === "start" && !actor) {
      limit(
        "pair:" +
          digest(
            req.headers["cf-connecting-ip"] || req.socket.remoteAddress || "",
          ),
        24,
      );
      return start(guest);
    }
    if (op === "claim" && !actor) return claim(req, res, guest, body);
    check(!actor || (actor.role === "guardian" && op === "approve"), 409);
    const fam = await family(req, true);
    if (op === "view")
      return {
        role: "guest",
        reauth: !!fam?.reauth,
        students: fam?.students?.map(({ label, key }) => ({ label, key })),
        guestCount: stats.all(guest).length,
      };
    check(fam?.owner, 401);
    if (op === "guardian") {
      connect(req, res, { role: "guardian", owner: fam.owner, hash: fam.hash });
      return { ok: true };
    }
    const student = fam.students.find((s) => s.key === body.key);
    check(student);
    if (op === "approve") {
      await approve(req, fam, student, body.code);
      return { ok: true };
    }
    if (op === "student") {
      const attempt = await start(guest);
      await approve(req, fam, student, attempt.code);
      return claim(req, res, guest, attempt);
    }
    abort(400);
  }
  return { identify, handle, disconnect };
}
