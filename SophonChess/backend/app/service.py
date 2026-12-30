import asyncio
import hashlib
import json
from dataclasses import dataclass

from .engine import EngineBusy, EngineUnavailable
from .errors import GameError, busy, unavailable
from .handicap import new_game
from .rules import DIFFICULTIES, Game


@dataclass
class Flight:
    fingerprint: str
    task: asyncio.Task
    callers: int = 0


class Games:
    def __init__(self, store, engine, metadata=None):
        self.store, self.engine = store, engine
        self.metadata = metadata or {}
        self.flights = {}

    async def close(self):
        tasks = [flight.task for flight in self.flights.values()]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    async def command(self, owner, key, action, game_id=None, **arguments):
        fingerprint = hashlib.sha256(
            json.dumps([action, game_id, arguments], sort_keys=True).encode()
        ).hexdigest()
        cached = await self.store.receipt(owner, key, fingerprint)
        if cached is not None:
            return cached
        identity = (owner, key)
        flight = self.flights.get(identity)
        if flight is None:
            if len(self.flights) >= 64:
                raise busy()
            flight = Flight(
                fingerprint,
                asyncio.create_task(self._execute(owner, key, fingerprint, action, game_id, arguments)),
            )
            self.flights[identity] = flight
        if flight.fingerprint != fingerprint:
            raise GameError("idempotency_conflict", "请为这次操作使用新的标识。")
        flight.callers += 1
        try:
            return await asyncio.shield(flight.task)
        finally:
            flight.callers -= 1
            if not flight.callers:
                if self.flights.get(identity) is flight:
                    del self.flights[identity]
                if not flight.task.done():
                    flight.task.cancel()
                    await asyncio.gather(flight.task, return_exceptions=True)

    async def _execute(self, owner, key, fingerprint, action, game_id, args):
        if action == "create":
            game = new_game(args["human_color"], args["difficulty"], args.get("handicap", "none"), self.metadata)
            return await self.store.commit(owner, key, fingerprint, game)
        game, revision = await self.store.load(owner, game_id)
        if revision != args["expected_revision"]:
            raise GameError("revision_conflict", "棋局已经更新，请刷新后再操作。")
        if action == "ai-move":
            if game.finished or game.current_player == game.human_color:
                raise GameError("wrong_turn", "当前不需要电脑落子。")
            level = DIFFICULTIES[game.difficulty]
            try:
                answer = await self.engine.analyze(
                    owner, game.command(), {"movetime": level["movetime"]}, skill=level["skill"], elo=level.get("elo")
                )
                if answer["bestmove"] not in game.legal_moves():
                    raise EngineUnavailable()
                game.play(answer["bestmove"])
            except EngineBusy:
                raise busy() from None
            except (EngineUnavailable, TimeoutError):
                raise unavailable() from None
        elif action == "moves":
            if game.current_player != game.human_color:
                raise GameError("wrong_turn", "请先等待对手落子。")
            if len(game.moves) >= 2048:
                raise GameError("record_limit", "这盘训练棋谱已达保存上限，请导出后开始新对局。")
            game.play(args["move"])
        elif action == "undo":
            game.undo()
        elif action == "resign":
            game.resign()
        elif action == "claim-draw":
            game.claim_draw(args.get("move"))
        elif action == "restart":
            fresh = Game(game.human_color, game.difficulty, game.initial_fen, self.metadata, game.handicap)
            return await self.store.commit(owner, key, fingerprint, fresh)
        else:
            raise GameError("invalid_action", "请选择有效的操作。", 422)
        return await self.store.commit(owner, key, fingerprint, game, game_id, revision)
