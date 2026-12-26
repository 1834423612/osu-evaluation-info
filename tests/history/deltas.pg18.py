"""Exercise the real history CLI on a fresh project sandbox with synthetic inputs only."""

import csv
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import unittest

from pg18_sandbox import connect, launch

HEADERS = {
    "data/source": "doc kind url sha256 labels filename eari_check",
    "data/section": (
        "strm class_number campus subject catalog grade_doc grade_total counts "
        "source_lines original_strm schedule_doc locator enrolled capacity"
    ),
    "data/enrollment": (
        "campus subject catalog strm doc row_no basis enrolled_sections "
        "enrollment capacity open_seats"
    ),
    "audit/course_term": (
        "campus subject catalog strm term evidence grade_sections grade_total "
        "listed_sections schedule_positive overlap eari_sections eari_enrolled"
    ),
    "audit/grade_summary": (
        "campus subject catalog strm grade_doc basis covered_sections reported_total "
        "letters_ae A A- B+ B B- C+ C C- D+ D E No_Grade EN I IX NEN NP P PA S U UEN W"
    ),
}
LABELS = "{A-,A,B+,B,B-,C+,C,C-,D+,D,E}"
COUNTS = "{0,9,1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL}"
GRADE_DOC = "1000000000000000001"
SCHEDULE = [
    "20",
    "regional",
    "https://solutions.org.ohio-state.edu/MNS/_Flat/MNS20244.html",
    "a" * 64,
    None,
    None,
    None,
]
EMPTY = [None] * 5


def grade(doc):
    return [
        doc,
        "A_E_only",
        "https://foia.grades.llc/schools/osu/requests/abcdefff",
        sha256(doc.encode()).hexdigest(),
        LABELS,
        "synthetic.xlsx",
        None,
    ]


def grade_audit(identity, doc):
    # Source order is A-, A, B+. Summary order is A, A-, B+.
    return identity + [doc, "A_E_only", 1, 10, 10, 9, 0, 1] + [None] * 20


def delivery(*, enrich=False, prior=False, fresh=False):
    subject, course = ("EXAMPLE", "1100") if fresh else ("TEST", "0100.02H")
    grade_id = "1000000000000000002" if fresh else GRADE_DOC
    col = ["COL", subject, course, 1248]
    mns = ["MNS", subject, course, 1248]
    term = 1258 if prior else 1248
    doc = "23" if fresh else "22" if prior else "21"
    url = (
        "https://eari.osu.edu/enrollment/queries/PSEnroll4.asp?"
        f"DPT={subject}&YrQtr={20254 if prior else 20244}&strm={term}"
    )
    report = [doc, "eari", url, sha256(url.encode()).hexdigest(), None, None, "equal"]
    measured = 12 if prior else 11
    marks = [grade_id, 10, COUNTS, "{2}", None]
    regional = [grade_id, 10, COUNTS, "{3}", None] if enrich else EMPTY
    return {
        "data/source": [SCHEDULE.copy(), grade(grade_id), report],
        "data/section": [
            [
                1248,
                "00031" if fresh else "00011",
                *col[:3],
                *marks,
                None,
                None,
                None,
                None,
            ],
            [
                1248,
                "00032" if fresh else "00012",
                *mns[:3],
                *regional,
                "20",
                "7",
                None,
                24,
            ],
        ],
        "data/enrollment": [
            col
            + [
                doc,
                1,
                "prior_15_day" if prior else "report_current",
                1,
                measured,
                13,
                None if prior else 2,
            ]
        ],
        "audit/course_term": [
            col
            + ["AU2024", "grade_and_enrolled", 1, 10, None, None, None, 1, measured],
            mns
            + [
                "AU2024",
                "grade_observed" if enrich else "schedule_only",
                1 if enrich else None,
                10 if enrich else None,
                1,
                0,
                int(enrich),
                None,
                None,
            ],
        ],
        "audit/grade_summary": [grade_audit(col, grade_id)]
        + ([grade_audit(mns, grade_id)] if enrich else []),
    }


def regional(legacy):
    identity = ["MNS", "CLASSICS" if legacy else "CLAS", "1100.02", 1248]
    grade_fields = EMPTY if legacy else [GRADE_DOC, 10, COUNTS, "{4}", None]
    return {
        "data/source": [SCHEDULE.copy()] + ([] if legacy else [grade(GRADE_DOC)]),
        "data/section": [
            [1248, "00013", *identity[:3], *grade_fields, "20", "23", None, 20]
        ],
        "data/enrollment": [],
        "audit/course_term": [
            identity
            + [
                "AU2024",
                "schedule_only" if legacy else "grade_observed",
                None if legacy else 1,
                None if legacy else 10,
                1,
                0,
                int(not legacy),
                None,
                None,
            ]
        ],
        "audit/grade_summary": [] if legacy else [grade_audit(identity, GRADE_DOC)],
    }


def write_delivery(directory, rows):
    sums = []
    data = dict(rows)
    data["bulletin/bulletin_sources"] = [
        [2024, 8, "e" * 64, "https://registrar.osu.edu/media/synthetic/sample.pdf"]
    ]
    data["bulletin/bulletin_index"] = [
        [
            2024,
            4,
            1,
            "Example",
            "0100.02H",
            sha256(b"Example\nSource").hexdigest(),
            "U",
        ],
        [2024, 4, 1, "Example", "1100", sha256(b"Example\nSource").hexdigest(), "U"],
        [2024, 6, 2, "Test", "0100.02H", sha256(b"Example\nBody").hexdigest(), "U"],
    ]
    for name, fields in (
        HEADERS
        | {
            "bulletin/bulletin_sources": "academic_start pdf_pages source_sha256 source_url",
            "bulletin/bulletin_index": "academic_start pdf_page pdf_column subject_heading catalog evidence_hash level_raw",
        }
    ).items():
        path = directory / (name + ".csv")
        path.parent.mkdir(exist_ok=True, parents=True)
        with path.open("w", newline="", encoding="utf8") as stream:
            writer = csv.writer(stream)
            writer.writerow(
                [field.replace("No_Grade", "No Grade") for field in fields.split()]
            )
            writer.writerows(data[name])
        sums.append(f"{sha256(path.read_bytes()).hexdigest()}  {name}.csv\n")
    manifest = "".join(sums).encode()
    (directory / "SHA256SUMS").write_bytes(manifest)
    return sha256(manifest).hexdigest()


class Deltas(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = connect()
        cls.addClassCleanup(cls.db.close)
        cls.work = Path(os.environ["HISTORY_TEST_ROOT"]) / "delivery"
        cls.command("migrate")
        cls.command("apply", "base", delivery())

    @classmethod
    def command(cls, action, name=None, contents=None, *extra, fail=None):
        cmd = ["node", "scripts/history/cli.mjs", action]
        if name:
            cmd.extend(["--batch", name])
        if contents:
            digest = write_delivery(cls.work, contents)
            cmd.extend(["--input", str(cls.work), "--sha256", digest])
        cmd.extend(extra)
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        print(" ".join(map(str, cmd)), "exit", result.returncode, flush=True)
        output = result.stdout + result.stderr
        if fail is not None:
            if not result.returncode or not re.search(fail, output):
                raise AssertionError(f"Expected failure {fail!r}, got {output}")
            print(
                next(
                    (s for s in output.splitlines() if "History operation failed" in s),
                    "rejected",
                )
            )
        elif result.returncode:
            raise AssertionError(output)
        return output

    def snapshot(self):
        return {
            table: self.db.execute(
                f"SELECT to_jsonb(t) FROM {table} t ORDER BY to_jsonb(t)"
            ).fetchall()
            for table in (
                "source",
                "section",
                "enrollment",
                "title",
                "publication",
                "batch",
                "patch",
            )
        }

    def assert_delta(self, output, relation, action, number):
        summary = next(
            json.loads(line)
            for line in output.splitlines()
            if line.startswith("{") and '"facts"' in line
        )
        self.assertEqual(summary["facts"][relation][action], number)

    def test_01_enrichment_rollback_and_unchanged_rerun(self):
        db = self.db
        self.assertEqual(
            db.execute(
                "SELECT class_number,catalog,grade_doc::text,counts[1:4] "
                "FROM section WHERE campus='COL'"
            ).fetchone(),
            ("00011", "0100.02H", GRADE_DOC, [0, 9, 1, None]),
        )
        old = self.snapshot()
        extra = delivery(enrich=True)
        self.assert_delta(self.command("dry-run", "add", extra), "section", "enrich", 1)
        self.assertEqual(old, self.snapshot())
        self.assert_delta(self.command("apply", "add", extra), "section", "enrich", 1)
        self.assertEqual(
            db.execute(
                "SELECT count(*),count(grade_doc),count(schedule_doc) FROM section"
            ).fetchone(),
            (2, 2, 1),
        )
        self.command("verify", "base", delivery())
        self.command("verify", "add", extra)
        before = self.snapshot()
        self.assert_delta(
            self.command("apply", "add", extra), "section", "unchanged", 2
        )
        self.command("rollback", "base", fail="latest active")
        self.assertEqual(before, self.snapshot())
        self.command("rollback", "add")
        self.assertEqual(old["section"], self.snapshot()["section"])
        self.command("verify", "base", delivery())

    def test_02_newer_eari_prior_requires_approval_and_undo(self):
        new = delivery(prior=True)
        before = self.snapshot()
        self.command("apply", "prior", new, fail="conflict")
        self.assertEqual(before, self.snapshot())
        self.assert_delta(
            self.command("apply", "prior", new, "--approve-prior"),
            "enrollment",
            "supersede",
            1,
        )
        self.assertEqual(
            self.db.execute(
                "SELECT doc::text,basis,enrollment,open_seats FROM enrollment"
            ).fetchone(),
            ("22", "prior_15_day", 12, None),
        )
        self.command("verify", "prior", new)
        self.command("rollback", "prior")
        reverted = self.snapshot()
        self.assertEqual(reverted["enrollment"], before["enrollment"])
        self.assertEqual(reverted["source"], before["source"])
        self.command("verify", "base", delivery())

    def test_03_bad_deliveries_cannot_publish(self):
        # All candidate keys are new. A generic existing-row conflict cannot mask a broken check.
        cases = [
            ("missing", "data/source", 1, None, None, "invalid grades"),
            ("wrong-campus", "data/section", 1, 2, "NWK", "invalid schedules"),
            (
                "wrong-regional-term",
                "data/source",
                0,
                2,
                SCHEDULE[2].replace("MNS20244", "MNS20284"),
                "invalid schedules",
            ),
            (
                "wrong-grade-term",
                "data/source",
                1,
                2,
                "https://foia.grades.llc/schools/osu/requests/43eeb95c",
                "invalid grades",
            ),
            (
                "wrong-term",
                "audit/course_term",
                0,
                4,
                "SP2024",
                "comparison failed: courses",
            ),
            ("duplicate", "data/section", 0, None, "duplicate", "23505|duplicate"),
            (
                "two-bins",
                "data/section",
                0,
                7,
                COUNTS.replace("9,1", "8,2"),
                "comparison failed: grades",
            ),
            (
                "zero-blank",
                "data/section",
                0,
                7,
                COUNTS.replace("{0,", "{NULL,"),
                "comparison failed: grades",
            ),
            (
                "duplicate-label",
                "data/source",
                1,
                4,
                LABELS.replace(",E}", ",A}"),
                "invalid labels",
            ),
            (
                "wrong-template",
                "data/source",
                1,
                4,
                LABELS.replace(",E}", ",No Grade}"),
                "invalid labels",
            ),
            (
                "wrong-department",
                "data/source",
                2,
                2,
                "https://eari.osu.edu/enrollment/queries/"
                "PSEnroll4.asp?DPT=OTHER&YrQtr=20244&strm=1248",
                "invalid reports",
            ),
        ]
        for name, table, index, column, value, reason in cases:
            with self.subTest(case=name):
                bad = delivery(fresh=True)
                if column is not None:
                    bad[table][index][column] = value
                elif value == "duplicate":
                    bad[table].append(bad[table][index])
                else:
                    bad[table].pop(index)
                before = self.snapshot()
                try:
                    self.command("apply", name, bad, fail=reason)
                    self.assertEqual(before, self.snapshot())
                finally:
                    if self.db.execute(
                        "SELECT 1 FROM batch WHERE name=%s AND rolled_back_at IS NULL",
                        (name,),
                    ).fetchone():
                        self.command("rollback", name)
        self.command("verify", "base", delivery())

    def test_04_legacy_alias_and_v2_upgrade(self):
        old = regional(True)
        current = regional(False)
        self.command("apply", "v1-regional", old)
        self.command("verify", "v1-regional", old)
        self.assertEqual(
            self.db.execute(
                "SELECT summary->'aliases'->>'CLASSICS' FROM batch WHERE name='v1-regional'"
            ).fetchone(),
            ("CLAS",),
        )
        self.assertEqual(
            self.db.execute(
                "SELECT s.subject,d.kind,d.url,s.locator FROM section s JOIN source d "
                "ON d.doc=s.schedule_doc WHERE class_number='00013'"
            ).fetchone(),
            ("CLAS", "regional", SCHEDULE[2], "23"),
        )
        self.assert_delta(
            self.command("apply", "upgrade", current), "section", "enrich", 1
        )
        row = self.db.execute(
            "SELECT subject,grade_doc::text,schedule_doc::text,locator FROM section "
            "WHERE class_number='00013'"
        ).fetchall()
        self.assertEqual(row, [("CLAS", GRADE_DOC, "20", "23")])
        self.command("rollback", "upgrade")
        self.command("verify", "v1-regional", old)
        self.command("rollback", "v1-regional")

    def test_05_reviewed_title_provenance_and_undo(self):
        path = self.work.parent / "titles.jsonl"
        reviewed = dict(
            campus="MNS",
            subject="TEST",
            catalog="0100.02H",
            strm="1248",
            edition="2024",
            title="Example",
            reason="verified_title",
            status="enrich",
            kind="annual",
            sourceUrl="https://registrar.osu.edu/media/synthetic/sample.pdf",
            locator="page=4&column=1",
            sha256="e" * 64,
            body="Source",
            evidenceHash=sha256(b"Example\nSource").hexdigest(),
            schedule=[dict(sha256=SCHEDULE[3], row="7", url=SCHEDULE[2])],
        )

        def flags(record):
            content = (
                json.dumps(record) + "\n" + json.dumps({"status": "review"}) + "\n"
            ).encode()
            path.write_bytes(content)
            return [
                "--titles",
                str(path),
                "--titles-sha256",
                sha256(content).hexdigest(),
            ]

        before = self.snapshot()
        for change in (
            {"edition": "2012"},
            {"title": "Forged title"},
            {"body": "Substituted text"},
            {"sha256": "a" * 64},
            {"locator": "page=5&column=1"},
            {"evidenceHash": "2" * 64},
            {"kind": "campus"},
            {"schedule": [reviewed["schedule"][0] | {"row": "99999"}]},
            {
                "schedule": [
                    reviewed["schedule"][0] | {"url": "https://lima.osu.edu/media/409"}
                ]
            },
            {
                "schedule": reviewed["schedule"]
                + [reviewed["schedule"][0] | {"row": "9"}]
            },
            {"schedule": []},
            {"locator": "page=0&column=1"},
        ):
            with self.subTest(change=change):
                self.command(
                    "apply",
                    "links",
                    delivery(),
                    *flags(reviewed | change),
                    fail="title provenance|missing schedule",
                )
                self.assertEqual(before, self.snapshot())
        self.command(
            "apply",
            "links",
            delivery(),
            *flags(reviewed | {"campus": "NWK"}),
            fail="missing schedule",
        )
        self.command(
            "apply",
            "links",
            delivery(),
            *flags(reviewed | {"sourceUrl": "https://bad.invalid/sample.pdf"}),
            fail="title provenance",
        )
        self.assertEqual(before, self.snapshot())
        self.command("apply", "links", delivery(), *flags(reviewed))
        self.command("verify", "links", delivery(), *flags(reviewed))
        self.assertEqual(
            self.db.execute(
                "SELECT campus,subject,catalog,title,locator FROM title"
            ).fetchall(),
            [("MNS", "TEST", "0100.02H", "Example", "page=4&column=1")],
        )
        self.command(
            "apply",
            "changed-title",
            delivery(),
            *flags(reviewed | {"title": "Changed"}),
            fail="title conflict",
        )
        self.command("rollback", "links")
        self.assertEqual(before["title"], self.snapshot()["title"])
        self.command("verify", "base", delivery())

    def test_06_lima_report_must_cover_observed_term(self):
        # Identical numbers and audit rows. Only the cited semester changes.
        identity = ["LMA", "TEST", "1100", 1142]
        source = ["41", "lima", "https://lima.osu.edu/media/411", "b" * 64] + [None] * 3
        rows = {
            "data/source": [source],
            "data/section": [
                [1142, "00041", *identity[:3], *EMPTY, "41", "3:12", 5, 20]
            ],
            "data/enrollment": [],
            "audit/course_term": [
                identity + ["SP2014", "enrolled", None, None, 1, 1, 0, None, None]
            ],
            "audit/grade_summary": [],
        }
        before = self.snapshot()
        self.command("dry-run", "lima", rows)
        source[2] = "https://lima.osu.edu/media/409"
        self.command("apply", "lima", rows, fail="invalid schedules")
        self.assertEqual(before, self.snapshot())

    def test_07_enrichment_retains_new_and_previous_conflicts_until_undo(self):
        # The sandbox has synthetic Columbus evaluations for AU24. Match
        # their class number to a Mansfield delivery and toggle visibility.
        number = self.db.execute(
            """SELECT class_number FROM active_evaluations
               WHERE strm=1248 AND campus='COL' ORDER BY class_number LIMIT 1"""
        ).fetchone()[0]
        old, current = regional(True), regional(False)
        for rows in (old, current):
            rows["data/section"][0][1] = number

        def activate(value):
            self.db.execute(
                """UPDATE osu_eval.evaluation_source_state st SET active=%s
                   FROM osu_eval.evaluation e JOIN osu_eval.section s ON e.section_id=s.id
                   JOIN osu_eval.term t ON s.term_id=t.id
                   WHERE st.evaluation_id=e.id AND t.osu_term_code='1248'
                   AND s.class_number::text=%s""",
                (value, number),
            )
            self.assertEqual(
                self.db.execute(
                    "SELECT EXISTS(SELECT FROM active_evaluations"
                    " WHERE strm=1248 AND class_number=%s)",
                    (number,),
                ).fetchone()[0],
                value,
            )

        def state():
            return self.db.execute(
                "SELECT grade_doc::text,disputed,xmin FROM section"
                " WHERE strm=1248 AND class_number=%s",
                (number,),
            ).fetchone()

        self.addCleanup(activate, True)
        # Adding only a title may not depend on an identity in dispute, even
        # when the historical section itself has no field-level changes.
        fresh = delivery(fresh=True)
        fresh["data/section"][1][1] = number
        activate(False)
        self.command("apply", "previously-clear", fresh)
        activate(True)
        artifact = self.work.parent / "contested.jsonl"
        artifact.write_text(
            json.dumps(
                dict(
                    campus="MNS",
                    subject="EXAMPLE",
                    catalog="1100",
                    strm="1248",
                    edition="2024",
                    title="Example",
                    reason="verified_title",
                    status="enrich",
                    kind="annual",
                    sourceUrl="https://registrar.osu.edu/media/synthetic/sample.pdf",
                    locator="page=4&column=1",
                    sha256="e" * 64,
                    body="Source",
                    evidenceHash=sha256(b"Example\nSource").hexdigest(),
                    schedule=[dict(sha256=SCHEDULE[3], row="7", url=SCHEDULE[2])],
                )
            )
            + "\n"
        )
        self.command(
            "apply",
            "contested",
            fresh,
            "--titles",
            str(artifact),
            "--titles-sha256",
            sha256(artifact.read_bytes()).hexdigest(),
            fail="missing schedule|disputed",
        )
        activate(False)
        self.assertEqual(self.db.execute("SELECT count(*) FROM title").fetchone()[0], 0)
        self.command("rollback", "previously-clear")
        for initially_disputed in (True, False):
            with self.subTest(initially_disputed=initially_disputed):
                activate(initially_disputed)
                self.command("apply", "v1-regional", old)
                self.assertEqual(state()[:2], (None, initially_disputed))
                activate(not initially_disputed)
                self.assert_delta(
                    self.command("apply", "upgrade", current), "section", "enrich", 1
                )
                activate(False)
                enriched = state()
                self.assertEqual(enriched[:2], (GRADE_DOC, True))
                self.assert_delta(
                    self.command("apply", "upgrade", current), "section", "unchanged", 1
                )
                self.assertEqual(state(), enriched)
                self.command("rollback", "upgrade")
                self.assertEqual(state()[:2], (None, initially_disputed))
                self.command("rollback", "v1-regional")

    def test_08_title_gap_requires_a_real_uncontested_observation(self):
        before = self.snapshot()
        artifact = self.work.parent / "gap.jsonl"
        record = dict(
            status="enrich",
            reason="bulletin_gap",
            title="Example",
            sourceUrl="https://registrar.osu.edu/media/synthetic/sample.pdf",
            sha256="e" * 64,
            edition="2024",
            kind="annual",
            locator="page=6&column=2",
            evidenceHash=sha256(b"Example\nBody").hexdigest(),
            level="U",
            campus="COL",
            catalog="0100.02H",
            strm="1248",
            subject="TEST",
            heading="Test",
            body="Body",
        )

        def flags(changes):
            artifact.write_text(json.dumps(record | changes) + "\n")
            return [
                "--titles",
                str(artifact),
                "--titles-sha256",
                sha256(artifact.read_bytes()).hexdigest(),
            ]

        for change in (
            {"title": "Changed"},
            {"campus": "NWK"},
            {"campus": "MNS"},
            {"catalog": "0100.02"},
            {"level": "G"},
            {"heading": "Other"},
            {"edition": "2025"},
            {"strm": "1254"},
        ):
            self.command(
                "apply",
                "gap",
                delivery(),
                *flags(change),
                fail="title provenance|missing schedule",
            )
        self.command(
            "apply",
            "gap",
            delivery(),
            *flags({})[:-1],
            "0" * 64,
            fail="unreviewed title artifact",
        )
        self.assertEqual(before, self.snapshot())
        self.command("apply", "gap", delivery(), *flags({}))
        self.assertEqual(
            self.db.execute("SELECT campus,title FROM title").fetchall(),
            [("COL", "Example")],
        )
        self.command("verify", "gap", delivery(), *flags({}))
        replay = self.snapshot()
        self.command("apply", "gap", delivery(), *flags({}))
        self.assertEqual(replay, self.snapshot())
        self.command("rollback", "gap")
        self.assertEqual(before["title"], self.snapshot()["title"])
        self.assertEqual(before["section"], self.snapshot()["section"])

    def test_09_preserve_exact_queryable_codes_and_isolate_invalid_delivery(self):
        def variants(codes):
            rows = delivery(fresh=True)
            for name in (
                "data/section",
                "data/enrollment",
                "audit/course_term",
                "audit/grade_summary",
            ):
                source, rows[name] = rows[name], []
                for i, code in enumerate(codes):
                    for entry in source:
                        copy = list(entry)
                        if name == "data/section":
                            copy[1] = f"{int(entry[1]) + i * 2:05d}"
                            copy[4] = code
                        else:
                            copy[2] = code
                        rows[name].append(copy)
            return rows

        codes = [
            "7000",
            "7000.0",
            "7000.00",
            "7000.01",
            "7000.010",
            "7000.1",
            "7000.10",
            "7000.100",
            "07000.10",
            "7000.10H",
            "0110.02H",
        ]
        before = self.snapshot()
        rows = variants(codes)
        self.command("apply", "decimals", rows)
        self.command("verify", "decimals", rows)
        for table, copies in (("section", 2), ("enrollment", 1)):
            result = self.db.execute(
                f"SELECT catalog FROM {table} WHERE subject='EXAMPLE'"
            ).fetchall()
            self.assertCountEqual([row[0] for row in result], codes * copies)
        self.command("rollback", "decimals")
        self.assertEqual(self.snapshot()["section"], before["section"])
        before = self.snapshot()

        # A regression in apply must not contaminate the following scenario.
        def undo_invalid():
            if self.db.execute(
                "SELECT 1 FROM batch WHERE name='too-precise' AND rolled_back_at IS NULL"
            ).fetchone():
                self.command("rollback", "too-precise")

        self.addCleanup(undo_invalid)
        invalid = variants(["7000.100", "7000.1000"])
        for action in ("validate", "dry-run", "apply"):
            with self.subTest(action=action):
                self.command(action, "too-precise", invalid, fail="isolate")
                self.assertEqual(before, self.snapshot())

    def test_10_batch_identity_and_source_versions(self):
        def revision():
            return self.db.execute("SELECT revision FROM publication").fetchone()[0]

        before = self.snapshot()
        old = revision()
        reordered = delivery()
        reordered["data/source"].reverse()
        self.command("apply", "base", reordered, fail="active batch identity mismatch")
        conflict = delivery()
        conflict["data/source"][1][3] = "b" * 64
        self.command("apply", "changed-source", conflict, fail="field conflict")
        self.assertEqual(before, self.snapshot())

        # Same schedule is reused. Grade URL matches too, but its digest differs.
        fresh = delivery(fresh=True)
        result = self.command("apply", "versions", fresh)
        self.assert_delta(result, "source", "unchanged", 1)
        self.assert_delta(result, "source", "insert", 2)
        self.assertEqual(revision(), old + 1)
        self.assertEqual(
            self.db.execute(
                "SELECT count(*), count(DISTINCT sha256) FROM source WHERE url=%s",
                (grade(GRADE_DOC)[2],),
            ).fetchone(),
            (2, 2),
        )
        after = self.snapshot()
        self.command("apply", "versions", fresh)
        self.assertEqual(self.snapshot(), after)
        self.command("rollback", "versions")
        self.assertEqual(revision(), old + 2)
        for table in ("source", "section", "enrollment"):
            self.assertEqual(self.snapshot()[table], before[table])


if __name__ == "__main__":
    if sys.argv[1:] == ["--inside"]:
        unittest.main(argv=[sys.argv[0]], verbosity=2)
    elif len(sys.argv) == 1:
        sys.exit(launch(__file__))
    else:
        raise SystemExit("Run without parameters")
