import asyncio
import hashlib
import json
from dataclasses import dataclass

from .errors import GoError, busy, unavailable
from .handicap import new_game
from .opponents import pick_move
from .sgf import parse


@dataclass
class Flight:
    fingerprint: str
    task: asyncio.Task
    callers: int = 0


class Games:
    def __init__(self, store, engine):
        self.store = store
        self.engine = engine
        self.flights: dict[tuple[str, str], Flight] = {}
        self.ai_games: set[tuple[str, str]] = set()

    async def close(self):
        tasks = [flight.task for flight in self.flights.values()]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    async def command(self, owner, key, action, game_id=None, **arguments):
        fingerprint = hashlib.sha256(json.dumps([action, game_id, arguments], sort_keys=True).encode()).hexdigest()
        cached = await self.store.receipt(owner, key, fingerprint)
        if cached is not None:
            return cached
        identity = (owner, key)
        flight = self.flights.get(identity)
        if flight is None:
            flight = Flight(fingerprint, asyncio.create_task(
                self._execute(owner, key, fingerprint, action, game_id, arguments)))
            self.flights[identity] = flight
        if flight.fingerprint != fingerprint:
            raise GoError("idempotency_conflict", "请为这次操作使用新的标识。")
        flight.callers += 1
        try:
            return await asyncio.shield(flight.task)
        finally:
            flight.callers -= 1
            if not flight.callers:
                # Once no HTTP caller is waiting, remove queued inference and terminate an active search.
                if self.flights.get(identity) is flight:
                    del self.flights[identity]
                if not flight.task.done():
                    flight.task.cancel()
                    await asyncio.gather(flight.task, return_exceptions=True)

    async def _execute(self, owner, key, fingerprint, action, game_id, args):
        if action == "import":
            game, variations = parse(args["sgf"])
            return await self.store.commit(owner, key, fingerprint, game, extra={"import_note": "已导入第一条主线，其余变化分支已略过。" if variations else "棋谱已导入。"})
        if action == "create":
            game = new_game(args["human_color"], args.get("komi"), args.get("board_size", 9),
                            args.get("difficulty", "challenge"), args.get("handicap", 0))
            return await self.store.commit(owner, key, fingerprint, game)
        game, revision = await self.store.load(owner, game_id)
        if revision != args["expected_revision"]:
            raise GoError("revision_conflict", "棋局已经更新，请刷新后再操作。")
        if action == "ai-move":
            await self._ai(owner, game_id, game, revision)
        elif action in ("moves", "pass"):
            if game.current_player != game.human_color:
                raise GoError("wrong_turn", "请先等待对手落子。")
            game.play("pass" if action == "pass" else args["move"])
        elif action == "undo":
            game.undo()
        elif action == "takeback":
            if game.resigned or game.record_result:
                game.undo()
            else:
                if not any(color == game.human_color for color, _ in game.moves):
                    raise GoError("nothing_to_undo", "还没有你下过的棋子。")
                game.undo()
                if game.current_player != game.human_color:
                    game.undo()
        elif action == "resign":
            game.resign()
        return await self.store.commit(owner, key, fingerprint, game, game_id, revision)

    async def _ai(self, owner, game_id, game, revision):
        if game.finished:
            raise GoError("finished", "这盘棋已经结束。")
        if game.current_player == game.human_color:
            raise GoError("wrong_turn", "轮到你落子了。")
        identity = (owner, game_id)
        if identity in self.ai_games:
            raise busy()
        self.ai_games.add(identity)
        try:
            response = None
            if game.difficulty != "beginner":
                payload = game.analysis()
                if game.difficulty == "practice":
                    payload |= {"includePolicy": True, "maxVisits": 32,
                                "overrideSettings": {"humanSLProfile": "rank_4d"}}
                response = await self.engine.analyze(owner, payload)
            # A human may undo/resign while analysis is running. The final CAS also closes this race.
            current = await self.store.get(owner, game_id)
            if current["revision"] != revision:
                raise GoError("revision_conflict", "棋局已经更新，请刷新后再操作。")
            if response is not None and (response.get("turnNumber") != len(game.moves)
                    or response.get("rootInfo", {}).get("currentPlayer") != game.current_player
                    or response.get("isDuringSearch") is not False):
                raise unavailable()
            move = pick_move(game, f"{game_id}:{revision}", response)
            try:
                game.play(move)
            except (GoError, TypeError):
                raise unavailable() from None
        finally:
            self.ai_games.discard(identity)

    async def review(self, owner, game_id, revision, turn, depth):
        game, actual_revision = await self.store.replay(owner, game_id, turn)
        if actual_revision != revision:
            raise GoError("revision_conflict", "棋局已经更新，请重新打开复盘。")
        model = self.engine.cache_tag
        cached = await self.store.cached_analysis(owner, game_id, revision, turn, depth, model)
        if cached:
            return cached
        response = await self.engine.analyze(owner, game.analysis() | {"maxVisits": 256 if depth == "deep" else 32})
        candidates = []
        for item in sorted(response["moveInfos"], key=lambda item: item["order"])[:5]:
            game.position.play(game.current_player, item["move"], game.seen)
            candidates.append({"move": item["move"], "score_black": item["scoreLead"], "winrate_black": item["winrate"], "line": item.get("pv", [])[:10]})
        result = {"turn": turn, "revision": revision, "current_player": game.current_player,
                  "score_black": response["rootInfo"]["scoreLead"], "candidates": candidates,
                  "loss": None, "advice": "先说出自己的判断，再比较推荐点与后续变化。"}
        if turn > 0:
            before = await self.store.cached_analysis(owner, game_id, revision, turn - 1, depth, model)
            if before is None:
                before = await self.review_position(owner, game_id, revision, turn - 1, depth)
            color = game.moves[-1][0]
            loss = max(0, (before["score_black"] - result["score_black"]) * (1 if color == "B" else -1))
            result["loss"] = round(loss, 1)
            if loss >= 2:
                result["advice"] = "这一步的局面评价有较大下降。回到上一手，先检查气、连接和对方的应手，再比较推荐点。"
        return await self.store.save_analysis(owner, game_id, revision, turn, depth, model, result)

    async def review_position(self, owner, game_id, revision, turn, depth):
        game, actual_revision = await self.store.replay(owner, game_id, turn)
        if actual_revision != revision:
            raise GoError("revision_conflict", "棋局已经更新，请重新打开复盘。")
        response = await self.engine.analyze(owner, game.analysis() | {"maxVisits": 256 if depth == "deep" else 32})
        return {"score_black": response["rootInfo"]["scoreLead"]}
