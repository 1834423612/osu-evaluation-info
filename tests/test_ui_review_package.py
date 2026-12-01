import hashlib
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

PACKAGER = Path(__file__).parent / "ui-review" / "package-evidence.py"


class EvidencePackageTests(unittest.TestCase):
    def test_existing_index_and_checksums_survive_extraction(self):
        with TemporaryDirectory() as directory:
            root = Path(directory) / "evidence"
            root.mkdir()
            index = b'<a href="results.json">Original review</a>'
            (root / "index.html").write_bytes(index)
            (root / "results.json").write_bytes(b"[]")
            archive = root.parent / "evidence.zip"
            subprocess.run([sys.executable, PACKAGER, root, archive, "."], check=True)

            extracted = root.parent / "extracted"
            with ZipFile(archive) as package:
                self.assertEqual(package.namelist().count("index.html"), 1)
                package.extractall(extracted)
            self.assertEqual((extracted / "index.html").read_bytes(), index)
            for line in (extracted / "SHA256SUMS").read_text().splitlines():
                checksum, path = line.split("  ", 1)
                self.assertEqual(
                    hashlib.sha256((extracted / path).read_bytes()).hexdigest(),
                    checksum,
                )

    def test_selection_without_root_index_gets_a_link_to_nested_index(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            review = root / "review"
            review.mkdir()
            (review / "index.html").write_bytes(b"Nested review")
            archive = root / "review.zip"
            subprocess.run(
                [sys.executable, PACKAGER, root, archive, "review"], check=True
            )
            with ZipFile(archive) as package:
                self.assertEqual(package.namelist().count("index.html"), 1)
                self.assertIn(b'href="review/index.html"', package.read("index.html"))
