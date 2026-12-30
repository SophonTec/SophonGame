import asyncio
import tempfile
import unittest
import uuid
from pathlib import Path

import httpx
from app.errors import GoError, unavailable
from app.main import create_app
from app.rules import Game, coordinate
from app.settings import Settings


class Peer:
    def __init__(self):
        self.cache_tag = "test-model:v1"
        self.calls = 0
        self.delay = 0
        self.move = None
        self.failure = None
        self.entered = asyncio.Event()

    async def start(self):
        pass

    async def close(self):
        pass

    def status(self):
        return {"ready": True}

    async def analyze(self, owner, payload):
        self.last_payload = payload
        self.calls += 1
        self.entered.set()
        await asyncio.sleep(self.delay)
        if self.failure:
            raise self.failure
        game = Game(board_size=payload["boardXSize"], initial_stones=payload.get("initialStones"), initial_player=payload.get("initialPlayer", "B"))
        for _, move in payload["moves"]:
            game.play(move)
        candidates = ["pass"]
        for p in range(game.size ** 2):
            try:
                game.position.play(game.current_player, coordinate(p, game.size), game.seen)
                candidates.insert(0, coordinate(p, game.size))
                break
            except GoError:
                pass
        return {"isDuringSearch": False, "turnNumber": len(game.moves),
                "rootInfo": {"currentPlayer": game.current_player, "scoreLead": 3.5},
                "humanPolicy": [1 / (game.size ** 2 + 1)] * (game.size ** 2 + 1),
                "moveInfos": [{"move": self.move or candidates[0], "order": 0, "scoreLead": 3.5, "winrate": .6, "pv": []}]}


class ApiTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.directory = tempfile.TemporaryDirectory()
        path = Path(self.directory.name)
        self.settings = Settings(path, path, path, path)
        self.peer = Peer()
        await self.open_app()
        response = await self.client.post("/api/sessions")
        self.assertEqual(response.status_code, 201)
        self.auth = {"Authorization": "Bearer " + response.json()["token"]}

    async def open_app(self):
        self.app = create_app(self.settings, self.peer)
        self.life = self.app.router.lifespan_context(self.app)
        await self.life.__aenter__()
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url="http://localhost")

    async def asyncTearDown(self):
        await self.client.aclose()
        await self.life.__aexit__(None, None, None)
        self.directory.cleanup()

    async def create(self, color="B"):
        result = await self.client.post("/api/games", json={"human_color": color},
                                        headers=self.auth | {"Idempotency-Key": uuid.uuid4().hex})
        self.assertEqual(result.status_code, 201, result.text)
        return result.json()

    async def action(self, game, action, key=None, **values):
        return await self.client.post(f"/api/games/{game['id']}/{action}",
                                      json={"expected_revision": game["revision"], **values},
                                      headers=self.auth | {"Idempotency-Key": key or uuid.uuid4().hex})

    async def test_gameplay_pass_undo_resign(self):
        game = await self.create()
        game = (await self.action(game, "moves", move="E5")).json()
        self.assertEqual(game["current_player"], "W")
        game = (await self.action(game, "ai-move")).json()
        game = (await self.action(game, "undo")).json()
        self.assertEqual(game["move_number"], 1)
        game = (await self.action(game, "resign")).json()
        self.assertEqual(game["result"]["winner"], "W")
        game = (await self.action(game, "undo")).json()
        self.assertEqual(game["status"], "playing")
        other = await self.create()
        other = (await self.action(other, "pass")).json()
        self.peer.move = "pass"
        other = (await self.action(other, "ai-move")).json()
        self.assertEqual(other["status"], "finished")
        self.assertEqual(other["result"]["margin"], 7.5)

    async def test_cross_owner_and_no_auth(self):
        game = await self.create()
        url = f"/api/games/{game['id']}"
        self.assertEqual((await self.client.get(url)).status_code, 401)
        session = (await self.client.post("/api/sessions")).json()
        other = {"Authorization": "Bearer " + session["token"], "Idempotency-Key": uuid.uuid4().hex}
        for path in (url, url + "/history"):
            self.assertEqual((await self.client.get(path, headers=other)).status_code, 404)
        for action in ("undo", "resign", "pass", "ai-move"):
            result = await self.client.post(url + "/" + action, json={"expected_revision": 0}, headers=other)
            self.assertEqual(result.status_code, 404)
        self.assertEqual((await self.client.get("/api/games", headers=other)).json()["games"], [])

    async def test_parallel_writes_have_one_winner(self):
        game = await self.create()
        replies = await asyncio.gather(self.action(game, "moves", move="E5"), self.action(game, "moves", move="D4"))
        self.assertEqual(sorted(r.status_code for r in replies), [200, 409])
        view = (await self.client.get(f"/api/games/{game['id']}", headers=self.auth)).json()
        self.assertEqual((view["revision"], view["move_number"]), (1, 1))

    async def test_duplicate_ai_requests_share_one_analysis_and_durable_receipt(self):
        game = await self.create("W")
        self.peer.delay = .04
        key = uuid.uuid4().hex
        replies = await asyncio.gather(*(self.action(game, "ai-move", key) for _ in range(6)))
        self.assertTrue(all(r.status_code == 200 for r in replies), [r.text for r in replies])
        self.assertEqual(self.peer.calls, 1)
        self.assertTrue(all(r.json() == replies[0].json() for r in replies))
        replay = await self.action(game, "ai-move", key)
        self.assertEqual(replay.json(), replies[0].json())
        self.assertEqual(self.peer.calls, 1)
        wrong = await self.action(game, "resign", key)
        self.assertEqual(wrong.status_code, 409)

    async def test_undo_during_analysis_discards_stale_answer(self):
        game = await self.create()
        game = (await self.action(game, "moves", move="E5")).json()
        self.peer.delay = .05
        pending = asyncio.create_task(self.action(game, "ai-move"))
        await self.peer.entered.wait()
        undo = await self.action(game, "undo")
        self.assertEqual(undo.status_code, 200)
        self.assertEqual((await pending).status_code, 409)
        view = (await self.client.get(f"/api/games/{game['id']}", headers=self.auth)).json()
        self.assertEqual(view["move_number"], 0)

    async def test_failures_do_not_consume_retry_key_or_change_game(self):
        game = await self.create("W")
        key = uuid.uuid4().hex
        self.peer.failure = unavailable()
        result = await self.action(game, "ai-move", key)
        self.assertEqual(result.status_code, 503)
        self.assertEqual(result.headers["retry-after"], "5")
        self.peer.failure = None
        self.assertEqual((await self.action(game, "ai-move", key)).status_code, 200)

    async def test_illegal_ai_move_is_rejected(self):
        game = await self.create()
        game = (await self.action(game, "moves", move="E5")).json()
        self.peer.move = "E5"
        self.assertEqual((await self.action(game, "ai-move")).status_code, 503)
        view = (await self.client.get(f"/api/games/{game['id']}", headers=self.auth)).json()
        self.assertEqual(view["revision"], 1)

    async def test_restart_preserves_session_state_and_receipt(self):
        key = uuid.uuid4().hex
        game = await self.create()
        result = await self.action(game, "moves", key, move="E5")
        await self.client.aclose()
        await self.life.__aexit__(None, None, None)
        await self.open_app()
        replay = await self.action(game, "moves", key, move="E5")
        self.assertEqual(result.json(), replay.json())
        history = (await self.client.get(f"/api/games/{game['id']}/history", headers=self.auth)).json()
        self.assertEqual(history["moves"], [["B", "E5"]])

    async def test_validation_and_diagnostics(self):
        game = await self.create()
        self.assertEqual((await self.action(game, "moves", move="I5")).status_code, 422)
        self.assertEqual((await self.action(game, "ai-move")).status_code, 409)
        reply = await self.client.post("/api/games", headers=self.auth | {"Idempotency-Key": "long-key"},
                                       json={"human_color": "B", "komi": 7.3})
        self.assertEqual(reply.status_code, 422)
        self.assertNotIn("komi", reply.text)
        self.assertNotIn("7.3", reply.text)
        self.assertEqual((await self.client.get("/internal/metrics", headers=self.auth)).status_code, 404)
        huge = await self.client.post("/api/games", content=b"x" * 8193, headers=self.auth)
        self.assertEqual(huge.status_code, 413)
        self.assertEqual((await self.client.get("/openapi.json")).status_code, 200)

    async def test_pagination(self):
        for _ in range(3):
            await self.create()
        page = (await self.client.get("/api/games?limit=2", headers=self.auth)).json()
        last = (await self.client.get(f"/api/games?limit=2&before={page['next_cursor']}", headers=self.auth)).json()
        self.assertEqual(len(page["games"]), 2)
        self.assertEqual(len(last["games"]), 1)
        self.assertIsNone(last["next_cursor"])

    async def test_one_disconnected_duplicate_keeps_other_callers(self):
        game = await self.create("W")
        self.peer.delay = .08
        key = uuid.uuid4().hex
        first = asyncio.create_task(self.action(game, "ai-move", key))
        second = asyncio.create_task(self.action(game, "ai-move", key))
        await self.peer.entered.wait()
        await asyncio.sleep(.01)
        first.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await first
        response = await second
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.peer.calls, 1)

    async def test_disconnected_last_caller_releases_analysis(self):
        game = await self.create("W")
        self.peer.delay = .2
        pending = asyncio.create_task(self.action(game, "ai-move"))
        await self.peer.entered.wait()
        pending.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await pending
        self.assertEqual(self.app.state.games.ai_games, set())
        self.assertEqual(self.app.state.games.flights, {})
        view = (await self.client.get(f"/api/games/{game['id']}", headers=self.auth)).json()
        self.assertEqual(view["revision"], 0)

    async def test_create_is_idempotent(self):
        head = self.auth | {"Idempotency-Key": uuid.uuid4().hex}
        replies = await asyncio.gather(*(self.client.post("/api/games", json={}, headers=head) for _ in range(4)))
        self.assertTrue(all(r.status_code == 201 for r in replies))
        self.assertEqual(len({r.json()["id"] for r in replies}), 1)
        self.assertEqual(len((await self.client.get("/api/games", headers=self.auth)).json()["games"]), 1)

    async def test_sizes_levels_and_atomic_takeback(self):
        for size in (9, 13, 19):
            for level in ("beginner", "practice", "challenge"):
                calls = self.peer.calls
                response = await self.client.post("/api/games", json={"board_size": size, "difficulty": level},
                    headers=self.auth | {"Idempotency-Key": uuid.uuid4().hex})
                self.assertEqual(response.status_code, 201, response.text)
                game = response.json()
                self.assertEqual(len(game["board"]), size)
                game = (await self.action(game, "moves", move="D4")).json()
                response = await self.action(game, "ai-move")
                self.assertEqual(response.status_code, 200, response.text)
                game = response.json()
                self.assertEqual(self.peer.calls - calls, 0 if level == "beginner" else 1)
                self.assertEqual(game["move_number"], 2)
                game = (await self.action(game, "takeback")).json()
                self.assertEqual(game["move_number"], 0)
                self.assertEqual(game["current_player"], "B")

    async def test_import_export_idempotency_and_access(self):
        sgf = "(;GM[1]SZ[19]KM[7.5]RU[Chinese];B[dd](;W[pp])(;W[dp]))"
        headers = self.auth | {"Idempotency-Key": uuid.uuid4().hex}
        first = await self.client.post("/api/games/import", json={"sgf": sgf}, headers=headers)
        replay = await self.client.post("/api/games/import", json={"sgf": sgf}, headers=headers)
        self.assertEqual(first.status_code, 201, first.text)
        self.assertEqual(first.json(), replay.json())
        game = first.json()
        self.assertIn("分支", game["import_note"])
        url = f"/api/games/{game['id']}"
        exported = (await self.client.get(url + "/sgf", headers=self.auth)).json()["sgf"]
        self.assertIn("SZ[19]", exported)
        other_token = (await self.client.post("/api/sessions")).json()["token"]
        other = {"Authorization": "Bearer " + other_token}
        for suffix in ("/sgf", "/replay?turn=1"):
            self.assertEqual((await self.client.get(url + suffix, headers=other)).status_code, 404)
        self.assertEqual((await self.client.post(url + "/analysis", json={"expected_revision": 0, "turn": 1}, headers=other)).status_code, 404)
        invalid = await self.client.post("/api/games/import", json={"sgf": "(" * 1000}, headers=self.auth | {"Idempotency-Key": uuid.uuid4().hex})
        self.assertEqual(invalid.status_code, 422)

    async def test_lessons_repeat_deduplicate_and_restart(self):
        catalog = (await self.client.get("/api/lessons", headers=self.auth)).json()
        self.assertGreaterEqual(len(catalog), 9)
        self.assertNotIn("answers", str(catalog))
        headers = self.auth | {"Idempotency-Key": uuid.uuid4().hex}
        for _ in range(3):
            response = await self.client.post("/api/lessons/intersections/attempts", json={"move": "E5"}, headers=headers)
            self.assertTrue(response.json()["correct"])
        await self.client.post("/api/lessons/intersections/attempts", json={"move": "A1"}, headers=self.auth | {"Idempotency-Key": uuid.uuid4().hex})
        before = (await self.client.get("/api/progress", headers=self.auth)).json()
        self.assertEqual(before, {"completed": ["intersections"], "attempts": {"intersections": 2}})
        await self.client.aclose()
        await self.life.__aexit__(None, None, None)
        await self.open_app()
        self.assertEqual((await self.client.get("/api/progress", headers=self.auth)).json(), before)

    async def test_review_cache_revision_and_model_invalidation(self):
        game = await self.create()
        game = (await self.action(game, "moves", move="E5")).json()
        response = await self.action(game, "analysis", turn=1, depth="quick")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["loss"], 0)
        self.assertEqual(self.peer.calls, 2)
        await self.action(game, "analysis", turn=1, depth="quick")
        self.assertEqual(self.peer.calls, 2)
        self.peer.cache_tag = "new-model"
        await self.action(game, "analysis", turn=1, depth="quick")
        self.assertEqual(self.peer.calls, 4)
        game = (await self.action(game, "undo")).json()
        response = await self.client.post(f"/api/games/{game['id']}/analysis", json={"expected_revision": 1, "turn": 0}, headers=self.auth)
        self.assertEqual(response.status_code, 409)
        self.assertEqual((await self.action(game, "analysis", turn=99)).status_code, 422)

    async def test_student_service_boundary_and_stable_identity(self):
        from dataclasses import replace
        await self.client.aclose()
        await self.life.__aexit__(None, None, None)
        self.settings = replace(self.settings, service_token="test-secret-only")
        await self.open_app()
        a = {"X-Go-Service-Token": "test-secret-only", "X-Go-Household": "house-a", "X-Go-Student": "student-a"}
        b = a | {"X-Go-Student": "student-b"}
        c = a | {"X-Go-Household": "house-b"}
        self.assertEqual((await self.client.get("/api/games", headers=a | {"X-Go-Service-Token": "wrong"})).status_code, 401)
        identities = [(await self.client.post("/api/sessions", headers=h)).json() for h in (a, b, c, a)]
        self.assertEqual(identities[0], identities[3])
        self.assertEqual(len({x["scope"] for x in identities}), 3)
        self.assertNotIn("token", identities[0])
        game = (await self.client.post("/api/games", json={}, headers=a | {"Idempotency-Key": uuid.uuid4().hex})).json()
        self.assertEqual((await self.client.get(f"/api/games/{game['id']}", headers=b)).status_code, 404)
        self.assertEqual((await self.client.get(f"/api/games/{game['id']}", headers=c)).status_code, 404)
        await self.client.aclose()
        await self.life.__aexit__(None, None, None)
        await self.open_app()
        response = await self.client.get(f"/api/games/{game['id']}", headers=a)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["cache-control"], "private, no-store")

    async def test_handicap_ai_first_replay_undo_export_and_restart(self):
        body = {"human_color": "B", "board_size": 19, "difficulty": "practice", "handicap": 4, "komi": -10.5}
        headers = self.auth | {"Idempotency-Key": uuid.uuid4().hex}
        response = await self.client.post("/api/games", json=body, headers=headers)
        self.assertEqual(response.status_code, 201, response.text)
        start = response.json()
        self.assertEqual((await self.client.post("/api/games", json=body, headers=headers)).json(), start)
        self.assertEqual((await self.client.post("/api/games", json=body | {"handicap": 6}, headers=headers)).status_code, 409)
        self.assertEqual(start["current_player"], "W")
        self.assertEqual(start["handicap"], 4)
        self.assertEqual((await self.action(start, "moves", move="K10")).status_code, 409)
        game = (await self.action(start, "ai-move")).json()
        self.assertEqual(self.peer.last_payload["komi"], -10.5)
        self.assertEqual(len(self.peer.last_payload["initialStones"]), 4)
        self.assertEqual(self.peer.last_payload["overrideSettings"], {"humanSLProfile": "rank_4d"})
        game = (await self.action(game, "moves", move="K10")).json()
        game = (await self.action(game, "ai-move")).json()
        game = (await self.action(game, "takeback")).json()
        self.assertEqual(game["move_number"], 1)
        url = "/api/games/" + game["id"]
        replay = (await self.client.get(url + "/replay?turn=0", headers=self.auth)).json()
        self.assertEqual(replay["board"], start["board"])
        self.assertEqual(replay["handicap"], 4)
        await self.action(game, "analysis", turn=0, depth="quick")
        self.assertEqual(self.peer.last_payload["initialPlayer"], "W")
        self.assertEqual(self.peer.last_payload["komi"], -10.5)
        sgf = (await self.client.get(url + "/sgf", headers=self.auth)).json()["sgf"]
        self.assertIn("HA[4]", sgf)
        self.assertIn("KM[-10.5]", sgf)
        self.assertIn("PL[W]", sgf)
        await self.client.aclose()
        await self.life.__aexit__(None, None, None)
        await self.open_app()
        self.assertEqual((await self.client.get(url, headers=self.auth)).json(), game)

    async def test_handicap_and_komi_request_validation(self):
        for body in ({"handicap": True}, {"handicap": 1}, {"handicap": 3}, {"handicap": 10},
                     {"handicap": 4, "human_color": "W"}, {"komi": -50.5}, {"komi": 50.5}, {"komi": 0.25},
                     {"handicap": 2, "initial_stones": [["B", "K10"]]}):
            response = await self.client.post("/api/games", json=body, headers=self.auth | {"Idempotency-Key": uuid.uuid4().hex})
            self.assertEqual(response.status_code, 422, response.text)
        response = await self.client.post("/api/games", json={"handicap": 2}, headers=self.auth | {"Idempotency-Key": uuid.uuid4().hex})
        self.assertEqual(response.json()["komi"], 0.5)
