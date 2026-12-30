"""Original curated lessons; every accepted line is independently rules-validated."""

import json
from pathlib import Path

from .errors import GameError
from .rules import Game

LESSONS = json.loads(Path(__file__).with_name("lessons.json").read_text())
BY_ID = {item["id"]: item for item in LESSONS}


def validate():
    assert len(BY_ID) == len(LESSONS)
    for item in LESSONS:
        assert item["source_license"] and item["accepted_lines"]
        for line in item["accepted_lines"]:
            game = Game(human_color=item["side_to_move"], initial_fen=item["initial_fen"])
            assert not game.finished, item["id"]
            assert game.current_player == item["side_to_move"], item["id"]
            for move in line:
                game.play(move)


def public(item):
    game = Game(human_color=item["side_to_move"], initial_fen=item["initial_fen"])
    return {k: v for k, v in item.items() if k not in ("accepted_lines", "feedback")} | {
        "position": game.view() | {"id": item["id"], "revision": 0}
    }


def attempt(lesson_id, move):
    item = BY_ID.get(lesson_id)
    if not item:
        raise GameError("not_found", "没有找到这节课。", 404)
    game = Game(human_color=item["side_to_move"], initial_fen=item["initial_fen"])
    game.play(move)
    correct = any(line == [move] for line in item["accepted_lines"])
    return {
        "correct": correct,
        "feedback": item["feedback"] if correct else "这一步合法。再读一遍题目，找到满足这次练习目标的走法。",
        "position": (game.view() if correct else public(item)["position"])
        | {"id": item["id"], "revision": 1 if correct else 0},
    }
