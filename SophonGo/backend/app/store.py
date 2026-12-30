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

from .errors import GoError
from .rules import Game


class Store:
    def __init__(self, path: Path):
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="go-sqlite")
        self.db = sqlite3.connect(path, timeout=5, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("""
            PRAGMA journal_mode=WAL;
            PRAGMA synchronous=NORMAL;
            PRAGMA foreign_keys=ON;
            CREATE TABLE IF NOT EXISTS sessions (
                owner TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL
            );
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
            CREATE TABLE IF NOT EXISTS analyses (
                game_id TEXT NOT NULL REFERENCES games(id), revision INTEGER NOT NULL,
                turn INTEGER NOT NULL, depth TEXT NOT NULL, model TEXT NOT NULL, response TEXT NOT NULL,
                PRIMARY KEY(game_id,revision,turn,depth,model)
            );
            CREATE TABLE IF NOT EXISTS receipts (
                owner TEXT NOT NULL REFERENCES sessions(owner), key TEXT NOT NULL,
                fingerprint TEXT NOT NULL, response TEXT NOT NULL,
                PRIMARY KEY(owner, key)
            );
        """)

    async def run(self, function):
        try:
            return await asyncio.get_running_loop().run_in_executor(self.pool, function)
        except sqlite3.OperationalError:
            raise GoError("storage_busy", "保存暂时繁忙，请稍后重试。", 503, 2) from None

    async def close(self):
        await self.run(self.db.close)
        self.pool.shutdown(wait=True)

    async def new_session(self):
        token = secrets.token_urlsafe(32)
        expires = int(time.time()) + 30 * 86400
        def save():
            with self.db:
                self.db.execute("INSERT INTO sessions VALUES (?, ?, ?)",
                                (uuid.uuid4().hex, hashlib.sha256(token.encode()).hexdigest(), expires))
            return {"token": token, "expires_at": expires}
        return await self.run(save)

    async def authenticate(self, token: str):
        digest = hashlib.sha256(token.encode()).hexdigest()
        def read():
            row = self.db.execute("SELECT owner FROM sessions WHERE digest=? AND expires>?",
                                  (digest, int(time.time()))).fetchone()
            if row is None:
                raise GoError("unauthorized", "请重新打开围棋，恢复访问后再试。", 401)
            return row["owner"]
        return await self.run(read)

    def _receipt(self, owner, key, fingerprint):
        row = self.db.execute("SELECT fingerprint,response FROM receipts WHERE owner=? AND key=?",
                              (owner, key)).fetchone()
        if row is None:
            return None
        if row["fingerprint"] != fingerprint:
            raise GoError("idempotency_conflict", "这次操作的标识已经用于另一项操作，请刷新后重试。")
        return json.loads(row["response"])

    async def receipt(self, owner, key, fingerprint):
        return await self.run(lambda: self._receipt(owner, key, fingerprint))

    def _row(self, owner, game_id):
        row = self.db.execute("SELECT * FROM games WHERE owner=? AND id=?", (owner, game_id)).fetchone()
        if row is None:
            raise GoError("not_found", "没有找到这盘棋，请回到对局列表。", 404)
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
                (owner, before, limit + 1)).fetchall()
            return {"games": [json.loads(r["view"]) for r in rows[:limit]],
                    "next_cursor": rows[limit - 1]["number"] if len(rows) > limit else None}
        return await self.run(read)

    async def commit(self, owner, key, fingerprint, game: Game, game_id=None, expected_revision=None, extra=None):
        """CAS and receipt commit together. Cancellation cannot interrupt the transaction."""
        def write():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self._assert_not_erased(owner)
                cached = self._receipt(owner, key, fingerprint)
                if cached is not None:
                    return cached
                current_id = game_id or uuid.uuid4().hex
                if game_id:
                    row = self._row(owner, game_id)
                    if row["revision"] != expected_revision:
                        raise GoError("revision_conflict", "棋局已经更新，请刷新后再操作。")
                    revision = expected_revision + 1
                else:
                    count = self.db.execute("SELECT COUNT(*) FROM games WHERE owner=?", (owner,)).fetchone()[0]
                    if count >= 200:
                        raise GoError("game_limit", "本设备保存的对局已达到上限。", 429)
                    revision = 0
                response = game.view() | {"id": current_id, "revision": revision} | (extra or {})
                values = (revision, json.dumps(game.serialize()), json.dumps(response), int(time.time()))
                if game_id:
                    self.db.execute("UPDATE games SET revision=?,state=?,view=?,updated=? WHERE id=?", values + (game_id,))
                    self.db.execute("DELETE FROM analyses WHERE game_id=?", (game_id,))
                else:
                    self.db.execute("INSERT INTO games(revision,state,view,updated,id,owner) VALUES (?,?,?,?,?,?)",
                                    values + (current_id, owner))
                self.db.execute("INSERT INTO receipts VALUES (?,?,?,?)", (owner, key, fingerprint, json.dumps(response)))
                return response
        return await self.run(write)

    async def student_owner(self, household, student):
        owner = hashlib.sha256(json.dumps(["student", household, student], separators=(",", ":")).encode()).hexdigest()
        def write():
            self._assert_not_erased(owner)
            if self.db.execute("SELECT 1 FROM student_actors WHERE owner=?", (owner,)).fetchone():
                return owner
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self._assert_not_erased(owner)
                self.db.execute("INSERT OR IGNORE INTO sessions VALUES (?,?,?)", (owner, "student:" + owner, 4102444800))
                self.db.execute("INSERT OR IGNORE INTO student_actors VALUES (?,?,?)", (owner, household, student))
            return owner
        return await self.run(write)

    def _assert_not_erased(self, owner):
        if self.db.execute("SELECT 1 FROM erased_students WHERE owner=?", (owner,)).fetchone():
            raise GoError("unauthorized", "此学生的围棋记录已删除，请重新验证身份。", 401)

    async def erase_students(self, household, students):
        """Local account-erasure contract; hash tombstones prevent late writes."""
        owners = [hashlib.sha256(json.dumps(["student", household, student], separators=(",", ":")).encode()).hexdigest()
                  for student in set(students)]
        def erase():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                for owner in owners:
                    self.db.execute("INSERT OR IGNORE INTO erased_students VALUES (?)", (owner,))
                    self.db.execute("DELETE FROM analyses WHERE game_id IN (SELECT id FROM games WHERE owner=?)", (owner,))
                    for table in ("receipts", "attempts", "games", "student_actors", "sessions"):
                        self.db.execute(f"DELETE FROM {table} WHERE owner=?", (owner,))
            return len(owners)
        return await self.run(erase)

    async def replay(self, owner, game_id, turn):
        def read():
            row = self._row(owner, game_id)
            data = json.loads(row["state"])
            if not 0 <= turn <= len(data["moves"]):
                raise GoError("invalid_turn", "请选择棋谱中已有的一手。", 422)
            if turn < len(data["moves"]):
                data["resigned"] = data["record_result"] = None
            data["moves"] = data["moves"][:turn]
            return Game.restore(data), row["revision"]
        return await self.run(read)

    async def progress(self, owner):
        def read():
            rows = self.db.execute("SELECT lesson,COUNT(*) AS attempts,MAX(correct) AS completed FROM attempts WHERE owner=? GROUP BY lesson", (owner,)).fetchall()
            return {"completed": [r["lesson"] for r in rows if r["completed"]],
                    "attempts": {r["lesson"]: r["attempts"] for r in rows}}
        return await self.run(read)

    async def lesson_attempt(self, owner, key, lesson_id, move, response):
        fingerprint = hashlib.sha256(json.dumps([lesson_id, move]).encode()).hexdigest()
        def write():
            with self.db:
                self.db.execute("BEGIN IMMEDIATE")
                self._assert_not_erased(owner)
                cached = self._receipt(owner, key, fingerprint)
                if cached is not None:
                    return cached
                self.db.execute("INSERT INTO attempts VALUES (?,?,?,?)", (owner, lesson_id, response["correct"], int(time.time())))
                self.db.execute("INSERT INTO receipts VALUES (?,?,?,?)", (owner, key, fingerprint, json.dumps(response)))
            return response
        return await self.run(write)

    async def cached_analysis(self, owner, game_id, revision, turn, depth, model):
        def read():
            self._row(owner, game_id)
            row = self.db.execute("SELECT response FROM analyses WHERE game_id=? AND revision=? AND turn=? AND depth=? AND model=?",
                                  (game_id, revision, turn, depth, model)).fetchone()
            return json.loads(row["response"]) if row else None
        return await self.run(read)

    async def save_analysis(self, owner, game_id, revision, turn, depth, model, response):
        def write():
            with self.db:
                if self._row(owner, game_id)["revision"] != revision:
                    raise GoError("revision_conflict", "棋局已经更新，请重新打开复盘。")
                self.db.execute("INSERT OR REPLACE INTO analyses VALUES (?,?,?,?,?,?)",
                                (game_id, revision, turn, depth, model, json.dumps(response)))
            return response
        return await self.run(write)
