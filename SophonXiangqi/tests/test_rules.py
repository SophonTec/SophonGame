import unittest

from app.errors import GameError
from app.rules import START, Game, Position, index


def position(pieces=None, turn='w', halfmove=0):
    cells=['.']*90
    setup={'d0':'K','f9':'k'} | (pieces or {})
    for square,piece in setup.items():
        cells[index(square)]=piece
    return Position(tuple(cells),turn,halfmove,1)


class XiangqiRulesTests(unittest.TestCase):
    def test_start_orientation_and_replay(self):
        game=Game()
        self.assertEqual(len(game.legal_moves()),44)
        self.assertEqual(game.view()['squares'][4],'k')
        self.assertEqual(game.view()['squares'][85],'K')
        for move in ['h2e2','h7e7','b0c2','b9c7']:
            game.play(move)
        self.assertEqual(Game.restore(game.serialize()).view(),game.view())
        self.assertIn('红炮 h2→e2',game.export())
        game.undo()
        self.assertEqual(game.moves,['h2e2','h7e7'])

    def test_horse_leg_and_elephant_eye_river(self):
        self.assertIn('b0c2',position({'b0':'N'}).legal_moves())
        blocked=position({'b0':'N','b1':'P'}).legal_moves()
        self.assertNotIn('b0c2',blocked)
        self.assertNotIn('b0a2',blocked)
        elephant=position({'c0':'B','d1':'P'}).legal_moves()
        self.assertIn('c0a2',elephant)
        self.assertNotIn('c0e2',elephant)
        elephant=position({'e4':'B'}).legal_moves()
        self.assertIn('e4g2',elephant)
        self.assertNotIn('e4g6',elephant)
        self.assertNotIn('e4c6',elephant)

    def test_cannon_screen_and_rook_block(self):
        self.assertNotIn('a0a5',position({'a0':'C','a5':'r'}).legal_moves())
        self.assertIn('a0a5',position({'a0':'C','a2':'P','a5':'r'}).legal_moves())
        self.assertNotIn('a0a5',position({'a0':'C','a2':'P','a3':'p','a5':'r'}).legal_moves())
        self.assertNotIn('a0a2',position({'a0':'C','a2':'r'}).legal_moves())
        self.assertNotIn('a0a5',position({'a0':'R','a3':'P','a5':'r'}).legal_moves())
        self.assertIn('a0a2',position({'a0':'R','a3':'P'}).legal_moves())

    def test_soldiers_both_sides(self):
        moves=position({'a3':'P'}).legal_moves()
        self.assertIn('a3a4',moves)
        self.assertNotIn('a3b3',moves)
        moves=position({'a5':'P'}).legal_moves()
        self.assertIn('a5b5',moves)
        self.assertNotIn('a5a4',moves)
        moves=position({'a4':'p'},turn='b').legal_moves()
        self.assertIn('a4a3',moves)
        self.assertIn('a4b4',moves)
        self.assertNotIn('a4a5',moves)

    def test_palace_and_flying_generals(self):
        moves=position({'e1':'A'}).legal_moves()
        self.assertIn('d0d1',moves)
        self.assertNotIn('d0c0',moves)
        self.assertIn('e1f2',moves)
        self.assertNotIn('e1f0',position({'e1':'A','f0':'P'}).legal_moves())
        pinned=position({'d0':'.','f9':'.','e0':'K','e9':'k','e1':'A'})
        self.assertFalse(pinned.in_check())
        self.assertNotIn('e1f2',pinned.legal_moves())
        open_file=position({'d0':'.','f9':'.','e0':'K','e9':'k'})
        self.assertTrue(open_file.in_check('w'))
        self.assertTrue(open_file.in_check('b'))
        with self.assertRaises(ValueError):
            Position.from_fen(open_file.fen())

    def test_check_response_and_no_general_capture(self):
        p=position({'d5':'r'})
        self.assertTrue(p.in_check())
        self.assertNotIn('d0d1',p.legal_moves())
        self.assertIn('d0e0',p.legal_moves())
        self.assertNotIn('d0d5',p.legal_moves())
        with self.assertRaises(GameError):
            Game().play('a0a9')
        with self.assertRaises(GameError):
            Game().play('a0a1\nquit')

    def test_stalemate_is_loss_and_checkmate(self):
        game=Game(initial_fen=position({'f9':'.','e9':'k','d8':'R','f8':'R'},'b').fen())
        self.assertEqual(game.outcome['reason'],'stalemate_loss')
        self.assertEqual(game.outcome['result'],'1-0')
        game=Game(initial_fen=position({'f9':'.','e9':'k','d8':'R','e8':'R','h8':'N'},'b').fen())
        self.assertEqual(game.outcome['reason'],'checkmate')

    def test_ordinary_threefold_draw_and_undo(self):
        game=Game()
        cycle=['b0c2','b9c7','c2b0','c7b9']
        for move in cycle:
            game.play(move)
        self.assertFalse(game.finished)
        for move in cycle:
            game.play(move)
        self.assertEqual(game.outcome['reason'],'repetition')
        self.assertEqual(game.outcome['result'],'1/2-1/2')
        game.undo()
        self.assertFalse(game.finished)

    def test_perpetual_check_loses(self):
        game=Game(initial_fen=position({'f9':'.','e9':'k','f8':'R'}).fen())
        for move in ['f8e8','e9f9','e8f8','f9e9']*2:
            game.play(move)
        self.assertEqual(game.outcome['reason'],'perpetual_check')
        self.assertEqual(game.outcome['result'],'0-1')
        self.assertEqual(Game.restore(game.serialize()).outcome,game.outcome)

    def test_perpetual_profitable_chase_tracks_same_piece(self):
        game=Game(initial_fen=position({'f9':'.','e9':'k','f1':'R','d4':'n'}).fen())
        for move in ['f1d1','d4f5','d1f1','f5d4']*2:
            game.play(move)
        self.assertEqual(game.outcome['reason'],'perpetual_chase')
        self.assertEqual(game.outcome['result'],'0-1')

    def test_quiet_draw_and_bad_fen(self):
        game=Game(initial_fen=START.replace('0 1','120 61'))
        self.assertEqual(game.outcome['reason'],'quiet_60')
        for fen in ('invalid','9/9/9/9/9/9/9/9/9/9 w - - 0 1',START.replace('rnbakabnr','rrrakabnr')):
            with self.assertRaises(ValueError):
                Position.from_fen(fen)

    def test_chase_excludes_defended_equal_exchange_and_soldiers(self):
        from app.rules import capture_threats
        ids=tuple(range(90))
        # An equal rook trade protected by the king is not a profitable chase.
        p=position({'f5':'R','f8':'r'})
        self.assertNotIn(index('f8'),capture_threats(p,'w',ids))
        # An unprotected horse is chased; soldier targets are excluded by policy.
        p=position({'f9':'.','e9':'k','f1':'R','f5':'n'})
        self.assertIn(index('f5'),capture_threats(p,'w',ids))
        p=position({'f9':'.','e9':'k','f1':'R','f5':'p'})
        self.assertNotIn(index('f5'),capture_threats(p,'w',ids))

    def test_soldier_move_resets_quiet_counter(self):
        game=Game(initial_fen=START.replace('0 1','119 60'))
        game.play('a3a4')
        self.assertFalse(game.finished)
        self.assertEqual(game.position.halfmove,0)
