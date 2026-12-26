"""Synthetic coverage for historical title enrichment. No PDF dependency or network."""

from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

from scripts.history import enrich_bulletin as bulletin


URL = "https://registrar.osu.edu/media/abcd/bulletin.pdf"
PDF = b"%PDF-1.7\nsynthetic"
HASH = sha256(PDF).hexdigest()


def test_document(url=URL, payload=PDF):
    return {
        "url": url,
        "sha256": sha256(payload).hexdigest(),
        "filename": "23.pdf",
        "pages": 9,
    }


def fixture():
    target = dict(
        campus="MNS",
        subject="SYN",
        catalog="0110.02H",
        strm="1238",
        edition="2023",
        subject_heading="Synthetic",
        current_title="",
        kind="annual",
    )
    index = dict(
        heading="Synthetic",
        catalog="0110.02H",
        page=6,
        column=2,
        level="U",
        evidence_hash=sha256(b"Example\nShort body").hexdigest(),
    )
    entry = dict(
        heading="Synthetic",
        catalog="0110.02H",
        page=6,
        column=2,
        level="U",
        title="Example",
        body="Short body",
    )
    schedule = dict(
        title="Example (ONLINE)",
        subject_raw="SYNTHETIC",
        source_url="https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20234.html",
        source_row="42",
        source_sha256="a" * 64,
    )
    return target, index, entry, schedule


class EvidenceTests(unittest.TestCase):
    def test_title_is_scoped_and_does_not_export_rules(self):
        target, index, entry, schedule = fixture()
        result = bulletin.compare(target, index, [entry], [schedule])
        self.assertEqual(result["status"], "enrich")
        self.assertEqual(result["title"], "Example")
        self.assertEqual(result["schedule"][0]["row"], "42")
        self.assertNotIn("body", result)

    def test_conflicting_schedule_keeps_the_old_title_and_source(self):
        target, index, entry, schedule = fixture()
        result = bulletin.compare(
            target, index, [entry], [schedule | {"title": "Other"}]
        )
        self.assertEqual(result["schedule"][0]["row"], "42")
        self.assertEqual(result["schedule"][0]["title"], "Other")
        self.assertEqual(result["candidate"], "Example")

    def test_literal_online_title_is_compared_before_trimming_a_mode(self):
        target, index, entry, schedule = fixture()
        entry["title"] = "Example (Online)"
        index["evidence_hash"] = sha256(b"Example (Online)\nShort body").hexdigest()
        result = bulletin.compare(target, index, [entry], [schedule])
        self.assertEqual(result["status"], "enrich")

    def test_changed_body_or_column_does_not_pass(self):
        target, index, entry, schedule = fixture()
        for changed in [
            dict(body="New"),
            dict(column=1),
            dict(page=8),
            dict(level="G"),
            dict(heading="Other"),
            dict(catalog="0110.02"),
        ]:
            with self.subTest(changed=changed):
                result = bulletin.compare(target, index, [entry | changed], [schedule])
                self.assertEqual(result["status"], "review")
                self.assertNotIn("title", result)

    def test_distinct_career_or_subject_ambiguity_blocks_fill(self):
        target, index, entry, schedule = fixture()
        for entries, schedules in [
            ([entry, entry | {"level": "G"}], [schedule]),
            ([entry], [schedule | {"subject_raw": "OTHER"}]),
            ([entry], [schedule, schedule | {"title": "Other"}]),
            ([entry], []),
        ]:
            self.assertEqual(
                bulletin.compare(target, index, entries, schedules)["status"], "review"
            )

    def test_existing_title_is_never_replaced(self):
        target, index, entry, schedule = fixture()
        self.assertEqual(
            bulletin.compare(
                target | {"current_title": "Example"}, index, [entry], [schedule]
            )["status"],
            "unchanged",
        )
        diff = bulletin.compare(
            target | {"current_title": "Former"}, index, [entry], [schedule]
        )
        self.assertEqual(
            (diff["status"], diff["before"], diff["candidate"]),
            ("review", "Former", "Example"),
        )
        self.assertNotIn("title", diff)

    def test_version_ambiguity_or_missing_fact_stops_before_fetch(self):
        target, *_ = fixture()
        key = ("MNS", "SYN", "0110.02H", "1238")
        for changed in [
            {"campus": "COL"},
            {"catalog": "0110.02"},
            {"edition": "2022"},
            {"subject": "OTHER"},
            {"strm": "1248"},
        ]:
            self.assertTrue(bulletin.invalid_target(target | changed, {key}))
        self.assertFalse(bulletin.invalid_target(target, {key}))


class AcquisitionTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.store = bulletin.Documents(self.root / "cache", self.root, fetch=True)

    def test_bad_host_rejected_even_if_pdf_is_cached(self):
        for url in [
            URL.replace("osu.edu", "osu.edu.example.com"),
            "http://kb.osu.edu/1.pdf",
            "https://example.com@kb.osu.edu/doc",
            "https://files.grades.llc/data",
        ]:
            with self.assertRaises(ValueError):
                self.store.path(test_document(url))

    def test_non_document_paths_on_allowed_hosts_rejected_offline(self):
        offline = bulletin.Documents(self.root, None, fetch=False)
        for url in (
            "https://kb.osu.edu/server/unrelated",
            "https://registrar.osu.edu/admin",
        ):
            with self.assertRaises(ValueError):
                offline.path(test_document(url))

    def test_local_reuse_and_resume_verify_content_again(self):
        original = self.root / "23.pdf"
        original.write_bytes(PDF)
        path = self.store.path(test_document())
        self.assertEqual(path.read_bytes(), PDF)
        original.unlink()
        offline = bulletin.Documents(self.root / "cache", None, fetch=False)
        self.assertEqual(offline.path(test_document()).read_bytes(), PDF)
        path.write_bytes(b"%PDF-different")
        with self.assertRaises(ValueError):
            offline.path(test_document())

    def test_offline_missing_is_reported(self):
        with self.assertRaises(FileNotFoundError):
            bulletin.Documents(self.root, None, fetch=False).path(test_document())

    def test_retry_header_and_unverified_response(self):
        responses = [
            HTTPError(URL, 429, "slow", {"Retry-After": "7"}, None),
            HTTPError(URL, 503, "busy", {"Retry-After": "1"}, None),
            BytesIO(PDF),
        ]
        with patch.object(
            self.store.opener, "open", side_effect=responses
        ), patch.object(bulletin.time, "sleep") as sleep:
            self.assertEqual(self.store.path(test_document()).read_bytes(), PDF)
            waits = [call.args[0] for call in sleep.call_args_list]
            self.assertTrue(any(wait >= 7 for wait in waits))
            self.assertTrue(any(2 <= wait < 7 for wait in waits))
        self.assertEqual(
            bulletin.retry_after("Wed, 21 Oct 2015 07:28:00 GMT", 1445412470), 10
        )
        with patch.object(
            self.store.opener, "open", return_value=BytesIO(b"%PDF-drift")
        ):
            with self.assertRaises(ValueError):
                self.store.path(test_document(payload=b"%PDF-original"))

    def test_redirect_is_not_followed(self):
        redirect = HTTPError(
            URL, 302, "redirect", {"Location": "https://bad.invalid/"}, None
        )
        with patch.object(self.store.opener, "open", side_effect=redirect):
            with self.assertRaises(HTTPError):
                self.store.path(test_document())


class PackageTests(unittest.TestCase):
    def test_generated_targets_deduplicate_only_observed_terms(self):
        target, _, _, schedule = fixture()
        row = target | schedule | dict(scope="historical_schedule", class_number="0009")
        regional = [
            row,
            row | dict(class_number="0010"),
            row | dict(scope="future", strm="1258"),
            row | dict(strm="1242"),
        ]
        keys = bulletin.generate_targets(regional, [], set())
        self.assertEqual([t["strm"] for t in keys], ["1238", "1242"])
        self.assertEqual([t["edition"] for t in keys], ["2023", "2023"])
        self.assertTrue(
            all(t["subject_heading"] == schedule["subject_raw"] for t in keys)
        )
        keys = bulletin.generate_targets(
            regional + [row | dict(subject_raw="Other")], [], set()
        )
        self.assertEqual(keys[0]["subject_heading"], "")
        lima = row | dict(campus="LMA", subject="ART")
        keys = bulletin.generate_targets(
            [],
            [lima, lima, lima | dict(strm="1258"), lima | dict(strm="1244")],
            {"2023"},
        )
        self.assertEqual(
            [(t["subject_heading"], t["kind"]) for t in keys], [("ART", "campus")]
        )

    def test_lima_requires_literal_heading_two_bulletins_and_a_schedule(self):
        target, index, entry, schedule = fixture()
        target.update(kind="campus", campus="LMA", subject="SYNTHETIC")
        links = [dict(url="https://lima.osu.edu/media/41", row="2:15", sha256="6" * 64)]
        result = bulletin.compare_lima(target, index, [entry], links, index, [entry])
        self.assertEqual(result["status"], "enrich")
        self.assertEqual(result["schedule"], links)
        for args in [
            (target | dict(subject="SYN"), index, [entry], links, index, [entry]),
            (
                target | dict(subject="OTHER", subject_heading="OTHER"),
                index,
                [entry],
                links,
                index,
                [entry],
            ),
            (target | dict(catalog="0000"), index, [entry], links, index, [entry]),
            (target, index, [entry], [], index, [entry]),
            (target, index, [entry], links, index, [entry | dict(body="Changed")]),
            (target, index, [entry], links, index, [entry | dict(page=9)]),
            (target, index, [entry], links, index, [entry, entry]),
            (target, index, [entry], links, index | dict(level="G"), [entry]),
            (
                target | dict(current_title="Former"),
                index,
                [entry],
                links,
                index,
                [entry],
            ),
        ]:
            with self.subTest(args=args):
                self.assertEqual(bulletin.compare_lima(*args)["status"], "review")

    def test_lima_schedule_rejects_different_section_and_wrong_locator(self):
        target = dict(
            campus="LMA",
            subject="ART",
            catalog="0100.2",
            strm="1138",
            class_number="0008",
        )
        fact = target | dict(schedule_doc="2", locator="2:12,2:14")
        doc = dict(kind="lima", url="https://lima.osu.edu/media/41", sha256="f" * 64)
        row = target | dict(source_url=doc["url"], page_lines=fact["locator"])
        self.assertTrue(bulletin.matches_lima(fact, row, doc))
        for field in (
            "strm",
            "campus",
            "subject",
            "catalog",
            "class_number",
            "page_lines",
            "source_url",
        ):
            self.assertFalse(bulletin.matches_lima(fact, row | {field: "wrong"}, doc))

    def test_only_same_source_and_locator_can_confirm_heading(self):
        target, _, _, schedule = fixture()
        row = {
            **target,
            **schedule,
            "class_number": "0009",
            "scope": "historical_schedule",
        }
        fact = {
            **target,
            "class_number": "0009",
            "schedule_doc": "987654321012345678",
            "locator": "42",
        }
        docs = {
            fact["schedule_doc"]: dict(
                kind="regional",
                sha256=schedule["source_sha256"],
                url=schedule["source_url"],
            )
        }
        self.assertTrue(bulletin.matches_schedule(fact, row, docs))
        for field in [
            "class_number",
            "catalog",
            "campus",
            "strm",
            "subject",
            "source_url",
            "source_row",
            "source_sha256",
            "scope",
        ]:
            self.assertFalse(
                bulletin.matches_schedule(fact, row | {field: "mismatch"}, docs), field
            )

    def test_ambiguous_columns_or_missing_values_fail_input_validation(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "targets.csv"
            columns = (
                "campus,subject,catalog,strm,subject_heading,edition,current_title,kind"
            )
            data = "MNS,SYN,0001.01,1238,Synthetic,2023,,annual"
            for header, row in [
                (columns + ",catalog", data + ",0001"),
                (columns, data.rsplit(",", 1)[0]),
            ]:
                path.write_text(header + "\n" + row + "\n", encoding="utf-8")
                with self.assertRaises(ValueError):
                    bulletin.read_targets(path)

    def test_duplicate_target_stops_before_pdf_access(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "targets.csv"
            path.write_text(
                "campus,subject,catalog,strm,subject_heading,edition,current_title,kind\n"
                + "MNS,SYN,0001.01,1238,Synthetic,2023,,annual\n" * 2,
                encoding="utf-8",
            )
            with self.assertRaises(ValueError):
                bulletin.read_targets(path)


if __name__ == "__main__":
    unittest.main()
