"""Download only the reviewed immutable release; never run an unverified executable."""
import hashlib
import json
import os
import shutil
import tarfile
import urllib.request
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[1]
manifest = json.loads((PROJECT / "engine/manifest.json").read_text())
runtime = Path(os.environ.get("SOPHON_CHESS_DATA", Path.home() / ".local/share/sophon-chess"))
runtime.mkdir(parents=True, exist_ok=True, mode=0o700)
runtime.chmod(0o700)
downloads = runtime / "downloads"
downloads.mkdir(parents=True, exist_ok=True, mode=0o700)
archive = downloads / manifest["url"].rsplit("/", 1)[1]
if not archive.exists():
    request = urllib.request.Request(manifest["url"], headers={"User-Agent": "SophonChess engine installer/1.0"})
    temporary = archive.with_suffix(".partial")
    with urllib.request.urlopen(request, timeout=60) as source, temporary.open("wb") as target:
        shutil.copyfileobj(source, target)
    temporary.rename(archive)
actual = hashlib.file_digest(archive.open("rb"), "sha256").hexdigest()
if actual != manifest["sha256"]:
    raise SystemExit("Engine archive checksum mismatch; no extraction or execution")
destination = runtime / "engines" / manifest["version"]
destination.mkdir(parents=True, exist_ok=True)
with tarfile.open(archive) as bundle:
    bundle.extractall(destination, filter="data")
executables = [p for p in destination.rglob("stockfish*") if p.is_file() and os.access(p, os.X_OK)]
if len(executables) != 1:
    raise SystemExit(f"Expected one executable; found {len(executables)}")
binary = executables[0]
record = manifest | {"binary": str(binary), "binary_sha256": hashlib.file_digest(binary.open("rb"), "sha256").hexdigest()}
(runtime / "engine.json").write_text(json.dumps(record, indent=2))
print(json.dumps(record, indent=2))
