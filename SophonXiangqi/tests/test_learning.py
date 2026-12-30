import asyncio
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from app import lessons
from app.analysis import Analysis, ReviewQueue
from app.engine import EngineBusy
from app.errors import GameError
from app.rules import Game
from app.store import Store

TEST_MOVES = ["h2e2", "h7e7", "b0c2", "b9c7"]


class ScoredEngine:
    def __init__(self):
        self.calls = 0
        self.busy = False
        self.owners = set()
        self.hold = None

    def status(self):
        return {"admitted": len(self.owners), "ready": True}

    async def analyze(self, owner, command, limits, **kwargs):
        if self.busy:
            raise EngineBusy()
        self.owners.add(owner)
        try:
            self.calls += 1
            if self.hold:
                await self.hold.wait()
            await asyncio.sleep(0.01)
            parts = command.removeprefix("position fen ").split(" moves ")
            game = Game(initial_fen=parts[0])
            if len(parts) > 1:
                for move in parts[1].split():
                    game.play(move)
            move = game.legal_moves()[0]
            return {
                "bestmove": move,
                "candidates": [{"pv": [move], "score": 20, "score_type": "cp", "depth": 4}],
            }
        finally:
            self.owners.discard(owner)


class LessonTests(unittest.TestCase):
    def test_every_curated_line_is_legal_and_answers_are_not_public(self):
        lessons.validate()
        for item in lessons.LESSONS:
            public = lessons.public(item)
            self.assertNotIn("accepted_lines", public)
            self.assertNotIn("feedback", public)
            self.assertTrue(lessons.attempt(item["id"], item["accepted_lines"][0][0])["correct"])
        with self.assertRaises(GameError):
            lessons.attempt("missing", "a0a1")

    def test_mate_lesson_really_ends_in_mate(self):
        item = lessons.BY_ID["mate"]
        game = Game(initial_fen=item["initial_fen"])
        game.play(item["accepted_lines"][0][0])
        self.assertEqual(game.outcome["reason"], "checkmate")


class ReviewTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = Path(self.tmp.name) / "games.sqlite3"
        self.store = Store(self.path)
        self.owner = await self.store.authenticate((await self.store.new_session())["token"])
        self.other = await self.store.authenticate((await self.store.new_session())["token"])
        self.engine = ScoredEngine()
        self.analysis = Analysis(self.store, self.engine, {"version": "test"})
        self.queue = ReviewQueue(self.store, self.analysis)
        game = Game()
        for move in TEST_MOVES:
            game.play(move)
        self.game = await self.store.commit(self.owner, "create", "create", game)

    async def asyncTearDown(self):
        await self.queue.close()
        await self.store.close()
        self.tmp.cleanup()

    async def wait_status(self, job_id, statuses):
        async with asyncio.timeout(6):
            while True:
                job = await self.store.review(self.owner, job_id)
                if job["status"] in statuses:
                    return job
                await asyncio.sleep(0.03)

    async def new(self, key="review-key"):
        return await self.store.create_review(self.owner, self.game["id"], 0, self.analysis.tag, key)

    async def test_hint_cache_is_scoped_legal_and_no_raw_scores(self):
        hint = await self.analysis.hint(self.owner, self.game["id"], 0)
        self.assertTrue(hint["candidates"])
        self.assertNotIn("value", hint)
        count = self.engine.calls
        self.assertEqual(hint, await self.analysis.hint(self.owner, self.game["id"], 0))
        self.assertEqual(self.engine.calls, count)
        with self.assertRaises(GameError):
            await self.analysis.hint(self.other, self.game["id"], 0)

    async def test_job_is_idempotent_owned_and_completes(self):
        job = await self.new()
        self.assertEqual(job, await self.new())
        self.assertEqual(job["id"], (await self.new("different-key"))["id"])
        with self.assertRaises(GameError):
            await self.store.review(self.other, job["id"])
        await self.queue.start()
        result = await self.wait_status(job["id"], {"completed"})
        self.assertEqual(result["completed"], result["total"])
        self.assertNotIn("value", json.dumps(result))
        self.assertEqual(len(result["findings"]), len(TEST_MOVES) // 2)

    async def test_busy_job_persists_and_retries_after_backoff(self):
        self.engine.busy = True
        job = await self.new()
        await self.queue.start()
        waiting = await self.wait_status(job["id"], {"waiting"})
        self.assertEqual(waiting["completed"], 0)
        self.engine.busy = False
        with patch("app.store.time.time", return_value=time.time() + 120):
            completed = await self.wait_status(job["id"], {"completed"})
        self.assertEqual(completed["completed"], completed["total"])

    async def test_restart_recovers_running_job_without_duplicate_checkpoint(self):
        job = await self.new()
        claimed = await self.store.next_review()
        await self.store.checkpoint_review(claimed, finding={"turn": 1, "title": "test checkpoint"})
        # Mark the second segment running as if the process stopped mid-search.
        await self.store.next_review()
        await self.store.close()
        self.store = Store(self.path)
        self.analysis = Analysis(self.store, self.engine, {"version": "test"})
        self.queue = ReviewQueue(self.store, self.analysis)
        await self.queue.start()
        result = await self.wait_status(job["id"], {"completed"})
        self.assertEqual(len(result["findings"]), result["total"])
        self.assertEqual(sum(f["turn"] == 1 for f in result["findings"]), 1)

    async def test_cancel_and_game_update_prevent_late_writes(self):
        job = await self.new()
        claimed = await self.store.next_review()
        await self.queue.cancel(self.owner, job["id"])
        await self.store.checkpoint_review(claimed, finding={"turn": 1})
        self.assertEqual((await self.store.review(self.owner, job["id"]))["status"], "cancelled")
        newer = await self.new("new-review")
        game, revision = await self.store.load(self.owner, self.game["id"])
        game.undo()
        await self.store.commit(self.owner, "undo", "undo", game, self.game["id"], revision)
        self.assertEqual((await self.store.review(self.owner, newer["id"]))["status"], "stale")

    async def test_lesson_attempt_receipt_and_student_progress_isolation(self):
        item = lessons.LESSONS[0]
        move = item["accepted_lines"][0][0]
        result = lessons.attempt(item["id"], move)
        await self.store.lesson_attempt(self.owner, "answer-key", item["id"], move, result)
        await self.store.lesson_attempt(self.owner, "answer-key", item["id"], move, result)
        self.assertEqual((await self.store.progress(self.owner))["attempts"][item["id"]], 1)
        self.assertEqual((await self.store.progress(self.other))["completed"], [])

    async def test_foreground_pauses_same_owner_review_and_drains_engine(self):
        self.engine.hold = asyncio.Event()
        job = await self.new()
        await self.queue.start()
        async with asyncio.timeout(2):
            while self.owner not in self.engine.owners:
                await asyncio.sleep(0.01)
        await self.queue.pause(self.owner)
        self.assertNotIn(self.owner, self.engine.owners)
        waiting = await self.wait_status(job["id"], {"waiting"})
        self.assertEqual(waiting["completed"], 0)
        self.engine.hold = None

    async def test_one_pending_review_per_owner(self):
        await self.new()
        game = Game()
        for move in TEST_MOVES:
            game.play(move)
        second = await self.store.commit(self.owner, "second-game", "second-game", game)
        with self.assertRaises(GameError) as caught:
            await self.store.create_review(self.owner, second["id"], 0, self.analysis.tag, "second-review")
        self.assertEqual(caught.exception.status, 429)
        self.assertGreaterEqual(caught.exception.retry_after, 3)

    async def test_transient_storage_fault_does_not_mark_review_stale(self):
        job = await self.new()
        real = self.queue._one
        count = 0

        async def temporary_failure(item):
            nonlocal count
            count += 1
            if count == 1:
                raise GameError("storage_busy", "暂时繁忙", 503, 2)
            await real(item)

        self.queue._one = temporary_failure
        await self.queue.start()
        await self.wait_status(job["id"], {"waiting"})
        with patch("app.store.time.time", return_value=time.time() + 120):
            result = await self.wait_status(job["id"], {"completed"})
        self.assertEqual(result["completed"], result["total"])

    async def test_worker_recovers_from_schedule_read_failure(self):
        job = await self.new()
        real = self.store.next_review
        count = 0

        async def temporary_failure():
            nonlocal count
            count += 1
            if count == 1:
                raise GameError("storage_busy", "暂时繁忙", 503, 2)
            return await real()

        self.store.next_review = temporary_failure
        await self.queue.start()
        result = await self.wait_status(job["id"], {"completed"})
        self.assertEqual(result["completed"], result["total"])
        self.assertEqual(self.queue.status()["recoveries"], 1)
        self.assertTrue(self.queue.status()["ready"])
