import unittest

from app.errors import GoError
from app.opponents import pick_move
from app.rules import Game, index


class HumanPracticeTests(unittest.TestCase):
    def setUp(self):
        self.game = Game(board_size=19, difficulty="practice")
        self.policy = [0.0] * 362
        self.policy[index("D4", 19)] = 0.7
        self.policy[index("Q16", 19)] = 0.3
        self.reply = {"humanPolicy": self.policy, "moveInfos": [{"move": "D4", "order": 0}]}

    def test_only_human_policy_moves_are_sampled_without_uniform_blunders(self):
        moves = [pick_move(self.game, str(seed), self.reply) for seed in range(60)]
        self.assertEqual(set(moves), {"D4", "Q16"})
        self.assertGreater(moves.count("D4"), moves.count("Q16"))
        self.assertEqual(pick_move(self.game, "repeat", self.reply), pick_move(self.game, "repeat", self.reply))

    def test_missing_or_malformed_human_network_fails_instead_of_silent_weak_fallback(self):
        for policy in [None, [], [0.0] * 362, [float("nan")] * 362]:
            with self.assertRaises(GoError):
                pick_move(self.game, "test", {"humanPolicy": policy or [], "moveInfos": []})

    def test_human_pass_prior_is_ignored_but_main_search_can_finish(self):
        self.policy[-1] = 1.0
        self.assertNotEqual(pick_move(self.game, "test", self.reply), "pass")
        self.reply["moveInfos"] = [{"move": "pass", "order": 0}]
        self.assertEqual(pick_move(self.game, "test", self.reply), "pass")
