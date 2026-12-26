"""Offline regression tests for the semester bulletin replay."""

from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import MagicMock, patch

from scripts.history import bulletin_editions as editions


def example():
    return dict(
        page=4,
        column=1,
        heading="History",
        catalog="1234.01H",
        title="World History",
        level="U",
        credits="3",
        body="Detailed résumé",
    )


def reference(entry):
    return dict(
        academic_start="2019",
        subject_heading=entry["heading"],
        catalog=entry["catalog"],
        pdf_page=str(entry["page"]),
        pdf_column=str(entry["column"]),
        evidence_hash=sha256(
            (entry["title"] + "\n" + entry["body"]).encode()
        ).hexdigest(),
        description_bytes=str(len(entry["body"].encode())),
        level_raw=entry["level"],
        credits_raw=entry["credits"],
    )


def annual(n=1):
    return dict(
        edition="2019",
        campus="",
        kind="annual",
        url="https://registrar.osu.edu/media/abcd/test.pdf",
        sha256="4" * 64,
        pages=14,
        count=n,
        unique=1,
    )


class EditionChecks(unittest.TestCase):
    def test_recovery_checks_all_original_keys_and_keeps_just_the_extras(self):
        original = example()
        added = original | {"catalog": "1211.01T"}
        index = [reference(original)]
        with (
            patch.dict("sys.modules", pymupdf=MagicMock()),
            patch.object(editions, "editions", return_value=[(annual(), index)]),
            patch.object(editions, "crosscheck") as extraction,
        ):
            extraction.return_value = [original, added]
            ((source, extras),) = editions.recovered(None, MagicMock())
            self.assertEqual(source["expandedRows"], 2)
            self.assertEqual([r["catalog"] for r in extras], ["1211.01T"])
            for incorrect in ([added], [original, original]):
                extraction.return_value = incorrect
                with self.assertRaises(ValueError):
                    list(editions.recovered(None, MagicMock()))

    def test_kb_duplicate_never_added_even_with_different_pdf_digest(self):
        module = MagicMock()
        fixture = annual() | {"edition": "2025"}
        covers = iter(["2025 - 2026", "2026 - 2027"])
        module.open.return_value.__enter__.return_value.__getitem__.return_value.get_text.side_effect = lambda: "Course Offerings Bulletin " + next(
            covers
        )
        specs = {y: (y, "4" * 64, 1, 1) for y in ("2025", "2026")}
        with (
            patch.dict("sys.modules", pymupdf=module),
            patch.object(editions, "editions", return_value=[(fixture, [])]),
            patch.object(editions, "SUPPLEMENTAL", specs),
            patch.object(editions, "pinned_bytes", return_value=b"%PDF"),
            patch.object(editions, "crosscheck", return_value=[example()]) as check,
        ):
            (older, old_rows), (current, new_rows) = editions.supplemental(
                None, MagicMock(), Path(".")
            )
            self.assertEqual(older["matches"], fixture["sha256"])
            self.assertEqual(old_rows, [])
            self.assertEqual(current["edition"], "2026")
            self.assertEqual(len(new_rows), 1)
            covers = iter(["2025 - 2026"])
            check.side_effect = [[example()], [example() | {"title": "different"}]]
            with self.assertRaisesRegex(ValueError, "disagree"):
                list(editions.supplemental(None, MagicMock(), Path(".")))

    def test_failed_last_volume_leaves_no_partial_output(self):
        def batches(*args):
            yield annual() | {"filename": "test.pdf"}, [
                editions.result(annual(), example(), False)
            ]
            raise ValueError("broken page count")

        with (
            TemporaryDirectory() as directory,
            patch.object(editions, "controls", batches),
        ):
            output = Path(directory)
            with self.assertRaisesRegex(ValueError, "broken page count"):
                editions.replay(None, None, output)
            self.assertEqual(list(output.iterdir()), [])

    def test_merged_number_and_name_not_a_body_reference(self):
        merged = [(0, 7, "1234.01H World History"), (195, 7, "U"), (223, 7, "3")]
        lines = [
            (4, 1, [(1, 10, "History")]),
            (4, 1, merged),
            (4, 1, [(0, 7, "1234.01H refers to another course.")]),
        ]
        (entry,) = editions.courses(editions.split_headers(lines))
        self.assertEqual(entry["catalog"], "1234.01H")
        self.assertEqual(entry["title"], "World History")
        self.assertEqual(entry["body"], "1234.01H refers to another course.")

    def test_separate_word_extraction_checks_the_code_title_level_credit(self):
        page = MagicMock(number=3)
        page.get_text.return_value = [
            (47, 80, 75, 89, "1234.01H"),
            (77, 80, 105, 89, "World"),
            (106, 80, 129, 89, "History"),
            (243, 80, 247, 89, "U"),
            (268, 80, 270, 89, "3"),
            (47, 110, 61, 118, "1234"),
            (230, 110, 252, 118, "sentence"),
        ]
        (row,) = editions.word_courses(page)
        entry = example()
        editions.validate_words(entry, row)
        for key, value in [
            ("catalog", "1234"),
            ("title", "World"),
            ("level", "G"),
            ("credits", "4"),
            ("column", 2),
        ]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                editions.validate_words(entry, row | {key: value})

    def test_collapsed_joint_level_must_be_corroborated(self):
        entry = example() | dict(level="", title="World History U G")
        verified = editions.validate_words(entry, example() | {"level": "U G"})
        self.assertEqual(
            (verified["title"], verified["level"]), ("World History", "U G")
        )
        with self.assertRaises(ValueError):
            editions.validate_words(entry, example() | {"level": "G"})

    def test_supplement_has_both_pinned_checksum_and_cover_year(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "supplement.pdf"
            path.write_bytes(b"%PDF-1.7\nwrong")
            with self.assertRaisesRegex(ValueError, "digest"):
                editions.pinned_bytes(path, "4" * 64)
        editions.check_cover("Course Offerings Bulletin\n2025 - 2026", "2025")
        with self.assertRaises(ValueError):
            editions.check_cover("Course Offerings Bulletin\n2025 - 2026", "2026")

    def test_misaligned_credit_column_preserves_control_hash(self):
        previous = example() | {"catalog": "1200", "body": "Intro. 0.3"}
        current = example() | {"credits": ""}
        entries = [previous, current]
        controls = list(map(reference, entries))
        page = MagicMock()
        page.get_text.return_value = {
            "blocks": [
                {
                    "lines": [
                        {
                            "spans": [
                                {"origin": (47, 123), "text": "1234.01H"},
                                {"origin": (242, 123), "text": "U"},
                                {"origin": (266, 123), "text": "0.3"},
                                {"origin": (266, 126), "text": "4"},
                            ]
                        }
                    ]
                }
            ]
        }
        editions.align_credits(entries, {3: page})
        rows = editions.check(annual(2) | {"unique": 2}, entries, controls)
        self.assertEqual(rows[1]["credits"], "0.3")
        self.assertEqual(rows[0]["body"], "Intro.")
        self.assertEqual(rows[0]["indexEvidenceHash"], controls[0]["evidence_hash"])
        self.assertNotEqual(rows[0]["indexEvidenceHash"], rows[0]["evidenceHash"])

    def test_credit_range_just_left_of_index_boundary(self):
        entry = example() | {"credits": "", "level": "G 1½ - 3½"}
        control = reference(entry)
        page = MagicMock()
        page.get_text.return_value = {
            "blocks": [
                {
                    "lines": [
                        {
                            "spans": [
                                {"origin": (47, 123), "text": "1234.01H"},
                                {"origin": (242, 123), "text": "G"},
                                {"origin": (261.96, 123), "text": "1½ - 3½"},
                            ]
                        }
                    ]
                }
            ]
        }
        editions.align_credits([entry], {3: page})
        (result,) = editions.check(annual(), [entry], [control])
        self.assertEqual(result["credits"], "1½ - 3½")
        self.assertEqual(result["level"], "G")
        self.assertEqual(result["indexLevel"], "G 1½ - 3½")

    def test_original_reader_and_full_replay_use_distinct_pdf_flags(self):
        # A control character before a line break in 2013 p. 15 appeared as
        # U+FFFD with flags=0. The original archive index used dictionary flags.
        module = MagicMock(TEXTFLAGS_DICT=199, TEXT_PRESERVE_IMAGES=4)
        document = module.open.return_value.__enter__.return_value
        document.__len__.return_value = 14
        page = MagicMock(number=3)
        page.get_text.return_value = {"blocks": []}
        document.__iter__.return_value = [page]
        list(editions.lines(page))
        page.get_text.assert_called_once_with("dict", flags=0)
        page.reset_mock()
        with patch.dict("sys.modules", pymupdf=module):
            editions.extract("fixture.pdf", annual())
        page.get_text.assert_called_once_with("dict", flags=195)
        with patch.dict("sys.modules", pymupdf=module), self.assertRaises(ValueError):
            editions.extract("fixture.pdf", annual() | {"pages": 13})

    def test_body_wrap_and_credit_boundaries(self):
        rows = [
            (4, 1, [(0, 10, "History")]),
            (
                4,
                1,
                [(0, 7, "1234.01H"), (30, 7, "World"), (200, 7, "U"), (228, 7, "3")],
            ),
            (4, 1, [(30, 7, "History")]),
            (4, 1, [(0, 7, "Detailed résumé")]),
            (4, 2, [(0, 11, "Music")]),
            (
                4,
                2,
                [(0, 7, "1234.01H"), (30, 7, "Solo"), (200, 7, "G"), (228, 7, "1½")],
            ),
        ]
        first, second = editions.courses(rows)
        self.assertEqual(first, example())
        self.assertEqual(second["heading"], "Music")
        self.assertEqual(second["credits"], "1½")
        self.assertEqual(second["column"], 2)

    def test_wrong_title_bytes_locator_or_credit_rejected(self):
        entry = example()
        self.assertEqual(
            editions.check(annual(), [entry], [reference(entry)])[0]["status"],
            "verified",
        )
        for key, wrong in (
            ("title", "Other title"),
            ("body", "Detailed resume"),
            ("page", 3),
            ("column", 2),
            ("level", "G"),
            ("credits", "1 - 3"),
            ("catalog", "1234.01"),
        ):
            with self.subTest(key=key), self.assertRaises(ValueError):
                editions.check(annual(), [entry | {key: wrong}], [reference(entry)])
        with self.assertRaises(ValueError):
            editions.check(
                annual(), [entry], [reference(entry) | {"description_bytes": "15"}]
            )

    def test_duplicate_identity_is_not_a_unique_title(self):
        entry = example()
        entries = [entry, entry | {"page": 5, "title": "Another title"}]
        result = editions.check(annual(2), entries, list(map(reference, entries)))
        self.assertEqual([r["reason"] for r in result], ["duplicate_identity"] * 2)
        self.assertEqual([r["status"] for r in result], ["review"] * 2)
        with self.assertRaises(ValueError):
            editions.check(
                annual(2) | {"unique": 2}, entries, list(map(reference, entries))
            )

    def test_multi_career_is_not_unambiguous(self):
        entry = example() | {"level": "U  G"}
        result = editions.check(annual(), [entry], [reference(entry)])
        self.assertEqual(result[0]["status"], "review")
        self.assertEqual(result[0]["level"], "U  G")

    def test_missing_or_extra_index_or_document_row_fails(self):
        entry = example()
        for count, indexed in [(0, 1), (2, 1), (1, 0), (1, 2)]:
            with (
                self.subTest(count=count, indexed=indexed),
                self.assertRaises(ValueError),
            ):
                editions.check(annual(), [entry] * count, [reference(entry)] * indexed)

    def test_ati_preserves_legacy_locator_but_uses_printed_column(self):
        spans = [
            (46, 1, "(GENCOMM)", 8.04, True),
            (46, 1, "*1201T Exploring", 6.96, True),
            (46, 1, "Leadership U 0.5", 6.96, True),
            (46, 1, "Training.", 6.96, False),
            (46, 2, "Skills", 12, True),
            (46, 2, "(GENMATH)", 8.04, True),
            (46, 2, "1030T Beginning Arithmetic U 1-3", 6.96, True),
            (46, 2, "A foundation.", 6.96, False),
        ]
        left, right = editions.ati_courses(spans)
        self.assertEqual(left["title"], "Exploring Leadership")
        self.assertEqual(left["body"], "Training.")
        self.assertEqual(left["credits"], "0.5")
        self.assertEqual(right["heading"], "GENMATH")
        self.assertEqual(right["credits"], "1-3")
        spec = annual() | dict(
            campus="WST", edition="2012", kind="campus", unique=None, pages=68
        )
        index = dict(
            year="2012",
            campus="WST",
            page_no="46",
            col_no="1",
            subject_candidate="GENMATH",
            catalog="1030T",
        )
        (result,) = editions.check(spec, [right], [index])
        self.assertEqual(result["column"], 2)
        self.assertEqual(result["indexColumn"], 1)
        self.assertEqual(result["locator"], "page=46&column=2")
        with self.assertRaises(ValueError):
            editions.check(
                spec | {"campus": "NWK"}, [right], [index | {"campus": "NWK"}]
            )

    def test_unparseable_ati_level_kept_for_review(self):
        (row,) = editions.ati_courses(
            [
                (46, 1, "(GENCOMM)", 8.04, True),
                (46, 1, "1115T Writing", 6.96, True),
            ]
        )
        self.assertFalse(row["level"])
        self.assertFalse(row["credits"])

    def test_empty_output_only_no_silent_overwrite(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "summary.json").write_text("old", encoding="utf-8")
            with self.assertRaises(FileExistsError):
                editions.replay(root, None, root)
            self.assertEqual((root / "summary.json").read_text(), "old")
