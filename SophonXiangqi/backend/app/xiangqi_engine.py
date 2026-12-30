"""Family-specific UCI mapping. Pikafish remains an explicit, unenabled adapter."""

from .engine import UciEngine
from .protocol import command_to_fairy, from_fairy


class XiangqiEngine(UciEngine):
    def __init__(self, binary, runtime, family="fairy-stockfish", **kwargs):
        if family not in ("fairy-stockfish", "pikafish"):
            raise ValueError("unsupported xiangqi engine")
        self.family = family
        super().__init__(
            binary, runtime, variant="xiangqi" if family == "fairy-stockfish" else None, **kwargs
        )

    async def analyze(self, owner, position, limits, **kwargs):
        answer = await super().analyze(
            owner,
            command_to_fairy(position) if self.family == "fairy-stockfish" else position,
            limits,
            **kwargs,
        )
        if self.family == "fairy-stockfish":
            answer["bestmove"] = from_fairy(answer["bestmove"])
            for candidate in answer["candidates"]:
                candidate["pv"] = [from_fairy(move) for move in candidate["pv"]]
        return answer
