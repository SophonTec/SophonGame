import unittest

from app.protocol import command_to_fairy, from_fairy, to_fairy
from app.rules import Position, square


class ProtocolTest(unittest.TestCase):
    def test_all_intersections_roundtrip_including_rank_ten(self):
        for a in range(90):
            for b in range(90):
                move = square(a)+square(b)
                self.assertEqual(from_fairy(to_fairy(move)), move)
        self.assertEqual(from_fairy('b10c8'), 'b9c7')
        self.assertEqual(to_fairy('h2e2'), 'h3e3')

    def test_moves_only_not_fen_is_translated(self):
        self.assertEqual(command_to_fairy('position startpos moves h2e2 b9c7'), 'position startpos moves h3e3 b10c8')
        fen = 'position fen ' + Position.from_fen().fen()
        self.assertEqual(command_to_fairy(fen), fen)
        for move in ('a0a1', 'j1a2', 'a11b1', 'a1a2\nquit', '0000'):
            with self.assertRaises(ValueError):
                from_fairy(move)
