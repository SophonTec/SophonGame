"""Fixed star-point handicaps for new training games; no engine strength changes."""
from .errors import GoError
from .rules import Game, coordinate

COUNTS = (0, 2, 4, 6, 9)


def new_game(human_color, komi, size, difficulty, handicap=0):
    if type(handicap) is not int or handicap not in COUNTS or (handicap and human_color != "B"):
        raise GoError("invalid_handicap", "让子棋请执黑，并选择 2、4、6 或 9 子。", 422)
    low, high, mid = (2 if size == 9 else 3), size - (3 if size == 9 else 4), size // 2
    # Opposite corners, remaining corners, side middles, top/bottom middles, tengen.
    points = [(high, low), (low, high), (high, high), (low, low),
              (low, mid), (high, mid), (mid, low), (mid, high), (mid, mid)]
    stones = [["B", coordinate(y * size + x, size)] for x, y in points[:handicap]]
    if komi is None:
        komi = 0.5 if handicap else 7.5
    return Game(human_color, komi, size, difficulty, stones, "W" if handicap else "B", handicap)
