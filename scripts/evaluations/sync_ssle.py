"""Poll one Blue reporting term and publish only a verified, committed import."""

import json
import os
import re
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from urllib.parse import urlparse

from bs4 import BeautifulSoup

if __package__:
    from . import export_osu_sei_ssle as blue
    from . import import_osu_sei_ssle_postgres as db
else:
    import export_osu_sei_ssle as blue
    import import_osu_sei_ssle_postgres as db

TERM = "AU 26"
SCHEMA = db.DEFAULT_SCHEMA_PATH.with_name("ssle-release.sql")


def term_pages(session, view_url):
    """Discover the Term filter from the sortable grid, never from a saved column id."""
    parsed = urlparse(view_url)
    if (parsed.scheme, parsed.netloc, parsed.path) != (
        "https", "osu.bluera.com", "/osubpi/fbview.aspx"
    ):
        raise ValueError("Expected the OSU Blue view")
    ws, info, payload = blue.open_grid(session, view_url, blue.DEFAULT_PAGE_SIZE)
    block, source = str(info["blockId"]), str(info["Datasource1ID"])
    if not block.isdecimal() or not source.isdecimal():
        raise ValueError("Expected numeric data source identifiers")

    def grid(body):
        return blue.post_json(session, ws + "/getFbvGrid", body)["d"]

    # Only the headers of this small, unfiltered response are used.
    header = grid({**payload(1), "pageSize": 10})[0]
    term = next(th for th in BeautifulSoup(header, "html.parser").find_all("th")
                if th.get_text(strip=True).strip("↑↓").strip() == "Term")
    column = re.search(r"\bcol_\d+\b", str(term))
    if not column:
        raise ValueError("Missing Blue Term filter")

    def page(number):
        body = payload(number)
        body["strFilter"][:2] = [column.group(), TERM]
        data = grid(body)
        if not re.fullmatch(r"Total Items\s*(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)", str(data[2]).strip()):
            raise ValueError("Missing Blue result count")
        return blue.parse_grid(data)

    # Never persist the view URL, its query string, or arbitrary view metadata.
    dataset = SimpleNamespace(
        source_code=db.SOURCE_CODE_DEFAULT, source_name=db.SOURCE_NAME_DEFAULT,
        source_base_url=db.SOURCE_BASE_URL_DEFAULT, block_id=block,
        datasource_id=source, dataset_name=db.SOURCE_NAME_DEFAULT,
    )
    return dataset, page


def collect(page, path, detected=None):
    """Record first evidence even when a later page or the final import fails."""
    count = 0
    with path.open("w", encoding="utf-8") as output:
        number = 1
        while True:
            headers, rows, total = page(number)
            if number == 1:
                fields, expected = headers, total
                if set(fields) != set(db.EXPECTED_FIELDS) or len(fields) != len(db.EXPECTED_FIELDS):
                    raise ValueError("Unexpected SSLE columns")
            if total is None or total != expected or headers != fields:
                raise ValueError("Grid changed during pagination")
            for cells in rows:
                row = dict(zip(headers, cells, strict=True))
                if row["Term"] != TERM:
                    raise ValueError("Blue did not honor the term filter")
                if count == 0 and detected is not None:
                    db.normalize_row(row, 1)
                    detected()
                output.write(json.dumps(row, ensure_ascii=False) + "\n")
                count += 1
            if count != min(number * blue.DEFAULT_PAGE_SIZE, total):
                raise ValueError("Incomplete or oversized page")
            if count == total:
                break
            number += 1
    if not count:
        return None
    return db.validate_file(path, expected_rows=expected)


def publish(conn, path, dataset, validation):
    with conn.transaction(), conn.cursor() as cur:
        # A second worker may have finished while we were downloading.
        cur.execute("SELECT synced_at FROM osu_eval.ssle_release WHERE term_label = %s FOR UPDATE", (TERM,))
        if cur.fetchone()[0] is not None:
            return
        source_id = db.get_or_create_source(conn, dataset)
        run_id, completed = db.create_or_resume_run(conn, source_id, path, validation, validation["rows"])
        if not completed:
            db.load_run(cur, path, validation, run_id, source_id)
        cur.execute(
            """
            SELECT count(*), count(DISTINCT s.course_id)
            FROM osu_eval.raw_evaluation_row r
            JOIN osu_eval.evaluation e ON e.source_row_hash = r.row_hash
            JOIN osu_eval.section s ON s.id = e.section_id
            JOIN osu_eval.term t ON t.id = s.term_id
            JOIN osu_eval.evaluation_source_state ss ON ss.evaluation_id = e.id
            WHERE r.run_id = %s AND t.label = %s AND e.instrument = 'SSLE'
              AND ss.active AND ss.source_dataset_id = %s AND ss.last_seen_run_id = r.run_id
            """, (run_id, TERM, source_id),
        )
        rows, courses = cur.fetchone()
        if not rows or rows != validation["rows"] or courses != validation["course_keys"]:
            raise ValueError("Active SSLE row or course count did not match the snapshot")
        cur.execute(
            """
            UPDATE osu_eval.ssle_release
            SET synced_at = clock_timestamp(), row_count = %s, course_count = %s
            WHERE term_label = %s
            """, (rows, courses, TERM),
        )


def sync(connect, view_url):
    # No DB session needs to stay alive through the potentially long page fetch.
    with connect() as conn:
        db.init_schema(conn, SCHEMA)
        status = conn.execute(
            "SELECT synced_at FROM osu_eval.ssle_release WHERE term_label = %s", (TERM,)
        ).fetchone()
        if status[0] is not None:
            return "already synced"

    def detected():
        # Commit detection before pagination resumes, independent of the final import.
        with connect() as conn:
            conn.execute(
                """
                UPDATE osu_eval.ssle_release SET first_detected_at = clock_timestamp()
                WHERE term_label = %s AND first_detected_at IS NULL
                """, (TERM,),
            )

    with TemporaryDirectory() as directory:
        path = Path(directory) / "ssle-au26.jsonl"
        with blue.make_session(view_url) as session:
            dataset, page = term_pages(session, view_url)
            validation = collect(page, path, detected)
            if not validation:
                return "no results"
            # Stable totals alone do not rule out replacements during a scan.
            # Compare complete validated rows independent of the grid's tie order.
            check = path.with_name("confirmation.jsonl")
            if not collect(page, check) or sorted(
                row.row_hash for row in db.iter_normalized_rows(path)
            ) != sorted(row.row_hash for row in db.iter_normalized_rows(check)):
                raise ValueError("AU 26 changed between complete scans")
        with connect() as conn:
            publish(conn, path, dataset, validation)
        return "synced"


def main():
    try:
        if not all(os.environ.get(key, "").strip() for key in ("DATABASE_URL", "SSLE_BLUE_URL")):
            print("Both DATABASE_URL and SSLE_BLUE_URL are required", file=sys.stderr)
            return 1

        def connect():
            return db.require_psycopg().connect(os.environ["DATABASE_URL"])

        print(f"{TERM} SSLE: {sync(connect, os.environ['SSLE_BLUE_URL'])}")
    except Exception as exc:
        # HTTP and database exceptions can contain credentials or raw student-facing data.
        print(f"SSLE sync failed ({type(exc).__name__})", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
