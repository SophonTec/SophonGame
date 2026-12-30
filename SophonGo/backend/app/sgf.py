"""Bounded SGF FF4 main-line import/export. Variations are parsed and reported."""
import math
import re
from datetime import date

from .errors import GoError
from .rules import MAX_MOVES, Game, from_sgf, group, sgf_coordinate


def invalid(message="棋谱格式无法读取，请选择 SGF 棋谱。"):
    return GoError("invalid_sgf", message, 422)


class Parser:
    def __init__(self, text):
        self.text = text.lstrip("\ufeff")
        self.at = 0
        self.nodes = 0
        self.variations = 0

    def peek(self):
        while self.at < len(self.text) and self.text[self.at].isspace():
            self.at += 1
        return self.text[self.at:self.at + 1]

    def consume(self, symbol):
        if self.peek() != symbol:
            raise invalid()
        self.at += 1

    def value(self):
        self.consume("[")
        result = []
        while self.at < len(self.text):
            char = self.text[self.at]
            self.at += 1
            if char == "]":
                return "".join(result)
            if char == "\\":
                if self.at == len(self.text):
                    raise invalid()
                char = self.text[self.at]
                self.at += 1
                if char == "\r":
                    if self.text[self.at:self.at + 1] == "\n":
                        self.at += 1
                    continue
                if char == "\n":
                    continue
            result.append(char)
        raise invalid()

    def tree(self, depth=0):
        if depth > 32:
            raise invalid("棋谱分支过深，请导出主线后再导入。")
        self.consume("(")
        sequence = []
        while self.peek() == ";":
            self.at += 1
            self.nodes += 1
            if self.nodes > MAX_MOVES + 1:
                raise invalid("棋谱手数过多，请导出需要复盘的主线。")
            node = {}
            while self.peek() and self.peek().isalpha():
                name = ""
                while self.at < len(self.text) and self.text[self.at].isalpha():
                    name += self.text[self.at]
                    self.at += 1
                if not name.isascii() or name in node:
                    raise invalid()
                values = []
                while self.peek() == "[":
                    values.append(self.value())
                if not values:
                    raise invalid()
                node[name] = values
            sequence.append(node)
        first = True
        while self.peek() == "(":
            branch = self.tree(depth + 1)
            if first:
                sequence.extend(branch)
                first = False
            else:
                self.variations += 1
        self.consume(")")
        return sequence


def parse(text):
    if len(text.encode()) > 60000:
        raise invalid("棋谱文件需小于 60 KB。")
    parser = Parser(text)
    nodes = parser.tree()
    if parser.peek() or not nodes:
        raise invalid("请选择只包含一盘棋的 SGF 文件。")
    root = nodes[0]
    if root.get("GM", ["1"])[0] != "1":
        raise invalid("此文件不是围棋棋谱。")
    if root.get("RU", ["Chinese"])[0].lower() not in ("chinese", "chinese-ogs", "chinese-kgs", "中国规则"):
        raise invalid("目前支持中国数子规则的棋谱，请选择相应规则的 SGF。")
    try:
        size = int(root.get("SZ", ["19"])[0])
        komi = float(root.get("KM", ["7.5"])[0])
        if size not in (9, 13, 19) or not math.isfinite(komi) or not -50 <= komi <= 50 or komi * 2 != int(komi * 2):
            raise ValueError()
    except ValueError:
        raise invalid("支持 9、13、19 路棋谱，贴目需为 -50–50 之间的半整数。") from None
    if "AE" in root:
        raise invalid("请先将棋谱根节点的移除摆子合并为最终初始局面。")
    setup = [[color, from_sgf(point, size)] for prop, color in (("AB", "B"), ("AW", "W")) for point in root.get(prop, [])]
    initial_player = root.get("PL", ["W" if len(root.get("AB", [])) >= 2 else "B"])[0]
    if initial_player not in ("B", "W") or any(move == "pass" for _, move in setup):
        raise invalid()
    try:
        handicap = int(root.get("HA", ["0"])[0])
        if handicap and (not 2 <= handicap <= 9 or len(root.get("AB", [])) != handicap
                         or root.get("AW") or initial_player != "W"):
            raise ValueError()
    except ValueError:
        raise invalid("让子数与棋谱的初始黑子或行棋方不一致。") from None
    game = Game("B", komi, size, "challenge", setup, initial_player, handicap)
    if any(stone != "." and not group(game.position.board, point)[1] for point, stone in enumerate(game.position.board)):
        raise invalid("棋谱的初始摆子包含没有气的棋块。")
    try:
        for i, node in enumerate(nodes):
            if i and any(prop in node for prop in ("AB", "AW", "AE", "PL")):
                raise invalid("棋谱包含中途摆子，请导出连续对弈主线。")
            if "B" in node and "W" in node:
                raise invalid()
            for color in ("B", "W"):
                if color in node:
                    if color != game.current_player or len(node[color]) != 1:
                        raise invalid("棋谱的落子顺序不正确。")
                    game.play(from_sgf(node[color][0], size))
    except GoError as exc:
        raise invalid(f"棋谱第 {len(game.moves) + 1} 手无法落子。{exc.message}") from None
    result = root.get("RE", [""])[0]
    match = re.fullmatch(r"([BW])\+(R|Resign|[0-9]+(?:\.[0-9]+)?)", result, re.I)
    if match:
        amount = match[2]
        if amount.lower() not in ("r", "resign") and (not math.isfinite(float(amount)) or float(amount) > size * size + 50):
            raise invalid("棋谱中的结果目差不正确。")
        game.record_result = {"winner": match[1].upper(), "method": "imported",
                              "margin": None if amount.lower() in ("r", "resign") else float(amount)}
    elif result.lower() in ("0", "draw", "jigo"):
        game.record_result = {"winner": "draw", "method": "imported", "margin": 0}
    elif result:
        raise invalid("棋谱结果格式暂不支持，请保留主线并移除 RE 属性后导入。")
    return game, parser.variations


def export(game):
    text = f"(;GM[1]FF[4]CA[UTF-8]AP[SophonGo:0.5.0]SZ[{game.size}]KM[{game.komi}]RU[Chinese]DT[{date.today().isoformat()}]"
    if game.handicap:
        text += f"HA[{game.handicap}]"
    for color, prop in (("B", "AB"), ("W", "AW")):
        points = [sgf_coordinate(move, game.size) for stone, move in game.initial_stones if stone == color]
        if points:
            text += prop + "".join(f"[{point}]" for point in points)
    if game.initial_player != "B":
        text += f"PL[{game.initial_player}]"
    result = game.view()["result"]
    if result:
        if result["winner"] == "draw":
            text += "RE[0]"
        else:
            score = "R" if result.get("margin") is None else f"{result['margin']:g}"
            text += f"RE[{result['winner']}+{score}]"
    text += "".join(f";{color}[{sgf_coordinate(move, game.size)}]" for color, move in game.moves)
    return text + ")\n"
