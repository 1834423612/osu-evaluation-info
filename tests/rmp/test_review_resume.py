"""Exercise saved pagination checkpoints against an isolated PostgreSQL database."""

import os
import unittest
from uuid import uuid4

from scripts.rmp import collect_rmp_osu as collector


class ReviewFeed:
    batch_size = 1
    page_size = 3

    def __init__(self, ids, budget, total=None):
        self.ids = ids
        self.budget = budget
        self.total = len(ids) if total is None else total
        self.cursors = []

    @property
    def requests_made(self):
        return len(self.cursors)

    @property
    def at_limit(self):
        return self.requests_made >= self.budget

    def request(self, operation, query, variables):
        cursor = variables["cursor0"]
        self.cursors.append(cursor)
        if cursor == "other":
            raise collector.CollectionError("independent fixture profile offline")
        start = int(cursor or 0)
        ids = self.ids[start:start + self.page_size]
        end = start + len(ids)
        return {"p0": {"legacyId": 1, "id": "T1", "numRatings": self.total,
                       "ratingsDistribution": {"total": self.total}, "ratings": {
            "edges": [{"cursor": str(offset), "node": {"legacyId": rid, "id": f"R{rid}"}}
                      for offset, rid in enumerate(ids, start + 1)],
            "pageInfo": {"endCursor": str(end), "hasNextPage": end < len(self.ids)},
        }}}


@unittest.skipUnless(os.getenv("RMP_COLLECTOR_TEST_DSN"), "requires a disposable PostgreSQL database server")
class CollectorDatabase(unittest.TestCase):
    def setUp(self):
        import psycopg
        from psycopg import sql
        from psycopg.types.json import Jsonb

        dsn = os.environ["RMP_COLLECTOR_TEST_DSN"]
        admin = psycopg.connect(dsn, autocommit=True)
        self.addCleanup(admin.close)
        name = "rmp_resume_" + uuid4().hex
        admin.execute(sql.SQL("CREATE DATABASE {} TEMPLATE template0 ENCODING 'UTF8'").format(sql.Identifier(name)))
        self.addCleanup(admin.execute, sql.SQL("DROP DATABASE {}").format(sql.Identifier(name)))
        self.conn = psycopg.connect(dsn, dbname=name)
        self.addCleanup(self.conn.close)
        self.json = Jsonb
        for path in (collector.SCHEMA_PATH, collector.COLLECTOR_SCHEMA_PATH):
            self.conn.execute(path.read_text())
        self.old_run = self.conn.execute(
            "INSERT INTO osu_rmp.collection_run (status) VALUES ('running') RETURNING id"
        ).fetchone()[0]
        self.conn.commit()


class SchoolFeed:
    page_size = 2
    batch_size = 2

    def __init__(self, pages, matches=None, budget=10, inventory=4):
        self.pages = dict(pages)
        self.matches = matches or {}
        self.budget = budget
        self.inventory = inventory
        self.requests = []

    @property
    def at_limit(self):
        return len(self.requests) >= self.budget

    def request(self, operation, query, variables):
        if self.at_limit:
            raise AssertionError("request after budget exhausted")
        self.requests.append(variables)
        if "cursor" in variables:
            ids, more = self.pages.pop((variables["cursor"], variables["count"]))
            return {"search": {"teachers": self.connection(ids, more, self.inventory)}}
        result = {"inventory": {"resultCount": self.inventory}}
        for key, params in variables.items():
            if key.startswith("q"):
                ids = self.matches.get(params["text"], [])
                result["t" + key[1:]] = self.connection(ids, False, len(ids))
        return {"search": result}

    @staticmethod
    def connection(ids, more, total):
        edges = [{"node": teacher(pid) if isinstance(pid, int) else pid,
                  "cursor": more if more and i == len(ids) - 1 else f"edge-{i}"}
                 for i, pid in enumerate(ids)]
        return {"edges": edges, "pageInfo": {"hasNextPage": bool(more), "endCursor": more},
                "resultCount": total}


def teacher(pid, campus=0):
    sid, gid, _, name = collector.SCHOOLS[campus]
    return {"id": f"T{pid}", "legacyId": pid, "firstName": "Test", "lastName": str(pid),
            "numRatings": 0, "school": {"id": gid, "legacyId": sid, "name": name}}


DUPLICATE_PAGES = {(None, 2): ([1, 2], "mid"), ("mid", 2): ([2, 3], None)}


class SchoolRecoveryTests(CollectorDatabase):
    def setUp(self):
        super().setUp()
        self.run_id, _, _ = collector.start_or_resume_run(self.conn, self.json, True, True)
        self.conn.execute("UPDATE osu_rmp.run_school SET result_count=0, complete=true WHERE school_id<>724")
        self.conn.commit()

    def scan(self, feed):
        collector.collect_search_pages(self.conn, self.json, feed, self.run_id)
        differences = collector.prepare_review_refresh(self.conn, self.run_id, True, 30)
        self.conn.commit()
        return differences

    def test_duplicate_across_pages_recovers_exact_unrated_profile_on_resume(self):
        collector.upsert_professor(self.conn, self.old_run, teacher(4), self.json)
        self.assertEqual(self.scan(SchoolFeed(DUPLICATE_PAGES, budget=2)), 1)
        feed = SchoolFeed({}, {"Test 4": [44, 4]})
        self.assertEqual(self.scan(feed), 0)
        self.assertEqual(len(feed.requests), 1)
        self.assertEqual(self.conn.execute(
            "SELECT professor_id, refresh_mode, reviews_complete FROM osu_rmp.run_professor ORDER BY 1"
        ).fetchall(), [(1, "full", False), (2, "full", False), (3, "full", False), (4, "full", False)])
        self.assertEqual(self.conn.execute(
            "SELECT loaded_count, stored_count, page_count FROM osu_rmp.run_school WHERE school_id=724"
        ).fetchone(), (4, 4, 2))
        self.assertEqual(self.scan(SchoolFeed({})), 0)

    def test_new_profile_recovered_by_shifted_pages_across_request_budgets(self):
        feed = SchoolFeed({**DUPLICATE_PAGES, (None, 1): ([1], "shift")}, budget=3)
        self.assertEqual(self.scan(feed), 1)
        self.assertEqual(len(feed.requests), 3)
        self.assertEqual(self.scan(SchoolFeed({("shift", 2): ([2, 4], "last"),
                                              ("last", 2): ([3], None)})), 0)
        self.assertEqual(self.conn.execute(
            "SELECT professor_id FROM osu_rmp.run_professor ORDER BY 1"
        ).fetchall(), [(1,), (2,), (3,), (4,)])

    def test_wrong_school_or_unconfirmed_identity_cannot_fill_gap(self):
        collector.upsert_professor(self.conn, self.old_run, teacher(4), self.json)
        matches = {"Test 4": [teacher(4, campus=1), teacher(44), dict(teacher(4), id="other")]}
        feed = SchoolFeed({**DUPLICATE_PAGES, (None, 1): ([1], "shift"),
                           ("shift", 2): ([2, 3], "last"), ("last", 2): ([3], None)}, matches)
        self.assertEqual(self.scan(feed), 1)
        self.assertEqual(self.conn.execute(
            "SELECT professor_id FROM osu_rmp.run_professor ORDER BY 1"
        ).fetchall(), [(1,), (2,), (3,)])
        self.assertEqual(self.conn.execute(
            "SELECT validation_status FROM osu_rmp.collection_run WHERE id=%s", (self.run_id,)
        ).fetchone(), ("search_count_warning",))

    def test_recovery_must_reach_last_page_even_after_reaching_target(self):
        first = SchoolFeed({**DUPLICATE_PAGES, (None, 1): ([4], "shift")}, budget=3)
        self.assertNotEqual(self.scan(first), 0)
        self.assertNotEqual(self.scan(SchoolFeed({("shift", 2): ([1, 5], None)})), 0)

    def test_completed_short_pass_can_be_retried_without_cursor_collision(self):
        self.assertEqual(self.scan(SchoolFeed({**DUPLICATE_PAGES, (None, 1): ([1], None)})), 1)
        self.assertEqual(self.scan(SchoolFeed({(None, 1): ([4], None)})), 0)

    def test_conflicting_graphql_id_cannot_be_reintroduced_by_shifted_search(self):
        collector.upsert_professor(self.conn, self.old_run, teacher(4), self.json)
        feed = SchoolFeed({**DUPLICATE_PAGES, (None, 1): ([dict(teacher(4), id="other")], None)})
        self.assertNotEqual(self.scan(feed), 0)
        self.assertEqual(self.conn.execute(
            "SELECT graphql_id FROM osu_rmp.professor WHERE legacy_id=4"
        ).fetchone(), ("T4",))

    def test_resume_after_a_name_miss_does_not_spend_every_budget_on_the_same_lookup(self):
        collector.upsert_professor(self.conn, self.old_run, teacher(4), self.json)
        self.assertEqual(self.scan(SchoolFeed(DUPLICATE_PAGES, budget=3)), 1)
        self.assertEqual(self.scan(SchoolFeed({(None, 1): ([4], None)}, budget=1)), 0)

    def test_changed_result_count_cannot_certify_old_snapshot(self):
        collector.upsert_professor(self.conn, self.old_run, teacher(4), self.json)
        self.assertEqual(self.scan(SchoolFeed(DUPLICATE_PAGES, budget=2)), 1)
        self.assertEqual(self.scan(SchoolFeed({}, {"Test 4": [4]}, inventory=5)), 1)

    def test_detail_refresh_does_not_count_as_campus_search_evidence(self):
        collector.upsert_professor(self.conn, self.old_run, teacher(4), self.json)
        collector.upsert_professor(self.conn, self.run_id, teacher(4), self.json, profile=True)
        self.assertEqual(self.scan(SchoolFeed(DUPLICATE_PAGES, budget=2)), 1)


class ReviewResumeTests(CollectorDatabase):
    def setUp(self):
        super().setUp()
        self.run_id = self.old_run
        for pid in (1, 9):
            collector.upsert_professor(self.conn, self.run_id, {"legacyId": pid, "id": f"T{pid}"}, self.json)
            self.conn.execute("INSERT INTO osu_rmp.run_professor (run_id, professor_id) VALUES (%s, %s)",
                              (self.run_id, pid))
        self.conn.execute("UPDATE osu_rmp.run_professor SET cursor='other', reviews_loaded=8 WHERE professor_id=9")
        self.conn.commit()

    def collect(self, feed, allow_deletion=True):
        collector.collect_reviews(self.conn, self.json, feed, self.run_id, allow_deletion=allow_deletion)

    def state(self, pid):
        return self.conn.execute(
            "SELECT cursor, reviews_loaded, reviews_complete FROM osu_rmp.run_professor WHERE professor_id=%s",
            (pid,),
        ).fetchone()

    def shifted_feed(self, allow_deletion):
        self.collect(ReviewFeed([3, 99, 2, 1], 1))
        feed = ReviewFeed([5, 4, 3, 2, 1], 2)
        self.collect(feed, allow_deletion)
        self.assertEqual(feed.cursors, ["3", None])
        self.assertEqual(self.state(1), ("3", 3, False))
        self.assertEqual(self.state(9), ("other", 8, False))
        self.assertTrue(self.conn.execute("SELECT active FROM osu_rmp.review WHERE legacy_id=99").fetchone()[0])
        self.conn.commit()
        self.collect(ReviewFeed(feed.ids, 1), allow_deletion)
        self.assertEqual(self.state(1), (None, 5, True))
        active = self.conn.execute("SELECT legacy_id FROM osu_rmp.review WHERE active ORDER BY legacy_id").fetchall()
        self.assertEqual([row[0] for row in active], [1, 2, 3, 4, 5] + ([] if allow_deletion else [99]))
        self.assertEqual(self.conn.execute("SELECT count(*) FROM osu_rmp.review_observation").fetchone()[0], 6)

    def test_full_sweep_includes_stable_and_previously_unrated_profiles(self):
        for school_id, gid, campus, name in collector.SCHOOLS:
            self.conn.execute("INSERT INTO osu_rmp.school(legacy_id,graphql_id,campus_code,name) VALUES(%s,%s,%s,%s)", (school_id, gid, campus, name))
            self.conn.execute("INSERT INTO osu_rmp.run_school(run_id,school_id,result_count,complete) VALUES(%s,%s,0,true)", (self.run_id, school_id))
        self.conn.execute("UPDATE osu_rmp.professor SET last_full_refresh_at=now()")
        self.conn.execute("UPDATE osu_rmp.run_professor SET source_changed=false")
        collector.prepare_review_refresh(self.conn, self.run_id, True, 30)
        self.assertEqual(self.conn.execute("SELECT refresh_mode,reviews_complete FROM osu_rmp.run_professor ORDER BY professor_id").fetchall(), [("full",False),("full",False)])

    def test_shifted_pages_recover_across_request_budgets(self):
        self.shifted_feed(True)

    def test_shifted_pages_respect_deletion_guard(self):
        self.shifted_feed(False)

    def test_persistently_inconsistent_source_fails_closed(self):
        feed = ReviewFeed([5, 4, 3, 2, 1], 12, total=6)
        with self.assertRaisesRegex(collector.CollectionError, "distribution total 6"):
            self.collect(feed)
        self.assertEqual(feed.cursors, [None, "3", None, "3", "other"])
        self.assertEqual(self.state(1), (None, 0, False))
        self.assertEqual(self.state(9), ("other", 8, False))
        self.assertIsNone(self.conn.execute(
            "SELECT last_full_refresh_at FROM osu_rmp.professor WHERE legacy_id=1"
        ).fetchone()[0])

    def test_retry_limit_survives_another_budget_pause(self):
        ids = [5, 4, 3, 2, 1]
        self.collect(ReviewFeed(ids, 2, total=6))
        self.assertEqual(self.state(1), (None, 0, False))
        self.conn.commit()
        feed = ReviewFeed(ids, 2, total=6)
        with self.assertRaisesRegex(collector.CollectionError, "distribution total 6"):
            self.collect(feed)
        self.assertEqual(feed.cursors, [None, "3"])
        self.assertEqual(self.state(1), (None, 0, False))
