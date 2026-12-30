import unittest

from app.errors import GameError
from app.rules import Game


class ChessRulesTests(unittest.TestCase):
    def play(self, moves, game=None):
        game = game or Game()
        for move in moves.split():
            game.play(move)
        return game

    def test_orientation_and_fools_mate(self):
        game = Game()
        view = game.view()
        self.assertEqual(view['squares'][3], 'q')
        self.assertEqual(view['squares'][59], 'Q')
        self.assertEqual(len(view['legal_moves']), 20)
        self.play('f2f3 e7e5 g2g4 d8h4', game)
        self.assertEqual(game.outcome['reason'], 'checkmate')
        self.assertEqual(game.outcome['result'], '0-1')
        self.assertEqual(game.san[-1], 'Qh4#')
        self.assertEqual(Game.restore(game.serialize()).view(), game.view())
        self.assertIn('0-1', game.export())
        with self.assertRaises(GameError):
            game.play('a2a3')
        game.undo()
        self.assertEqual(len(game.moves), 2)
        self.assertFalse(game.finished)

    def test_both_castles_and_en_passant(self):
        for move, king, rook in [('e1g1', 'g1', 'f1'), ('e1c1', 'c1', 'd1')]:
            game = Game(initial_fen='r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1')
            game.play(move)
            self.assertEqual(game.board.piece_at(__import__('chess').parse_square(king)).symbol(), 'K')
            self.assertEqual(game.board.piece_at(__import__('chess').parse_square(rook)).symbol(), 'R')
        game = self.play('e2e4 a7a6 e4e5 d7d5 e5d6')
        self.assertIsNone(game.board.piece_at(__import__('chess').D5))
        self.assertEqual(game.san[-1], 'exd6')

    def test_promotion_all_choices_and_illegal_moves(self):
        for choice in 'qrbn':
            game = Game(initial_fen='7k/P7/8/8/8/8/8/7K w - - 0 1')
            game.play('a7a8'+choice)
            self.assertEqual(game.view()['squares'][0], choice.upper())
        game = Game()
        for move in ('e2e5', 'e7e5', 'e1g1', 'e2e4\nquit', 'a1a1'):
            with self.assertRaises(GameError):
                game.play(move)
        self.assertEqual(game.moves, [])

    def test_stalemate_and_material(self):
        self.assertEqual(Game(initial_fen='7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').outcome['reason'], 'stalemate')
        self.assertEqual(Game(initial_fen='7k/8/6K1/8/8/8/8/8 w - - 0 1').outcome['reason'], 'insufficient_material')

    def test_repetition_claim_and_automatic(self):
        cycle = 'g1f3 g8f6 f3g1 f6g8 '
        game = self.play(cycle*2)
        self.assertFalse(game.finished)
        self.assertTrue(game.view()['claim_draw'])
        game.claim_draw()
        self.assertEqual(game.outcome['reason'], 'threefold_repetition')
        game = self.play(cycle*4)
        self.assertEqual(game.outcome['reason'], 'fivefold_repetition')

    def test_announced_move_claim_not_implicit(self):
        game = self.play('g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1', Game(human_color='b'))
        self.assertFalse(game.view()['claim_draw'])
        self.assertIn('f6g8', game.view()['claim_moves'])
        with self.assertRaises(GameError):
            game.claim_draw()
        game.claim_draw('f6g8')
        self.assertEqual(len(game.moves), 7)
        self.assertEqual(game.outcome['announced_move'], 'f6g8')

    def test_fifty_seventyfive_and_claim_move(self):
        game = Game(initial_fen='7k/8/8/8/8/8/8/R5K1 w - - 100 51')
        self.assertFalse(game.finished)
        game.claim_draw()
        self.assertEqual(game.outcome['reason'], 'fifty_moves')
        game = Game(initial_fen='7k/8/8/8/8/8/8/R5K1 w - - 99 51')
        self.assertFalse(game.view()['claim_draw'])
        game.claim_draw('a1a2')
        self.assertTrue(game.finished)
        game = Game(initial_fen='7k/8/8/8/8/8/8/R5K1 w - - 150 76')
        self.assertEqual(game.outcome['reason'], 'seventyfive_moves')
