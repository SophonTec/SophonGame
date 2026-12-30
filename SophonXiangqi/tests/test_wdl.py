import unittest
from unittest.mock import AsyncMock, Mock

from app.engine import UciEngine


class Rates(unittest.IsolatedAsyncioTestCase):
    async def test_rates_by_candidate(self):
        engine = Mock(identity="test")
        engine._line = AsyncMock(side_effect=[
            "info depth 5 multipv 2 score cp 0 wdl 5 990 5 pv b",
            "info depth 5 multipv 1 score cp 20 wdl 80 910 10 pv a",
            "info depth 5 multipv 3 score cp -5 wdl -10 1000 10 pv c",
            "bestmove a",
        ])
        a, b, c = (await UciEngine._read_search(engine))["candidates"]
        self.assertEqual(a["wdl"], [80, 910, 10])
        self.assertEqual(b["wdl"], [5, 990, 5])
        self.assertNotIn("wdl", c)
