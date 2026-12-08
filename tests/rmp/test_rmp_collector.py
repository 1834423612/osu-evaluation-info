import unittest
import io
import urllib.error
from contextlib import nullcontext, redirect_stderr, redirect_stdout, contextmanager
from unittest.mock import MagicMock, patch

from scripts.rmp.collect_rmp_osu import (
    MIN_REQUEST_INTERVAL,
    build_review_batch_query,
    nullable_bool,
    payload_sha256,
    parse_args,
    parse_retry_after,
    upsert_professor,
    upsert_review,
    validate_page_progress,
    CollectionError,
    GraphQLClient,
    RequestLimitReached,
    collect_reviews,
    connection_page,
    connect_database,
    main,
    save_paused_run,
)


class RmpCollectorTests(unittest.TestCase):
    def test_item_timeout_does_not_stop_following_requests(self):
        database = MagicMock()
        with patch("scripts.rmp.collect_rmp_osu.time.monotonic", return_value=0), \
             patch("scripts.rmp.collect_rmp_osu.time.time", return_value=0), \
             patch("scripts.rmp.collect_rmp_osu.time.sleep") as sleep, \
             patch("scripts.rmp.collect_rmp_osu.urllib.request.urlopen") as request:
            client = GraphQLClient(database, 1, 0, 10, 100, 100, 20, 5)
            with self.assertRaisesRegex(CollectionError, "source page timed out"):
                client.request("Test", "query {}", {})
        self.assertFalse(client.at_limit)
        sleep.assert_not_called()
        request.assert_not_called()
        database.execute.assert_not_called()

    def test_item_timeout_remembers_source_retry_after(self):
        clock = [0.0]
        with patch("scripts.rmp.collect_rmp_osu.time.monotonic", side_effect=lambda: clock[0]), \
             patch("scripts.rmp.collect_rmp_osu.time.time", side_effect=lambda: clock[0]), \
             patch("scripts.rmp.collect_rmp_osu.time.sleep", side_effect=lambda n: clock.__setitem__(0, clock[0]+n)), \
             patch("scripts.rmp.collect_rmp_osu.urllib.request.urlopen", side_effect=urllib.error.HTTPError("https://example.invalid",429,"limited",{"Retry-After":"3600"},None)) as request:
            client = GraphQLClient(MagicMock(), 1, 0, 10, 100, 100, 20, 30)
            with self.assertRaisesRegex(CollectionError, "source page timed out"):
                client.request("Test", "query {}", {})
        self.assertEqual(client.retry_after_epoch, 3610)
        self.assertEqual(clock[0],10)
        self.assertEqual(request.call_count,1)

    def test_incomplete_exit_is_nonzero_and_does_not_finalize_or_delete(self):
        database=MagicMock()
        with patch("scripts.rmp.collect_rmp_osu.load_database_url",return_value="test-dsn"), \
             patch("scripts.rmp.collect_rmp_osu.connect_database",return_value=(database,object())), \
             patch("scripts.rmp.collect_rmp_osu.start_or_resume_run",return_value=(7,None,False)), \
             patch("scripts.rmp.collect_rmp_osu.collect_search_pages",side_effect=RequestLimitReached("request budget")), \
             patch("scripts.rmp.collect_rmp_osu.save_paused_run",return_value=True) as paused, \
             patch("scripts.rmp.collect_rmp_osu.mark_missing_professors") as inactive, redirect_stdout(io.StringIO()):
            self.assertEqual(main(["--confirm-authorization","--max-requests","1"]),1)
        paused.assert_called_once_with(database,7)
        inactive.assert_not_called()
        database.close.assert_called_once()

    def test_payload_hash_is_order_stable_and_version_sensitive(self):
        self.assertEqual(
            payload_sha256({"name": "Ada", "rating": 4}),
            payload_sha256({"rating": 4, "name": "Ada"}),
        )
        self.assertNotEqual(
            payload_sha256({"name": "Ada", "rating": 4}),
            payload_sha256({"name": "Ada", "rating": 5}),
        )

    def test_professor_observations_keep_distinct_shapes_and_dedupe_by_hash(self):
        database = MagicMock()
        teacher = {
            "legacyId": 7,
            "id": "teacher-7",
            "firstName": "Ada",
            "lastName": "Lovelace",
            "ratings": {"edges": [{"node": {"legacyId": 70}}]},
        }

        upsert_professor(database, 11, teacher, lambda value: value)
        upsert_professor(database, 12, teacher, lambda value: value)
        upsert_professor(database, 12, teacher, lambda value: value, profile=True)

        observations = [
            call
            for call in database.execute.call_args_list
            if "INSERT INTO osu_rmp.professor_observation" in call.args[0]
        ]
        self.assertEqual(len(observations), 3)
        search_first, search_replay, detailed = [call.args[1] for call in observations]
        self.assertEqual(search_first[1], "search")
        self.assertEqual(search_first[2], search_replay[2])
        self.assertEqual(detailed[1], "review-profile")
        self.assertEqual(search_first[4], detailed[4])
        self.assertNotIn("ratings", search_first[4])
        self.assertIn(
            "ON CONFLICT (professor_id, observation_kind, payload_sha256) DO NOTHING",
            observations[0].args[0],
        )

    def test_review_observation_keeps_raw_payload_and_deduplicates_versions(self):
        database = MagicMock()
        review = {
            "legacyId": 70,
            "id": "review-70",
            "comment": "Clear explanations",
        }

        upsert_review(database, 12, 7, review, lambda value: value)

        observation = next(
            call
            for call in database.execute.call_args_list
            if "INSERT INTO osu_rmp.review_observation" in call.args[0]
        )
        self.assertEqual(observation.args[1][0], 70)
        self.assertEqual(observation.args[1][2:], (12, 7, review))
        self.assertIn(
            "ON CONFLICT (review_id, payload_sha256) DO NOTHING",
            observation.args[0],
        )

    def test_installed_schema_skips_ddl_and_connection_has_timeout(self):
        driver = MagicMock()
        connection = driver.connect.return_value
        connection.execute.return_value.fetchone.return_value = (True,)
        with patch("scripts.rmp.collect_rmp_osu.require_psycopg", return_value=(driver, object())), \
             patch("scripts.rmp.collect_rmp_osu.SCHEMA_PATH") as base_schema, \
             patch("scripts.rmp.collect_rmp_osu.COLLECTOR_SCHEMA_PATH") as collector_schema:
            returned, _ = connect_database("test-dsn")
        self.assertIs(returned, connection)
        self.assertEqual(driver.connect.call_args.kwargs["connect_timeout"], 5)
        base_schema.read_text.assert_not_called()
        collector_schema.read_text.assert_not_called()
        connection.close.assert_not_called()

    def test_schema_failure_releases_connection_and_preserves_original_error(self):
        driver = MagicMock()
        connection = driver.connect.return_value

        def execute(sql, params=()):
            if sql == "base-schema":
                raise RuntimeError("DDL lock timeout")
            result = MagicMock()
            result.fetchone.return_value = ("pg_try_advisory_lock" in sql,)
            return result

        connection.execute.side_effect = execute
        with patch("scripts.rmp.collect_rmp_osu.require_psycopg", return_value=(driver, object())), \
             patch("scripts.rmp.collect_rmp_osu.SCHEMA_PATH") as base_schema:
            base_schema.read_text.return_value = "base-schema"
            with self.assertRaisesRegex(RuntimeError, "DDL lock timeout"):
                connect_database("test-dsn")
        connection.close.assert_called_once()

    def test_aborted_transaction_rolls_back_before_saving_paused_status(self):
        class Database:
            def __init__(self):
                self.aborted = True
                self.events = []

            def rollback(self):
                self.events.append("rollback")
                self.aborted = False

            def execute(self, sql, params=()):
                if self.aborted:
                    raise RuntimeError("transaction aborted")
                self.events.append((sql, params))

            def commit(self):
                self.events.append("commit")

        database = Database()
        self.assertTrue(save_paused_run(database, 7, RuntimeError("statement timeout")))
        self.assertEqual(database.events[0], "rollback")
        self.assertEqual(database.events[1][1], ("RuntimeError: statement timeout", 7))
        self.assertEqual(database.events[-1], "commit")

    def test_resume_error_closes_connection_without_starting_collection(self):
        database = MagicMock()
        with patch("scripts.rmp.collect_rmp_osu.load_database_url", return_value="test-dsn"), \
             patch("scripts.rmp.collect_rmp_osu.connect_database", return_value=(database, object())), \
             patch("scripts.rmp.collect_rmp_osu.start_or_resume_run", side_effect=CollectionError("resume mode differs")), \
             patch("scripts.rmp.collect_rmp_osu.collect_search_pages") as collect, \
             redirect_stderr(io.StringIO()):
            self.assertEqual(main(["--confirm-authorization"]), 2)
        database.close.assert_called_once()
        collect.assert_not_called()

    def test_status_write_failure_does_not_hide_collection_error_or_leak_connection(self):
        database = MagicMock()
        database.execute.side_effect = RuntimeError("connection lost while saving")
        errors = io.StringIO()
        with patch("scripts.rmp.collect_rmp_osu.load_database_url", return_value="test-dsn"), \
             patch("scripts.rmp.collect_rmp_osu.connect_database", return_value=(database, object())), \
             patch("scripts.rmp.collect_rmp_osu.start_or_resume_run", return_value=(7, None, False)), \
             patch("scripts.rmp.collect_rmp_osu.GraphQLClient"), \
             patch("scripts.rmp.collect_rmp_osu.collect_search_pages", side_effect=RuntimeError("original statement timeout")), \
             redirect_stderr(errors), redirect_stdout(io.StringIO()):
            self.assertEqual(main(["--confirm-authorization"]), 1)
        self.assertIn("original statement timeout", errors.getvalue())
        self.assertIn("connection lost while saving", errors.getvalue())
        database.rollback.assert_called()
        database.close.assert_called_once()

    def test_terminal_page_with_missing_reviews_cannot_complete_or_delete(self):
        class Result:
            def __init__(self, rows):
                self.rows = rows

            def fetchall(self):
                return self.rows

            def fetchone(self):
                return self.rows[0]

        class Database:
            def __init__(self):
                self.statements = []
                self.pipeline_open = False
                self.pipeline_count = 0

            @contextmanager
            def pipeline(self):
                self.pipeline_open = True
                self.pipeline_count += 1
                try:
                    yield
                finally:
                    self.pipeline_open = False

            def execute(self, sql, params=()):
                if "SELECT count(*) FROM osu_rmp.review" in sql and self.pipeline_open:
                    raise AssertionError("Completeness checks ran before writes were flushed")
                self.statements.append(sql)
                if "SELECT rp.professor_id" in sql:
                    return Result([] if 1 in params[1] else [(1, "teacher-1", None, None, 0)])
                if "SELECT count(*) FROM osu_rmp.review" in sql:
                    return Result([(2,)])
                if "SELECT reviews_loaded" in sql:
                    return Result([(2,)])
                return Result([])

            def transaction(self):
                return nullcontext()

            def commit(self):
                pass

        class Client:
            at_limit = False
            batch_size = 1
            page_size = 50

            def request(self, *args):
                return {"p0": {"legacyId": 1, "numRatings": 2,
                    "ratingsDistribution": {"total": 3}, "ratings": {
                        "edges": [{"cursor": "a", "node": {"legacyId": 10}},
                                  {"cursor": "b", "node": {"legacyId": 11}}],
                        "pageInfo": {"hasNextPage": False}}}}

        database = Database()
        with patch("scripts.rmp.collect_rmp_osu.upsert_professor", return_value=1), \
             patch("scripts.rmp.collect_rmp_osu.upsert_review", side_effect=lambda *args: self.assertTrue(database.pipeline_open)), \
             patch("scripts.rmp.collect_rmp_osu.save_page_cursor"):
            with self.assertRaisesRegex(CollectionError, "distribution total 3, stored 2"):
                collect_reviews(database, lambda value: value, Client(), 1)
        self.assertEqual(database.pipeline_count, 1)
        self.assertFalse(database.pipeline_open)
        self.assertFalse(any("SET active = false" in sql for sql in database.statements))
        self.assertFalse(any("SET last_full_refresh_at" in sql for sql in database.statements))

    def test_bad_alias_does_not_block_other_teachers_or_later_batches(self):
        db = MagicMock()
        rows = [(i, f"teacher-{i}", None, None, 0) for i in range(1, 4)]
        saved = []
        def select(sql, params):
            result = MagicMock()
            result.fetchall.return_value = [r for r in rows if r[0] not in params[1] and r[0] not in saved][:params[-1]]
            return result
        db.execute.side_effect = select
        client = MagicMock(at_limit=False, page_size=50, batch_size=2)
        def request(operation, query, variables):
            if "teacher-1" in variables.values():
                raise CollectionError("fixture source timeout")
            return {}
        client.request.side_effect = request
        def save(conn, jsonb, run_id, item, teacher, allow_deletion):
            saved.append(item["professor_id"])
        with patch("scripts.rmp.collect_rmp_osu.save_review_page", side_effect=save):
            with self.assertRaisesRegex(CollectionError, "1 professor profiles require retry"):
                collect_reviews(db, None, client, 1)
        self.assertEqual(saved, [2, 3])

    def test_missing_page_info_cannot_certify_an_empty_profile(self):
        with self.assertRaisesRegex(CollectionError, "Incomplete RMP pagination"):
            connection_page({"edges": []}, "teacher 1")
        self.assertEqual(connection_page({"edges": [], "pageInfo":{"hasNextPage":False}}, "teacher 1"), ([], False, None))

    def test_review_query_batches_distinct_cursors(self):
        query, variables = build_review_batch_query(
            [
                {"graphql_id": "VGVhY2hlci0x", "cursor": None},
                {"graphql_id": "VGVhY2hlci0y", "cursor": "cursor-2"},
            ],
            page_size=50,
        )

        self.assertIn("p0: node(id: $id0)", query)
        self.assertIn("p1: node(id: $id1)", query)
        self.assertIn("ratings(first: $count, after: $cursor1)", query)
        self.assertIn("comment", query)
        self.assertNotIn("computerId", query)
        self.assertEqual(variables["count"], 50)
        self.assertIsNone(variables["cursor0"])
        self.assertEqual(variables["cursor1"], "cursor-2")

    def test_retry_after_seconds(self):
        self.assertEqual(parse_retry_after("15"), 15.0)
        self.assertIsNone(parse_retry_after("not-a-delay"))

    def test_nullable_bool_normalizes_graphql_numeric_values(self):
        self.assertIs(nullable_bool(1), True)
        self.assertIs(nullable_bool(0), False)
        self.assertIs(nullable_bool(None), None)

    def test_request_interval_cannot_be_lowered(self):
        with self.assertRaises(SystemExit):
            parse_args(["--confirm-authorization", "--min-interval", str(MIN_REQUEST_INTERVAL - 1)])

    def test_page_requires_forward_cursor_when_more_results_exist(self):
        for next_cursor, edges in ((None, [{"cursor": "x"}]), ("same", [{"cursor": "x"}]), ("next", [])):
            with self.subTest(next_cursor=next_cursor, edges=edges):
                with self.assertRaises(CollectionError):
                    validate_page_progress("same", next_cursor, True, edges, "test")

    def test_page_accepts_terminal_page_without_cursor(self):
        validate_page_progress("cursor-1", None, False, [], "test")

    def test_page_rejects_duplicate_edge_cursors(self):
        with self.assertRaisesRegex(CollectionError, "duplicate edge cursors"):
            validate_page_progress(
                None,
                "edge-1",
                True,
                [{"cursor": "edge-1"}, {"cursor": "edge-1"}],
                "test",
            )

    def test_page_rejects_cursor_cycles_and_inconsistent_end_cursor(self):
        with self.assertRaisesRegex(CollectionError, "did not advance"):
            validate_page_progress(
                "cursor-b", "cursor-a", True, [{"cursor": "cursor-a"}],
                "test", previous_cursor="cursor-a",
            )
        with self.assertRaisesRegex(CollectionError, "inconsistent edge/end cursors"):
            validate_page_progress(
                "cursor-a", "cursor-c", True, [{"cursor": "cursor-b"}], "test"
            )

    def test_full_refresh_options(self):
        args = parse_args(["--confirm-authorization", "--full-refresh", "--refresh-days", "45"])
        self.assertTrue(args.full_refresh)
        self.assertEqual(args.refresh_days, 45)


if __name__ == "__main__":
    unittest.main()
