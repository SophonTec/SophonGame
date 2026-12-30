#!/usr/bin/env python3
"""Protocol peer for deterministic timeout, cancellation, crash and recovery tests."""
import asyncio
import json
import os
import sys


def send(data):
    print(json.dumps(data), flush=True)


async def main():
    reader = asyncio.StreamReader()
    await asyncio.get_running_loop().connect_read_pipe(lambda: asyncio.StreamReaderProtocol(reader), sys.stdin)
    tasks = {}
    async def respond(query):
        kind = query.get("test_mode")
        if kind == "crash":
            os._exit(7)
        if kind == "bad_json":
            print("broken stdout", flush=True)
            return
        if kind == "intermediate":
            send({"id": query["id"], "isDuringSearch": True})
        try:
            await asyncio.sleep(query.get("delay", 0.005))
        except asyncio.CancelledError:
            send({"id": query["id"], "isDuringSearch": False, "noResults": True})
            return
        send({"id": query["id"], "isDuringSearch": False, "turnNumber": len(query.get("moves", [])),
              "rootInfo": {"currentPlayer": "BW"[len(query.get("moves", [])) % 2], "visits": 32},
              "moveInfos": [{"move": "E5", "order": 0}]})
    while raw := await reader.readline():
        query = json.loads(raw)
        if query.get("action") == "terminate":
            pair = tasks.get(query["terminateId"])
            if pair and pair[1] != "ignore_terminate":
                pair[0].cancel()
            send(query)
        else:
            tasks[query["id"]] = (asyncio.create_task(respond(query)), query.get("test_mode"))


asyncio.run(main())
