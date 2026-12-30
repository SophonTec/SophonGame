"""Run real HTTP/GPU acceptance against synthetic sessions in an isolated database."""
import asyncio
import contextlib
import fcntl
import json
import math
import os
import signal
import socket
import tempfile
import time
import uuid
from collections import Counter
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

import httpx
import uvicorn
from app.main import create_app
from app.rules import Game, coordinate, sgf_coordinate
from app.settings import Settings
from smoke import gpu, sample_vram


def percentiles(values):
    ordered = sorted(values)
    return {"samples": len(values), "p50_ms": round(ordered[math.ceil(len(values) * .5) - 1], 3),
            "p95_ms": round(ordered[math.ceil(len(values) * .95) - 1], 3)}


async def main():
    base = Settings.from_env()
    # Use the same lock as the persistent API even though this run has its own database.
    lock = (base.data_dir / "engine.lock").open("a")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    run = Path(tempfile.mkdtemp(prefix="m2-", dir=base.data_dir / "runs"))
    print(f"Evidence: {run}", flush=True)
    settings = replace(base, data_dir=run)
    app = create_app(settings)
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, log_level="warning",
                                         access_log=False, limit_concurrency=128, proxy_headers=False))
    free_before = int(gpu("memory.free"))
    start = time.perf_counter()
    serving = asyncio.create_task(server.serve(sockets=[sock]))
    monitor = None
    try:
        async with asyncio.timeout(40):
            while not server.started:
                if serving.done():
                    await serving
                    raise RuntimeError("Server exited during warmup")
                await asyncio.sleep(.02)
        engine = app.state.engine
        if not engine.ready:
            raise RuntimeError("GPU warmup failed")
        warmup_ms = (time.perf_counter() - start) * 1000
        monitor = asyncio.create_task(sample_vram(engine.proc.pid, run))
        limits = httpx.Limits(max_connections=100, max_keepalive_connections=64)
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}", timeout=35, limits=limits, trust_env=False) as client:
            headers = []
            games = []
            for _ in range(16):
                response = await client.post("/api/sessions")
                response.raise_for_status()
                auth = {"Authorization": "Bearer " + response.json()["token"]}
                headers.append(auth)
                response = await client.post("/api/games", json={"human_color": "B"},
                                             headers=auth | {"Idempotency-Key": uuid.uuid4().hex})
                response.raise_for_status()
                created = response.json()
                response = await client.post(f"/api/games/{created['id']}/moves",
                                             json={"expected_revision": 0, "move": coordinate(len(games))},
                                             headers=auth | {"Idempotency-Key": uuid.uuid4().hex})
                response.raise_for_status()
                games.append(response.json())

            reads = []
            healths = []
            async def reader(user):
                for _ in range(10):
                    t = time.perf_counter()
                    result = await client.get(f"/api/games/{games[user]['id']}", headers=headers[user])
                    result.raise_for_status()
                    reads.append((time.perf_counter() - t) * 1000)
                    t = time.perf_counter()
                    result = await client.get("/health")
                    result.raise_for_status()
                    healths.append((time.perf_counter() - t) * 1000)
            async def ai(user, game, key):
                t = time.perf_counter()
                result = await client.post(f"/api/games/{game['id']}/ai-move",
                                           json={"expected_revision": game["revision"]},
                                           headers=headers[user] | {"Idempotency-Key": key})
                return result, (time.perf_counter() - t) * 1000

            reading = [asyncio.create_task(reader(i % 16)) for i in range(32)]
            burst_start = time.perf_counter()
            responses = await asyncio.gather(*(ai(i, games[i], uuid.uuid4().hex) for i in range(16)))
            burst_ms = (time.perf_counter() - burst_start) * 1000
            await asyncio.gather(*reading)
            statuses = Counter(r.status_code for r, _ in responses)
            if set(statuses) - {200, 429} or not statuses[200] or not statuses[429]:
                raise AssertionError(f"Unexpected admission results: {statuses}")
            for response, _ in responses:
                if response.status_code == 429:
                    assert int(response.headers["retry-after"]) >= 1
            # All rejected requests can later retry the unchanged game.
            recovered = 0
            for i, (response, _) in enumerate(responses):
                if response.status_code == 429:
                    result, _ = await ai(i, games[i], uuid.uuid4().hex)
                    result.raise_for_status()
                    recovered += 1
            report = dict(utc=datetime.now(timezone.utc).isoformat(), gpu=gpu("name"), driver=gpu("driver_version"),
                          model=base.model.name, visits=32, concurrency=1, waiting_capacity=8,
                          startup_ms=round(warmup_ms, 2), burst_users=16, burst_statuses=dict(statuses),
                          burst_total_ms=round(burst_ms, 2), retries_succeeded=recovered,
                          burst_accepted=percentiles([ms for r, ms in responses if r.status_code == 200]),
                          burst_rejected=percentiles([ms for r, ms in responses if r.status_code == 429]),
                          concurrent_reads=percentiles(reads), concurrent_health=percentiles(healths))
            print(json.dumps(report), flush=True)

            async def create(user, human):
                response = await client.post("/api/games", json={"human_color": human},
                                             headers=headers[user] | {"Idempotency-Key": uuid.uuid4().hex})
                response.raise_for_status()
                return response.json()
            game = await create(0, "W")
            count = engine.metrics["completed"]
            duplicate_key = uuid.uuid4().hex
            duplicates = await asyncio.gather(*(ai(0, game, duplicate_key) for _ in range(12)))
            assert all(r.status_code == 200 for r, _ in duplicates)
            assert all(r.json() == duplicates[0][0].json() for r, _ in duplicates)
            report["duplicate_callers"] = 12
            report["duplicate_inferences"] = engine.metrics["completed"] - count
            assert report["duplicate_inferences"] == 1

            full_games = []
            move_ms = []
            for n in range(10):
                human = "BW"[n % 2]
                view = await create(n, human)
                game = Game(human)
                while not game.finished:
                    tick = time.perf_counter()
                    if game.current_player == human:
                        answer = await engine.analyze("validation-teacher", game.analysis())
                        point = min(answer["moveInfos"], key=lambda item: item["order"])["move"]
                        action = "pass" if point == "pass" else "moves"
                        body = {"expected_revision": view["revision"]}
                        if action == "moves":
                            body["move"] = point
                        response = await client.post(f"/api/games/{view['id']}/{action}", json=body,
                                                     headers=headers[n] | {"Idempotency-Key": uuid.uuid4().hex})
                    else:
                        response, _ = await ai(n, view, uuid.uuid4().hex)
                    response.raise_for_status()
                    view = response.json()
                    game.play(view["last_move"][1])
                    assert game.view()["board"] == view["board"]
                    assert game.finished == (view["status"] == "finished")
                    move_ms.append((time.perf_counter() - tick) * 1000)
                assert game.view()["result"] == view["result"]
                history = await client.get(f"/api/games/{view['id']}/history", headers=headers[n])
                history.raise_for_status()
                assert history.json()["moves"] == game.moves
                sgf = "(;GM[1]FF[4]CA[UTF-8]SZ[9]KM[7.5]RU[Chinese]C[M2 synthetic GPU validation]"
                sgf += "".join(f";{color}[{sgf_coordinate(move)}]" for color, move in game.moves) + ")\n"
                (run / f"game-{n + 1:02}.sgf").write_text(sgf)
                full_games.append({"number": n + 1, "moves": len(game.moves), "result": view["result"]})
                print(f"Game {n + 1}/10 completed in {len(game.moves)} moves", flush=True)
            report["complete_games"] = full_games
            report["full_game_move_latency"] = percentiles(move_ms)
            report["starts_before_fault_injection"] = engine.metrics["starts"]
            assert engine.metrics["starts"] == 1
            report["before_recovery"] = engine.status()
            # Explicitly kill this test's engine process group and test the normal HTTP entrypoint again.
            before_pid = engine.proc.pid
            os.killpg(before_pid, signal.SIGKILL)
            async with asyncio.timeout(5):
                while engine.ready:
                    await asyncio.sleep(.01)
            game = await create(0, "W")
            recovered_response, recovery_ms = await ai(0, game, uuid.uuid4().hex)
            recovered_response.raise_for_status()
            assert engine.proc.pid != before_pid
            report["engine_crash_recovery_ms"] = round(recovery_ms, 2)
            report["after_recovery"] = engine.status()
            report["free_before_mib"] = free_before
            report["sqlite_bytes"] = (run / "games.sqlite3").stat().st_size
            report["wal_bytes"] = (run / "games.sqlite3-wal").stat().st_size
    finally:
        server.should_exit = True
        await serving
        if monitor:
            monitor.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await monitor
        lock.close()
    samples = (run / "gpu.csv").read_text().splitlines()[1:]
    report["katago_peak_mib"] = max(int(row.split(",")[2]) for row in samples)
    report["free_after_mib"] = int(gpu("memory.free"))
    (run / "summary.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    asyncio.run(main())
