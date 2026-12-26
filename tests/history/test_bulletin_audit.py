import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from hashlib import sha256

from scripts.history.bulletin_audit import classify
from scripts.history.bulletin_proof import Subjects, edition, gap_key, checked_edition


class BulletinAudit(unittest.TestCase):
    def test_only_a_complete_reviewed_extraction_is_accepted(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "recovered.jsonl"
            path.write_bytes(b'{"status":"verified"}\n')
            with self.assertRaisesRegex(ValueError, "bulletin digest"):
                list(checked_edition(path))

    def setUp(self):
        self.history = dict(
            campus="COL",
            subject="MATH",
            catalog="1120.01H",
            strm="1252",
            title=None,
            disputed=0,
            schedules=0,
        )
        self.item = dict(
            heading="Math",
            catalog="1120.01H",
            edition="2024",
            level="U",
            title="Example",
            body="Body",
            status="verified",
            kind="annual",
            campus="",
            evidenceHash=sha256(b"Example\nBody").hexdigest(),
        )
        self.subjects = Subjects([])

    def test_edition_and_proof(self):
        self.assertEqual(edition(1252), "2024")
        self.assertEqual(edition(1258), "2025")
        self.assertIsNone(edition(1254))
        r = self.history | self.item | dict(campus="COL")
        self.assertTrue(gap_key(r, self.subjects))
        for change in (
            dict(strm="1254"),
            dict(edition="2025"),
            dict(subject="CS"),
            dict(title="Forged"),
            dict(level="U  G"),
            dict(kind="campus"),
            dict(body=""),
            dict(title="Example\nBody", body=""),
        ):
            with self.subTest(change=change):
                self.assertIsNone(gap_key(r | change, self.subjects))

    def test_no_fuzzy_or_cross_year_heading(self):
        pairs = [("2024", "CSE", "Computer Science and Engineering")]
        self.assertEqual(
            Subjects(pairs).resolve("2024", "CSE"), "computer science and engineering"
        )
        self.assertNotEqual(
            Subjects(pairs).resolve("2025", "CSE"), "computer science and engineering"
        )
        for other in [
            ("2024", "CSE", "Computer Skills"),
            ("2024", "CS", "Computer Science and Engineering"),
        ]:
            self.assertIsNone(Subjects(pairs + [other]).resolve("2024", "CSE"))

    def test_only_gaps_can_be_written(self):
        def check(history=None, entries=None, published=()):
            return classify(
                self.history | (history or {}),
                [self.item] if entries is None else entries,
                published,
            )

        self.assertEqual(check(), "enrich")
        self.assertEqual(check(dict(title="Example")), "unchanged")
        self.assertEqual(check(dict(title="Other")), "title_conflict")
        self.assertEqual(check(dict(disputed=1)), "disputed")
        self.assertEqual(check(dict(schedules=1)), "schedule_review")
        self.assertEqual(check(entries=[]), "not_listed")
        self.assertEqual(check(entries=[self.item] * 2), "ambiguous")
        self.assertEqual(
            check(entries=[self.item | dict(status="review")]), "ambiguous"
        )
        self.assertEqual(check(published=["Actual"]), "catalog_conflict")
        self.assertEqual(check(published=["Example"]), "published")
        self.assertEqual(check(dict(strm="1254")), "summer_review")
        self.assertEqual(
            check(entries=[self.item | dict(edition="2026")]), "edition_review"
        )
        self.assertEqual(
            check(entries=[self.item | dict(catalog="1120.01")]), "identity_review"
        )
