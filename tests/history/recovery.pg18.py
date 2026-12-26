"""Full v2 recovery drill. Only the test's own disposable startSandbox instance is touched."""

import argparse
from collections import Counter
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit

from pg18_sandbox import connect, launch


def require(condition, message):
    if not condition:
        raise AssertionError(message)


@contextmanager
def writer(*args):
    cmd = ["node", "scripts/history/cli.mjs", *args]
    print("+", *cmd, flush=True)
    start = time.monotonic()
    with tempfile.TemporaryFile(mode="w+") as output:
        process = subprocess.Popen(cmd, stdout=output, stderr=subprocess.STDOUT)

        def finish(expected=0, reason=None):
            code = process.wait(timeout=180)
            output.seek(0)
            message = output.read()
            print(
                message.strip(),
                "\nexit",
                code,
                "seconds",
                round(time.monotonic() - start, 3),
                flush=True,
            )
            require(code == expected, f"Unexpected {args[0]} exit {code}")
            if reason:
                require(reason in message, f"Missing reason {reason}")

        try:
            yield process, finish
        except Exception:
            if process.poll() is not None:
                output.seek(0)
                print(output.read(), "exit", process.returncode, flush=True)
            raise
        finally:
            if process.poll() is None:
                process.wait(timeout=180)


def run(*args):
    with writer(*args) as (_, finish):
        finish()


def await_lock(db, process, *, blocked=False):
    # Synchronize against the actual transaction. The private blocker takes a
    # SHARE lock, allowing normal readers and stopping only the publication UPDATE.
    query = """SELECT pid FROM pg_stat_activity a
        WHERE application_name='waho-history' AND datname=current_database()
        AND usename=current_user AND backend_type='client backend'
        AND EXISTS (SELECT 1 FROM pg_locks l WHERE l.pid=a.pid AND l.locktype='advisory' AND l.granted)"""
    if blocked:
        query += " AND pg_backend_pid()=ANY(pg_blocking_pids(pid))"
    deadline = time.monotonic() + 120
    while process.poll() is None and time.monotonic() < deadline:
        # pg_stat_activity may be cached until the blocker's explicit transaction ends.
        db.execute("SELECT pg_stat_clear_snapshot()")
        result = db.execute(query).fetchall()
        if len(result) == 1:
            return result[0][0]
        time.sleep(0.04)
    raise AssertionError(
        "Expected import transaction did not reach the publication gate"
    )


def observe(db):
    return db.execute(
        """SELECT revision,
        (SELECT count(*) FROM source), (SELECT count(*) FROM section),
        (SELECT count(*) FROM enrollment), (SELECT count(*) FROM title),
        (SELECT count(*) FROM batch WHERE rolled_back_at IS NULL),
        (SELECT count(DISTINCT strm) FROM section WHERE campus='MNS' AND subject='ACCTMIS'
          AND catalog='2200' AND strm%10=8 AND strm BETWEEN 1198 AND 1268)
        FROM publication"""
    ).fetchone()


def fingerprint(db, stage, *, physical=False):
    fingerprints = {}
    for relation, order in [
        ("source", "doc"),
        ("section", "strm,class_number"),
        ("enrollment", "campus,subject,catalog,strm"),
        ("title", "campus,subject,catalog,strm"),
    ]:
        # Leave generated batch IDs out of content comparisons after rollback.
        projection = (
            "t.xmin::text,t.ctid::text,t.*" if physical else "to_jsonb(t)-'batch_id'"
        )
        checksum = hashlib.sha256()
        with db.cursor().copy(
            f"COPY (SELECT {projection} FROM {relation} t ORDER BY {order}) TO STDOUT"
        ) as rows:
            for block in rows:
                checksum.update(block)
        fingerprints[relation] = checksum.hexdigest()
    size = db.execute(
        """SELECT sum(pg_total_relation_size(oid)),sum(pg_indexes_size(oid))
        FROM pg_class WHERE relnamespace='osu_history_dev'::regnamespace AND relkind='r'"""
    ).fetchone()
    print(
        stage,
        "state",
        observe(db),
        "relation+index bytes",
        *size,
        "sha256",
        json.dumps(fingerprints),
        flush=True,
    )
    return fingerprints


def restore(db):
    info = urlsplit(os.environ["DATABASE_URL"])
    env = dict(os.environ, PGPASSWORD=info.password)
    archive = Path(env["HISTORY_TEST_ROOT"]) / "history.pgcustom"
    connection = [
        "-h",
        "127.0.0.1",
        "-p",
        str(info.port),
        "-U",
        info.username,
        "-d",
        info.path[1:],
        "-w",
    ]

    def pg(*cmd):
        print("+", *cmd, flush=True)
        result = subprocess.run(cmd, env=env, check=True, timeout=120)
        print("exit", result.returncode, flush=True)

    pg("pg_dump", *connection, "-Fc", "--schema=osu_history_dev", "--file", archive)
    print(
        "backup",
        archive.stat().st_size,
        "bytes",
        hashlib.sha256(archive.read_bytes()).hexdigest(),
    )
    # The same fresh sandbox supplies the catalog and evaluation dependencies.
    db.execute("ALTER SCHEMA osu_history_dev RENAME TO history_before_restore")
    pg(
        "pg_restore",
        *connection,
        "--single-transaction",
        "--no-owner",
        "--no-privileges",
        archive,
    )
    db.execute("SET search_path TO pg_catalog, osu_history_dev")


def drill(db, package, titles):
    args = ["--batch", "recovery", "--input", package]
    title_count = 0
    if titles:
        content = titles.read_bytes()
        reviewed = [
            row
            for row in map(json.loads, content.splitlines())
            if row["status"] == "enrich"
        ]
        title_count = len(reviewed)
        expected = {}
        for row in reviewed:
            identity = (row["campus"], row["subject"], row["catalog"], int(row["strm"]))
            companion = None
            if row["campus"] == "LMA":
                require(
                    row["sourceUrl"] != row["secondSourceUrl"]
                    and row["sha256"] != row["secondSha256"]
                    and row["evidenceHash"] == row["secondEvidenceHash"],
                    "Expected matching texts in distinct Lima editions",
                )
                companion = dict(
                    url=row["secondSourceUrl"],
                    sha256=row["secondSha256"],
                    locator=row["secondLocator"],
                )
            expected[identity] = (
                row["title"],
                row["sourceUrl"],
                row["sha256"],
                row["locator"],
                companion,
            )
        require(len(expected) == title_count, "Duplicate reviewed title identity")
        args += [
            "--titles",
            titles,
            "--titles-sha256",
            hashlib.sha256(content).hexdigest(),
        ]
    run("migrate")
    empty = (0, 0, 0, 0, 0, 0, 0)
    full = (1, 8510, 110208, 182852, title_count, 1, 8)
    require(observe(db) == empty, "Expected a fresh generation")
    initial = fingerprint(db, "empty")
    # Interrupt a real writer after fact insertion but before the publication update.
    with connect() as blocker, blocker.transaction():
        blocker.execute("LOCK TABLE publication IN SHARE MODE")
        with writer("apply", *args) as (process, finish):
            pid = await_lock(blocker, process, blocked=True)
            require(observe(db) == empty, "Uncommitted rows visible")
            require(
                blocker.execute(
                    "SELECT pg_terminate_backend(%s, 2000)", (pid,)
                ).fetchone()[0],
                "The isolated import session did not terminate",
            )
            finish(1)
    require(
        observe(db) == empty and fingerprint(db, "interrupted") == initial,
        "Partial state after interruption",
    )

    reads = Counter()
    # Start a second copy only after the first holds its publication lock.
    with writer("apply", *args) as (process, finish):
        await_lock(db, process)
        with writer("apply", *args) as (_, second):
            second(1, "another history operation holds the lock")
        while process.poll() is None:
            reads[observe(db)] += 1
            time.sleep(0.1)
        finish()
    reads[observe(db)] += 1
    print("Atomic read samples", dict(reads))
    require(set(reads) == {empty, full}, "Unexpected or partial generation")
    run("verify", *args)
    if titles:
        received = {
            row[:4]: row[4:]
            for row in db.execute(
                "SELECT campus,subject,catalog,strm,title,url,digest,locator,companion FROM title"
            )
        }
        require(
            received == expected,
            "Published titles or primary and companion evidence differ",
        )
        print(
            "Verified titles",
            len(expected),
            "with companion",
            sum(r[-1] is not None for r in received.values()),
            flush=True,
        )
        # The previously reviewed title digest is part of this release.
        with writer("verify", "--batch", "recovery", "--input", package) as (
            _,
            omitted,
        ):
            omitted(1, "active batch identity mismatch")
        with writer(
            "apply", "--batch", "recovery", "--input", package, "--titles", titles
        ) as (_, unsigned):
            unsigned(1, "unreviewed title artifact")
        require(observe(db) == full, "Unreviewed title set changed publication")
    first = fingerprint(db, "first")
    # This resembles the negative foreign-key probes on removal of a source.
    for relation, column in [
        ("section", "grade_doc"),
        ("section", "schedule_doc"),
        ("enrollment", "doc"),
    ]:
        for row in db.execute(
            f"EXPLAIN (ANALYZE,BUFFERS) SELECT 1 FROM {relation} WHERE {column}=0"
        ):
            print(row[0])
    physical = fingerprint(db, "physical before retry", physical=True)
    run("apply", *args)
    require(
        observe(db) == full
        and fingerprint(db, "physical after retry", physical=True) == physical,
        "Same delivery rewrote a fact, tuple version or publication",
    )

    with connect() as blocker:
        with writer("rollback", "--batch", "recovery") as (process, finish):
            with blocker.transaction():
                blocker.execute("LOCK TABLE publication IN SHARE MODE")
                await_lock(blocker, process, blocked=True)
                require(observe(db) == full, "Old version changed during rollback")
            finish()
    require(
        observe(db) == (2, *empty[1:]) and fingerprint(db, "rolled back") == initial,
        "Rollback mismatch",
    )
    run("apply", *args)
    require(
        observe(db) == (3, *full[1:]) and fingerprint(db, "reimported") == first,
        "Reimport mismatch",
    )
    run("verify", *args)
    restore(db)
    require(
        observe(db) == (3, *full[1:]) and fingerprint(db, "restored") == first,
        "Restoration mismatch",
    )
    run("verify", *args)
    run("rollback", "--batch", "recovery")
    require(
        observe(db) == (4, *empty[1:])
        and fingerprint(db, "restored rollback") == initial,
        "Rollback on restored batch failed",
    )
    require(
        db.execute("SELECT count(*) FROM history_before_restore.section").fetchone()
        == (110208,),
        "Rollback crossed the restored schema",
    )
    print(
        "PASS interruption, reader isolation, double import, retry, rollback, reimport, restore and restored undo"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("package", type=Path)
    parser.add_argument("titles", type=Path, nargs="?")
    parser.add_argument("--inside", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if not args.inside:
        paths = [args.package.resolve()]
        if args.titles:
            paths.append(args.titles.resolve())
        sys.exit(launch(__file__, *paths))
    with connect() as connection:
        drill(connection, args.package, args.titles)
