import json
import unittest

from app.handicap import PRESETS, new_game
from app.rules import DIFFICULTIES, Game, Position


class HandicapTests(unittest.TestCase):
    def test_all_material_odds_both_colors_and_export_roundtrip(self):
        for human in ("w", "b"):
            for preset in PRESETS:
                with self.subTest(human=human, preset=preset):
                    game = new_game(human, "practice", preset)
                    board = game.position.board
                    self.assertEqual(sum(p != "." for p in board), 32 - len(PRESETS[preset]))
                    self.assertEqual(board.count("K"), 1)
                    self.assertEqual(board.count("k"), 1)
                    self.assertEqual(sum(p != "." and (p.isupper() if human == "w" else p.islower()) for p in board), 16)
                    horse, rook = ("n", "r") if human == "w" else ("N", "R")
                    self.assertEqual(board.count(horse), 2 - (2 if preset == "two_horses" else 1 if preset == "horse" else 0))
                    self.assertEqual(board.count(rook), 1 if preset == "rook" else 2)
                    self.assertEqual(game.current_player, "w")
                    self.assertEqual(Position.from_fen(game.initial_fen), game.position)
                    game.play(game.legal_moves()[0])
                    self.assertEqual(Game.restore(game.serialize()).serialize(), game.serialize())
                    exported = json.loads(game.export())
                    self.assertEqual(exported["handicap"], preset)
                    self.assertEqual(Game.restore(exported).position.fen(), game.position.fen())
                    self.assertEqual(DIFFICULTIES[game.difficulty]["skill"], 10)
                    self.assertEqual(DIFFICULTIES[game.difficulty]["movetime"], 600)

    def test_old_games_without_handicap_still_restore(self):
        old = Game().serialize()
        del old["handicap"]
        self.assertEqual(Game.restore(old).handicap, "none")
