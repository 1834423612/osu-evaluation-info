"""Offline checks do not require database credentials or a real package."""

import hashlib
import json
import tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from scripts.history import package
from scripts.history.package import package_root, validate_source, legacy_subject


class Report(unittest.TestCase):
    def test_conflicts_keep_summary_and_legacy_rows(self):
        rows = {
            "links": [{"campus": "COL", "decision": "matched", "n": 2}],
            "facts": [{"campus": "COL", "action": "conflict", "sections": 1}],
        }
        changes, reconcile = Mock(), Mock()
        changes.breakdown.return_value = rows
        changes.compare.return_value = {"section": {"conflict": 1}}
        reconcile.reuse.return_value = {"matched": 2}
        modules = {
            "package": package,
            "changes": changes,
            "reconcile": reconcile,
            "psycopg.types.json": Mock(),
        }
        with (
            patch.dict("sys.modules", modules),
            tempfile.TemporaryDirectory() as temp,
            redirect_stdout(StringIO()) as output,
        ):
            from scripts.history import import_history

            args = SimpleNamespace(
                action="dry-run",
                batch="v1-regional",
                approve_prior=False,
                titles=None,
                report=Path(temp, "report.json"),
            )
            with self.assertRaisesRegex(ValueError, "field conflict"):
                import_history.execute(None, args, "unused", None, None)
            report = json.loads(args.report.read_text())
            summary = json.loads(output.getvalue())
            for key, value in rows.items():
                self.assertEqual(report[key], value)
            for key in ("new_titles", "title_artifact", "aliases"):
                self.assertEqual(report[key], summary[key])
            self.assertEqual(report["summary"], summary)
            self.assertEqual(summary["links"], reconcile.reuse.return_value)
            self.assertEqual(summary["facts"], changes.compare.return_value)


class Package(unittest.TestCase):
    def test_zip_traversal_or_repeat_rejected_before_extraction(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp, "bad.zip")
            with zipfile.ZipFile(path, "w") as z:
                z.writestr("../escape", b"No")
            with self.assertRaisesRegex(ValueError, "member"):
                with package_root(path, hashlib.sha256(path.read_bytes()).hexdigest()):
                    self.fail("escaped")
            self.assertFalse(Path(temp, "escape").exists())

    def test_document_precision_and_trusted_origin(self):
        doc = "1152921504606846975"
        url = "https://foia.grades.llc/schools/osu/requests/c995479e"
        self.assertEqual(validate_source(doc, "A_E_only", url), doc)
        for key in ("0", "1152921504606846976", "-3", "11e7"):
            with self.assertRaises(ValueError):
                validate_source(key, "A_E_only", url)
        for bad in (
            url.replace("llc", "llc.evil"),
            url + "?x",
            url.replace("https", "file"),
            url.replace("foia", "secret@foia"),
        ):
            with self.assertRaises(ValueError):
                validate_source(doc, "A_E_only", bad)
        with self.assertRaises(ValueError):
            validate_source(doc, "eari", url)

    def test_only_regional_legacy_alias(self):
        self.assertEqual(legacy_subject("CLASSICS", "MNS", "v1-regional"), "CLAS")
        self.assertEqual(legacy_subject("CLASSICS", "COL", "v1-regional"), "CLASSICS")
        self.assertEqual(legacy_subject("CLASSICS", "MNS", "catalog"), "CLASSICS")
        self.assertEqual(legacy_subject("CLAS", "MNS", "catalog"), "CLAS")

    def test_lima_schedule_uses_the_report_not_the_upload_date(self):
        covers = package.schedule_covers
        root = "https://lima.osu.edu/"
        files = "sites/default/files/documents/"
        for path, term in (
            ("media/411", 1142),
            ("media/409", 1148),
            ("media/396", 1192),
            ("media/394", 1198),
            ("media/389", 1214),
            ("media/384", 1224),
            ("media/1519", 1254),
            (files + "2026/08/15th%20Day%20Report.pdf", 1264),
            (files + "2023/06/15RegSpring2013.pdf", 1132),
            (files + "2023/06/15RegAutumn2016.pdf", 1168),
            (files + "2023/06/15DayReportSU15.pdf", 1154),
            (files + "2023/06/AU_20_15th_Day_Course_Enrollment_Report.pdf", 1208),
            (files + "2025/02/SP%202515th%20Day%20Report.pdf", 1252),
        ):
            with self.subTest(path=path):
                self.assertTrue(covers("lima", root + path, "LMA", term))
                self.assertFalse(covers("lima", root + path, "LMA", term + 10))
                self.assertFalse(covers("lima", root + path, "MNS", term))
        for path in (
            "media/404",
            files + "2026/09/15th%20Day%20Report.pdf",
            files + "2026/08/SU26_AU26.pdf",
        ):
            self.assertFalse(covers("lima", root + path, "LMA", 1264))

    def test_regional_schedule_requires_exact_campus_and_quarter(self):
        base = "https://solutions.org.ohio-state.edu/MRN/_Flat/MRN"
        for name, term in (("Full2022", 1228), ("20233", 1234), ("20232", 1232)):
            url = base + name + ".html"
            self.assertTrue(package.schedule_covers("regional", url, "MRN", term))
            self.assertFalse(package.schedule_covers("regional", url, "MRN", 1238))
            self.assertFalse(package.schedule_covers("regional", url, "NWK", term))
