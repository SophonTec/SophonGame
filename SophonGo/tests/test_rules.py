import unittest

from app.errors import GoError
from app.rules import Game, Position, coordinate, from_sgf, index, sgf_coordinate

from scripts.fixtures import CASES, POINTS


class RulesTest(unittest.TestCase):
    def test_all_m1_legal_sets(self):
        for name, (moves, forbidden) in CASES.items():
            game = Game()
            for move in moves:
                game.play(move)
            for point in POINTS:
                with self.subTest(case=name, point=point):
                    if point in forbidden.split():
                        with self.assertRaises(GoError):
                            game.position.play(game.current_player, point, game.seen)
                    else:
                        game.position.play(game.current_player, point, game.seen)

    def test_corner_capture_and_undo_restores_prisoner(self):
        game = Game()
        for move in ("B1", "A1", "A2"):
            game.play(move)
        self.assertEqual(game.position.captures_black, 1)
        self.assertEqual(game.position.board[index("A1")], ".")
        game.undo()
        self.assertEqual(game.position.board[index("A1")], "W")
        self.assertEqual(game.position.captures_black, 0)
        game.play("A2")
        self.assertEqual(game.position.captures_black, 1)

    def test_multiple_groups_capture(self):
        board = ["."] * 81
        for point in ("A2", "C2", "B1", "E2", "D1"):
            board[index(point)] = "B"
        for point in ("B2", "D2"):
            board[index(point)] = "W"
        # Two separate groups each have the shared final liberty C2 in this fixture.
        board[index("C2")] = "."
        for point in ("B3", "D3"):
            board[index(point)] = "B"
        position = Position(tuple(board)).play("B", "C2", set())
        self.assertEqual(position.captures_black, 2)
        self.assertEqual(position.board[index("B2")], ".")
        self.assertEqual(position.board[index("D2")], ".")

    def test_capture_is_legal_when_played_point_initially_has_no_liberties(self):
        board = ["."] * 81
        for point in ("A2", "B1"):
            board[index(point)] = "W"
        for point in ("A3", "B2", "C1"):
            board[index(point)] = "B"
        position = Position(tuple(board)).play("B", "A1", set())
        self.assertEqual(position.captures_black, 2)

    def test_positional_superko_checks_every_prior_board(self):
        first = Position()
        future = first.play("B", "E5", set())
        with self.assertRaises(GoError) as ctx:
            first.play("B", "E5", {future.board})
        self.assertEqual(ctx.exception.code, "superko")

    def test_failed_play_keeps_state(self):
        game = Game()
        game.play("E5")
        before = game.serialize().copy()
        with self.assertRaises(GoError):
            game.play("E5")
        self.assertEqual(game.serialize(), before)

    def test_double_pass_scoring_and_undo(self):
        game = Game()
        game.play("pass")
        game.play("pass")
        self.assertTrue(game.finished)
        self.assertEqual(game.view()["result"]["winner"], "W")
        self.assertEqual(game.view()["result"]["margin"], 7.5)
        self.assertEqual(game.view()["result"]["neutral"], 81)
        with self.assertRaises(GoError):
            game.play("E5")
        game.undo()
        self.assertFalse(game.finished)
        game.play("E5")
        self.assertFalse(game.finished)

    def test_area_region_neutral_and_komi(self):
        board = ["."] * 81
        for p in ("A2", "B1"):
            board[index(p)] = "B"
        board[index("J9")] = "W"
        score = Position(tuple(board)).score(7.5)
        self.assertEqual((score["black_area"], score["white_area"], score["neutral"]), (3, 1, 77))
        self.assertEqual(score["margin"], 5.5)

    def test_resign_undo_and_restore(self):
        game = Game("W")
        game.play("E5")
        game.resign()
        restored = Game.restore(game.serialize())
        self.assertEqual(restored.view(), game.view())
        self.assertEqual(game.view()["result"]["winner"], "B")
        restored.undo()
        self.assertFalse(restored.finished)
        self.assertEqual(restored.moves, [["B", "E5"]])

    def test_coordinate_roundtrip(self):
        for p in range(81):
            move = coordinate(p)
            self.assertEqual(index(move), p)
            self.assertEqual(from_sgf(sgf_coordinate(move)), move)
        self.assertEqual(from_sgf(sgf_coordinate("pass")), "pass")
        self.assertEqual(sgf_coordinate("A9"), "aa")
        self.assertEqual(sgf_coordinate("J1"), "ii")
        for move in ("I5", "A0", "J10", "a2", "pass "):
            with self.assertRaises(GoError):
                index(move)
