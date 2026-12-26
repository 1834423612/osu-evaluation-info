"""Offline checks do not require database credentials or a real package."""

import hashlib
import tempfile
import unittest
import zipfile
from pathlib import Path

from scripts.history.package import package_root, validate_source, legacy_subject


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
