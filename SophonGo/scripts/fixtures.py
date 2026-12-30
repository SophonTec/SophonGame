"""Independent, hand-enumerated legal sets for these four 9×9 test positions."""
AXIS = "ABCDEFGHJ"
POINTS = {f"{x}{y}" for x in AXIS for y in range(1, 10)} | {"pass"}

# Each line starts from an empty board. The listed intersections are precisely
# the forbidden next moves; all other points and pass are legal in that position.
CASES = {
    "empty": ([], ""),
    "opening": (["C3", "G7", "E5", "G3"], "C3 G7 E5 G3"),
    # B A2 takes W A1. W cannot immediately play the now-empty A1 (suicide).
    "corner": (["B1", "A1", "A2"], "B1 A2 A1"),
    # B C2 takes the single W C3. Immediate W C3 would repeat the board.
    "ko": (["B3", "B2", "D3", "D2", "C4", "C1", "H8", "C3", "C2"],
           "B3 B2 D3 D2 C4 C1 H8 C2 C3"),
}


def query(case, request_id):
    moves, _ = CASES[case]
    return dict(id=request_id, moves=[["BW"[i % 2], p] for i, p in enumerate(moves)],
                rules="chinese", komi=7.5, boardXSize=9, boardYSize=9, maxVisits=32)


def check_final(case, request, reply):
    moves, forbidden = CASES[case]
    if (reply.get("id") != request["id"] or reply.get("isDuringSearch") is not False
            or reply.get("turnNumber") != len(moves)
            or reply["rootInfo"]["currentPlayer"] != "BW"[len(moves) % 2]
            or reply["rootInfo"]["visits"] < 1):
        raise ValueError(f"Incorrect final response for {request['id']}")
    candidates = sorted(reply["moveInfos"], key=lambda item: item["order"])
    points = [item["move"] for item in candidates]
    legal = POINTS.difference(forbidden.split())
    if not points or len(points) != len(set(points)) or set(points) - legal:
        raise ValueError(f"Illegal, duplicate, or missing candidates for {case}: {points}")
    return points
