"""Measure one local CUDA Analysis Engine. Standard library only, no HTTP listener."""
import asyncio
import json
import math
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

from fixtures import CASES, check_final, query


def gpu(field):
    return subprocess.check_output(
        ["nvidia-smi", "-i", "0", f"--query-gpu={field}", "--format=csv,noheader,nounits"],
        text=True, timeout=5).strip()


def belongs_to(pid, group):
    try:
        return os.getpgid(pid) == group
    except ProcessLookupError:
        return False


async def sample_vram(group, directory):
    """Sample only this run's process group, including AppImage children."""
    sampler = await asyncio.create_subprocess_exec(
        "nvidia-smi", "-i", "0", "--query-compute-apps=pid,used_memory",
        "--format=csv,noheader,nounits", "--loop-ms=100", stdout=asyncio.subprocess.PIPE)
    try:
        with (directory / "gpu.csv").open("w", buffering=1) as log:
            log.write("monotonic_s,pid,used_mib\n")
            while line := await sampler.stdout.readline():
                pid, used = [x.strip() for x in line.decode().split(",")]
                if pid.isdigit() and used.isdigit() and belongs_to(int(pid), group):
                    log.write(f"{time.monotonic():.6f},{pid},{used}\n")
    finally:
        if sampler.returncode is None:
            sampler.terminate()
        await sampler.wait()


async def exchange(proc, request, queries, replies):
    line = json.dumps(request, separators=(",", ":")) + "\n"
    queries.write(line)
    start = time.perf_counter()
    proc.stdin.write(line.encode())
    await proc.stdin.drain()
    while raw := await proc.stdout.readline():
        elapsed = (time.perf_counter() - start) * 1000
        replies.write(raw.decode())
        reply = json.loads(raw)
        if reply.get("id") != request["id"] or "error" in reply or "warning" in reply:
            raise ValueError(f"Unexpected protocol response: {reply}")
        if not reply.get("isDuringSearch"):
            return reply, elapsed
    raise RuntimeError("KataGo closed stdout; inspect stderr.log")


async def run(directory, stderr, queries, replies):
    free = int(gpu("memory.free"))
    if free < 4096:
        raise RuntimeError(f"GPU 0 has {free} MiB free; retry when at least 4096 MiB is free")
    binary = os.environ["KATAGO_BIN"]
    version = subprocess.check_output([binary, "version"], text=True, timeout=15)
    (directory / "version.txt").write_text(version)
    if "Using CUDA backend" not in version:
        raise RuntimeError("Expected CUDA build")
    records = []
    started = time.perf_counter()
    human_model = os.environ.get("KATAGO_HUMAN_MODEL")
    human_args = ["-human-model", human_model] if human_model else []
    proc = await asyncio.create_subprocess_exec(
        binary, "analysis", "-config", os.environ["KATAGO_CONFIG"], "-model", os.environ["KATAGO_MODEL"], *human_args,
        cwd=directory, start_new_session=True, stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE, stderr=stderr, limit=2**20)
    monitor = asyncio.create_task(sample_vram(proc.pid, directory))
    try:
        for cycle in range(6):
            for case in CASES:
                request = query(case, f"{case}-{cycle}")
                if human_model:
                    request |= {"includePolicy": True, "overrideSettings": {"humanSLProfile": "rank_4d"}}
                if records:
                    clear = dict(id="clear-" + request["id"], action="clear_cache")
                    ack, _ = await asyncio.wait_for(exchange(proc, clear, queries, replies), 10)
                    if ack != clear:
                        raise ValueError("Cache clearing failed")
                reply, ms = await asyncio.wait_for(exchange(proc, request, queries, replies), 45)
                if human_model and len(reply.get("humanPolicy", [])) != request["boardXSize"] * request["boardYSize"] + 1:
                    raise RuntimeError("Human policy was not returned")
                if not records:
                    first_done = time.perf_counter()
                    cold_ms = (first_done - started) * 1000
                points = check_final(case, request, reply)
                records.append(dict(id=request["id"], best=points[0], candidates=len(points),
                                    visits=reply["rootInfo"]["visits"], latency_ms=round(ms, 3)))
        warm_wall_s = time.perf_counter() - first_done
        proc.stdin.close()
        if await asyncio.wait_for(proc.wait(), 10) != 0:
            raise RuntimeError("KataGo failed; inspect stderr.log")
    finally:
        if proc.returncode is None:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            await proc.wait()
        monitor.cancel()
        try:
            await monitor
        except asyncio.CancelledError:
            pass
    log = (directory / "stderr.log").read_text()
    if "Cuda backend thread 0: Found GPU" not in log or not re.search(r"GPU 0 finishing, processed [1-9]\d* rows", log):
        raise RuntimeError("Missing GPU execution evidence")
    samples = (directory / "gpu.csv").read_text().splitlines()[1:]
    if not samples:
        raise RuntimeError("No per-process VRAM samples")
    warm = sorted(x["latency_ms"] for x in records[1:])
    def rank(p):
        return warm[math.ceil(len(warm) * p) - 1]
    return dict(utc=datetime.now(timezone.utc).isoformat(), gpu=gpu("name"), driver=gpu("driver_version"),
                engine=version.splitlines()[0], model=Path(os.environ["KATAGO_MODEL"]).name,
                concurrency=1, max_visits=32, warm_samples=len(warm), cold_ms=round(cold_ms, 2),
                warm_p50_ms=rank(.50), warm_p95_ms=rank(.95),
                warm_requests_per_wall_second=round(len(warm) / warm_wall_s, 2),
                warm_requests_per_analysis_second=round(len(warm)*1000 / sum(warm), 2),
                free_before_mib=free, free_after_mib=int(gpu("memory.free")),
                katago_sampled_peak_mib=max(int(s.split(",")[2]) for s in samples), requests=records)


def main():
    directory = Path(tempfile.mkdtemp(prefix="m1-", dir=sys.argv[1])).resolve()
    print(f"Evidence: {directory}", flush=True)
    with ((directory / "stderr.log").open("wb") as err,
          (directory / "requests.jsonl").open("w", buffering=1) as req,
          (directory / "responses.jsonl").open("w", buffering=1) as res):
        report = asyncio.run(run(directory, err, req, res))
    (directory / "summary.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({k: v for k, v in report.items() if k != "requests"}, indent=2))


if __name__ == "__main__":
    main()
