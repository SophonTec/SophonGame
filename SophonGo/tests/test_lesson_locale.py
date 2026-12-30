"""Prevent new or edited authored lessons from silently falling back to Chinese."""
import json
import re
import unittest
from pathlib import Path

from app import lessons


class LessonLocaleTest(unittest.TestCase):
    def test_all_curriculum_copy_and_feedback_have_reviewed_english(self):
        def unique(pairs):
            result = {}
            for key, value in pairs:
                self.assertNotIn(key, result)
                result[key] = value
            return result

        messages = json.loads(
            (Path(__file__).resolve().parents[1] / "frontend/src/lesson-messages.en.json").read_text(),
            object_pairs_hook=unique,
        )
        sources = []
        for lesson in lessons.LESSONS:
            for field in ("title", "stage", "body", "question", "success"):
                value = lesson[field]
                sources.extend(value if isinstance(value, list) else [value])
        wrong = lessons.attempt(*("intersections", "A1"))
        self.assertFalse(wrong["correct"])
        sources.append(wrong["feedback"])
        for source in sources:
            with self.subTest(source=source):
                self.assertIn(source, messages)
                english = messages[source]
                self.assertTrue(english.strip())
                self.assertIsNone(re.search(r"[\u4e00-\u9fff]", english))
                # Translated prompts must still refer to the exact authoritative board coordinates.
                self.assertEqual(set(re.findall('(?<![A-Za-z0-9])[A-HJ-T](?:1[0-9]|[1-9])(?![A-Za-z0-9])', source)), set(re.findall('(?<![A-Za-z0-9])[A-HJ-T](?:1[0-9]|[1-9])(?![A-Za-z0-9])', english)))
