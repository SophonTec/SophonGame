"""Bounded, legal opponent policies. Level names do not imply certified ranks."""
import hashlib
import math
import random

from .errors import GoError, unavailable
from .rules import Game, adjacency, coordinate, group


def options(game: Game):
    result = []
    color = game.current_player
    adjacent = adjacency(game.size)
    for point, stone in enumerate(game.position.board):
        if stone != ".":
            continue
        move = coordinate(point, game.size)
        try:
            after = game.position.play(color, move, game.seen)
        except GoError:
            continue
        # Avoid filling a surrounded own point during practice. Legality is checked independently above.
        own_eye = all(game.position.board[n] == color for n in adjacent[point])
        liberties = len(group(after.board, point)[1])
        captures = after.captures_black + after.captures_white - game.position.captures_black - game.position.captures_white
        result.append((point, move, liberties, captures, own_eye))
    return result


def pick_move(game: Game, seed: str, response: dict | None) -> str:
    rng = random.Random(int.from_bytes(hashlib.sha256(seed.encode()).digest(), "big"))
    if game.difficulty == "challenge":
        candidates = response.get("moveInfos", []) if response else []
        if not candidates:
            raise unavailable()
        return min(candidates, key=lambda item: item["order"])["move"]
    legal = options(game)
    useful = [item for item in legal if not item[4]]
    if not useful:
        return "pass"
    if game.difficulty == "beginner":
        # A simple local opponent can capture and preserve liberties, but does not search variations.
        if game.moves and game.moves[-1][1] == "pass":
            return "pass"
        weights = [1 + min(liberties, 4) + captures * 2 for _, _, liberties, captures, _ in useful]
    else:
        policy = response.get("humanPolicy", []) if response else []
        if len(policy) != game.size * game.size + 1:
            raise unavailable()
        # Sample the rank_4d human distribution without uniform random blunders.
        # The main search, rather than unreliable human pass priors, decides when to pass.
        if any(not isinstance(value, (int, float)) or not math.isfinite(value) for value in policy):
            raise unavailable()
        weights = [max(0, policy[point]) for point, *_ in useful]
        candidates = response.get("moveInfos", [])
        if candidates and min(candidates, key=lambda item: item["order"])["move"] == "pass":
            return "pass"
        if not any(weights):
            raise unavailable()
    return rng.choices([item[1] for item in useful], weights=weights, k=1)[0]
