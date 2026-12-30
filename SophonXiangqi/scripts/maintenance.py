"""Private online snapshots and household erasure; never access another module's data."""

import asyncio
import fcntl
import json
import os
import shutil
import sqlite3
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.store import Store  # noqa: E402


@contextmanager
def maintenance_lock(data):
    data.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (data / "maintenance.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def copy_database(source, target):
    if not source.is_file() or source.is_symlink() or target.exists():
        raise ValueError("Snapshot needs a regular source and a new destination")
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if shutil.disk_usage(target.parent).free < max(5 * 1024**3, source.stat().st_size * 2):
        raise ValueError("Snapshot space reserve is unavailable")
    fd, staged = tempfile.mkstemp(prefix=".board-backup-", dir=target.parent)
    os.close(fd)
    try:
        with sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True) as original:
            with sqlite3.connect(staged) as snapshot:
                original.backup(snapshot, pages=256, sleep=0.05)
                if snapshot.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise ValueError("Snapshot integrity failure")
                if snapshot.execute("PRAGMA foreign_key_check").fetchone() is not None:
                    raise ValueError("Snapshot foreign-key failure")
                snapshot.execute("PRAGMA journal_mode=DELETE")
        os.chmod(staged, 0o600)
        os.link(staged, target)
    finally:
        Path(staged).unlink(missing_ok=True)


def snapshots(data):
    root = data / "backups"
    if root.is_symlink():
        raise ValueError("Backup directory cannot be a symbolic link")
    return sorted(p for p in root.glob("daily-????-??-??.sqlite3") if p.is_file() and not p.is_symlink())


def daily_backup(data):
    with maintenance_lock(data):
        today = datetime.now(timezone.utc).date()
        # Retire only our own dated files, including if today's copy fails.
        for path in snapshots(data):
            day = datetime.strptime(path.stem.removeprefix("daily-"), "%Y-%m-%d").date()
            if day < today - timedelta(days=6):
                path.unlink()
        target = data / "backups" / f"daily-{today.isoformat()}.sqlite3"
        if not target.exists():
            copy_database(data / "games.sqlite3", target)
        return target


def restore(source, destination):
    with maintenance_lock(destination):
        with (destination / "api.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if any((destination / ("games.sqlite3" + suffix)).exists() for suffix in ("", "-wal", "-shm")):
                raise ValueError("Restore requires a fresh data directory")
            copy_database(source, destination / "games.sqlite3")


async def erase_students(data, payload):
    if not isinstance(payload, dict) or set(payload) != {"householdId", "exclusiveStudentIds"}:
        raise ValueError("Invalid erasure contract")
    household, students = payload["householdId"], payload["exclusiveStudentIds"]
    if not isinstance(household, str) or not 1 <= len(household) <= 128:
        raise ValueError("Invalid household")
    if (
        not isinstance(students, list)
        or not 1 <= len(students) <= 200
        or any(not isinstance(s, str) or not 1 <= len(s) <= 128 for s in students)
    ):
        raise ValueError("Invalid student scope")
    with maintenance_lock(data):
        live = data / "games.sqlite3"
        # Even a never-used student needs a live tombstone to reject late requests.
        for path in [live, *snapshots(data)]:
            store = Store(path)
            try:
                await store.erase_students(household, students)
                await store.run(lambda: store.db.execute("PRAGMA wal_checkpoint(TRUNCATE)"))
            finally:
                await store.close()
            os.chmod(path, 0o600)


def main():
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["backup", "restore", "erase"])
    parser.add_argument(
        "--data",
        type=Path,
        default=Path(os.environ.get("SOPHON_XIANGQI_DATA", Path.home() / ".local/share/sophon-xiangqi")),
    )
    parser.add_argument("--source", type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    if args.action == "backup":
        daily_backup(args.data)
    elif args.action == "restore":
        if args.source is None:
            parser.error("restore needs --source and a fresh --data")
        restore(args.source, args.data)
    else:
        raw = sys.stdin.read(65537)
        if len(raw) > 65536:
            raise ValueError("Erasure input exceeds limit")
        asyncio.run(erase_students(args.data, json.loads(raw)))
    print("Private maintenance completed.")


if __name__ == "__main__":
    main()
