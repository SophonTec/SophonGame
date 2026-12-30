import unittest

from app import lessons
from app.errors import GoError
from app.rules import Game, coordinate, from_sgf, sgf_coordinate
from app.sgf import export, parse


class LearningTest(unittest.TestCase):
    def test_every_lesson_answers_and_wrong_points(self):
        for item in lessons.LESSONS:
            for answer in item["answers"]:
                with self.subTest(lesson=item["id"], answer=answer):
                    result = lessons.attempt(item["id"], answer)
                    self.assertTrue(result["correct"])
                    self.assertEqual(len(result["board"]), item["size"])
            wrong = next(coordinate(p, item["size"]) for p in range(item["size"] ** 2)
                         if coordinate(p, item["size"]) not in item["answers"])
            self.assertFalse(lessons.attempt(item["id"], wrong)["correct"])

    def test_coordinates_round_trip_all_sizes(self):
        for size in (9, 13, 19):
            for p in range(size * size):
                move = coordinate(p, size)
                self.assertEqual(from_sgf(sgf_coordinate(move, size), size), move)

    def test_sgf_roundtrip_setup_white_to_play_result_and_pass(self):
        for result in ("B+R", "W+2.5", "0"):
            game, _ = parse(f"(;SZ[19]RU[Chinese]KM[6.5]AB[dd][pp]PL[W]RE[{result}];W[dp];B[];W[])")
            restored, _ = parse(export(game))
            self.assertEqual(game.serialize(), restored.serialize())
            self.assertTrue(restored.finished)

    def test_sgf_variations_and_escaped_comments(self):
        game, branches = parse(r"(;SZ[9]C[escaped \] bracket];B[aa](;W[bb])(;W[cc]))")
        self.assertEqual(branches, 1)
        self.assertEqual(game.moves, [["B", "A9"], ["W", "B8"]])

    def test_sgf_rejects_invalid_and_resource_exhaustion(self):
        for source in ("(;SZ[8])", "(;SZ[19]KM[NaN])", "(;SZ[9];B[aa];W[aa])",
                       "(;SZ[9];W[aa])", "(;SZ[9]RU[Japanese])", "(;SZ[9]AE[aa])",
                       "(;SZ[9]AB[aa]AW[ab][ba])", "(;SZ[9]RE[B+999999999])",
                       "(;SZ[9]AB[aa][aa])", "(;SZ[9];B[aa];AE[aa])", "(;SZ[9])(;SZ[9])",
                       "(" * 40 + ";SZ[9]" + ")" * 40):
            with self.subTest(source=source):
                with self.assertRaises(GoError):
                    parse(source)
        with self.assertRaises(GoError):
            parse("(;SZ[9]C[" + "字" * 21000 + "])")

    def test_old_persisted_games_keep_compatibility(self):
        old = {"version": 1, "human_color": "B", "komi": 7.5, "moves": [["B", "E5"]], "resigned": None}
        restored = Game.restore(old)
        self.assertEqual(restored.size, 9)
        self.assertEqual(restored.difficulty, "challenge")
        self.assertEqual(restored.moves, old["moves"])
