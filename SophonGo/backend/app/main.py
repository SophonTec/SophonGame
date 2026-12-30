import asyncio
import hmac
import ipaddress
import time
from collections import OrderedDict
from contextlib import asynccontextmanager
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, Header, Query, Request
from fastapi import Path as PathParam
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import lessons
from .engine import KataGo
from .errors import GoError
from .service import Games
from .settings import Settings
from .sgf import export as export_sgf
from .store import Store


class LimitedBody:
    """Bound request parsing before JSON decoding, including chunked requests."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        chunks = []
        size = 0
        while True:
            try:
                message = await asyncio.wait_for(receive(), 10)
            except TimeoutError:
                return await JSONResponse({"message": "请求等待超时，请重试。"}, 408)(scope, receive, send)
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            size += len(chunk)
            limit = 65536 if scope["path"].endswith("/games/import") else 8192
            if size > limit:
                return await JSONResponse({"message": "提交的内容过长。"}, 413)(scope, receive, send)
            chunks.append(chunk)
            if not message.get("more_body", False):
                break
        buffered = {"type": "http.request", "body": b"".join(chunks), "more_body": False}
        async def read():
            nonlocal buffered
            if buffered is not None:
                message, buffered = buffered, None
                return message
            return await receive()
        await self.app(scope, read, send)


class NewGame(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)
    human_color: Literal["B", "W"] = "B"
    board_size: Literal[9, 13, 19] = 9
    difficulty: Literal["beginner", "practice", "challenge"] = "challenge"
    komi: float | None = Field(default=None, ge=-50, le=50)
    handicap: int = Field(default=0, ge=0, le=9)

    @field_validator("komi")
    @classmethod
    def half_point(cls, value):
        if value is not None and value * 2 != round(value * 2):
            raise ValueError("Komi must be a half-integer")
        return value


class Revision(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    expected_revision: int = Field(ge=0)


class Move(Revision):
    move: str = Field(pattern=r"^[A-HJ-T](?:[1-9]|1[0-9])$")


class ImportGame(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sgf: str = Field(max_length=60000)


class Analysis(Revision):
    turn: int = Field(ge=0, le=1024)
    depth: Literal["quick", "deep"] = "quick"


class Answer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    move: str = Field(pattern=r"^[A-HJ-T](?:[1-9]|1[0-9])$")


Key = Annotated[str, Header(alias="Idempotency-Key", min_length=8, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")]


async def with_disconnect(request, operation):
    """A disconnected caller stops waiting; coalesced callers retain shared work."""
    async def disconnected():
        while not await request.is_disconnected():
            await asyncio.sleep(0.1)
    task = asyncio.create_task(operation)
    watcher = asyncio.create_task(disconnected())
    try:
        done, _ = await asyncio.wait((task, watcher), return_when=asyncio.FIRST_COMPLETED)
        if task in done:
            return await task
        raise GoError("disconnected", "连接已断开，请重新获取棋局。", 499)
    finally:
        for pending in (task, watcher):
            if not pending.done():
                pending.cancel()
        await asyncio.gather(task, watcher, return_exceptions=True)


def create_app(settings: Settings | None = None, engine=None) -> FastAPI:
    settings = settings or Settings.from_env()
    @asynccontextmanager
    async def lifespan(app):
        app.state.store = Store(settings.data_dir / "games.sqlite3")
        app.state.engine = engine or KataGo(settings)
        app.state.games = Games(app.state.store, app.state.engine)
        try:
            await app.state.engine.start()
            yield
        finally:
            await app.state.games.close()
            await app.state.engine.close()
            await app.state.store.close()

    app = FastAPI(title="Sophon Go", version="0.5.0", lifespan=lifespan)
    app.add_middleware(LimitedBody)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "[::1]"])
    bearer = HTTPBearer(auto_error=False)
    admissions = OrderedDict()
    actor_writes = OrderedDict()

    def admit(bucket, identity, limit):
        now = time.monotonic()
        while bucket and next(iter(bucket.values()))[0] < now - 60:
            bucket.popitem(last=False)
        window, count = bucket.get(identity, (now, 0))
        if count >= limit or (len(bucket) >= 4096 and identity not in bucket):
            raise GoError("rate_limit", "操作较多，请稍后重试。", 429, max(1, int(61 - (now - window))))
        bucket[identity] = (window, count + 1)

    async def student_actor(request: Request):
        token = request.headers.get("X-Go-Service-Token", "")
        if settings.service_token and hmac.compare_digest(token, settings.service_token):
            household = request.headers.get("X-Go-Household", "")
            student = request.headers.get("X-Go-Student", "")
            if not household or not student or len(household) > 128 or len(student) > 128:
                raise GoError("unauthorized", "请重新验证学生身份。", 401)
            return await request.app.state.store.student_owner(household, student)
        return None

    async def owner(request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        student = await student_actor(request)
        if student:
            if request.method == "POST":
                admit(actor_writes, student, 240)
            return student
        if credentials is None or len(credentials.credentials) > 128:
            raise GoError("unauthorized", "请先开启本设备的围棋会话。", 401)
        actor = await request.app.state.store.authenticate(credentials.credentials)
        if request.method == "POST":
            admit(actor_writes, actor, 240)
        return actor
    Actor = Annotated[str, Depends(owner)]

    @app.exception_handler(GoError)
    async def expected_error(request, exc):
        headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else {}
        return JSONResponse({"error": {"code": exc.code, "message": exc.message}}, exc.status, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request, exc):
        return JSONResponse({"error": {"code": "invalid_input", "message": "请检查输入后重试。"}}, 422)

    @app.exception_handler(Exception)
    async def unexpected_error(request, exc):
        return JSONResponse({"error": {"code": "internal_error", "message": "操作暂时未完成，请刷新棋局后重试。"}}, 500)

    @app.middleware("http")
    async def response_policy(request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "private, no-store"
        return response

    @app.get("/healthz", include_in_schema=False)
    @app.get("/health")
    async def health():
        return {"status": "ok", "ai_ready": app.state.engine.status()["ready"]}

    @app.get("/internal/metrics", include_in_schema=False)
    async def metrics(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        supplied = credentials.credentials if credentials else ""
        if not settings.operations_token or not hmac.compare_digest(supplied, settings.operations_token):
            raise GoError("not_found", "没有找到页面。", 404)
        return app.state.engine.status()

    @app.post("/api/sessions", status_code=201)
    async def session(request: Request):
        student = await student_actor(request)
        if student:
            return {"scope": student, "mode": "student"}
        address = request.client.host
        # This loopback listener is reached through the existing Cloudflare Tunnel.
        # The edge owns CF-Connecting-IP; never trust the caller's X-Forwarded-For.
        if address in ("127.0.0.1", "::1") and request.headers.get("CF-Connecting-IP"):
            try:
                address = str(ipaddress.ip_address(request.headers["CF-Connecting-IP"]))
            except ValueError:
                raise GoError("invalid_input", "连接信息无法验证，请重试。", 400) from None
        admit(admissions, address, 60)
        return await app.state.store.new_session()

    @app.post("/api/games", status_code=201)
    async def create(body: NewGame, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "create", **body.model_dump())

    @app.get("/api/games")
    async def listing(actor: Actor, before: Annotated[int, Query(ge=1)] = 2**63 - 1,
                      limit: Annotated[int, Query(ge=1, le=50)] = 20):
        return await app.state.store.list_games(actor, before, limit)

    @app.post("/api/games/import", status_code=201)
    async def import_game(body: ImportGame, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "import", sgf=body.sgf)

    @app.get("/api/lessons")
    async def lesson_list(actor: Actor):
        return [lessons.public(item) for item in lessons.LESSONS]

    @app.post("/api/lessons/{lesson_id}/attempts")
    async def attempt(lesson_id: str, body: Answer, actor: Actor, key: Key):
        result = lessons.attempt(lesson_id, body.move)
        return await app.state.store.lesson_attempt(actor, key, lesson_id, body.move, result)

    @app.get("/api/progress")
    async def progress(actor: Actor):
        return await app.state.store.progress(actor)

    @app.get("/api/games/{game_id}/replay")
    async def replay(game_id: str, actor: Actor, turn: Annotated[int, Query(ge=0)] = 0):
        game, revision = await app.state.store.replay(actor, game_id, turn)
        return game.view() | {"id": game_id, "revision": revision}

    @app.get("/api/games/{game_id}/sgf")
    async def sgf(game_id: str, actor: Actor):
        game, _ = await app.state.store.load(actor, game_id)
        return {"sgf": export_sgf(game), "filename": f"SophonGo-{game.size}x{game.size}.sgf"}

    @app.post("/api/games/{game_id}/analysis")
    async def analyze(request: Request, game_id: str, body: Analysis, actor: Actor):
        return await with_disconnect(request, app.state.games.review(actor, game_id, body.expected_revision, body.turn, body.depth))

    @app.get("/api/games/{game_id}")
    async def get(game_id: str, actor: Actor):
        return await app.state.store.get(actor, game_id)

    @app.get("/api/games/{game_id}/history")
    async def history(game_id: str, actor: Actor):
        return await app.state.store.history(actor, game_id)

    @app.post("/api/games/{game_id}/moves")
    async def play(game_id: str, body: Move, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "moves", game_id, **body.model_dump())

    @app.post("/api/games/{game_id}/ai-move")
    async def ai(request: Request, game_id: str, body: Revision, actor: Actor, key: Key):
        return await with_disconnect(request, app.state.games.command(actor, key, "ai-move", game_id, **body.model_dump()))

    @app.post("/api/games/{game_id}/pass")
    async def passing(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "pass", game_id, **body.model_dump())

    @app.post("/api/games/{game_id}/undo")
    async def undo(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "undo", game_id, **body.model_dump())

    @app.post("/api/games/{game_id}/takeback")
    async def takeback(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "takeback", game_id, **body.model_dump())

    @app.post("/api/games/{game_id}/resign")
    async def resign(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "resign", game_id, **body.model_dump())

    if settings.frontend_dir and settings.frontend_dir.is_dir():
        # Load the immutable shell once; nested pages need root-relative assets.
        # Keep the root shell relative for the authenticated Home asset proxy.
        shell = (settings.frontend_dir / "index.html").read_text()
        page_headers = {"Cache-Control": "no-store", "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' https://boardgame.sophontex.com; frame-ancestors 'self'; base-uri 'none'; object-src 'none'; form-action 'none'"}

        @app.get("/", include_in_schema=False)
        async def index_page():
            return HTMLResponse(shell, headers=page_headers)

        @app.get("/learn", include_in_schema=False)
        @app.get("/games", include_in_schema=False)
        async def section_page():
            return HTMLResponse(shell.replace('="./assets/', '="/assets/'), headers=page_headers)

        @app.get("/play/{game_id}", include_in_schema=False)
        @app.get("/review/{game_id}", include_in_schema=False)
        async def game_page(game_id: Annotated[str, PathParam(pattern=r"^[a-f0-9]{32}$")]):
            return await section_page()

        @app.get("/favicon.ico", include_in_schema=False)
        async def favicon():
            return Response(status_code=204)

        app.mount("/assets", StaticFiles(directory=settings.frontend_dir / "assets"), name="assets")
    return app
