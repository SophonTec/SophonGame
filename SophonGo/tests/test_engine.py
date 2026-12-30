import asyncio
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import AsyncMock

from app.engine import KataGo
from app.errors import GoError
from app.rules import Game
from app.settings import Settings

FAKE = Path(__file__).parent.resolve() / "fixtures/fake_katago.py"


class EngineTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.settings = Settings(Path(self.directory.name), FAKE, FAKE, FAKE,
                                 max_waiting=2, analysis_timeout=.15, cancel_timeout=.05,
                                 request_timeout=2, idle_seconds=60, restart_delay=0)
        self.engine = KataGo(self.settings)
        self.engine._check_memory = AsyncMock()
        await self.engine.start()
        self.assertTrue(self.engine.ready)

    async def asyncTearDown(self):
        await self.engine.close()
        self.directory.cleanup()

    async def test_reuses_process_and_skips_intermediate_results(self):
        pid = self.engine.proc.pid
        for i in range(3):
            answer = await self.engine.analyze(str(i), Game().analysis() | {"test_mode": "intermediate"})
            self.assertFalse(answer["isDuringSearch"])
        self.assertEqual(self.engine.proc.pid, pid)
        self.assertEqual(self.engine.status()["starts"], 1)

    async def test_queue_capacity_and_owner_fairness(self):
        payload = Game().analysis() | {"delay": .06}
        tasks = [asyncio.create_task(self.engine.analyze(str(i), payload)) for i in range(3)]
        await asyncio.sleep(.01)
        for owner in ("3", "0"):
            with self.assertRaises(GoError) as caught:
                await self.engine.analyze(owner, payload)
            self.assertEqual(caught.exception.status, 429)
        await asyncio.gather(*tasks)
        self.assertEqual(self.engine.status()["queue_peak"], 3)

    async def test_cancelling_queued_request_releases_capacity(self):
        active = asyncio.create_task(self.engine.analyze("first", Game().analysis() | {"delay": .1}))
        queued = asyncio.create_task(self.engine.analyze("second", Game().analysis()))
        await asyncio.sleep(.01)
        queued.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await queued
        self.assertNotIn("second", self.engine.owners)
        await active
        self.assertEqual(self.engine.status()["completed"], 1)

    async def test_timeout_terminates_search_and_preserves_process(self):
        pid = self.engine.proc.pid
        with self.assertRaises(GoError) as caught:
            await self.engine.analyze("first", Game().analysis() | {"delay": 1})
        self.assertEqual(caught.exception.status, 504)
        await self.engine.analyze("second", Game().analysis())
        self.assertEqual(self.engine.proc.pid, pid)

    async def test_uncooperative_engine_is_replaced(self):
        pid = self.engine.proc.pid
        with self.assertRaises(GoError):
            await self.engine.analyze("first", Game().analysis() | {"delay": 1, "test_mode": "ignore_terminate"})
        await self.engine.analyze("second", Game().analysis())
        self.assertNotEqual(self.engine.proc.pid, pid)

    async def test_crash_and_malformed_stdout_recover(self):
        for mode in ("crash", "bad_json"):
            pid = self.engine.proc.pid
            with self.assertRaises(GoError) as caught:
                await self.engine.analyze("first", Game().analysis() | {"test_mode": mode})
            self.assertEqual(caught.exception.status, 503)
            await self.engine.analyze("second", Game().analysis())
            self.assertNotEqual(self.engine.proc.pid, pid)

    async def test_active_cancellation_then_next_owner(self):
        task = asyncio.create_task(self.engine.analyze("first", Game().analysis() | {"delay": 1}))
        await asyncio.sleep(.02)
        task.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await task
        await self.engine.analyze("second", Game().analysis())
        self.assertEqual(self.engine.status()["completed"], 1)
        self.assertEqual(self.engine.status()["active"], 0)

    async def test_single_process_lock(self):
        another = KataGo(self.settings)
        with self.assertRaises(RuntimeError):
            await another.start()
        await another.close()
        self.assertTrue(self.engine.ready)

    async def test_idle_release_and_reload(self):
        self.engine.settings = replace(self.settings, idle_seconds=.02)
        await self.engine.analyze("first", Game().analysis())
        pid = self.engine.proc.pid
        await asyncio.sleep(.08)
        self.assertFalse(self.engine.ready)
        await self.engine.analyze("second", Game().analysis())
        self.assertNotEqual(self.engine.proc.pid, pid)

    async def test_queue_timeout_cannot_later_run(self):
        self.engine.settings = replace(self.settings, request_timeout=.04)
        tasks = [asyncio.create_task(self.engine.analyze(str(i), Game().analysis() | {"delay": 1}))
                 for i in range(3)]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        self.assertTrue(all(isinstance(e, GoError) and e.status == 504 for e in results))
        await asyncio.sleep(.05)
        self.assertEqual(self.engine.status()["active"], 0)
        self.assertEqual(self.engine.status()["waiting"], 0)
        self.assertEqual(len(self.engine.owners), 0)
