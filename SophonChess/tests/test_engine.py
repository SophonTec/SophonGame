import asyncio
import tempfile
import unittest
from pathlib import Path

from app.engine import EngineBusy, EngineUnavailable, UciEngine


class EngineTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.engine = UciEngine(Path(__file__).parent / 'fixtures/fake_uci.py', Path(self.directory.name), max_waiting=1)
        await self.engine.start()

    async def asyncTearDown(self):
        await self.engine.close()
        self.directory.cleanup()

    async def test_reuses_process_and_checks_limits(self):
        pid = self.engine.process.pid
        for _ in range(2):
            result = await self.engine.analyze('actor', 'position startpos', {'movetime': 50})
            self.assertEqual(result['bestmove'], 'a1a2')
            self.assertEqual(result['candidates'][0]['score'], 12)
        self.assertEqual(self.engine.process.pid, pid)
        self.assertEqual(self.engine.status()['starts'], 1)
        for position, limits in [('position startpos\nquit', {'movetime': 50}), ('position startpos', {'movetime': 9999})]:
            with self.assertRaises(ValueError):
                await self.engine.analyze('actor', position, limits)

    async def test_actor_limit_backpressure_and_cancellation_drain(self):
        first = asyncio.create_task(self.engine.analyze('one', 'position fen slow', {'movetime': 1000}))
        await asyncio.sleep(.05)
        second = asyncio.create_task(self.engine.analyze('two', 'position startpos', {'movetime': 50}))
        await asyncio.sleep(.02)
        for owner in ('one', 'three'):
            with self.assertRaises(EngineBusy):
                await self.engine.analyze(owner, 'position startpos', {'movetime': 50})
        second.cancel()
        first.cancel()
        await asyncio.gather(first, second, return_exceptions=True)
        await asyncio.wait_for(self.engine.queue.join(), 2)
        self.assertFalse(self.engine.owners)
        result = await self.engine.analyze('three', 'position startpos', {'movetime': 50})
        self.assertEqual(result['bestmove'], 'a1a2')
        self.assertEqual(self.engine.status()['starts'], 1)

    async def test_crashed_engine_restarts_for_next_actor(self):
        with self.assertRaises(EngineUnavailable):
            await self.engine.analyze('one', 'position fen crash', {'movetime': 50})
        result = await self.engine.analyze('two', 'position startpos', {'movetime': 50})
        self.assertEqual(result['bestmove'], 'a1a2')
        self.assertEqual(self.engine.status()['starts'], 2)

    async def test_queue_deadline_cancels_search_then_allows_retry(self):
        self.engine.timeout = .1
        with self.assertRaises(TimeoutError):
            await self.engine.analyze('one', 'position fen slow', {'movetime': 1000})
        await asyncio.wait_for(self.engine.queue.join(), 2)
        self.engine.timeout = 3
        self.assertTrue(await self.engine.analyze('one', 'position startpos', {'movetime': 50}))

    async def test_close_rejects_active_and_pending(self):
        first = asyncio.create_task(self.engine.analyze('one', 'position fen slow', {'movetime': 1000}))
        await asyncio.sleep(.05)
        second = asyncio.create_task(self.engine.analyze('two', 'position startpos', {'movetime': 50}))
        await asyncio.sleep(.01)
        await self.engine.close()
        results = await asyncio.gather(first, second, return_exceptions=True)
        self.assertTrue(all(isinstance(result, EngineUnavailable) for result in results))
        self.assertFalse(self.engine.owners)

    async def test_practice_limit_is_reset_before_strong_analysis(self):
        sent = []
        send = self.engine._send
        async def record(command):
            sent.append(command)
            await send(command)
        self.engine._send = record
        await self.engine.analyze('practice', 'position startpos', {'movetime': 50}, elo=2500)
        self.assertIn('setoption name UCI_Elo value 2500', sent)
        self.assertIn('setoption name UCI_LimitStrength value true', sent)
        sent.clear()
        await self.engine.analyze('review', 'position startpos', {'movetime': 50}, skill=20)
        self.assertIn('setoption name UCI_LimitStrength value false', sent)
        self.assertNotIn('setoption name UCI_LimitStrength value true', sent)
        for invalid in [1319, 3191, True, '2500']:
            with self.assertRaises(ValueError):
                await self.engine.analyze('invalid', 'position startpos', {'movetime': 50}, elo=invalid)
