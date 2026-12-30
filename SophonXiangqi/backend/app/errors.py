class GameError(Exception):
    def __init__(self, code: str, message: str, status: int = 409, retry_after: int | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.retry_after = retry_after


def busy() -> GameError:
    return GameError("busy", "当前等待的人较多，请稍后重试。", 429, 2)


def unavailable() -> GameError:
    return GameError("engine_unavailable", "棋手暂时休息中，请稍后再试。", 503, 5)
