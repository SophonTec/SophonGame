import asyncio
import tempfile
import unittest
from pathlib import Path

from app.errors import GameError
from app.service import Games
from app.store import Store


class HeldEngine:
    def __init__(self):
        self.started = asyncio.Event()
        self.release = asyncio.Event()
        self.calls = 0

    async def analyze(self, *args, **kwargs):
        self.calls += 1
        self.started.set()
        await self.release.wait()
        return {'bestmove':'e7e5'}


class ConcurrencyTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = Store(Path(self.tmp.name)/'games.sqlite3')
        self.owner = await self.store.authenticate((await self.store.new_session())['token'])
        self.engine = HeldEngine()
        self.games = Games(self.store, self.engine)
        self.game = await self.games.command(self.owner,'create-key','create',human_color='w',difficulty='beginner')
        self.game = await self.games.command(self.owner,'human-move','moves',self.game['id'],expected_revision=0,move='e2e4')

    async def asyncTearDown(self):
        await self.games.close()
        await self.store.close()
        self.tmp.cleanup()

    async def test_coalesced_duplicate_ai_commits_once(self):
        task1=asyncio.create_task(self.games.command(self.owner,'same-ai-key','ai-move',self.game['id'],expected_revision=1))
        await self.engine.started.wait()
        task2=asyncio.create_task(self.games.command(self.owner,'same-ai-key','ai-move',self.game['id'],expected_revision=1))
        await asyncio.sleep(.01)
        self.engine.release.set()
        first, second=await asyncio.gather(task1,task2)
        self.assertEqual(first,second)
        self.assertEqual(first['revision'],2)
        self.assertEqual(self.engine.calls,1)

    async def test_undo_during_search_rejects_stale_reply(self):
        task=asyncio.create_task(self.games.command(self.owner,'ai-key','ai-move',self.game['id'],expected_revision=1))
        await self.engine.started.wait()
        undone=await self.games.command(self.owner,'undo-key','undo',self.game['id'],expected_revision=1)
        self.engine.release.set()
        with self.assertRaises(GameError) as caught:
            await task
        self.assertEqual(caught.exception.code,'revision_conflict')
        self.assertEqual((await self.store.get(self.owner,self.game['id'])),undone)

    async def test_erasure_blocks_late_engine_commit(self):
        owner=await self.store.student_owner('test-house','test-student')
        game=await self.games.command(owner,'create-student','create',human_color='w',difficulty='beginner')
        await self.games.command(owner,'student-move','moves',game['id'],expected_revision=0,move='e2e4')
        task=asyncio.create_task(self.games.command(owner,'student-ai','ai-move',game['id'],expected_revision=1))
        await self.engine.started.wait()
        await self.store.erase_students('test-house',['test-student'])
        self.engine.release.set()
        with self.assertRaises(GameError):
            await task
        with self.assertRaises(GameError):
            await self.store.student_owner('test-house','test-student')
