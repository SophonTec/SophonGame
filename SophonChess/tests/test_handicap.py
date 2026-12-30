import io
import unittest

import chess
import chess.pgn
from app.handicap import PRESETS, new_game
from app.rules import DIFFICULTIES, Game


class HandicapTests(unittest.TestCase):
    def test_all_material_odds_both_colors_and_pgn_roundtrip(self):
        for human in ("w", "b"):
            for preset in PRESETS:
                with self.subTest(human=human, preset=preset):
                    game = new_game(human, "practice", preset)
                    ai = chess.BLACK if human == "w" else chess.WHITE
                    self.assertEqual(len(game.board.piece_map()), 32 - bool(PRESETS[preset]))
                    self.assertEqual(len(game.board.pieces(chess.KING, ai)), 1)
                    learner = chess.WHITE if human == "w" else chess.BLACK
                    self.assertEqual(game.board.occupied_co[learner].bit_count(), 16)
                    removed = {"pawn": "f7" if human == "w" else "f2", "knight": "b8" if human == "w" else "b1",
                               "rook": "a8" if human == "w" else "a1", "queen": "d8" if human == "w" else "d1"}
                    if preset != "none":
                        self.assertIsNone(game.board.piece_at(chess.parse_square(removed[preset])))
                    self.assertTrue(game.board.is_valid())
                    self.assertEqual(game.board.turn, chess.WHITE)
                    if preset == "rook":
                        self.assertFalse(game.board.has_queenside_castling_rights(ai))
                        self.assertTrue(game.board.has_kingside_castling_rights(ai))
                    game.play(game.legal_moves()[0])
                    self.assertEqual(Game.restore(game.serialize()).serialize(), game.serialize())
                    parsed = chess.pgn.read_game(io.StringIO(game.export()))
                    self.assertEqual(parsed.headers["Handicap"], preset)
                    self.assertEqual(parsed.board().fen(), game.initial_fen)
                    self.assertEqual(parsed.end().board().fen(), game.board.fen())
                    if preset != "none":
                        self.assertEqual(parsed.headers["SetUp"], "1")
                    self.assertEqual(DIFFICULTIES[game.difficulty]["elo"], 2500)
                    self.assertEqual(DIFFICULTIES[game.difficulty]["movetime"], 600)

    def test_old_games_without_handicap_still_restore(self):
        old = Game().serialize()
        del old["handicap"]
        self.assertEqual(Game.restore(old).handicap, "none")
