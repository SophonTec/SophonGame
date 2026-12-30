import tempfile
import unittest
import uuid
from pathlib import Path

import chess
from app.main import create_app
from app.settings import Settings
from fastapi.testclient import TestClient


class LegalEngine:
    async def start(self):
        self.started = True

    async def close(self):
        pass

    def status(self):
        return {'ready': True}

    async def analyze(self, owner, position, limits, **kwargs):
        self.last_search = (position, limits, kwargs)
        chunks = position.removeprefix('position fen ').split(' moves ')
        board = chess.Board(chunks[0])
        if len(chunks) > 1:
            for move in chunks[1].split():
                board.push_uci(move)
        return {'bestmove': next(iter(board.legal_moves)).uci()}


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        settings = Settings(Path(self.tmp.name), Path('/unused'), service_token='test-only-service-token')
        self.client = TestClient(create_app(settings, LegalEngine()), base_url='http://127.0.0.1')
        self.client.__enter__()
        self.token = self.client.post('/api/v1/sessions').json()['token']
        self.headers = {'Authorization': 'Bearer '+self.token}

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.tmp.cleanup()

    def post(self, path, body, key=None):
        return self.client.post('/api/v1/'+path, json=body, headers=self.headers | {'Idempotency-Key': key or uuid.uuid4().hex})

    def test_game_ownership_cas_idempotency_and_undo(self):
        game = self.post('games', {}, 'create-game').json()
        self.assertEqual(self.post('games', {}, 'create-game').json(), game)
        path = 'games/'+game['id']
        self.assertEqual(self.client.get('/api/v1/'+path).status_code, 401)
        other = self.client.post('/api/v1/sessions').json()['token']
        self.assertEqual(self.client.get('/api/v1/'+path, headers={'Authorization':'Bearer '+other}).status_code, 404)
        moved = self.post(path+'/moves', {'move':'e2e4','expected_revision':0}, 'human-move').json()
        self.assertEqual(moved['revision'], 1)
        self.assertEqual(self.post(path+'/moves', {'move':'e2e4','expected_revision':0}, 'human-move').json(), moved)
        self.assertEqual(self.post(path+'/moves', {'move':'d2d4','expected_revision':0}).status_code, 409)
        ai = self.post(path+'/ai-move', {'expected_revision':1}).json()
        self.assertEqual(len(ai['moves']), 2)
        undone = self.post(path+'/undo', {'expected_revision':2}).json()
        self.assertEqual(undone['moves'], [])
        self.assertEqual(self.post(path+'/moves', {'move':'e2e5','expected_revision':3}).status_code, 422)
        self.assertEqual(self.post(path+'/moves', {'move':'e2e4','expected_revision':3,'fen':'forged'}).status_code, 422)
        self.assertEqual(self.post(path+'/moves', {'move':'e2e4','expected_revision':True}).status_code, 422)
        self.assertEqual(self.post(path+'/claim-draw', {'expected_revision':3}).status_code, 409)
        restarted = self.post(path+'/restart', {'expected_revision':3}).json()
        self.assertNotEqual(restarted['id'], game['id'])
        listing = self.client.get('/api/v1/games', headers=self.headers).json()
        self.assertEqual(len(listing['games']), 2)

    def test_student_identity_and_health(self):
        h = {'X-Chess-Service-Token':'test-only-service-token','X-Chess-Household':'household','X-Chess-Student':'student-a'}
        a = self.client.post('/api/v1/sessions', headers=h).json()
        b = self.client.post('/api/v1/sessions', headers=h | {'X-Chess-Student':'student-b'}).json()
        self.assertNotEqual(a['scope'], b['scope'])
        self.assertEqual(self.client.get('/health/ready').status_code, 200)
        self.assertEqual(self.client.get('/internal/metrics').status_code, 404)
        self.assertEqual(self.client.get('/health/live', headers={'Host':'evil.invalid'}).status_code, 400)

    def test_storage_survives_restart(self):
        game = self.post('games', {}).json()
        self.client.__exit__(None, None, None)
        self.client.__enter__()
        response = self.client.get('/api/v1/games/'+game['id'], headers=self.headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), game)

    def test_handicap_play_replay_restart_and_saved_conditions(self):
        from app.handicap import PRESETS
        for preset in PRESETS:
            for color in ("w", "b"):
                with self.subTest(preset=preset, color=color):
                    body = {"human_color": color, "difficulty": "practice", "handicap": preset}
                    key = uuid.uuid4().hex
                    response = self.post("games", body, key)
                    self.assertEqual(response.status_code, 201, response.text)
                    game = response.json()
                    initial = game["fen"]
                    self.assertEqual(game["handicap"], preset)
                    self.assertEqual(self.post("games", body, key).json(), game)
                    other = "none" if preset != "none" else next(p for p in PRESETS if p != "none")
                    self.assertEqual(self.post("games", body | {"handicap": other}, key).status_code, 409)
                    path = "games/" + game["id"]
                    if color == "b":
                        game = self.post(path + "/ai-move", {"expected_revision": game["revision"]}).json()
                    game = self.post(path + "/moves", {"expected_revision": game["revision"], "move": game["legal_moves"][0]}).json()
                    game = self.post(path + "/ai-move", {"expected_revision": game["revision"]}).json()
                    self.assertEqual(game["handicap"], preset)
                    position, limits, strength = self.client.app.state.engine.last_search
                    self.assertTrue(position.startswith("position fen " + initial))
                    self.assertEqual(limits, {"movetime": 600})
                    self.assertEqual(strength["elo"], 2500)
                    self.assertEqual(strength["skill"], 20)
                    replay = self.client.get("/api/v1/" + path + "/replay?turn=0", headers=self.headers).json()
                    self.assertEqual(replay["fen"], initial)
                    self.assertEqual(replay["handicap"], preset)
                    exported = self.client.get("/api/v1/" + path + "/export", headers=self.headers).json()["content"]
                    self.assertIn(preset, exported)
                    game = self.post(path + "/undo", {"expected_revision": game["revision"]}).json()
                    restarted = self.post(path + "/restart", {"expected_revision": game["revision"]}).json()
                    self.assertEqual(restarted["fen"], initial)
                    self.assertEqual(restarted["handicap"], preset)
                    self.assertNotEqual(restarted["id"], game["id"])
        self.client.__exit__(None, None, None)
        self.client.__enter__()
        persisted = self.client.get("/api/v1/games/" + restarted["id"], headers=self.headers).json()
        self.assertEqual(persisted, restarted)

    def test_handicap_request_rejects_arbitrary_positions_and_pieces(self):
        for body in ({"handicap": "king"}, {"handicap": True}, {"handicap": 2},
                     {"handicap": "none", "initial_fen": "forged"}):
            self.assertEqual(self.post("games", body).status_code, 422)
