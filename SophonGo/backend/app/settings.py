import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    binary: Path
    model: Path
    config: Path
    max_waiting: int = 8
    request_timeout: float = 20
    analysis_timeout: float = 8
    startup_timeout: float = 30
    cancel_timeout: float = 2
    idle_seconds: float = 300
    restart_delay: float = 2
    min_gpu_free_mib: int = 4096
    operations_token: str = ""
    service_token: str = ""
    frontend_dir: Path | None = None
    human_model: Path | None = None

    @classmethod
    def from_env(cls) -> "Settings":
        data = Path(os.environ.get("SOPHON_GO_DATA", str(Path.home() / ".local/share/sophon-go"))).resolve()
        repo = Path(__file__).resolve().parents[2]
        return cls(data, Path(os.environ.get("KATAGO_BIN", str(data / "v1.18.2/katago"))),
                   Path(os.environ.get("KATAGO_MODEL", str(data / "downloads/kata1-tf3-b11c768-s12382M-d6533M.bin.gz"))),
                   Path(os.environ.get("KATAGO_CONFIG", str(repo / "engine/config/online.cfg"))),
                   operations_token=os.environ.get("SOPHON_GO_OPERATIONS_TOKEN", ""),
                   service_token=os.environ.get("SOPHON_GO_SERVICE_TOKEN", ""),
                   frontend_dir=Path(os.environ.get("SOPHON_GO_FRONTEND", str(repo / "frontend/dist"))),
                   human_model=Path(os.environ.get("KATAGO_HUMAN_MODEL", str(data / "downloads/b18c384nbt-humanv0.bin.gz"))))
