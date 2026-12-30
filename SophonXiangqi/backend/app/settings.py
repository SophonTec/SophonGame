import hashlib
import json
import os
from dataclasses import dataclass, field
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    binary: Path
    metadata: dict = field(default_factory=dict)
    operations_token: str = ""
    service_token: str = ""
    frontend_dir: Path | None = None

    @classmethod
    def from_env(cls):
        data = Path(
            os.environ.get("SOPHON_XIANGQI_DATA", Path.home() / ".local/share/sophon-xiangqi")
        ).resolve()
        manifest_path = Path(os.environ.get("SOPHON_XIANGQI_ENGINE_MANIFEST", data / "engine.json"))
        manifest = json.loads(manifest_path.read_text())
        pinned = json.loads((Path(__file__).resolve().parents[2] / "engine/manifest.json").read_text())
        for key in ("engine", "version", "binary_sha256", "network_name", "network_license", "source_commit"):
            if manifest.get(key) != pinned.get(key):
                raise RuntimeError("Engine identity differs from the reviewed release")
        binary = Path(manifest["binary"]).resolve()
        if manifest["engine"] != "fairy-stockfish" or manifest["network_license"] != "CC0-1.0":
            raise RuntimeError("Unreviewed engine manifest")
        with binary.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != manifest["binary_sha256"]:
                raise RuntimeError("Engine checksum mismatch")
        repo = Path(__file__).resolve().parents[2]
        return cls(
            data,
            binary,
            metadata={
                "engine": manifest["engine"],
                "engine_version": manifest["version"],
                "network_version": manifest["network_name"],
            },
            operations_token=os.environ.get("SOPHON_XIANGQI_OPERATIONS_TOKEN", ""),
            service_token=os.environ.get("SOPHON_XIANGQI_SERVICE_TOKEN", ""),
            frontend_dir=Path(os.environ.get("SOPHON_XIANGQI_FRONTEND", repo / "frontend/dist")),
        )
