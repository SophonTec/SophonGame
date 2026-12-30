"""Material odds use the ordinary movement and adjudication rules."""
from .errors import GameError
from .rules import Game, Position, index

PRESETS = {"none": (), "horse": ("b",), "two_horses": ("b", "h"), "rook": ("a",)}


def new_game(human_color, difficulty, handicap="none", metadata=None):
    if handicap not in PRESETS:
        raise GameError("invalid_handicap", "请选择有效的让子方式。", 422)
    board = list(Position.from_fen().board)
    for file in PRESETS[handicap]:
        board[index(file + ("9" if human_color == "w" else "0"))] = "."
    return Game(human_color, difficulty, Position(tuple(board)).fen(), metadata, handicap)
