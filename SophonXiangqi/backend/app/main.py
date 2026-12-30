import asyncio
import fcntl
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
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import lessons
from .analysis import Analysis, ReviewQueue
from .errors import GameError
from .service import Games
from .settings import Settings
from .store import Store
from .xiangqi_engine import XiangqiEngine


class LimitedConcurrency:
    """Cap HTTP work before body parsing and the SQLite executor queue."""

    def __init__(self, app):
        self.app = app
        self.active = 0

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"].startswith("/health/"):
            return await self.app(scope, receive, send)
        if self.active >= 64:
            return await JSONResponse(
                {"error": {"message": "当前等待的人较多，请稍后重试。"}}, 429, headers={"Retry-After": "2"}
            )(scope, receive, send)
        self.active += 1
        try:
            await self.app(scope, receive, send)
        finally:
            self.active -= 1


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
    model_config = ConfigDict(extra="forbid", strict=True)
    variant: Literal["xiangqi"] = "xiangqi"
    human_color: Literal["w", "b"] = "w"
    difficulty: Literal["beginner", "practice", "challenge"] = "beginner"
    handicap: Literal["none", "horse", "two_horses", "rook"] = "none"


class Revision(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    expected_revision: int = Field(ge=0)


class Move(Revision):
    move: str = Field(pattern=r"^[a-i][0-9][a-i][0-9]$")


class Answer(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    move: str = Field(min_length=4, max_length=5)


class DrawClaim(Revision):
    move: str | None = Field(default=None, pattern=r"^[a-i][0-9][a-i][0-9]$")


Key = Annotated[
    str, Header(alias="Idempotency-Key", min_length=8, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")
]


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
        raise GameError("disconnected", "连接已断开，请重新获取棋局。", 499)
    finally:
        for pending in (task, watcher):
            if not pending.done():
                pending.cancel()
        await asyncio.gather(task, watcher, return_exceptions=True)


def create_app(settings: Settings | None = None, engine=None) -> FastAPI:
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app):
        settings.data_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
        settings.data_dir.chmod(0o700)
        lock = (settings.data_dir / "api.lock").open("a")
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            lock.close()
            raise RuntimeError("This data directory is already served by another process") from None
        lessons.validate()
        app.state.store = Store(settings.data_dir / "games.sqlite3")
        app.state.engine = engine or XiangqiEngine(settings.binary, settings.data_dir / "engine-work")
        app.state.games = Games(app.state.store, app.state.engine, settings.metadata)
        await app.state.store.maintenance()
        app.state.analysis = Analysis(app.state.store, app.state.engine, settings.metadata)
        app.state.reviews = ReviewQueue(app.state.store, app.state.analysis)
        try:
            await app.state.engine.start()
            await app.state.reviews.start()

            async def maintenance_loop():
                while True:
                    await asyncio.sleep(3600)
                    try:
                        await app.state.store.maintenance()
                    except GameError:
                        # Storage failures are surfaced by operation errors; retry next cycle.
                        pass

            maintenance = asyncio.create_task(maintenance_loop())
            try:
                yield
            finally:
                maintenance.cancel()
                await asyncio.gather(maintenance, return_exceptions=True)
        finally:
            await app.state.reviews.close()
            await app.state.games.close()
            await app.state.engine.close()
            await app.state.store.close()
            lock.close()

    app = FastAPI(
        title="Sophon Xiangqi",
        version="0.5.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.add_middleware(LimitedBody)
    app.add_middleware(LimitedConcurrency)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "[::1]"])
    bearer = HTTPBearer(auto_error=False)
    admissions = OrderedDict()
    actor_writes = OrderedDict()
    actor_reads = OrderedDict()

    def admit(bucket, identity, limit):
        now = time.monotonic()
        while bucket and next(iter(bucket.values()))[0] < now - 60:
            bucket.popitem(last=False)
        window, count = bucket.get(identity, (now, 0))
        if count >= limit or (len(bucket) >= 4096 and identity not in bucket):
            raise GameError("rate_limit", "操作较多，请稍后重试。", 429, max(1, int(61 - (now - window))))
        bucket[identity] = (window, count + 1)

    async def student_actor(request: Request):
        token = request.headers.get("X-Xiangqi-Service-Token", "")
        if settings.service_token and hmac.compare_digest(token, settings.service_token):
            household = request.headers.get("X-Xiangqi-Household", "")
            student = request.headers.get("X-Xiangqi-Student", "")
            if not household or not student or len(household) > 128 or len(student) > 128:
                raise GameError("unauthorized", "请重新验证学生身份。", 401)
            return await request.app.state.store.student_owner(household, student)
        return None

    async def owner(
        request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
    ):
        student = await student_actor(request)
        if student:
            if request.method == "POST":
                admit(actor_writes, student, 240)
            else:
                admit(actor_reads, student, 600)
            return student
        if credentials is None or len(credentials.credentials) > 128:
            raise GameError("unauthorized", "请先开启本设备的中国象棋会话。", 401)
        actor = await request.app.state.store.authenticate(credentials.credentials)
        if request.method == "POST":
            admit(actor_writes, actor, 240)
        else:
            admit(actor_reads, actor, 600)
        return actor

    Actor = Annotated[str, Depends(owner)]

    @app.exception_handler(GameError)
    async def expected_error(request, exc):
        headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else {}
        return JSONResponse(
            {"error": {"code": exc.code, "message": exc.message}}, exc.status, headers=headers
        )

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request, exc):
        return JSONResponse({"error": {"code": "invalid_input", "message": "请检查输入后重试。"}}, 422)

    @app.exception_handler(Exception)
    async def unexpected_error(request, exc):
        return JSONResponse(
            {"error": {"code": "internal_error", "message": "操作暂时未完成，请刷新棋局后重试。"}}, 500
        )

    @app.middleware("http")
    async def response_policy(request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        if request.url.path.startswith("/api/v1/"):
            response.headers["Cache-Control"] = "private, no-store"
        return response

    @app.get("/health/live")
    async def health():
        return {"status": "ok"}

    @app.get("/health/ready")
    async def ready():
        available = app.state.engine.status()["ready"] and app.state.reviews.status()["ready"]
        return JSONResponse({"status": "ready" if available else "unavailable"}, 200 if available else 503)

    @app.get("/internal/metrics", include_in_schema=False)
    async def metrics(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
        supplied = credentials.credentials if credentials else ""
        if not settings.operations_token or not hmac.compare_digest(supplied, settings.operations_token):
            raise GameError("not_found", "没有找到页面。", 404)
        return {"engine": app.state.engine.status(), "review": app.state.reviews.status()}

    @app.post("/api/v1/sessions", status_code=201)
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
                raise GameError("invalid_input", "连接信息无法验证，请重试。", 400) from None
        admit(admissions, address, 60)
        return await app.state.store.new_session()

    @app.post("/api/v1/games", status_code=201)
    async def create(body: NewGame, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "create", **body.model_dump())

    @app.get("/api/v1/games")
    async def listing(
        actor: Actor,
        before: Annotated[int, Query(ge=1)] = 2**63 - 1,
        limit: Annotated[int, Query(ge=1, le=50)] = 20,
    ):
        return await app.state.store.list_games(actor, before, limit)

    @app.get("/api/v1/games/{game_id}")
    async def get(game_id: str, actor: Actor):
        return await app.state.store.get(actor, game_id)

    @app.get("/api/v1/games/{game_id}/replay")
    async def replay(game_id: str, actor: Actor, turn: Annotated[int, Query(ge=0)] = 0):
        game, revision = await app.state.store.replay(actor, game_id, turn)
        return game.view() | {"id": game_id, "revision": revision}

    @app.get("/api/v1/games/{game_id}/export")
    async def export(game_id: str, actor: Actor):
        game, _ = await app.state.store.load(actor, game_id)
        return {"content": game.export(), "filename": "SophonXiangqi.json", "mime": "application/json"}

    @app.post("/api/v1/games/{game_id}/moves")
    async def play(game_id: str, body: Move, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "moves", game_id, **body.model_dump())

    @app.post("/api/v1/games/{game_id}/ai-move")
    async def ai(request: Request, game_id: str, body: Revision, actor: Actor, key: Key):
        await app.state.reviews.pause(actor)
        return await with_disconnect(
            request, app.state.games.command(actor, key, "ai-move", game_id, **body.model_dump())
        )

    @app.post("/api/v1/games/{game_id}/undo")
    async def undo(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "undo", game_id, **body.model_dump())

    @app.post("/api/v1/games/{game_id}/restart")
    async def restart(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "restart", game_id, **body.model_dump())

    @app.post("/api/v1/games/{game_id}/resign")
    async def resign(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "resign", game_id, **body.model_dump())

    @app.post("/api/v1/games/{game_id}/claim-draw")
    async def claim(game_id: str, body: DrawClaim, actor: Actor, key: Key):
        return await app.state.games.command(actor, key, "claim-draw", game_id, **body.model_dump())

    @app.post("/api/v1/games/{game_id}/hint")
    async def hint(request: Request, game_id: str, body: Revision, actor: Actor):
        await app.state.reviews.pause(actor)
        return await with_disconnect(request, app.state.analysis.hint(actor, game_id, body.expected_revision))

    @app.get("/api/v1/games/{game_id}/review")
    async def latest_review(game_id: str, actor: Actor):
        return await app.state.store.latest_review(actor, game_id)

    @app.post("/api/v1/games/{game_id}/review", status_code=202)
    async def review(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.store.create_review(
            actor, game_id, body.expected_revision, app.state.analysis.tag, key
        )

    @app.get("/api/v1/reviews/{job_id}")
    async def review_status(job_id: str, actor: Actor):
        return await app.state.store.review(actor, job_id)

    @app.post("/api/v1/reviews/{job_id}/cancel")
    async def cancel_review(job_id: str, actor: Actor):
        return await app.state.reviews.cancel(actor, job_id)

    @app.get("/api/v1/lessons")
    async def lesson_list(actor: Actor):
        return [lessons.public(item) for item in lessons.LESSONS]

    @app.post("/api/v1/lessons/{lesson_id}/attempts")
    async def attempt(lesson_id: str, body: Answer, actor: Actor, key: Key):
        result = lessons.attempt(lesson_id, body.move)
        return await app.state.store.lesson_attempt(actor, key, lesson_id, body.move, result)

    @app.get("/api/v1/progress")
    async def progress(actor: Actor):
        return await app.state.store.progress(actor)

    @app.post("/api/v1/games/{game_id}/delete")
    async def delete_game(game_id: str, body: Revision, actor: Actor, key: Key):
        return await app.state.store.delete_game(actor, game_id, body.expected_revision, key)

    @app.post("/api/v1/me/erase")
    async def clear_device(actor: Actor):
        await app.state.reviews.pause(actor)
        return await app.state.store.clear_anonymous(actor)

    if settings.frontend_dir and settings.frontend_dir.is_dir():
        # Load the immutable shell once; nested pages need root-relative assets.
        # Keep the root shell relative for the authenticated Home asset proxy.
        shell = (settings.frontend_dir / "index.html").read_text()
        page_headers = {
            "Cache-Control": "no-store",
            "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' https://boardgame.sophontex.com; frame-ancestors 'self'; base-uri 'none'; object-src 'none'; form-action 'none'",
        }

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
