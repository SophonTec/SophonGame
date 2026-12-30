import asyncio
import importlib.util
import sqlite3
import tempfile
import time
import unittest
from pathlib import Path

from app.errors import GameError
from app.main import LimitedConcurrency
from app.rules import Game
from app.store import Store

spec = importlib.util.spec_from_file_location(
    "maintenance", Path(__file__).resolve().parents[1] / "scripts/maintenance.py"
)
maintenance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maintenance)


class HardeningTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name)
        self.store = Store(self.path / "games.sqlite3")
        self.session = await self.store.new_session()
        self.owner = await self.store.authenticate(self.session["token"])

    async def asyncTearDown(self):
        await self.store.close()
        self.tmp.cleanup()

    async def test_delete_is_owned_revision_guarded_and_fences_late_writes(self):
        game = Game()
        view = await self.store.commit(self.owner, "new-game", "new", game)
        stranger = await self.store.student_owner("h", "other")
        for owner, revision, expected in [(stranger, 0, 404), (self.owner, 1, 409)]:
            with self.assertRaises(GameError) as caught:
                await self.store.delete_game(owner, view["id"], revision, "delete-game")
            self.assertEqual(caught.exception.status, expected)
        result = await self.store.delete_game(self.owner, view["id"], 0, "delete-game")
        self.assertEqual(await self.store.delete_game(self.owner, view["id"], 0, "delete-game"), result)
        self.assertIsNone(await self.store.receipt(self.owner, "new-game", "new"))
        with self.assertRaises(GameError):
            await self.store.commit(self.owner, "late-ai", "late", game, view["id"], 0)
        self.assertEqual((await self.store.list_games(self.owner, 2**63 - 1, 20))["games"], [])

    async def test_anonymous_expiry_and_clear_do_not_erase_student_data(self):
        student = await self.store.student_owner("h", "s")
        await self.store.commit(student, "s-game", "s", Game())
        await self.store.commit(self.owner, "a-game", "a", Game())
        with self.assertRaises(GameError) as caught:
            await self.store.clear_anonymous(student)
        self.assertEqual(caught.exception.status, 403)

        def expire():
            with self.store.db:
                self.store.db.execute("UPDATE sessions SET expires=0 WHERE owner=?", (self.owner,))

        await self.store.run(expire)
        self.assertEqual((await self.store.maintenance())["expired_sessions"], 1)
        with self.assertRaises(GameError):
            await self.store.commit(self.owner, "late-game", "late", Game())
        self.assertEqual(len((await self.store.list_games(student, 2**63 - 1, 20))["games"]), 1)
        another = await self.store.new_session()
        owner = await self.store.authenticate(another["token"])
        await self.store.clear_anonymous(owner)
        with self.assertRaises(GameError):
            await self.store.authenticate(another["token"])

    async def test_receipt_retention_and_progress_survive_raw_history_trim(self):
        for i in range(520):
            await self.store.lesson_attempt(self.owner, f"lesson-{i}", "one", "a1a2", {"correct": i == 0})
        progress = await self.store.progress(self.owner)
        self.assertEqual(progress, {"completed": ["one"], "attempts": {"one": 520}})
        self.assertEqual(
            await self.store.run(
                lambda: self.store.db.execute("SELECT COUNT(*) FROM attempts").fetchone()[0]
            ),
            500,
        )
        self.assertEqual(
            await self.store.run(
                lambda: self.store.db.execute("SELECT COUNT(*) FROM receipts").fetchone()[0]
            ),
            512,
        )

        def age():
            with self.store.db:
                self.store.db.execute("UPDATE receipts SET created=?", (int(time.time()) - 172801,))

        await self.store.run(age)
        # Reusing a fully expired request key must not violate the SQL unique constraint.
        await self.store.lesson_attempt(self.owner, "lesson-519", "one", "a1a2", {"correct": False})
        await self.store.maintenance()
        self.assertEqual((await self.store.progress(self.owner))["attempts"]["one"], 521)

    async def test_backup_restore_and_account_erasure_cover_retained_snapshots(self):
        student = await self.store.student_owner("household", "student")
        other = await self.store.student_owner("other-household", "student")
        view = await self.store.commit(student, "new-game", "new", Game())
        await self.store.commit(other, "other-game", "other", Game())
        snapshot = await asyncio.to_thread(maintenance.daily_backup, self.path)
        self.assertEqual(snapshot.stat().st_mode & 0o777, 0o600)
        await maintenance.erase_students(
            self.path, {"householdId": "household", "exclusiveStudentIds": ["student"]}
        )
        with self.assertRaises(GameError):
            await self.store.commit(student, "late-game", "late", Game())
        destination = self.path / "restored"
        await asyncio.to_thread(maintenance.restore, snapshot, destination)
        restored = Store(destination / "games.sqlite3")
        try:
            with self.assertRaises(GameError):
                await restored.student_owner("household", "student")
            with self.assertRaises(GameError):
                await restored.get(student, view["id"])
            self.assertEqual(len((await restored.list_games(other, 2**63 - 1, 20))["games"]), 1)
        finally:
            await restored.close()
        with self.assertRaises(ValueError):
            await asyncio.to_thread(maintenance.restore, snapshot, destination)

    async def test_database_failure_is_bounded_and_has_actionable_status(self):
        def fail():
            error = sqlite3.OperationalError("private diagnostics")
            error.sqlite_errorcode = sqlite3.SQLITE_FULL
            raise error

        with self.assertRaises(GameError) as caught:
            await self.store.run(fail)
        self.assertEqual(caught.exception.status, 507)
        self.assertNotIn("private", caught.exception.message)

    async def test_http_admission_has_hard_limit_and_keeps_health_available(self):
        held = asyncio.Event()
        started = 0

        async def app(scope, receive, send):
            nonlocal started
            if scope["path"].startswith("/health/"):
                await send({"type": "http.response.start", "status": 200, "headers": []})
                return
            started += 1
            await held.wait()

        middleware = LimitedConcurrency(app)
        messages = []

        async def send(message):
            messages.append(message)

        async def receive():
            return {"type": "http.request", "body": b""}

        jobs = [
            asyncio.create_task(middleware({"type": "http", "path": "/api/v1/games"}, receive, send))
            for _ in range(64)
        ]
        await asyncio.sleep(0)
        self.assertEqual(started, 64)
        await middleware({"type": "http", "path": "/api/v1/games"}, receive, send)
        self.assertEqual(messages[0]["status"], 429)
        self.assertIn((b"retry-after", b"2"), messages[0]["headers"])
        await middleware({"type": "http", "path": "/health/ready"}, receive, send)
        self.assertEqual(messages[-1]["status"], 200)
        held.set()
        await asyncio.gather(*jobs)
        self.assertEqual(middleware.active, 0)
