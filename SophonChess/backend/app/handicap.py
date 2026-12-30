"""Server-owned material-odds presets. The opponent always gives the pieces."""
import chess

from .errors import GameError
from .rules import Game

PRESETS = {"none": (), "pawn": ("f",), "knight": ("b",), "rook": ("a",), "queen": ("d",)}


def new_game(human_color, difficulty, handicap="none", metadata=None):
    if handicap not in PRESETS:
        raise GameError("invalid_handicap", "请选择有效的让子方式。", 422)
    board = chess.Board()
    for file in PRESETS[handicap]:
        rank = ("7" if human_color == "w" else "2") if handicap == "pawn" else ("8" if human_color == "w" else "1")
        board.remove_piece_at(chess.parse_square(file + rank))
    board.castling_rights = board.clean_castling_rights()
    return Game(human_color, difficulty, board.fen(), metadata, handicap)
