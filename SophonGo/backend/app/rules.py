"""Deterministic area-scoring Go with positional superko and no suicide."""
from dataclasses import dataclass
from functools import lru_cache
from math import isqrt

from .errors import GoError

SIZE = 9
AXIS = "ABCDEFGHJKLMNOPQRST"
MAX_MOVES = 1024
RULES = {"ko": "POSITIONAL", "scoring": "AREA", "tax": "NONE", "suicide": False,
         "hasButton": False, "whiteHandicapBonus": "0", "friendlyPassOk": False}
RULE_LABEL = "中国数子法 · 禁全局同形 · 禁自杀 · 停手前提净死子"


def index(move: str, size: int = SIZE) -> int:
    if not isinstance(move, str) or len(move) not in (2, 3) or move[0] not in AXIS[:size] or move[1:] not in {str(n) for n in range(1, size + 1)}:
        raise GoError("invalid_move", "请选择棋盘上的交叉点。", 422)
    return (size - int(move[1:])) * size + AXIS.index(move[0])


def coordinate(point: int, size: int = SIZE) -> str:
    return f"{AXIS[point % size]}{size - point // size}"


def sgf_coordinate(move: str, size: int = SIZE) -> str:
    if move == "pass":
        return ""
    point = index(move, size)
    return chr(97 + point % size) + chr(97 + point // size)


def from_sgf(move: str, size: int = SIZE) -> str:
    if move == "":
        return "pass"
    if len(move) != 2 or any(not 0 <= ord(c) - 97 < size for c in move):
        raise GoError("invalid_move", "棋谱坐标超出棋盘范围。", 422)
    return coordinate((ord(move[1]) - 97) * size + ord(move[0]) - 97, size)


@lru_cache(maxsize=3)
def adjacency(size: int) -> tuple[tuple[int, ...], ...]:
    result = []
    for point in range(size * size):
        row, col = divmod(point, size)
        result.append(tuple(n for n, valid in ((point - size, row > 0), (point + size, row < size - 1),
                                               (point - 1, col > 0), (point + 1, col < size - 1)) if valid))
    return tuple(result)


def group(board: tuple[str, ...] | list[str], point: int) -> tuple[set[int], set[int]]:
    neighbors = adjacency(isqrt(len(board)))
    stones, liberties = {point}, set()
    todo = [point]
    while todo:
        for adjacent in neighbors[todo.pop()]:
            if board[adjacent] == ".":
                liberties.add(adjacent)
            elif board[adjacent] == board[point] and adjacent not in stones:
                stones.add(adjacent)
                todo.append(adjacent)
    return stones, liberties


@dataclass(frozen=True)
class Position:
    board: tuple[str, ...] = (".",) * (SIZE * SIZE)
    captures_black: int = 0
    captures_white: int = 0

    @property
    def size(self) -> int:
        return isqrt(len(self.board))

    def play(self, color: str, move: str, seen: set[tuple[str, ...]]) -> "Position":
        if move == "pass":
            return self
        point = index(move, self.size)
        if self.board[point] != ".":
            raise GoError("occupied", "这里已经有棋子了。")
        board = list(self.board)
        board[point] = color
        captured = set()
        opponent = "W" if color == "B" else "B"
        for adjacent in adjacency(self.size)[point]:
            if board[adjacent] == opponent and adjacent not in captured:
                stones, liberties = group(board, adjacent)
                if not liberties:
                    captured.update(stones)
        for stone in captured:
            board[stone] = "."
        if not group(board, point)[1]:
            raise GoError("suicide", "这步会让自己的棋子没有气，请换一个位置。")
        result = tuple(board)
        if result in seen:
            raise GoError("superko", "这步会重复之前的局面，请先在别处落子。")
        return Position(result, self.captures_black + (len(captured) if color == "B" else 0),
                        self.captures_white + (len(captured) if color == "W" else 0))

    def score(self, komi: float) -> dict:
        neighbors = adjacency(self.size)
        points = {"B": self.board.count("B"), "W": self.board.count("W")}
        unvisited = {p for p, stone in enumerate(self.board) if stone == "."}
        neutral = 0
        while unvisited:
            start = unvisited.pop()
            region, boundary, todo = {start}, set(), [start]
            while todo:
                for adjacent in neighbors[todo.pop()]:
                    if self.board[adjacent] != ".":
                        boundary.add(self.board[adjacent])
                    elif adjacent in unvisited:
                        unvisited.remove(adjacent)
                        region.add(adjacent)
                        todo.append(adjacent)
            if len(boundary) == 1:
                points[boundary.pop()] += len(region)
            else:
                neutral += len(region)
        difference = points["B"] - points["W"] - komi
        return {"black_area": points["B"], "white_area": points["W"], "neutral": neutral,
                "komi": komi, "winner": "B" if difference > 0 else "W" if difference < 0 else "draw",
                "margin": abs(difference), "method": "area_playout"}


class Game:
    def __init__(self, human_color: str = "B", komi: float = 7.5, board_size: int = 9, difficulty: str = "challenge", initial_stones: list | None = None, initial_player: str = "B", handicap: int = 0):
        self.initial_stones = initial_stones or []
        self.initial_player = initial_player
        self.handicap = handicap
        self.record_result = None
        self.size = board_size
        self.difficulty = difficulty
        self.human_color = human_color
        self.komi = komi
        self.moves: list[list[str]] = []
        board = ["."] * (self.size * self.size)
        for stone_color, move in self.initial_stones:
            point = index(move, self.size)
            if stone_color not in ("B", "W") or board[point] != ".":
                raise GoError("invalid_setup", "棋谱中的摆子位置重复或不正确。", 422)
            board[point] = stone_color
        self.positions = [Position(tuple(board))]
        self.seen = {self.position.board}
        self.resigned: str | None = None

    @property
    def position(self) -> Position:
        return self.positions[-1]

    @property
    def current_player(self) -> str:
        return "BW"[(len(self.moves) + (self.initial_player == "W")) % 2]

    @property
    def finished(self) -> bool:
        return self.record_result is not None or self.resigned is not None or (len(self.moves) >= 2 and
                                            self.moves[-1][1] == self.moves[-2][1] == "pass")

    def play(self, move: str) -> None:
        if self.finished:
            raise GoError("finished", "这盘棋已经结束，可以复盘或重新开局。")
        if len(self.moves) >= MAX_MOVES:
            raise GoError("move_limit", "这盘棋已到手数上限，请保存棋谱后重新开局。")
        position = self.position.play(self.current_player, move, self.seen)
        self.moves.append([self.current_player, move])
        self.positions.append(position)
        self.seen.add(position.board)

    def undo(self) -> None:
        if self.record_result:
            self.record_result = None
            return
        if self.resigned:
            self.resigned = None
            return
        if not self.moves:
            raise GoError("nothing_to_undo", "还没有可以撤回的落子。")
        self.moves.pop()
        self.positions.pop()
        self.seen = {p.board for p in self.positions}

    def resign(self) -> None:
        if self.finished:
            raise GoError("finished", "这盘棋已经结束。")
        self.resigned = self.human_color

    def serialize(self) -> dict:
        return {"version": 1, "human_color": self.human_color, "komi": self.komi,
                "moves": self.moves, "resigned": self.resigned, "board_size": self.size, "difficulty": self.difficulty, "initial_stones": self.initial_stones,
                "initial_player": self.initial_player, "handicap": self.handicap, "record_result": self.record_result}

    @classmethod
    def restore(cls, data: dict) -> "Game":
        if data["version"] != 1:
            raise ValueError("Unsupported stored game version")
        game = cls(data["human_color"], data["komi"], data.get("board_size", 9), data.get("difficulty", "challenge"), data.get("initial_stones"), data.get("initial_player", "B"), data.get("handicap", 0))
        for color, move in data["moves"]:
            if color != game.current_player:
                raise ValueError("Stored game has inconsistent turn order")
            game.play(move)
        game.resigned = data["resigned"]
        game.record_result = data.get("record_result")
        return game

    def view(self) -> dict:
        result = None
        if self.record_result:
            result = self.record_result
        elif self.resigned:
            result = {"winner": "W" if self.resigned == "B" else "B", "method": "resignation"}
        elif self.finished:
            result = self.position.score(self.komi)
        return {"board_size": self.size, "difficulty": self.difficulty, "board": ["".join(self.position.board[r:r + self.size])
                                               for r in range(0, self.size * self.size, self.size)],
                "human_color": self.human_color, "current_player": self.current_player,
                "status": "finished" if self.finished else "playing", "move_number": len(self.moves),
                "last_move": self.moves[-1] if self.moves else None, "komi": self.komi, "handicap": self.handicap,
                "rules": RULES, "rules_label": RULE_LABEL,
                "captures": {"B": self.position.captures_black, "W": self.position.captures_white},
                "result": result}

    def analysis(self) -> dict:
        return {"moves": self.moves, "initialStones": self.initial_stones, "initialPlayer": self.initial_player, "rules": RULES, "komi": self.komi,
                "boardXSize": self.size, "boardYSize": self.size, "maxVisits": 32}
