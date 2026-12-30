"""One persistent UCI worker with bounded admission and cancellation recovery.

The caller supplies only a position reconstructed by authoritative rules. This
module is intentionally protocol-only; Xiangqi and chess rules remain separate.
"""

import asyncio
import itertools
import re
from collections import deque
from dataclasses import dataclass
from pathlib import Path


class EngineBusy(Exception):
    pass


class EngineUnavailable(Exception):
    pass


class SearchCancelled(Exception):
    pass


@dataclass
class Job:
    owner: str
    position: str
    limits: dict
    multipv: int
    skill: int
    elo: int | None
    future: asyncio.Future
    cancelled: asyncio.Event


class UciEngine:
    def __init__(self, binary: Path, runtime: Path, variant=None, max_waiting=8, timeout=15):
        self.binary, self.runtime, self.variant = binary, runtime, variant
        self.timeout = timeout
        self.queue = asyncio.PriorityQueue(maxsize=max_waiting)
        self.owners = set()
        self.counter = itertools.count()
        self.process = None
        self.worker = None
        self.stderr_task = None
        self.options = {}
        self.identity = ""
        self.ready = False
        self.closed = False
        self.restarts = 0
        self.completed = 0
        self.last_errors = deque(maxlen=5)

    async def start(self):
        await self._start_process()
        self.worker = asyncio.create_task(self._work())

    async def _send(self, value):
        if not self.process or self.process.returncode is not None:
            raise EngineUnavailable("engine unavailable")
        self.process.stdin.write((value + "\n").encode())
        await self.process.stdin.drain()

    async def _line(self):
        value = await self.process.stdout.readline()
        if not value:
            raise EngineUnavailable("engine exited")
        text = value.decode(errors="replace").strip()
        if "CRITICAL ERROR" in text or "ERROR: NNUE" in text:
            raise EngineUnavailable("engine rejected input or network")
        return text

    async def _drain_stderr(self, process):
        while await process.stderr.readline():
            # Never persist positions or arbitrary child messages in production.
            self.last_errors.append("engine stderr output")

    async def _until(self, prefix):
        while True:
            line = await self._line()
            if line.startswith(prefix):
                return line

    async def _start_process(self):
        if self.closed:
            raise EngineUnavailable("engine closed")
        if self.process and self.process.returncode is None:
            return
        self.runtime.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.process = await asyncio.create_subprocess_exec(
            "/usr/bin/nice",
            "-n",
            "10",
            str(self.binary),
            cwd=self.runtime,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            limit=65536,
        )
        self.stderr_task = asyncio.create_task(self._drain_stderr(self.process))
        self.restarts += 1
        self.options = {}
        # The universal binary can need more than 15 seconds for cold UCI startup.
        async with asyncio.timeout(90):
            await self._send("uci")
            while True:
                line = await self._line()
                if line == "uciok":
                    break
                if line.startswith("id name "):
                    self.identity = line[8:]
                option = re.match(r"option name (.+?) type (\w+)(.*)", line)
                if option:
                    self.options[option[1]] = {"type": option[2], "details": option[3]}
            for name, value in [("Threads", 1), ("Hash", 64)]:
                if name not in self.options:
                    raise EngineUnavailable("required resource option unavailable")
                await self._send(f"setoption name {name} value {value}")
            if self.variant:
                if (
                    "UCI_Variant" not in self.options
                    or f"var {self.variant}" not in self.options["UCI_Variant"]["details"]
                ):
                    raise EngineUnavailable("engine variant unavailable")
                await self._send(f"setoption name UCI_Variant value {self.variant}")
            if "UCI_LimitStrength" in self.options:
                await self._send("setoption name UCI_LimitStrength value false")
            if "UCI_ShowWDL" in self.options:
                await self._send("setoption name UCI_ShowWDL value true")
            await self._send("isready")
            await self._until("readyok")
            self.ready = True

    async def analyze(self, owner, position, limits, multipv=1, skill=20, priority=0, elo=None):
        if self.closed:
            raise EngineUnavailable("engine closed")
        if owner in self.owners or self.queue.full():
            raise EngineBusy("bounded queue or actor limit")
        if (
            "\n" in position
            or "\r" in position
            or len(position) > 16000
            or not position.startswith("position ")
        ):
            raise ValueError("invalid position command")
        bounds = {"movetime": (1, 1500), "nodes": (1, 100000), "depth": (1, 16)}
        if not limits or any(
            k not in bounds or type(v) is not int or not bounds[k][0] <= v <= bounds[k][1]
            for k, v in limits.items()
        ):
            raise ValueError("search limit out of range")
        if elo is not None and (type(elo) is not int or not 1320 <= elo <= 3190):
            raise ValueError("strength target out of range")
        future = asyncio.get_running_loop().create_future()
        job = Job(
            owner,
            position,
            limits,
            max(1, min(multipv, 3)),
            max(-20, min(skill, 20)),
            elo,
            future,
            asyncio.Event(),
        )
        self.owners.add(owner)
        self.queue.put_nowait((priority, next(self.counter), job))
        try:
            return await asyncio.wait_for(asyncio.shield(future), self.timeout)
        except (asyncio.CancelledError, TimeoutError):
            job.cancelled.set()
            future.cancel()
            raise

    async def _read_search(self):
        candidates = {}
        while True:
            line = await self._line()
            if line.startswith("info "):
                tokens = line.split()
                if "score" in tokens and "pv" in tokens:
                    try:
                        score = tokens.index("score")
                        index = int(tokens[tokens.index("multipv") + 1]) if "multipv" in tokens else 1
                        candidates[index] = {
                            "score_type": tokens[score + 1],
                            "score": int(tokens[score + 2]),
                            "pv": tokens[tokens.index("pv") + 1 :][:12],
                            "depth": int(tokens[tokens.index("depth") + 1]) if "depth" in tokens else 0,
                        }
                        if "wdl" in tokens:
                            start = tokens.index("wdl") + 1
                            rates = [int(v) for v in tokens[start : start + 3]]
                            if len(rates) == 3 and min(rates) >= 0 and sum(rates) == 1000:
                                candidates[index]["wdl"] = rates
                    except (ValueError, IndexError):
                        pass
            if line.startswith("bestmove "):
                return {
                    "bestmove": line.split()[1],
                    "candidates": [candidates[k] for k in sorted(candidates)[:3]],
                    "engine": self.identity,
                }

    async def _search(self, job):
        await self._start_process()
        if job.cancelled.is_set():
            raise SearchCancelled()
        if "MultiPV" in self.options:
            await self._send(f"setoption name MultiPV value {job.multipv}")
        if "Skill Level" in self.options:
            limits = re.search(r"min (-?\d+) max (-?\d+)", self.options["Skill Level"]["details"])
            if limits:
                skill = max(int(limits[1]), min(job.skill, int(limits[2])))
                await self._send(f"setoption name Skill Level value {skill}")
        if job.elo is not None:
            option = self.options.get("UCI_Elo", {}).get("details", "")
            bounds = re.search(r"min (-?\d+) max (-?\d+)", option)
            if "UCI_LimitStrength" not in self.options or not bounds or not int(bounds[1]) <= job.elo <= int(bounds[2]):
                raise EngineUnavailable("engine does not support the requested strength")
            await self._send(f"setoption name UCI_Elo value {job.elo}")
        if "UCI_LimitStrength" in self.options:
            await self._send(f"setoption name UCI_LimitStrength value {'true' if job.elo is not None else 'false'}")
        await self._send("ucinewgame")
        await self._send("isready")
        async with asyncio.timeout(5):
            await self._until("readyok")
        await self._send(job.position)
        await self._send("go " + " ".join(f"{k} {v}" for k, v in job.limits.items()))
        result = asyncio.create_task(self._read_search())
        cancel = asyncio.create_task(job.cancelled.wait())
        try:
            done, _ = await asyncio.wait([result, cancel], timeout=5, return_when=asyncio.FIRST_COMPLETED)
            if result in done and not job.cancelled.is_set():
                return result.result()
            await self._send("stop")
            try:
                await asyncio.wait_for(asyncio.shield(result), 1)
            except (Exception, asyncio.CancelledError):
                await self._terminate()
            if job.cancelled.is_set():
                raise SearchCancelled()
            raise EngineUnavailable("search deadline exceeded")
        finally:
            cancel.cancel()
            if not result.done():
                result.cancel()
            await asyncio.gather(cancel, result, return_exceptions=True)

    async def _work(self):
        while True:
            _, _, job = await self.queue.get()
            try:
                if not job.cancelled.is_set():
                    answer = await self._search(job)
                    self.completed += 1
                    if not job.future.done():
                        job.future.set_result(answer)
            except SearchCancelled:
                pass
            except asyncio.CancelledError:
                if not job.future.done():
                    job.future.set_exception(EngineUnavailable("engine shutting down"))
                raise
            except Exception:
                await self._terminate()
                if not job.future.done():
                    job.future.set_exception(EngineUnavailable("engine search failed"))
                # Prevent repeated failed starts from spinning across queued requests.
                await asyncio.sleep(1)
            finally:
                self.owners.discard(job.owner)
                self.queue.task_done()

    async def _terminate(self):
        self.ready = False
        if self.process and self.process.returncode is None:
            self.process.kill()
            await self.process.wait()
        if self.stderr_task:
            await asyncio.gather(self.stderr_task, return_exceptions=True)
        self.process = None

    async def close(self):
        self.closed = True
        if self.worker:
            self.worker.cancel()
            await asyncio.gather(self.worker, return_exceptions=True)
        while not self.queue.empty():
            _, _, job = self.queue.get_nowait()
            if not job.future.done():
                job.future.set_exception(EngineUnavailable("engine shutting down"))
            self.queue.task_done()
        self.owners.clear()
        await self._terminate()

    def status(self):
        return {
            "ready": bool(self.ready and self.process and self.process.returncode is None),
            "waiting": self.queue.qsize(),
            "admitted": len(self.owners),
            "completed": self.completed,
            "starts": self.restarts,
        }
