import unittest

from app.errors import GoError
from app.handicap import COUNTS, new_game
from app.rules import RULES, Game
from app.sgf import export, parse


class HandicapTests(unittest.TestCase):
    def test_every_preset_size_initial_turn_and_analysis_position(self):
        for size in (9, 13, 19):
            for count in COUNTS:
                with self.subTest(size=size, count=count):
                    game = new_game("B", None, size, "practice", count)
                    self.assertEqual(game.position.board.count("B"), count)
                    self.assertEqual(game.current_player, "W" if count else "B")
                    self.assertEqual(game.moves, [])
                    self.assertEqual(game.komi, 0.5 if count else 7.5)
                    payload = game.analysis()
                    self.assertEqual(payload["initialStones"], game.initial_stones)
                    self.assertEqual(payload["initialPlayer"], game.current_player)
                    self.assertEqual(payload["rules"], RULES)
                    self.assertEqual(payload["maxVisits"], 32)
                    self.assertEqual(Game.restore(game.serialize()).serialize(), game.serialize())
        game = new_game("B", None, 19, "challenge", 9)
        self.assertEqual({p for _, p in game.initial_stones},
                         {"D4", "D10", "D16", "K4", "K10", "K16", "Q4", "Q10", "Q16"})

    def test_reverse_komi_scoring_export_import_and_handicap_tags(self):
        for komi in (-50, -10.5, 0, 0.5, 7.5, 50):
            for count in COUNTS:
                game = new_game("B", komi, 19, "challenge", count)
                restored, _ = parse(export(game))
                self.assertEqual(restored.serialize(), game.serialize())
                self.assertEqual(restored.analysis()["komi"], komi)
                if count:
                    self.assertIn(f"HA[{count}]", export(game))
        for komi, winner in ((-10.5, "B"), (10.5, "W"), (0, "draw")):
            game = new_game("B", komi, 19, "practice")
            game.play("pass")
            game.play("pass")
            self.assertEqual(game.view()["result"]["winner"], winner)
            self.assertEqual(game.view()["result"]["margin"], abs(komi))

    def test_invalid_handicap_and_mismatched_sgf_rejected(self):
        for count in (True, -2, 1, 3, 10, 4.0):
            with self.assertRaises(GoError):
                new_game("B", None, 19, "practice", count)
        with self.assertRaises(GoError):
            new_game("W", None, 19, "practice", 4)
        for sgf in ("(;SZ[19]HA[4]AB[dd][pp])", "(;SZ[19]HA[2]AB[dd][pp]PL[B])",
                    "(;SZ[19]HA[-2])", "(;SZ[19]HA[2]AB[dd][pp]AW[dp])", "(;SZ[19]KM[-50.5])"):
            with self.assertRaises(GoError):
                parse(sgf)
