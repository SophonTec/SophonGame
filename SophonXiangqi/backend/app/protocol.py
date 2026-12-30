"""Explicit coordinate boundary: Fairy UCI ranks 1..10; product/Pikafish ranks 0..9."""

import re


def to_fairy(move):
    if not re.fullmatch(r"[a-i][0-9][a-i][0-9]", move):
        raise ValueError("invalid product move")
    return f"{move[0]}{int(move[1]) + 1}{move[2]}{int(move[3]) + 1}"


def from_fairy(move):
    match = re.fullmatch(r"([a-i])(10|[1-9])([a-i])(10|[1-9])", move)
    if not match:
        raise ValueError("invalid engine move")
    return f"{match[1]}{int(match[2]) - 1}{match[3]}{int(match[4]) - 1}"


def command_to_fairy(command):
    if " moves " not in command:
        return command
    position, moves = command.split(" moves ", 1)
    return position + " moves " + " ".join(to_fairy(move) for move in moves.split())
