"""Verified engine candidates and resumable, foreground-friendly review jobs."""

import asyncio
import hashlib
import json
import random
import time

from .engine import EngineBusy, EngineUnavailable
from .errors import GameError, busy, unavailable
from .rules import Game


def score_value(answer):
    candidate = next(iter(answer.get("candidates", [])), None)
    if not candidate:
        raise EngineUnavailable("no scored principal variation")
    score = candidate["score"]
    return (
        (10000 if score > 0 else -10000)
        if candidate["score_type"] == "mate"
        else max(-9000, min(9000, score))
    )


class Analysis:
    def __init__(self, store, engine, metadata):
        self.store, self.engine = store, engine
        self.tag = hashlib.sha256(
            json.dumps([metadata, "analysis-wdl-v2", 280, 180], sort_keys=True).encode()
        ).hexdigest()

    async def position(self, owner, game, review=False):
        if game.finished:
            result = game.outcome["result"]
            value = (
                0
                if result == "1/2-1/2"
                else 10000
                if result == ("1-0" if game.current_player == "w" else "0-1")
                else -10000
            )
            return {"value": value, "candidates": []}
        answer = await self.engine.analyze(
            owner,
            game.command(),
            {"movetime": 180 if review else 280},
            multipv=1 if review else 3,
            skill=20,
            priority=10 if review else 0,
        )
        if answer.get("bestmove") not in game.legal_moves():
            raise EngineUnavailable("illegal bestmove")
        candidates = []
        for item in answer.get("candidates", [])[:3]:
            clone = Game.restore(game.serialize())
            line = []
            label = ""
            note = ""
            try:
                for move in item["pv"][:8]:
                    if clone.finished:
                        break
                    clone.play(move)
                    line.append(move)
                    if len(line) == 1:
                        view = clone.view()
                        label = view["notation"][-1]
                        note = (
                            "这一步能将军。再观察对手有哪些合法回应。"
                            if view["in_check"]
                            else "比较这一步与自己的想法，再想想对手会怎样回应。"
                        )
            except (GameError, ValueError):
                continue
            if line:
                wdl = item.get("wdl")
                if item["score_type"] == "mate" and item["score"]:
                    wdl = [1000, 0, 0] if item["score"] > 0 else [0, 0, 1000]
                candidates.append({"move": line[0], "label": label, "line": line, "note": note, "wdl": wdl})
        if not candidates or candidates[0]["move"] != answer["bestmove"]:
            raise EngineUnavailable("no legal principal variation")
        return {"value": score_value(answer), "candidates": candidates}

    async def hint(self, owner, game_id, revision):
        game, actual = await self.store.load(owner, game_id)
        if revision != actual:
            raise GameError("revision_conflict", "棋局已经更新，请重新请求提示。")
        if game.finished or game.current_player != game.human_color:
            raise GameError("wrong_turn", "请在轮到你时查看提示。")
        cached = await self.store.cached_analysis(owner, game_id, revision, len(game.moves), "hint", self.tag)
        if cached:
            return cached
        try:
            result = await self.position(owner, game)
        except EngineBusy:
            raise busy() from None
        except (EngineUnavailable, TimeoutError):
            raise unavailable() from None
        public = {
            "revision": revision,
            "candidates": result["candidates"],
            "advice": "先解除将军，再安排后续走法。"
            if game.view()["in_check"]
            else "先自己想一步，再比较下面的候选着法。提示来自有限搜索，不能代替你的判断。",
        }
        return await self.store.save_analysis(
            owner, game_id, revision, len(game.moves), "hint", self.tag, public
        )


class ReviewQueue:
    def __init__(self, store, analysis):
        self.store, self.analysis = store, analysis
        self.worker = None
        self.active = None
        self.current = None
        self.closed = False
        self.paused = {}
        self.recoveries = 0

    async def start(self):
        await self.store.recover_reviews()
        self.worker = asyncio.create_task(self._supervise())

    async def pause(self, owner):
        now = time.monotonic()
        self.paused = {key: value for key, value in self.paused.items() if value > now}
        self.paused[owner] = now + 3
        if self.current and self.current["owner"] == owner and self.active:
            self.active.cancel()
            await asyncio.gather(self.active, return_exceptions=True)
            for _ in range(60):
                if owner not in self.analysis.engine.owners:
                    break
                await asyncio.sleep(0.02)

    async def cancel(self, owner, job_id):
        result = await self.store.cancel_review(owner, job_id)
        if self.current and self.current["id"] == job_id and self.active:
            self.active.cancel()
        return result

    async def close(self):
        self.closed = True
        if self.active:
            self.active.cancel()
        if self.worker:
            self.worker.cancel()
            await asyncio.gather(self.worker, return_exceptions=True)
        if self.active:
            await asyncio.gather(self.active, return_exceptions=True)

    async def _one(self, job):
        game_view = await self.store.get(job["owner"], job["game_id"])
        if game_view["revision"] != job["revision"]:
            await self.store.checkpoint_review(job, status="stale")
            return
        data = json.loads(job["state"])
        turn = json.loads(job["turns"])[job["cursor"]]
        played = data["moves"][turn]
        data["moves"] = data["moves"][:turn]
        data["ending"] = None
        before = Game.restore(data)
        first = await self.analysis.position(job["owner"], before, review=True)
        before.play(played)
        second = await self.analysis.position(job["owner"], before, review=True)
        loss = max(0, first["value"] + second["value"])
        comparison = loss >= 150 and first["candidates"] and first["candidates"][0]["move"] != played
        finding = {
            "turn": turn + 1,
            "played": played,
            "played_label": before.view()["notation"][-1],
            "category": "compare" if comparison else "reflect",
            "title": "试着比较另一种走法" if comparison else "回看这一步的计划",
            "advice": "有限搜索更偏好另一种走法。先观察对手的威胁，再比较推荐变化。"
            if comparison
            else "说说这一步想完成什么，再检查对手的下一步。着法评价接近，不代表后续没有挑战。",
            "candidates": first["candidates"],
        }
        await self.store.checkpoint_review(job, finding=finding)

    def status(self):
        return {
            "ready": bool(self.worker and not self.worker.done()),
            "active": bool(self.current),
            "recoveries": self.recoveries,
        }

    async def _supervise(self):
        while not self.closed:
            try:
                await self.store.recover_reviews()
                await self._work()
            except asyncio.CancelledError:
                raise
            except Exception:
                # Retry a storage/checkpoint failure without silently losing the worker.
                self.recoveries += 1
                await asyncio.sleep(3)

    async def _work(self):
        while not self.closed:
            if self.analysis.engine.status().get("admitted", 0):
                await asyncio.sleep(0.15)
                continue
            job = await self.store.next_review()
            if not job:
                await asyncio.sleep(0.4)
                continue
            delay = self.paused.get(job["owner"], 0) - time.monotonic()
            if delay > 0:
                await self.store.checkpoint_review(job, retry_after=delay)
                continue
            self.current = job
            self.active = asyncio.create_task(self._one(job))
            try:
                await self.active
            except asyncio.CancelledError:
                if self.closed:
                    raise
                await self.store.checkpoint_review(job, retry_after=3)
            except (EngineBusy, EngineUnavailable, TimeoutError):
                # Durable waiting state survives shutdown; never spin or fail a busy job.
                backoff = max(3, min(60, 2 ** min(job["retries"] + 1, 6))) + random.uniform(0, 0.8)
                await self.store.checkpoint_review(job, retry_after=backoff)
            except GameError as exc:
                if exc.status in (429, 503, 507):
                    backoff = max(exc.retry_after or 0, 3, min(60, 2 ** min(job["retries"] + 1, 6)))
                    await self.store.checkpoint_review(job, retry_after=backoff + random.uniform(0, 0.8))
                else:
                    await self.store.checkpoint_review(job, status="stale")
            except Exception:
                await self.store.checkpoint_review(job, status="failed")
            finally:
                self.current = None
                self.active = None
            await asyncio.sleep(0.05)
