import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from fixtures import check_final, query


class SmokeOracleTest(unittest.TestCase):
    def make(self, case, points):
        req = query(case, "probe")
        reply = dict(id="probe", isDuringSearch=False, turnNumber=len(req["moves"]),
                     rootInfo={"visits": 33, "currentPlayer": "BW"[len(req["moves"]) % 2]},
                     moveInfos=[{"order": i, "move": point} for i, point in enumerate(points)])
        return req, reply

    def test_corner_and_ko(self):
        for case, illegal in [("corner", "A1"), ("ko", "C3"), ("opening", "E5")]:
            with self.subTest(case=case), self.assertRaises(ValueError):
                check_final(case, *self.make(case, ["pass", illegal]))

    def test_pass_and_gtp_edges(self):
        self.assertEqual(check_final("empty", *self.make("empty", ["J9", "pass"])), ["J9", "pass"])

    def test_empty_duplicate_and_outside(self):
        for moves in [[], ["J9", "J9"], ["I5"], ["A0"], ["T19"]]:
            with self.subTest(moves=moves), self.assertRaises(ValueError):
                check_final("empty", *self.make("empty", moves))

    def test_response_identity(self):
        for update in [dict(id="old"), dict(isDuringSearch=True), dict(turnNumber=0),
                       dict(rootInfo={"visits": 32, "currentPlayer": "B"})]:
            req, reply = self.make("ko", ["pass"])
            with self.subTest(update=update), self.assertRaises(ValueError):
                check_final("ko", req, reply | update)
