"""Online SQLite backup and integrity-checked restore into a fresh data directory."""
import argparse
import fcntl
import os
import sqlite3
import tempfile
from pathlib import Path


def copy_database(source: Path, target: Path):
    if not source.is_file():
        raise ValueError("Source database is missing")
    if target.exists():
        raise ValueError("Destination exists; choose a new path")
    target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd, staged = tempfile.mkstemp(prefix=".go-backup-", dir=target.parent)
    os.close(fd)
    try:
        with sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True) as original:
            with sqlite3.connect(staged) as snapshot:
                original.backup(snapshot)
                if snapshot.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise ValueError("Backup integrity check failed")
                if snapshot.execute("PRAGMA foreign_key_check").fetchone() is not None:
                    raise ValueError("Backup foreign-key check failed")
        os.link(staged, target)  # Atomic, refuses an existing destination.
    finally:
        Path(staged).unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["create", "restore"])
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    if args.action == "create":
        copy_database(args.source, args.destination)
    else:
        args.destination.mkdir(parents=True, exist_ok=True, mode=0o700)
        with (args.destination / "engine.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if any((args.destination / ("games.sqlite3" + suffix)).exists() for suffix in ("", "-wal", "-shm")):
                raise ValueError("Restore needs a fresh data directory; never overwrite a running database")
            copy_database(args.source, args.destination / "games.sqlite3")
    print("Verified SQLite snapshot completed.")


if __name__ == "__main__":
    main()
