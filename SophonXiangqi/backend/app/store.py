"""SQLite WAL storage with short atomic writes on one dedicated I/O thread."""

import asyncio
import hashlib
import json
import secrets
import sqlite3
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .errors import GameError
from .rules import Game


class Store:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="xiangqi-sqlite")
        self.db = sqlite3.connect(path, timeout=5, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.receipt_count = 0
        self.db.executescript("""
            PRAGMA journal_mode=WAL;
            PRAGMA synchronous=NORMAL;
            PRAGMA secure_delete=ON;
            PRAGMA foreign_keys=ON;
            PRAGMA cache_size=-8192;
            PRAGMA max_page_count=131072;
            CREATE TABLE IF NOT EXISTS sessions (
                owner TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
            CREATE TABLE IF NOT EXISTS games (
                number INTEGER PRIMARY KEY AUTOINCREMENT,
                id TEXT NOT NULL UNIQUE, owner TEXT NOT NULL REFERENCES sessions(owner),
                revision INTEGER NOT NULL, state TEXT NOT NULL, view TEXT NOT NULL,
                updated INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS games_owner_number ON games(owner, number DESC);
            CREATE TABLE IF NOT EXISTS student_actors (
                owner TEXT PRIMARY KEY REFERENCES sessions(owner), household TEXT NOT NULL,
                student TEXT NOT NULL, UNIQUE(household,student)
            );
            CREATE TABLE IF NOT EXISTS erased_students (owner TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS attempts (
                owner TEXT NOT NULL REFERENCES sessions(owner), lesson TEXT NOT NULL,
                correct INTEGER NOT NULL, created INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS attempts_owner ON attempts(owner,lesson);
            CREATE TABLE IF NOT EXISTS lesson_stats (
                owner TEXT NOT NULL REFERENCES sessions(owner), lesson TEXT NOT NULL,
                attempts INTEGER NOT NULL, completed INTEGER NOT NULL, updated INTEGER NOT NULL,
                PRIMARY KEY(owner,lesson)
            );
            INSERT OR IGNORE INTO lesson_stats SELECT owner,lesson,COUNT(*),MAX(correct),MAX(created) FROM attempts GROUP BY owner,lesson;
            CREATE TABLE IF NOT EXISTS analyses (
                game_id TEXT NOT NULL REFERENCES games(id), revision INTEGER NOT NULL,
                turn INTEGER NOT NULL, depth TEXT NOT NULL, model TEXT NOT NULL, response TEXT NOT NULL,
                PRIMARY KEY(game_id,revision,turn,depth,model)
            );
            CREATE TABLE IF NOT EXISTS reviews (
                id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES sessions(owner),
                game_id TEXT NOT NULL REFERENCES games(id), revision INTEGER NOT NULL,
                tag TEXT NOT NULL, state TEXT NOT NULL, turns TEXT NOT NULL,
                cursor INTEGER NOT NULL DEFAULT 0, findings TEXT NOT NULL DEFAULT '[]',
                status TEXT NOT NULL, retries INTEGER NOT NULL DEFAULT 0,
                available REAL NOT NULL, updated REAL NOT NULL
            );
            CREATE INDEX IF NOT EXISTS reviews_schedule ON reviews(status,available,updated);
            CREATE INDEX IF NOT EXISTS reviews_owner ON reviews(owner,game_id,revision,tag);
            CREATE TABLE IF NOT EXISTS receipts (
                owner TEXT NOT NULL REFERENCES sessions(owner), key TEXT NOT NULL,
                fingerprint TEXT NOT NULL, response TEXT NOT NULL, created INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY(owner, key)
            );
        """)
        columns = {row[1] for row in self.db.execute("PRAGMA table_info(receipts)")}
        if "created" not in columns:
            self.db.execute("ALTER TABLE receipts ADD COLUMN created INTEGER NOT NULL DEFAULT 0")
        self.db.execute("UPDATE receipts SET created=? WHERE created=0", (int(time.time()),))
        self.db.execute("CREATE INDEX IF NOT EXISTS receipts_expiry ON receipts(created)")
        self.db.execute("CREATE INDEX IF NOT EXISTS receipts_owner_order ON receipts(owner)")
        self.db.commit()

    async def run(self, function):
        try:
            return await asyncio.get_running_loop().run_in_executor(self.pool, function)
        except sqlite3.OperationalError as exc:
            if getattr(exc, "sqlite_errorcode", None) == sqlite3.SQLITE_FULL:
                raise GameError("storage_full", "保存空间已满，请先导出并删除旧棋谱后重试。", 507) from None
            raise GameError("storage_busy", "保存暂时繁忙，请稍后重试。", 503, 2) from None

    async def close(self):
        await self.run(self.db.close)
        self.pool.shutdown(wait=True)

    async def new_session(self):
        token = secrets.token_urlsafe(32)
        expires = int(time.time()) + 30 * 86400

        def save():
            with self.db:
                if self.db.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] >= 10000:
                    raise GameError("session_capacity", "当前访问人数较多，请稍后再试。", 503, 60)
                self.db.execute(
                    "INSERT INTO sessions VALUES (?, ?, ?)",
                    (uuid.uuid4().hex, hashlib.sha256(token.encode()).hexdigest(), expires),
                )
            return {"token": token, "expires_at": expires}

        return await self.run(save)

    async def authenticate(self, token: str):
        digest = hashlib.sha256(token.encode()).hexdigest()

        def read():
            row = self.db.execute(
                "SELECT owner FROM sessions WHERE digest=? AND expires>?", (digest, int(time.time()))
            ).fetchone()
            if row is None:
                raise GameError("unauthorized", "请重新打开中国象棋，恢复访问后再试。", 401)
            return row["owner"]

        return await self.run(read)

    def _receipt(self, owner, key, fingerprint):
        row = self.db.execute(
            "SELECT fingerprint,response FROM receipts WHERE owner=? AND key=? AND created>?",
            (owner, key, int(time.time()) - 172800),
        ).fetchone()
        if row is None:
            return None
        if row["fingerprint"] != fingerprint:
            raise GameError("idempotency_conflict", "这次操作的标识已经用于另一项操作，请刷新后重试。")
        return json.loads(row["response"])

    async def receipt(self, owner, key, fingerprint):
        return await self.run(lambda: self._receipt(owner, key, fingerprint))

    def _row(self, owner, game_id):
        row = self.db.execute("SELECT * FROM games WHERE owner=? AND id=?", (owner, game_id)).fetchone()
        if row is None:
            raise GameError("not_found", "没有找到这盘棋，请回到对局列表。", 404)
        return row

    async def get(self, owner, game_id):
        return await self.run(lambda: json.loads(self._row(owner, game_id)["view"]))

    async def history(self, owner, game_id):
        def read():
            row = self._row(owner, game_id)
            return {"id": game_id, "revision": row["revision"], "moves": json.loads(row["state"])["moves"]}

        return await self.run(read)

    async def load(self, owner, game_id):
        def read():
            row = self._row(owner, game_id)
            return Game.restore(json.loads(row["state"])), row["revision"]

        return await self.run(read)

    async def list_games(self, owner, before: int, limit: int):
        def read():
            rows = self.db.execute(
                "SELECT number,view FROM games WHERE owner=? AND number<? ORDER BY number DESC LIMIT ?",
                (owner, before, limit + 1),
            ).fetchall()
            return {
                "games": [json.loads(r["view"]) for r in rows[:limit]],
                "next_cursor": rows[limit - 1]["number"] if len(rows) > limit else None,
            }

        return await self.run(read)

    async def commit(
        self, owner, key, fingerprint, game: Game, game_id=None, expected_revision=None, extra=None
    ):
        """CAS and receipt commit together. Cancellation cannot interrupt the transaction."""

        def write():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self._assert_not_erased(owner)
                self._assert_active(owner)
                cached = self._receipt(owner, key, fingerprint)
                if cached is not None:
                    return cached
                current_id = game_id or uuid.uuid4().hex
                if game_id:
                    row = self._row(owner, game_id)
                    if row["revision"] != expected_revision:
                        raise GameError("revision_conflict", "棋局已经更新，请刷新后再操作。")
                    revision = expected_revision + 1
                else:
                    count = self.db.execute("SELECT COUNT(*) FROM games WHERE owner=?", (owner,)).fetchone()[
                        0
                    ]
                    if count >= 200:
                        raise GameError("game_limit", "本设备保存的对局已达到上限。", 429)
                    revision = 0
                response = game.view() | {"id": current_id, "revision": revision} | (extra or {})
                values = (revision, json.dumps(game.serialize()), json.dumps(response), int(time.time()))
                if game_id:
                    self.db.execute(
                        "UPDATE games SET revision=?,state=?,view=?,updated=? WHERE id=?", values + (game_id,)
                    )
                    self.db.execute("DELETE FROM analyses WHERE game_id=?", (game_id,))
                    self.db.execute(
                        "UPDATE reviews SET status='stale' WHERE game_id=? AND status NOT IN ('cancelled','failed')",
                        (game_id,),
                    )
                else:
                    self.db.execute(
                        "INSERT INTO games(revision,state,view,updated,id,owner) VALUES (?,?,?,?,?,?)",
                        values + (current_id, owner),
                    )
                self._save_receipt(owner, key, fingerprint, response)
                return response

        return await self.run(write)

    async def student_owner(self, household, student):
        owner = hashlib.sha256(
            json.dumps(["student", household, student], separators=(",", ":")).encode()
        ).hexdigest()

        def write():
            self._assert_not_erased(owner)
            if self.db.execute("SELECT 1 FROM student_actors WHERE owner=?", (owner,)).fetchone():
                return owner
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self._assert_not_erased(owner)
                self.db.execute(
                    "INSERT OR IGNORE INTO sessions VALUES (?,?,?)", (owner, "student:" + owner, 4102444800)
                )
                self.db.execute(
                    "INSERT OR IGNORE INTO student_actors VALUES (?,?,?)", (owner, household, student)
                )
            return owner

        return await self.run(write)

    def _assert_not_erased(self, owner):
        if self.db.execute("SELECT 1 FROM erased_students WHERE owner=?", (owner,)).fetchone():
            raise GameError("unauthorized", "此学生的中国象棋记录已删除，请重新验证身份。", 401)

    async def erase_students(self, household, students):
        """Local account-erasure contract; hash tombstones prevent late writes."""
        owners = [
            hashlib.sha256(
                json.dumps(["student", household, student], separators=(",", ":")).encode()
            ).hexdigest()
            for student in set(students)
        ]

        def erase():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                for owner in owners:
                    self.db.execute("INSERT OR IGNORE INTO erased_students VALUES (?)", (owner,))
                    self.db.execute(
                        "DELETE FROM analyses WHERE game_id IN (SELECT id FROM games WHERE owner=?)", (owner,)
                    )
                    for table in (
                        "reviews",
                        "receipts",
                        "attempts",
                        "lesson_stats",
                        "games",
                        "student_actors",
                        "sessions",
                    ):
                        self.db.execute(f"DELETE FROM {table} WHERE owner=?", (owner,))
            return len(owners)

        return await self.run(erase)

    async def replay(self, owner, game_id, turn):
        def read():
            row = self._row(owner, game_id)
            data = json.loads(row["state"])
            if not 0 <= turn <= len(data["moves"]):
                raise GameError("invalid_turn", "请选择棋谱中已有的一手。", 422)
            if turn < len(data["moves"]):
                data["ending"] = None
            data["moves"] = data["moves"][:turn]
            return Game.restore(data), row["revision"]

        return await self.run(read)

    async def progress(self, owner):
        def read():
            rows = self.db.execute(
                "SELECT lesson,attempts,completed FROM lesson_stats WHERE owner=?",
                (owner,),
            ).fetchall()
            return {
                "completed": [r["lesson"] for r in rows if r["completed"]],
                "attempts": {r["lesson"]: r["attempts"] for r in rows},
            }

        return await self.run(read)

    async def lesson_attempt(self, owner, key, lesson_id, move, response):
        fingerprint = hashlib.sha256(json.dumps([lesson_id, move]).encode()).hexdigest()

        def write():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self._assert_not_erased(owner)
                self._assert_active(owner)
                cached = self._receipt(owner, key, fingerprint)
                if cached is not None:
                    return cached
                self.db.execute(
                    "INSERT INTO attempts VALUES (?,?,?,?)",
                    (owner, lesson_id, response["correct"], int(time.time())),
                )
                self.db.execute(
                    "INSERT INTO lesson_stats VALUES (?,?,1,?,?) ON CONFLICT(owner,lesson) DO UPDATE SET attempts=attempts+1,completed=MAX(completed,excluded.completed),updated=excluded.updated",
                    (owner, lesson_id, int(response["correct"]), int(time.time())),
                )
                self.db.execute(
                    "DELETE FROM attempts WHERE owner=? AND rowid < COALESCE((SELECT rowid FROM attempts WHERE owner=? ORDER BY rowid DESC LIMIT 1 OFFSET 499),0)",
                    (owner, owner),
                )
                self._save_receipt(owner, key, fingerprint, response)
            return response

        return await self.run(write)

    async def cached_analysis(self, owner, game_id, revision, turn, depth, model):
        def read():
            self._row(owner, game_id)
            row = self.db.execute(
                "SELECT response FROM analyses WHERE game_id=? AND revision=? AND turn=? AND depth=? AND model=?",
                (game_id, revision, turn, depth, model),
            ).fetchone()
            return json.loads(row["response"]) if row else None

        return await self.run(read)

    async def save_analysis(self, owner, game_id, revision, turn, depth, model, response):
        def write():
            with self.db:
                if self._row(owner, game_id)["revision"] != revision:
                    raise GameError("revision_conflict", "棋局已经更新，请重新打开复盘。")
                self.db.execute(
                    "INSERT OR REPLACE INTO analyses VALUES (?,?,?,?,?,?)",
                    (game_id, revision, turn, depth, model, json.dumps(response)),
                )
            return response

        return await self.run(write)

    def _review_row(self, owner, job_id):
        row = self.db.execute("SELECT * FROM reviews WHERE id=? AND owner=?", (job_id, owner)).fetchone()
        if not row:
            raise GameError("not_found", "没有找到这次复盘。", 404)
        return row

    @staticmethod
    def _review_view(row):
        return {
            "id": row["id"],
            "game_id": row["game_id"],
            "revision": row["revision"],
            "status": row["status"],
            "completed": row["cursor"],
            "total": len(json.loads(row["turns"])),
            "findings": json.loads(row["findings"]),
            "sampled": True,
        }

    async def create_review(self, owner, game_id, revision, tag, key):
        fingerprint = hashlib.sha256(json.dumps(["review", game_id, revision, tag]).encode()).hexdigest()

        def write():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self._assert_not_erased(owner)
                self._assert_active(owner)
                receipt = self._receipt(owner, key, fingerprint)
                if receipt:
                    return receipt
                game = self._row(owner, game_id)
                if game["revision"] != revision:
                    raise GameError("revision_conflict", "棋局已经更新，请重新打开复盘。")
                old = self.db.execute(
                    "SELECT * FROM reviews WHERE owner=? AND game_id=? AND revision=? AND tag=? AND status NOT IN ('cancelled','failed','stale') ORDER BY updated DESC LIMIT 1",
                    (owner, game_id, revision, tag),
                ).fetchone()
                if old:
                    response = self._review_view(old)
                else:
                    active = self.db.execute(
                        "SELECT COUNT(*),SUM(owner=?) FROM reviews WHERE status IN ('queued','running','waiting')",
                        (owner,),
                    ).fetchone()
                    if active[0] >= 64 or (active[1] or 0) >= 1:
                        raise GameError("busy", "已有复盘在进行，请稍后再试。", 429, 3)
                    data = json.loads(game["state"])
                    side = data["initial_fen"].split()[1]
                    candidates = [
                        i
                        for i in range(len(data["moves"]))
                        if (side if i % 2 == 0 else ("b" if side == "w" else "w")) == data["human_color"]
                    ]
                    if not candidates:
                        raise GameError("no_moves", "先走一步棋，再来回顾你的着法。")
                    turns = (
                        candidates
                        if len(candidates) <= 12
                        else [candidates[i * (len(candidates) - 1) // 11] for i in range(12)]
                    )
                    job_id = uuid.uuid4().hex
                    now = time.time()
                    self.db.execute(
                        "INSERT INTO reviews(id,owner,game_id,revision,tag,state,turns,status,available,updated) VALUES (?,?,?,?,?,?,?,'queued',?,?)",
                        (job_id, owner, game_id, revision, tag, game["state"], json.dumps(turns), now, now),
                    )
                    response = self._review_view(self._review_row(owner, job_id))
                self._save_receipt(owner, key, fingerprint, response)
                return response

        return await self.run(write)

    async def review(self, owner, job_id):
        return await self.run(lambda: self._review_view(self._review_row(owner, job_id)))

    async def cancel_review(self, owner, job_id):
        def write():
            with self.db:
                self._review_row(owner, job_id)
                self.db.execute(
                    "UPDATE reviews SET status='cancelled' WHERE id=? AND status IN ('queued','running','waiting')",
                    (job_id,),
                )
                return self._review_view(self._review_row(owner, job_id))

        return await self.run(write)

    async def recover_reviews(self):
        def write():
            with self.db:
                self.db.execute("UPDATE reviews SET status='queued' WHERE status='running'")

        await self.run(write)

    async def next_review(self):
        def write():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                row = self.db.execute(
                    "SELECT * FROM reviews WHERE status IN ('queued','waiting') AND available<=? ORDER BY updated LIMIT 1",
                    (time.time(),),
                ).fetchone()
                if not row:
                    return None
                self.db.execute("UPDATE reviews SET status='running' WHERE id=?", (row["id"],))
                return dict(row)

        return await self.run(write)

    async def checkpoint_review(self, job, finding=None, retry_after=None, status=None):
        def write():
            next_status = status
            with self.db:
                row = self.db.execute(
                    "SELECT * FROM reviews WHERE id=? AND status='running'", (job["id"],)
                ).fetchone()
                if not row:
                    return
                current = self.db.execute(
                    "SELECT revision FROM games WHERE id=?", (job["game_id"],)
                ).fetchone()
                if not current or current[0] != job["revision"]:
                    self.db.execute("UPDATE reviews SET status='stale' WHERE id=?", (job["id"],))
                    return
                findings = json.loads(row["findings"])
                cursor = row["cursor"]
                retries = row["retries"]
                if finding:
                    findings.append(finding)
                    cursor += 1
                    retries = 0
                if retry_after is not None:
                    next_status = "waiting"
                    retries += 1
                next_status = next_status or (
                    "completed" if cursor >= len(json.loads(row["turns"])) else "queued"
                )
                now = time.time()
                self.db.execute(
                    "UPDATE reviews SET cursor=?,findings=?,status=?,retries=?,available=?,updated=? WHERE id=?",
                    (
                        cursor,
                        json.dumps(findings),
                        next_status,
                        retries,
                        now + (retry_after or 0),
                        now,
                        job["id"],
                    ),
                )

        await self.run(write)

    async def latest_review(self, owner, game_id):
        def read():
            game = self._row(owner, game_id)
            row = self.db.execute(
                "SELECT * FROM reviews WHERE owner=? AND game_id=? AND revision=? ORDER BY updated DESC LIMIT 1",
                (owner, game_id, game["revision"]),
            ).fetchone()
            return self._review_view(row) if row else None

        return await self.run(read)

    def _assert_active(self, owner):
        if not self.db.execute(
            "SELECT 1 FROM sessions WHERE owner=? AND expires>?", (owner, int(time.time()))
        ).fetchone():
            raise GameError("unauthorized", "本次会话已结束，请重新打开页面。", 401)

    def _save_receipt(self, owner, key, fingerprint, response):
        self.db.execute(
            "INSERT OR REPLACE INTO receipts(owner,key,fingerprint,response,created) VALUES (?,?,?,?,?)",
            (owner, key, fingerprint, json.dumps(response), int(time.time())),
        )
        self.db.execute(
            "DELETE FROM receipts WHERE owner=? AND rowid < COALESCE((SELECT rowid FROM receipts WHERE owner=? ORDER BY rowid DESC LIMIT 1 OFFSET 511),0)",
            (owner, owner),
        )
        self.receipt_count += 1
        if self.receipt_count % 100 == 0:
            self.db.execute(
                "DELETE FROM receipts WHERE rowid < COALESCE((SELECT rowid FROM receipts ORDER BY rowid DESC LIMIT 1 OFFSET 49999),0)"
            )

    def _erase_owner(self, owner):
        self.db.execute(
            "DELETE FROM analyses WHERE game_id IN (SELECT id FROM games WHERE owner=?)", (owner,)
        )
        for table in (
            "reviews",
            "receipts",
            "attempts",
            "lesson_stats",
            "games",
            "student_actors",
            "sessions",
        ):
            self.db.execute(f"DELETE FROM {table} WHERE owner=?", (owner,))

    async def maintenance(self):
        def write():
            now = int(time.time())
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                expired = self.db.execute(
                    "SELECT owner FROM sessions WHERE expires<=? ORDER BY expires LIMIT 100", (now,)
                ).fetchall()
                for row in expired:
                    self._erase_owner(row["owner"])
                self.db.execute("DELETE FROM receipts WHERE created<?", (now - 172800,))
                self.db.execute(
                    "DELETE FROM reviews WHERE status IN ('cancelled','failed','stale') AND updated<?",
                    (now - 7 * 86400,),
                )
            return {"expired_sessions": len(expired)}

        return await self.run(write)

    async def delete_game(self, owner, game_id, revision, key):
        fingerprint = hashlib.sha256(json.dumps(["delete", game_id, revision]).encode()).hexdigest()

        def write():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self._assert_active(owner)
                cached = self._receipt(owner, key, fingerprint)
                if cached:
                    return cached
                row = self._row(owner, game_id)
                if row["revision"] != revision:
                    raise GameError("revision_conflict", "棋局已经更新，请刷新后再删除。")
                self.db.execute(
                    "DELETE FROM receipts WHERE owner=? AND (json_extract(response,'$.id')=? OR json_extract(response,'$.game_id')=?)",
                    (owner, game_id, game_id),
                )
                for table in ("analyses", "reviews"):
                    self.db.execute(f"DELETE FROM {table} WHERE game_id=?", (game_id,))
                self.db.execute("DELETE FROM games WHERE id=? AND owner=?", (game_id, owner))
                response = {"id": game_id, "deleted": True}
                self._save_receipt(owner, key, fingerprint, response)
                return response

        return await self.run(write)

    async def clear_anonymous(self, owner):
        def write():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                if self.db.execute("SELECT 1 FROM student_actors WHERE owner=?", (owner,)).fetchone():
                    raise GameError("guardian_required", "学生账户的全部数据请由家长在账户设置中管理。", 403)
                self._erase_owner(owner)
            return {"deleted": True}

        return await self.run(write)
