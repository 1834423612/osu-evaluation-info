import io
import os
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import MagicMock, Mock, patch

from scripts.evaluations import sync_ssle as sync


def row(number="100", term=sync.TERM):
    return [
        "Example", "Casey", "MATH", "1151", "Calculus", number, term,
        "Science", "Math", "In Person", "COL", "S", "10", "4", "0.6", "20", "50", "example.1",
    ]


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "test.jsonl"
        self.detected = Mock()
        self.fields = sync.db.EXPECTED_FIELDS

    def test_filter_discovery_and_empty_grid_are_not_a_release(self):
        url = sync.db.SOURCE_BASE_URL_DEFAULT + "?blockid=example&lng=en"
        session = Mock()
        session.get.return_value.is_redirect = False
        header = "".join(f"<th>{name}</th>" for name in self.fields)
        grid = f'<tr>{header}</tr><tr><td colspan="18">No items</td></tr>'
        with patch.object(sync.blue, "post_json", side_effect=[
            {"d": {"blockId": 1, "Datasource1ID": 2}},
            {"d": '<p id="3">SUBJECT</p>'},
            {"d": ['<th><a onclick="sort(\'col_4\')">Term</a></th>']},
            {"d": [grid, "", "Total Items 0"]},
        ]) as post:
            dataset, page = sync.term_pages(session, url)
            self.assertIsNone(sync.collect(page, self.path, self.detected))
            self.assertEqual(post.call_args.args[2]["strFilter"][:2], ["col_4", "AU 26"])
            self.assertEqual(post.call_args.args[2]["userid"], "")
            self.assertNotIn("example", str(dataset))
            self.assertNotIn("example", sync.blue.redacted_url(url))
        self.detected.assert_not_called()

    def test_first_evidence_precedes_second_page_and_exact_count_is_verified(self):
        def page(number):
            if number == 2:
                self.detected.assert_called_once()
            return self.fields, [row(str(number))], 2

        with patch.object(sync.blue, "DEFAULT_PAGE_SIZE", 1):
            result = sync.collect(page, self.path, self.detected)
        self.detected.assert_called_once()
        self.assertEqual(result["terms"], {"AU 26": 2})
        self.assertEqual(result["instruments"], {"SSLE": 2})

    def test_invalid_first_row_does_not_announce_detection(self):
        for first in (row(term="SU 26"), row(number="bad")):
            with self.assertRaises((ValueError, sync.db.ValidationError)):
                sync.collect(lambda n: (self.fields, [first], 1), self.path, self.detected)
        self.detected.assert_not_called()

    def test_partial_duplicate_and_drifting_pages_block_publication(self):
        for second in (
            (self.fields, [], 2),
            (self.fields, [row()], 2),
            (self.fields, [row("101")], 3),
            (self.fields[::-1], [row("101")], 2),
            (self.fields, [row("101", "SU 26")], 2),
        ):
            pages = Mock(side_effect=[(self.fields, [row()], 2), second])
            with patch.object(sync.blue, "DEFAULT_PAGE_SIZE", 1):
                with self.assertRaises((ValueError, sync.db.ValidationError)):
                    sync.collect(pages, self.path, self.detected)
        self.assertEqual(self.detected.call_count, 5)

    def test_publication_requires_two_matching_snapshots_even_at_equal_totals(self):
        for second in ([row("101"), row("102")], [], [row("101"), row()]):
            connect = MagicMock()
            connection = connect.return_value.__enter__.return_value
            connection.execute.return_value.fetchone.return_value = (None,)
            page = Mock(side_effect=[
                (self.fields, [row(), row("101")], 2),
                (self.fields, second, len(second)),
            ])
            with patch.object(sync, "term_pages", return_value=(None, page)), patch.object(sync, "publish") as publish:
                if second == [row("101"), row()]:
                    self.assertEqual(sync.sync(connect, "unused"), "synced")
                    publish.assert_called_once()
                else:
                    with self.assertRaisesRegex(ValueError, "between complete scans"):
                        sync.sync(connect, "unused")
                    publish.assert_not_called()
                self.assertEqual(page.call_count, 2)

    def test_completed_release_never_repolls(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = ("done",)
        connect = MagicMock()
        connect.return_value.__enter__.return_value = connection
        with patch.object(sync.blue, "make_session") as session:
            self.assertEqual(sync.sync(connect, "unused"), "already synced")
            session.assert_not_called()

    def test_detection_commits_even_if_a_later_page_fails(self):
        connect = MagicMock()
        connection = connect.return_value.__enter__.return_value
        connection.execute.return_value.fetchone.return_value = (None,)

        def page(number):
            if number == 1:
                return self.fields, [row()], 2
            self.assertEqual(connect.return_value.__exit__.call_count, 2)
            self.assertIn("first_detected_at IS NULL", connection.execute.call_args.args[0])
            raise TimeoutError()

        with (
            patch.object(sync.blue, "DEFAULT_PAGE_SIZE", 1),
            patch.object(sync, "term_pages", return_value=(None, page)),
            patch.object(sync, "publish") as publish,
            self.assertRaises(TimeoutError),
        ):
            sync.sync(connect, "unused")
        publish.assert_not_called()

    @patch.dict(os.environ, DATABASE_URL="private", SSLE_BLUE_URL="private")
    def test_failure_logs_exclude_private_inputs(self):
        error = io.StringIO()
        with patch.object(sync.db, "require_psycopg", side_effect=ValueError("private")), redirect_stderr(error):
            self.assertEqual(sync.main(), 1)
        self.assertNotIn("private", error.getvalue())
