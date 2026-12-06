"""Offline parser examples, plus an opt-in rebuild of the Registrar's entire PDF."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest

from scripts.catalog.extract_quarter_semester import build, rows_for


def sample(text):
    return list(rows_for({"group": "p50-4", "page": 50, "body": [text],
                          "semester": {"subject": "SAMPLE", "number": "1234", "title": "Sample"}}))


class QuarterSemesterGuideTests(unittest.TestCase):
    def test_qualified_combination_retains_titles_and_complete_source(self):
        raw = "Adaptation of AcctMIS 521: Accounting I, and a portion of AcctMIS 522: Accounting II."
        rows = sample(raw)
        self.assertEqual([r["quarter"] for r in rows], [
            {"subject": "AcctMIS", "number": "521", "title": "Accounting I"},
            {"subject": "AcctMIS", "number": "522", "title": "Accounting II"},
        ])
        self.assertTrue(all(r["relation"] == "qualified" and r["raw"] == raw for r in rows))
        self.assertEqual(len({r["group"] for r in rows}), 1)

    def test_note_only_number_is_searchable_independently_from_the_printed_pair(self):
        raw = ("Dance 689: Directed Teaching Experience.*** CONVERSION NOTE: For degree audit "
               "purposes, students with credit for Dance 489 (not 689) will receive audit credit for Dance 4500 ***")
        [row] = sample(raw)
        self.assertEqual(row["quarter"]["number"], "689")
        self.assertEqual(row["relation"], "qualified")
        self.assertEqual([(r["subject"], r["number"]) for r in row["noteReferences"]], [("Dance", "489")])
        self.assertIn("Dance 489 (not 689)", row["note"])

    def test_numbers_in_history_and_course_titles_do_not_create_quarter_courses(self):
        for text in ("History 503.03: Roman History - Later Roman Empire, A.D. 180-476.",
                     "History 540.01: Islamic Society, 610-1258.",
                     "Dance 757: Ballet and Modern Dance 18th-20th Century."):
            self.assertEqual(len(sample(text)), 1)
        [row] = sample("The new course will be taught alongside CFAES 1100.")
        self.assertIsNone(row["quarter"])
        self.assertEqual(row["relation"], "narrative")
        self.assertIn("CFAES 1100", row["raw"])

    def test_no_subject_is_guessed_from_other_sections_or_unrelated_degrees(self):
        [row] = sample("536: Economic Development of Sub-Saharan Africa.")
        self.assertEqual(row["quarter"]["subject"], "")
        self.assertEqual(row["quarter"]["number"], "536")
        references = [row["quarter"] for row in sample("Chemistry 201H and part of 202H.")]
        self.assertEqual([(c["subject"], c["number"]) for c in references],
                         [("Chemistry", "201H"), ("Chemistry", "202H")])

    def test_explicit_decimal_range_keeps_every_listed_suffix_together(self):
        rows = sample("AEDEcon 693.01-.08: Group topics.")
        self.assertEqual([r["quarter"]["number"] for r in rows],
                         ["693.01", "693.02", "693.03", "693.04", "693.05", "693.06", "693.07", "693.08"])
        self.assertTrue(all(r["quarter"]["sourceRange"] == "693.01-.08" for r in rows))

    @unittest.skipUnless(os.environ.get("CONVERSION_GUIDE_TEST_PDF"),
                         "Set CONVERSION_GUIDE_TEST_PDF to the original 405-page Registrar PDF")
    def test_full_source_rebuild_covers_every_page_and_published_block(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            manifest = build(Path(os.environ["CONVERSION_GUIDE_TEST_PDF"]), output)
            data = (output / "quarter-semester.jsonl").read_bytes()
            self.assertEqual(hashlib.sha256(data).hexdigest(), manifest["datasetSha256"])
            self.assertEqual(manifest["datasetSha256"],
                             "844e3e08a6b28cc7d652c6bbc3e2097b2948bc7ac9574e46e88eace091edc730")
            rows = [json.loads(line) for line in data.splitlines()]
        self.assertEqual(len(rows), 14128)
        self.assertEqual(len(manifest["semesterSubjects"]), 240)
        self.assertEqual(len(manifest["pages"]), 405)
        by_page, by_group = {}, {}
        for row in rows:
            by_page.setdefault(row["page"], []).append(row)
            by_group.setdefault(row["group"], []).append(row)
        for index, page in enumerate(manifest["pages"], 1):
            self.assertEqual(page["page"], index)
            data = by_page.get(index, [])
            groups = list(dict.fromkeys(r["group"] for r in data))
            self.assertEqual(page["rows"], len(data))
            self.assertEqual(page["quarterEquivalentHeadings"], len(groups))
            self.assertEqual(groups, [f"p{index}-{i + 1}" for i in range(page["groups"])])
            if index > 2:
                self.assertEqual(page["printedPage"], index - 2)
                self.assertEqual(page["firstSubject"], data[0]["semester"]["subject"])
                self.assertEqual(page["lastSubject"], data[-1]["semester"]["subject"])
        self.assertEqual(len(by_group), 11847)
        self.assertEqual([r["quarter"]["number"] for r in by_group["p50-4"]], ["113"])
        self.assertEqual(by_group["p50-4"][0]["semester"]["number"], "1113")
        self.assertEqual(by_group["p110-1"][0]["noteReferences"][0]["number"], "489")
        self.assertEqual([r["semester"]["number"] for r in rows if r["quarter"] and
                          (r["quarter"]["subject"], r["quarter"]["number"]) == ("HCS", "488")],
                         ["3488.01", "3488.02"])
        self.assertEqual(list(dict.fromkeys(r["semester"]["subject"] for r in by_page[405])),
                         ["YIDDISH", "YORUBA", "ZULU"])


if __name__ == "__main__":
    unittest.main()
