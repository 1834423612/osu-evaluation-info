import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

PACKAGER = Path(__file__).parent / "ui-review" / "package-evidence.py"


class EvidencePackageTests(unittest.TestCase):
    def test_discovered_file_links_stay_within_evidence_root(self):
        with TemporaryDirectory() as directory:
            base = Path(directory)
            root = base / "evidence"
            gallery = root / "gallery"
            gallery.mkdir(parents=True)
            marker = base / "outside-marker"
            marker.touch()
            link = gallery / "example.txt"
            link.symlink_to(marker)
            archive = base / "evidence.zip"
            command = [sys.executable, PACKAGER, root, archive, "gallery"]
            self.assertNotEqual(
                subprocess.run(command, capture_output=True).returncode, 0
            )
            self.assertFalse(archive.exists())

            link.unlink()
            local = root / "example-source.txt"
            local.write_bytes(b"Example")
            link.symlink_to(local)
            (gallery / "index.html").write_text('<a href="example.txt">Example</a>')
            subprocess.run(command, check=True)
            with ZipFile(archive) as package:
                self.assertEqual(package.read("gallery/example.txt"), b"Example")
                self.assertNotIn("example-source.txt", package.namelist())

    def test_manifest_requires_selected_screenshot(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            shot = root / "screen.png"
            shot.write_bytes(b"example screenshot")
            manifest = root / "manifest.json"
            manifest.write_text(
                json.dumps(
                    [
                        {
                            "file": "screen.png",
                            "sha256": hashlib.sha256(shot.read_bytes()).hexdigest(),
                        }
                    ]
                )
            )
            archive = root / "evidence.zip"
            result = subprocess.run(
                [sys.executable, PACKAGER, root, archive, manifest.name],
                capture_output=True,
                text=True,
            )
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("screen.png", result.stderr)
            self.assertFalse(archive.exists())
            subprocess.run(
                [sys.executable, PACKAGER, root, archive, manifest.name, shot.name],
                check=True,
            )
            with ZipFile(archive) as package:
                self.assertEqual(package.read("screen.png"), shot.read_bytes())

    def test_existing_index_and_checksums_survive_extraction(self):
        with TemporaryDirectory() as directory:
            root = Path(directory) / "evidence"
            root.mkdir()
            index = b'<a href="results.json">Original review</a><a href="SHA256SUMS">Checksums</a>'
            (root / "index.html").write_bytes(index)
            (root / "results.json").write_bytes(b"[]")
            (root / "SHA256SUMS").write_text("Previous package checksums\n")
            archive = root.parent / "evidence.zip"
            subprocess.run([sys.executable, PACKAGER, root, archive, "."], check=True)

            extracted = root.parent / "extracted"
            with ZipFile(archive) as package:
                self.assertEqual(package.namelist().count("index.html"), 1)
                self.assertEqual(package.namelist().count("SHA256SUMS"), 1)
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
