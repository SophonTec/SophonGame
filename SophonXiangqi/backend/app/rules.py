"""Independent Xiangqi movement and king-safety rules; no engine/library legality oracle.

Internal board rows run a9..i9 down to a0..i0. UCI uses a0..i9, red = w.
Only standard Xiangqi piece symbols are emitted; h/e aliases are accepted as n/b.
"""

from dataclasses import dataclass
from functools import lru_cache

START = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1"


def square(index):
    return "abcdefghi"[index % 9] + str(9 - index // 9)


def index(value):
    if len(value) != 2 or value[0] not in "abcdefghi" or value[1] not in "0123456789":
        raise ValueError("坐标不正确。")
    return (9 - int(value[1])) * 9 + ord(value[0]) - ord("a")


def color(piece):
    return "w" if piece.isupper() else "b"


def palace(x, y, side):
    return 3 <= x <= 5 and (7 <= y <= 9 if side == "w" else 0 <= y <= 2)


@dataclass(frozen=True)
class Position:
    board: tuple
    turn: str = "w"
    halfmove: int = 0
    fullmove: int = 1

    @classmethod
    def from_fen(cls, fen=START):
        if not isinstance(fen, str) or len(fen) > 200:
            raise ValueError("局面格式不正确。")
        parts = fen.split()
        if len(parts) != 6 or parts[1] not in ("w", "b") or parts[2:4] != ["-", "-"]:
            raise ValueError("请使用标准中国象棋局面。")
        rows = parts[0].split("/")
        if len(rows) != 10:
            raise ValueError("棋盘需要十行。")
        board = []
        for row in rows:
            cells = []
            for piece in row:
                if piece in "123456789":
                    cells.extend("." * int(piece))
                elif piece in "rnbakcpRNBAKCPhHeE":
                    cells.append(piece.translate(str.maketrans("hHeE", "nNbB")))
                else:
                    raise ValueError("棋子符号不正确。")
            if len(cells) != 9:
                raise ValueError("每行需要九路。")
            board.extend(cells)
        if board.count("K") != 1 or board.count("k") != 1:
            raise ValueError("双方都需要一位将帅。")
        for side, king in (("w", "K"), ("b", "k")):
            at = board.index(king)
            if not palace(at % 9, at // 9, side):
                raise ValueError("将帅必须在九宫内。")
        try:
            half, full = int(parts[4]), int(parts[5])
            if not 0 <= half <= 20000 or not 1 <= full <= 10000:
                raise ValueError()
        except ValueError:
            raise ValueError("局面回合数不正确。") from None
        for side in ("w", "b"):
            for piece, maximum in {"r": 2, "n": 2, "b": 2, "a": 2, "c": 2, "p": 5}.items():
                if board.count(piece.upper() if side == "w" else piece) > maximum:
                    raise ValueError("棋子数量超过标准开局。")
        advisors = {"w": {"d0", "f0", "e1", "d2", "f2"}, "b": {"d9", "f9", "e8", "d7", "f7"}}
        elephants = {
            "w": {"c0", "g0", "a2", "e2", "i2", "c4", "g4"},
            "b": {"c9", "g9", "a7", "e7", "i7", "c5", "g5"},
        }
        for at, piece in enumerate(board):
            if piece == ".":
                continue
            side, kind, coord = color(piece), piece.lower(), square(at)
            if kind == "a" and coord not in advisors[side]:
                raise ValueError("士仕必须在可到达的九宫交点。")
            if kind == "b" and coord not in elephants[side]:
                raise ValueError("相象必须在己方可到达的交点。")
            if kind == "p":
                rank = int(coord[1])
                if (side == "w" and (rank < 3 or (rank < 5 and at % 9 % 2))) or (
                    side == "b" and (rank > 6 or (rank > 4 and at % 9 % 2))
                ):
                    raise ValueError("兵卒不能到达这个交点。")
        position = cls(tuple(board), parts[1], half, full)
        if position.in_check("b" if position.turn == "w" else "w"):
            raise ValueError("上一手不能留下被将军的将帅。")
        return position

    def fen(self):
        rows = []
        for y in range(10):
            row, empty = "", 0
            for piece in self.board[y * 9 : y * 9 + 9]:
                if piece == ".":
                    empty += 1
                else:
                    row += (str(empty) if empty else "") + piece
                    empty = 0
            rows.append(row + (str(empty) if empty else ""))
        return "/".join(rows) + f" {self.turn} - - {self.halfmove} {self.fullmove}"

    def pseudo(self, origin):
        piece = self.board[origin]
        if piece == ".":
            return
        side, kind = color(piece), piece.lower()
        x, y = origin % 9, origin // 9

        def allowed(nx, ny):
            return (
                0 <= nx < 9
                and 0 <= ny < 10
                and (self.board[ny * 9 + nx] == "." or color(self.board[ny * 9 + nx]) != side)
            )

        if kind in ("r", "c"):
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny, screen = x + dx, y + dy, False
                while 0 <= nx < 9 and 0 <= ny < 10:
                    target = self.board[ny * 9 + nx]
                    if not screen:
                        if target == ".":
                            yield ny * 9 + nx
                        elif kind == "r":
                            if color(target) != side:
                                yield ny * 9 + nx
                            break
                        else:
                            screen = True
                    elif target != ".":
                        if color(target) != side:
                            yield ny * 9 + nx
                        break
                    nx, ny = nx + dx, ny + dy
        elif kind == "n":
            for dx, dy in ((2, 1), (2, -1), (-2, 1), (-2, -1), (1, 2), (-1, 2), (1, -2), (-1, -2)):
                lx, ly = (x + dx // 2, y) if abs(dx) == 2 else (x, y + dy // 2)
                nx, ny = x + dx, y + dy
                if allowed(nx, ny) and self.board[ly * 9 + lx] == ".":
                    yield ny * 9 + nx
        elif kind == "b":
            for dx, dy in ((2, 2), (-2, 2), (2, -2), (-2, -2)):
                nx, ny = x + dx, y + dy
                if (
                    allowed(nx, ny)
                    and (ny >= 5 if side == "w" else ny <= 4)
                    and self.board[(y + dy // 2) * 9 + x + dx // 2] == "."
                ):
                    yield ny * 9 + nx
        elif kind == "a":
            for dx, dy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
                nx, ny = x + dx, y + dy
                if palace(nx, ny, side) and allowed(nx, ny):
                    yield ny * 9 + nx
        elif kind == "k":
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if palace(nx, ny, side) and allowed(nx, ny):
                    yield ny * 9 + nx
            ny, dy = y + (-1 if side == "w" else 1), -1 if side == "w" else 1
            while 0 <= ny < 10:
                target = self.board[ny * 9 + x]
                if target != ".":
                    if target.lower() == "k" and color(target) != side:
                        yield ny * 9 + x
                    break
                ny += dy
        elif kind == "p":
            steps = [(0, -1 if side == "w" else 1)]
            if y <= 4 if side == "w" else y >= 5:
                steps += [(1, 0), (-1, 0)]
            for dx, dy in steps:
                nx, ny = x + dx, y + dy
                if allowed(nx, ny):
                    yield ny * 9 + nx

    @lru_cache(maxsize=8192)
    def in_check(self, side=None):
        side = side or self.turn
        king = self.board.index("K" if side == "w" else "k")
        return any(king in self.pseudo(i) for i, p in enumerate(self.board) if p != "." and color(p) != side)

    def _apply(self, origin, target):
        board = list(self.board)
        piece, captured = board[origin], board[target]
        board[target], board[origin] = piece, "."
        return Position(
            tuple(board),
            "b" if self.turn == "w" else "w",
            0 if captured != "." or piece.lower() == "p" else self.halfmove + 1,
            self.fullmove + (self.turn == "b"),
        )

    @lru_cache(maxsize=4096)
    def legal_moves(self):
        result = []
        for origin, piece in enumerate(self.board):
            if piece == "." or color(piece) != self.turn:
                continue
            for target in self.pseudo(origin):
                if self.board[target].lower() == "k":
                    continue
                if not self._apply(origin, target).in_check(self.turn):
                    result.append(square(origin) + square(target))
        return tuple(result)

    def play(self, move):
        if not isinstance(move, str) or len(move) != 4 or move not in self.legal_moves():
            raise ValueError("这一步不符合走棋规则，或会让将帅受到攻击。")
        return self._apply(index(move[:2]), index(move[2:]))


# This explicit training-platform policy is not a claim of tournament-rule parity.
RULESET = "sophon-xiangqi-v1"
DIFFICULTIES = {
    "beginner": {"label": "入门", "skill": -15, "movetime": 120},
    "practice": {"label": "练习", "skill": 10, "movetime": 600},
    "challenge": {"label": "挑战", "skill": 20, "movetime": 800},
}
NAMES = dict(zip("RNBAKCP", "车马相仕帅炮兵")) | dict(zip("rnbakcp", "车马象士将炮卒"))
VALUES = {"r": 9, "n": 4, "c": 4, "a": 2, "b": 2, "p": 1, "k": 100}


def key(position):
    return position.board, position.turn


def capture_threats(position, side, identities):
    """Legal, profitable attacks by non-king/non-soldier pieces, identified by target.

    An undefended target is profitable; a defended target must have strictly
    greater material value than its attacker. Equal exchanges are not chases.
    This is a bounded, explicitly defined platform rule, not full SEE/WXF rules.
    """
    board = Position(position.board, side, position.halfmove, position.fullmove)
    result = set()
    for move in board.legal_moves():
        origin, target = index(move[:2]), index(move[2:])
        attacker, victim = board.board[origin], board.board[target]
        if attacker.lower() in ("k", "p") or victim == "." or victim.lower() in ("k", "p"):
            continue
        if VALUES[victim.lower()] > VALUES[attacker.lower()]:
            result.add(identities[target])
            continue
        captured = board._apply(origin, target)
        defended = any(index(reply[2:]) == target for reply in captured.legal_moves())
        if not defended:
            result.add(identities[target])
    return result


def repetition_outcome(positions, identities):
    hits = [i for i, p in enumerate(positions) if key(p) == key(positions[-1])]
    if len(hits) < 3:
        return None
    start = hits[-3]
    events = {"w": [], "b": []}
    for i in range(start, len(positions) - 1):
        before, after = positions[i], positions[i + 1]
        side = before.turn
        check = after.in_check()
        # Only newly created capture threats count; pre-existing attacks do not.
        threats = (
            set()
            if check
            else capture_threats(after, side, identities[i + 1])
            - capture_threats(before, side, identities[i])
        )
        events[side].append((check, threats))
    checking = {side for side, items in events.items() if items and all(item[0] for item in items)}
    if len(checking) == 1:
        return ending(next(iter(checking)), "perpetual_check", "连续长将判负")
    if not checking:
        chasing = set()
        for side, items in events.items():
            if (
                items
                and not any(item[0] for item in items)
                and set.intersection(*(item[1] for item in items))
            ):
                chasing.add(side)
        if len(chasing) == 1:
            return ending(next(iter(chasing)), "perpetual_chase", "连续长捉判负")
    return {"result": "1/2-1/2", "reason": "repetition", "label": "重复局面和棋"}


def ending(loser, reason, label):
    return {"result": "0-1" if loser == "w" else "1-0", "reason": reason, "label": label}


class Game:
    variant = "xiangqi"

    def __init__(self, human_color="w", difficulty="beginner", initial_fen=START, metadata=None, handicap="none"):
        from .errors import GameError

        if human_color not in ("w", "b") or difficulty not in DIFFICULTIES:
            raise GameError("invalid_input", "请选择红黑方和练习难度。", 422)
        self.human_color, self.difficulty = human_color, difficulty
        self.handicap = handicap
        self.initial_fen, self.metadata = initial_fen, metadata or {}
        self.position = Position.from_fen(initial_fen)
        self.moves, self.notation = [], []
        self.positions = [self.position]
        self.identities = [tuple(i if p != "." else None for i, p in enumerate(self.position.board))]
        self.ending = None
        self._adjudicate()

    @property
    def current_player(self):
        return self.position.turn

    @property
    def finished(self):
        return self.ending is not None

    @property
    def outcome(self):
        return self.ending

    def legal_moves(self):
        return () if self.finished else self.position.legal_moves()

    def _adjudicate(self):
        if not self.position.legal_moves():
            check = self.position.in_check()
            self.ending = ending(
                self.current_player,
                "checkmate" if check else "stalemate_loss",
                "将死" if check else "困毙判负",
            )
            return
        repeated = repetition_outcome(self.positions, self.identities)
        if repeated:
            self.ending = repeated
        elif self.position.halfmove >= 120:
            self.ending = {
                "result": "1/2-1/2",
                "reason": "quiet_60",
                "label": "六十回合无吃子、无兵卒移动，和棋",
            }

    def play(self, move):
        from .errors import GameError

        if self.finished:
            raise GameError("finished", "这盘棋已经结束，请开始新对局。")
        before = self.position
        try:
            after = before.play(move)
        except ValueError:
            raise GameError("illegal_move", "这一步不符合走棋规则，或会让将帅受到攻击。", 422) from None
        origin, target = index(move[:2]), index(move[2:])
        piece = before.board[origin]
        ids = list(self.identities[-1])
        ids[target], ids[origin] = ids[origin], None
        self.identities.append(tuple(ids))
        self.notation.append(
            ("红" if before.turn == "w" else "黑") + NAMES[piece] + " " + move[:2] + "→" + move[2:]
        )
        self.moves.append(move)
        self.positions.append(after)
        self.position = after
        self._adjudicate()

    def undo(self):
        from .errors import GameError

        if not self.moves:
            raise GameError("nothing_to_undo", "还没有可以撤回的着法。")
        self.ending = None
        for _ in range(2):
            self.moves.pop()
            self.notation.pop()
            self.positions.pop()
            self.identities.pop()
            self.position = self.positions[-1]
            if not self.moves or self.current_player == self.human_color:
                break
        self._adjudicate()

    def resign(self):
        from .errors import GameError

        if self.finished:
            raise GameError("finished", "这盘棋已经结束。")
        self.ending = ending(self.human_color, "resignation", "认输")

    def claim_draw(self, move=None):
        from .errors import GameError

        raise GameError("draw_unavailable", "本平台会自动判定重复局面与六十回合和棋。")

    def command(self):
        return "position fen " + self.initial_fen + (" moves " + " ".join(self.moves) if self.moves else "")

    def serialize(self):
        return {
            "human_color": self.human_color,
            "difficulty": self.difficulty,
            "handicap": self.handicap,
            "initial_fen": self.initial_fen,
            "moves": self.moves,
            "ending": self.ending,
            "metadata": self.metadata,
            "ruleset": RULESET,
        }

    @classmethod
    def restore(cls, data):
        game = cls(data["human_color"], data["difficulty"], data["initial_fen"], data.get("metadata"), data.get("handicap", "none"))
        for move in data["moves"]:
            game.play(move)
        game.ending = data.get("ending")
        return game

    def view(self):
        checked = self.position.in_check()
        return {
            "variant": self.variant,
            "position_format": "xiangqi-FEN",
            "ruleset": RULESET,
            "time_control": "untimed",
            "fen": self.position.fen(),
            "turn": self.current_player,
            "human_color": self.human_color,
            "difficulty": self.difficulty,
            "handicap": self.handicap,
            "metadata": self.metadata,
            "squares": [None if p == "." else p for p in self.position.board],
            "legal_moves": list(self.legal_moves()),
            "moves": self.moves[:],
            "notation": self.notation[:],
            "last_move": self.moves[-1] if self.moves else None,
            "in_check": checked,
            "check_square": square(self.position.board.index("K" if self.current_player == "w" else "k"))
            if checked
            else None,
            "finished": self.finished,
            "outcome": self.outcome,
            "claim_draw": False,
            "claim_moves": [],
        }

    def export(self):
        import json

        return json.dumps(
            {
                "format": "SophonXiangqi-1",
                "variant": self.variant,
                "position_format": "xiangqi-FEN",
                "coordinate_system": "a0-i9, red at bottom",
                "time_control": "untimed",
                **self.serialize(),
                "notation": self.notation,
                "final_fen": self.position.fen(),
            },
            ensure_ascii=False,
            indent=2,
        )
