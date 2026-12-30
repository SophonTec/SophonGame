"""Local Home account-deletion callback. Private identities arrive over stdin only."""
import asyncio
import json
import os
import sys
from pathlib import Path

from app.store import Store


async def main():
    body = json.loads(sys.stdin.buffer.read(65537))
    household, students = body["householdId"], body["exclusiveStudentIds"]
    if not isinstance(household, str) or not 1 <= len(household) <= 128:
        raise ValueError("Invalid household")
    if not isinstance(students, list) or len(students) > 200:
        raise ValueError("Invalid student list")
    if any(not isinstance(s, str) or not 1 <= len(s) <= 128 for s in students):
        raise ValueError("Invalid student")
    path = Path(os.environ["SOPHON_GO_DATA"]) / "games.sqlite3"
    if not path.is_file():
        raise ValueError("Storage unavailable")
    store = Store(path)
    try:
        await store.erase_students(household, students)
        print("go_account_erasure_complete")
    finally:
        await store.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception:
        # Never put household, student ids or database contents in command logs.
        print("go_account_erasure_failed", file=sys.stderr)
        sys.exit(1)
