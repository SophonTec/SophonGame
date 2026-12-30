import asyncio
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from app.errors import GoError
from app.rules import Game
from app.store import Store


class ErasureTest(unittest.IsolatedAsyncioTestCase):
    async def test_local_callback_is_scoped_idempotent_and_fences_late_writes(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(Path(directory) / "games.sqlite3")
            try:
                a = await store.student_owner("house-a", "student-a")
                b = await store.student_owner("house-a", "student-b")
                c = await store.student_owner("house-b", "student-a")
                games = [await store.commit(owner, "create", "create", Game()) for owner in (a, b, c)]
                await store.lesson_attempt(a, "answer", "board", "E5", {"correct": True})
                await store.save_analysis(a, games[0]["id"], 0, 0, "quick", "model", {"test": True})
                for _ in range(2):
                    child = await asyncio.create_subprocess_exec(
                        sys.executable, "scripts/erase-students.py", stdin=asyncio.subprocess.PIPE,
                        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
                        env=os.environ | {"SOPHON_GO_DATA": directory})
                    stdout, stderr = await child.communicate(json.dumps({
                        "householdId": "house-a", "exclusiveStudentIds": ["student-a"]}).encode())
                    self.assertEqual(child.returncode, 0, stderr)
                    self.assertEqual(stdout.strip(), b"go_account_erasure_complete")
                for owner, game in zip((b, c), games[1:]):
                    self.assertEqual((await store.get(owner, game["id"]))["id"], game["id"])
                self.assertEqual((await store.list_games(a, 2**63-1, 20))["games"], [])
                self.assertEqual((await store.progress(a))["attempts"], {})
                self.assertIsNone(await store.receipt(a, "create", "create"))
                with self.assertRaises(GoError):
                    await store.student_owner("house-a", "student-a")
                with self.assertRaises(GoError):
                    await store.commit(a, "late-create", "new", Game())
                with self.assertRaises(GoError):
                    await store.lesson_attempt(a, "late-answer", "board", "E5", {"correct": True})
                self.assertEqual(await store.run(lambda: store.db.execute("PRAGMA foreign_key_check").fetchall()), [])
            finally:
                await store.close()
