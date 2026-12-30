"""Server-authoritative standard chess, including announced-move draw claims."""

import chess
import chess.pgn

from .errors import GameError

DIFFICULTIES = {
    "beginner": {"label": "入门", "skill": 0, "movetime": 120},
    "practice": {"label": "练习", "skill": 20, "elo": 2500, "movetime": 600},
    "challenge": {"label": "挑战", "skill": 20, "movetime": 800},
}
REASONS = {
    "checkmate": "将死",
    "stalemate": "逼和",
    "insufficient_material": "子力不足以将死",
    "seventyfive_moves": "七十五回合规则",
    "fivefold_repetition": "五次重复局面",
    "fifty_moves": "五十回合和棋声明",
    "threefold_repetition": "三次重复和棋声明",
    "resignation": "认输",
}


class Game:
    variant = "chess"

    def __init__(self, human_color="w", difficulty="beginner", initial_fen=chess.STARTING_FEN, metadata=None, handicap="none"):
        if human_color not in ("w", "b") or difficulty not in DIFFICULTIES:
            raise GameError("invalid_input", "请选择棋子颜色和练习难度。", 422)
        self.human_color, self.difficulty = human_color, difficulty
        self.handicap = handicap
        self.initial_fen = initial_fen
        self.board = chess.Board(initial_fen)
        if not self.board.is_valid():
            raise GameError("invalid_position", "这个局面不符合国际象棋规则。", 422)
        self.moves = []
        self.san = []
        self.ending = None
        self.metadata = metadata or {}

    @property
    def current_player(self):
        return "w" if self.board.turn else "b"

    @property
    def outcome(self):
        if self.ending:
            return self.ending
        result = self.board.outcome(claim_draw=False)
        if result:
            reason = result.termination.name.lower()
            return {"result": result.result(), "reason": reason, "label": REASONS.get(reason, "对局结束")}
        return None

    @property
    def finished(self):
        return self.outcome is not None

    def legal_moves(self):
        return [] if self.finished else [move.uci() for move in self.board.legal_moves]

    def play(self, move):
        if self.finished:
            raise GameError("finished", "这盘棋已经结束，请开始新对局。")
        try:
            parsed = chess.Move.from_uci(move)
            if parsed not in self.board.legal_moves:
                raise ValueError()
        except (ValueError, TypeError):
            raise GameError("illegal_move", "这一步不能这样走，请选择标记的位置。", 422) from None
        self.san.append(self.board.san(parsed))
        self.moves.append(move)
        self.board.push(parsed)

    def undo(self):
        if not self.moves:
            raise GameError("nothing_to_undo", "还没有可以撤回的着法。")
        self.ending = None
        self.board.pop()
        self.moves.pop()
        self.san.pop()
        if self.moves and self.current_player != self.human_color:
            self.board.pop()
            self.moves.pop()
            self.san.pop()

    def resign(self):
        if self.finished:
            raise GameError("finished", "这盘棋已经结束。")
        self.ending = {
            "result": "0-1" if self.human_color == "w" else "1-0",
            "reason": "resignation",
            "label": "认输",
        }

    def claim_draw(self, move=None):
        if self.finished or self.current_player != self.human_color:
            raise GameError("wrong_turn", "请在轮到你时声明和棋。")
        board = self.board.copy(stack=True)
        if move:
            try:
                candidate = chess.Move.from_uci(move)
                if candidate not in board.legal_moves:
                    raise ValueError()
                board.push(candidate)
            except (ValueError, TypeError):
                raise GameError("illegal_move", "声明的下一步着法不合法。", 422) from None
        reason = (
            "threefold_repetition"
            if board.is_repetition(3)
            else "fifty_moves"
            if board.is_fifty_moves()
            else None
        )
        if not reason:
            raise GameError("draw_unavailable", "当前局面还不满足和棋声明条件。")
        self.ending = {
            "result": "1/2-1/2",
            "reason": reason,
            "label": REASONS[reason],
            "announced_move": move,
        }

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
        }

    @classmethod
    def restore(cls, data):
        game = cls(data["human_color"], data["difficulty"], data["initial_fen"], data.get("metadata"), data.get("handicap", "none"))
        for move in data["moves"]:
            game.play(move)
        game.ending = data.get("ending")
        return game

    def view(self):
        board = self.board
        claim_now = not self.finished and (board.is_repetition(3) or board.is_fifty_moves())
        # Announced-move claims are intentionally distinct from a current-position claim.
        claim_moves = []
        if not self.finished and not claim_now and (board.halfmove_clock >= 99 or len(self.moves) >= 7):
            for move in board.legal_moves:
                board.push(move)
                eligible = board.is_repetition(3) or board.is_fifty_moves()
                board.pop()
                if eligible:
                    claim_moves.append(move.uci())
        return {
            "variant": self.variant,
            "position_format": "FEN",
            "ruleset": "standard-chess-v1",
            "time_control": "untimed",
            "fen": board.fen(),
            "turn": self.current_player,
            "human_color": self.human_color,
            "difficulty": self.difficulty,
            "handicap": self.handicap,
            "metadata": self.metadata,
            "squares": [
                board.piece_at(chess.square(file, rank)).symbol()
                if board.piece_at(chess.square(file, rank))
                else None
                for rank in range(7, -1, -1)
                for file in range(8)
            ],
            "legal_moves": self.legal_moves(),
            "moves": self.moves[:],
            "notation": self.san[:],
            "last_move": self.moves[-1] if self.moves else None,
            "in_check": board.is_check(),
            "check_square": chess.square_name(board.king(board.turn)) if board.is_check() else None,
            "finished": self.finished,
            "outcome": self.outcome,
            "claim_draw": bool(claim_now),
            "claim_moves": claim_moves,
        }

    def export(self):
        game = chess.pgn.Game.from_board(self.board)
        game.headers["Event"] = "Sophon Chess practice"
        game.headers["Handicap"] = self.handicap
        if self.handicap != "none":
            game.headers["HandicapSide"] = "Black" if self.human_color == "w" else "White"
        game.headers["White"] = "Learner" if self.human_color == "w" else "Computer"
        game.headers["Black"] = "Learner" if self.human_color == "b" else "Computer"
        game.headers["Result"] = self.outcome["result"] if self.outcome else "*"
        return str(game)
