import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("go_backup", Path(__file__).parents[1] / "scripts/backup.py")
backup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(backup)


class BackupTest(unittest.TestCase):
    def test_snapshot_includes_wal_and_survives_restore(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with sqlite3.connect(root / "live.sqlite3") as db:
                db.execute("PRAGMA journal_mode=WAL")
                db.execute("CREATE TABLE records (student TEXT, moves TEXT)")
                db.execute("INSERT INTO records VALUES ('student-a','D4,Q16')")
                db.commit()
                backup.copy_database(root / "live.sqlite3", root / "snapshot.sqlite3")
                backup.copy_database(root / "snapshot.sqlite3", root / "restored.sqlite3")
                with sqlite3.connect(root / "restored.sqlite3") as restored:
                    self.assertEqual(restored.execute("SELECT * FROM records").fetchone(), ("student-a", "D4,Q16"))
                with self.assertRaises(ValueError):
                    backup.copy_database(root / "live.sqlite3", root / "snapshot.sqlite3")
                self.assertEqual((root / "snapshot.sqlite3").stat().st_mode & 0o777, 0o600)
