"""Original teaching exercises, checked by coordinates and deterministic Go rules."""
from .errors import GoError
from .rules import Position, group, index

LESSONS = [
    dict(id="intersections", title="认识棋盘", stage="入门", size=9, color="B", setup=[], highlights=["E5"],
         body="棋子放在横线与竖线相交的地方。九路棋盘有九条横线和九条竖线。中心的交叉点叫天元。",
         question="把一颗黑子放在天元 E5。", kind="point", answers=["E5"],
         success="落在交叉点上了。这就是九路棋盘的天元。"),
    dict(id="liberties", title="棋子的气", stage="入门", size=9, color="B", setup=[["B", "E5"]], highlights=["E5"],
         body="与棋子沿横线、竖线直接相邻的空点叫气。斜着相邻的空点不算气。相连的同色棋子共用气。",
         question="点出 E5 这颗黑子的一口气。", kind="liberty", answers=["D5", "F5", "E4", "E6"],
         success="找到了。E5 的四口气分别在 D5、F5、E4、E6。"),
    dict(id="capture", title="提走棋子", stage="入门", size=9, color="W",
         setup=[["B", "C3"], ["W", "B3"], ["W", "D3"], ["W", "C2"]], highlights=["C3"],
         body="一块棋的最后一口气被对方占住时，这块棋就要从棋盘上拿走，叫作提子。先看清气，再决定落在哪里。",
         question="你执白，落一子提走 C3 的黑子。", kind="capture", answers=["C4"],
         success="C4 占住了最后一口气，黑子被提走了。"),
    dict(id="connect", title="让棋子相连", stage="入门", size=9, color="B", setup=[["B", "D5"], ["B", "F5"]], highlights=["D5", "F5"],
         body="同色棋子沿横线或竖线紧挨着，就连成了一块。连接可以让它们共用气，也能减少被分开攻击的机会。",
         question="落在两子之间，把 D5 和 F5 连接起来。", kind="connect", answers=["E5"],
         success="三颗黑子连成了一块，开始共用周围的气。"),
    dict(id="escape", title="救出危险的棋", stage="入门", size=9, color="B",
         setup=[["B", "E5"], ["W", "D5"], ["W", "F5"], ["W", "E4"]], highlights=["E5"],
         body="一块棋只剩一口气，叫作被打吃。轮到你时，要检查能否长出去、连接同伴，或提走正在包围你的棋。",
         question="E5 只剩一口气。向 E6 长一手，救出它。", kind="escape", answers=["E6"],
         success="黑棋长出了新的气，可以继续向外发展。"),
    dict(id="eye", title="认识眼位", stage="进阶", size=9, color="B",
         setup=[["B", p] for p in ["D4", "D5", "D6", "E4", "E6", "F4", "F5", "F6"]], highlights=[],
         body="被己方棋子完整围住的空点可能构成眼。判断能否做活，还要看外部连接、真假眼和对方能否破眼。",
         question="点出这块黑棋围住的中央眼位。", kind="point", answers=["E5"],
         success="这是 E5 眼位。一只眼还不能保证整块棋永远安全。"),
    dict(id="two-eyes", title="两只独立的眼", stage="进阶", size=9, color="B",
         setup=[["B", p] for p in ["C3", "D3", "E3", "F3", "G3", "C4", "E4", "G4", "C5", "D5", "E5", "F5", "G5"]], highlights=[],
         body="这块连通的黑棋有两只独立真眼。对方不能一次填掉两个眼位，也不能用自杀落子把它提走。",
         question="指出其中任意一只眼。", kind="point", answers=["D4", "F4"],
         success="D4 和 F4 是两只独立的真眼。请同时观察连接它们的黑棋。"),
    dict(id="star-point", title="十九路与星位", stage="十九路研习", size=19, color="B", setup=[], highlights=["D4"],
         body="十九路棋盘有 361 个交叉点。星位帮助定位，角部通常更容易围出地域。布局还要兼顾棋子的方向与配合。",
         question="在左下角的四四星位 D4 落一子。", kind="point", answers=["D4"],
         success="D4 是左下角的四四星位。它保留了沿两个边发展的可能。"),
    dict(id="three-three", title="三三与角地", stage="十九路研习", size=19, color="B", setup=[], highlights=["C3"],
         body="三三靠近角部，常与角地和安定有关。星位与三三都有适用情境，具体价值需要结合周围棋子判断。",
         question="在左下角三三 C3 落一子，比较它与 D4 的距离。", kind="point", answers=["C3"],
         success="C3 更靠近角部。回看自己的十九路对局时，可以比较角地与外势的取舍。"),
]
BY_ID = {item["id"]: item for item in LESSONS}


def position(item):
    board = ["."] * item["size"] ** 2
    for color, move in item["setup"]:
        board[index(move, item["size"])] = color
    return Position(tuple(board))


def public(item):
    board = position(item).board
    return {key: item[key] for key in ("id", "title", "stage", "size", "color", "highlights", "body", "question")} | {
        "board": ["".join(board[y:y + item["size"]]) for y in range(0, len(board), item["size"])]}


def attempt(lesson_id, move):
    item = BY_ID.get(lesson_id)
    if item is None:
        raise GoError("not_found", "没有找到这节课。", 404)
    before = position(item)
    point = index(move, item["size"])
    correct = move in item["answers"]
    after = before
    if correct and item["kind"] not in ("liberty", "point"):
        after = before.play(item["color"], move, {before.board})
        if item["kind"] == "capture":
            correct = after.captures_black + after.captures_white > 0
        elif item["kind"] == "connect":
            correct = index("D5") in group(after.board, point)[0] and index("F5") in group(after.board, point)[0]
        elif item["kind"] == "escape":
            correct = len(group(after.board, point)[1]) > 1
    elif correct and lesson_id in ("intersections", "star-point", "three-three"):
        after = before.play(item["color"], move, {before.board})
    return {"correct": correct, "feedback": item["success"] if correct else "再看一看提示与棋子的气，你可以继续尝试。",
            "board": ["".join(after.board[y:y + item["size"]]) for y in range(0, len(after.board), item["size"])]}
