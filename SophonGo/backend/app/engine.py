"""One bounded FIFO and one reusable JSONL subprocess per server instance."""
import asyncio
import fcntl
import hashlib
import json
import logging
import os
import signal
import time
import uuid
from collections import deque
from dataclasses import dataclass
from logging.handlers import RotatingFileHandler

from .errors import GoError, busy, unavailable
from .rules import Game
from .settings import Settings


@dataclass
class Work:
    owner: str
    payload: dict
    future: asyncio.Future
    submitted: float


class KataGo:
    def __init__(self, settings: Settings):
        self.settings = settings
        configuration = settings.config.read_bytes() if settings.config.is_file() else b""
        self.cache_tag = settings.model.name + ":review-v1:" + hashlib.sha256(configuration).hexdigest()
        self.queue: deque[Work] = deque()
        self.owners: set[str] = set()
        self.available = asyncio.Event()
        self.pending: dict[str, asyncio.Future] = {}
        self.proc = None
        self.reader = None
        self.stderr_reader = None
        self.worker = None
        self.active = None
        self.active_task = None
        self.lock = None
        self.ready = False
        self.closed = False
        self.next_start = 0.0
        self.metrics = dict(completed=0, rejected=0, cancelled=0, failed=0, starts=0,
                            queue_peak=0, last_wait_ms=0.0, last_analysis_ms=0.0)
        self.logger = logging.getLogger(f"katago.{id(self)}")
        self.logger.propagate = False
        self.logger.setLevel(logging.INFO)

    async def start(self):
        self.settings.data_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.lock = (self.settings.data_dir / "engine.lock").open("a")
        try:
            fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            self.lock.close()
            self.lock = None
            raise RuntimeError("Sophon Go already owns the engine lock; run one API worker") from None
        handler = RotatingFileHandler(self.settings.data_dir / "engine.log", maxBytes=2**20, backupCount=3)
        handler.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
        self.logger.addHandler(handler)
        self.worker = asyncio.create_task(self._work(), name="katago-queue")
        try:
            await self._ensure_process()
        except GoError:
            self.logger.exception("Initial warmup unavailable")

    async def close(self):
        self.closed = True
        if self.worker:
            self.worker.cancel()
            await asyncio.gather(self.worker, return_exceptions=True)
        for item in self.queue:
            if not item.future.done():
                item.future.set_exception(unavailable())
        self.queue.clear()
        self.owners.clear()
        await self._stop_process()
        if self.lock:
            self.lock.close()
        for handler in list(self.logger.handlers):
            handler.close()
            self.logger.removeHandler(handler)

    def status(self) -> dict:
        return {**self.metrics, "ready": self.ready, "pid": self.proc.pid if self.proc else None,
                "active": int(self.active is not None), "waiting": len(self.queue),
                "capacity": self.settings.max_waiting + 1}

    async def analyze(self, owner: str, payload: dict) -> dict:
        if self.closed:
            raise unavailable()
        if owner in self.owners or len(self.owners) >= self.settings.max_waiting + 1:
            self.metrics["rejected"] += 1
            raise busy()
        item = Work(owner, payload, asyncio.get_running_loop().create_future(), time.monotonic())
        self.owners.add(owner)
        self.queue.append(item)
        self.metrics["queue_peak"] = max(self.metrics["queue_peak"], len(self.owners))
        self.available.set()
        try:
            return await asyncio.wait_for(asyncio.shield(item.future), self.settings.request_timeout)
        except TimeoutError:
            raise GoError("analysis_timeout", "等待时间较长，请重试本步。", 504, 2) from None
        finally:
            if not item.future.done():
                item.future.cancel()
                self.metrics["cancelled"] += 1
                if self.active is item:
                    self.active_task.cancel()
                else:
                    self.queue.remove(item)
                    self.owners.discard(owner)

    async def _work(self):
        while True:
            if not self.queue:
                self.available.clear()
                try:
                    await asyncio.wait_for(self.available.wait(), self.settings.idle_seconds)
                except TimeoutError:
                    await self._stop_process()
                    continue
            if not self.queue:
                continue
            item = self.queue.popleft()
            self.active = item
            self.metrics["last_wait_ms"] = round((time.monotonic() - item.submitted) * 1000, 2)
            self.active_task = asyncio.create_task(self._analyze(item.payload))
            try:
                result = await self.active_task
                self.metrics["completed"] += 1
                if not item.future.done():
                    item.future.set_result(result)
            except asyncio.CancelledError:
                if not item.future.done():
                    item.future.set_exception(unavailable())
                if self.closed:
                    raise
            except GoError as exc:
                self.metrics["failed"] += 1
                if not item.future.done():
                    item.future.set_exception(GoError(exc.code, exc.message, exc.status, exc.retry_after))
            except Exception:
                self.logger.exception("Unexpected analysis failure")
                self.metrics["failed"] += 1
                await self._stop_process()
                if not item.future.done():
                    item.future.set_exception(unavailable())
            finally:
                self.active = self.active_task = None
                self.owners.discard(item.owner)

    async def _analyze(self, payload):
        await self._ensure_process()
        start = time.monotonic()
        result = await self._call(payload, self.settings.analysis_timeout)
        self.metrics["last_analysis_ms"] = round((time.monotonic() - start) * 1000, 2)
        return result

    async def _check_memory(self):
        probe = await asyncio.create_subprocess_exec(
            "nvidia-smi", "-i", "0", "--query-gpu=memory.free", "--format=csv,noheader,nounits",
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        try:
            raw, _ = await asyncio.wait_for(probe.communicate(), 5)
            if probe.returncode or int(raw.strip()) < self.settings.min_gpu_free_mib:
                raise unavailable()
        finally:
            if probe.returncode is None:
                probe.kill()
                await probe.wait()

    async def _ensure_process(self):
        if self.ready and self.proc and self.proc.returncode is None:
            return
        if time.monotonic() < self.next_start:
            raise unavailable()
        await self._stop_process()
        try:
            await self._check_memory()
            env = {**os.environ, "CUDA_VISIBLE_DEVICES": "0",
                   "CUDA_CACHE_PATH": str(self.settings.data_dir / "cuda-cache")}
            human_args = []
            if self.settings.human_model is not None:
                if hashlib.sha256(self.settings.human_model.read_bytes()).hexdigest() != "637746e44f0efe00ad1245a50aa9bbf0716efe364c43965ead97bd6835d84ab5":
                    raise RuntimeError("Human model checksum mismatch")
                human_args = ["-human-model", str(self.settings.human_model)]
            self.proc = await asyncio.create_subprocess_exec(
                "nice", "-n", "10", str(self.settings.binary), "analysis",
                "-config", str(self.settings.config), "-model", str(self.settings.model), *human_args,
                cwd=self.settings.data_dir, env=env, start_new_session=True,
                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE, limit=2**20)
            self.metrics["starts"] += 1
            self.reader = asyncio.create_task(self._read())
            self.stderr_reader = asyncio.create_task(self._read_stderr())
            warm = await self._call(Game().analysis(), self.settings.startup_timeout)
            if not warm.get("moveInfos"):
                raise unavailable()
            self.ready = True
        except asyncio.CancelledError:
            await self._stop_process()
            raise
        except Exception:
            await self._stop_process()
            self.next_start = time.monotonic() + self.settings.restart_delay
            self.logger.exception("Engine start failed")
            raise unavailable() from None

    async def _read(self):
        try:
            while raw := await self.proc.stdout.readline():
                message = json.loads(raw)
                request_id = message.get("id")
                future = self.pending.get(request_id)
                if future is None or future.done():
                    continue
                if "error" in message:
                    self.logger.error("Engine rejected a server-generated query")
                    future.set_exception(unavailable())
                elif "warning" in message:
                    self.logger.warning("Engine reported a protocol warning")
                elif message.get("isDuringSearch") is False:
                    future.set_result(message)
        except (ValueError, TypeError):
            self.logger.exception("Invalid engine stdout")
        finally:
            self.ready = False
            for future in self.pending.values():
                if not future.done():
                    future.set_exception(unavailable())

    async def _read_stderr(self):
        while raw := await self.proc.stderr.readline():
            self.logger.info(raw.decode(errors="replace").rstrip())

    async def _send(self, payload):
        if self.proc is None or self.proc.returncode is not None:
            raise unavailable()
        self.proc.stdin.write((json.dumps(payload, separators=(",", ":")) + "\n").encode())
        await self.proc.stdin.drain()

    async def _call(self, payload, timeout):
        request_id = uuid.uuid4().hex
        future = asyncio.get_running_loop().create_future()
        self.pending[request_id] = future
        try:
            await self._send(payload | {"id": request_id})
            return await asyncio.wait_for(asyncio.shield(future), timeout)
        except (TimeoutError, asyncio.CancelledError) as exc:
            await self._cancel_query(request_id, future)
            if isinstance(exc, asyncio.CancelledError):
                raise
            raise GoError("analysis_timeout", "棋手思考时间较长，请重试本步。", 504, 2) from None
        except (BrokenPipeError, ConnectionResetError):
            await self._stop_process()
            raise unavailable() from None
        finally:
            self.pending.pop(request_id, None)
            if future.done() and not future.cancelled():
                future.exception()

    async def _cancel_query(self, request_id, future):
        try:
            await self._send({"id": uuid.uuid4().hex, "action": "terminate", "terminateId": request_id})
            await asyncio.wait_for(asyncio.shield(future), self.settings.cancel_timeout)
        except Exception:
            await self._stop_process()

    async def _stop_process(self):
        self.ready = False
        if self.proc:
            # Kill only the session created for this engine, including AppImage children.
            try:
                os.killpg(self.proc.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
            try:
                await asyncio.wait_for(self.proc.wait(), 2)
            except TimeoutError:
                try:
                    os.killpg(self.proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                await self.proc.wait()
        tasks = [t for t in (self.reader, self.stderr_reader) if t]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self.proc = self.reader = self.stderr_reader = None
