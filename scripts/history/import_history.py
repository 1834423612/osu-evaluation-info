"""CLI entry point. Writes are serialized, transactional and scoped to one domain."""

import argparse
import hashlib
import json
import os
import re
import sys
import subprocess
import tempfile
import time
from contextlib import nullcontext
from pathlib import Path

from package import package_root

LOCK = 3742095192
# Compatibility for the reviewed, body-free initial delivery. The streaming
# reader checks the entire file before any staged title can be published.
ORIGINAL_TITLES = "ad2bf60c0c9a2537126654e4eb6e1b63eaa8a184c1cb33005012182c475a823e"
KB_URL = r"https://kb\.osu\.edu/server/api/core/bitstreams/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/content"


def options():
    p = argparse.ArgumentParser(allow_abbrev=False)
    p.add_argument(
        "action",
        choices=[
            "validate",
            "inspect",
            "compare-bulletins",
            "migrate",
            "dry-run",
            "apply",
            "verify",
            "rollback",
            "backup",
        ],
    )
    p.add_argument("--output", type=Path)
    p.add_argument("--editions", type=Path)
    p.add_argument("--input", type=Path)
    p.add_argument("--sha256")
    p.add_argument("--titles", type=Path)
    p.add_argument("--titles-sha256")
    p.add_argument("--batch", default="osu-v2")
    p.add_argument("--report", type=Path)
    p.add_argument("--production", action="store_true")
    p.add_argument("--target")
    p.add_argument("--approve-prior", action="store_true")
    args = p.parse_args()
    if args.action == "compare-bulletins" and not (
        args.editions and args.output and args.input
    ):
        p.error("compare-bulletins requires --editions, --output and --input")
    if args.action == "backup" and not args.output:
        p.error("backup requires --output")
    if not re.fullmatch(r"[a-zA-Z0-9_.-]{1,64}", args.batch):
        p.error("invalid batch")
    if args.action in ("validate", "apply", "dry-run", "verify") and not args.input:
        p.error("--input is required")
    if args.action == "rollback" and "--batch" not in sys.argv:
        p.error("explicit --batch required")
    return args


def connect(args, schema):
    import psycopg
    from psycopg.conninfo import conninfo_to_dict

    url = os.environ.get("DATABASE_URL", "")
    info = conninfo_to_dict(url)
    if (
        not url.startswith(("postgresql://", "postgres://"))
        or not info.get("dbname")
        or not info.get("user")
        or any(x in info for x in ("options", "hostaddr", "service"))
    ):
        raise ValueError("explicit PostgreSQL URL required")
    if args.production:
        if schema != "osu_history" or info.get("sslmode") != "verify-full":
            raise ValueError("production requires verified TLS")
    elif (
        schema != "osu_history_dev"
        or info.get("host") != "127.0.0.1"
        or info.get("user") != "waho_local"
        or not re.fullmatch(r"waho_[0-9a-f]{12}", info["dbname"])
    ):
        raise ValueError("expected a project sandbox")
    db = psycopg.connect(url, connect_timeout=8, application_name="waho-history")
    try:
        # The snapshot used for comparisons must start after the writer lock.
        # READ COMMITTED refreshes it after target validation. Reuse decisions
        # themselves are materialized in one statement with one MVCC snapshot.
        db.execute(
            "SET TRANSACTION ISOLATION LEVEL READ COMMITTED"
            if args.action != "compare-bulletins"
            else "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"
        )
        if args.action in ("inspect", "backup"):
            db.execute("SET TRANSACTION READ ONLY")
        db.execute(
            "SET LOCAL lock_timeout='3s'; SET LOCAL statement_timeout='100s'; SET LOCAL idle_in_transaction_session_timeout='90s'; SET LOCAL search_path=pg_catalog,pg_temp"
        )
        name, user, local, marker = db.execute(
            """SELECT current_database(),current_user,inet_server_addr()='127.0.0.1'::inet,
            to_regclass('public.waho_sandbox') IS NOT NULL"""
        ).fetchone()
        if name != info["dbname"] or user != info["user"]:
            raise ValueError("target mismatch")
        fingerprint = hashlib.sha256(
            json.dumps(
                [info.get("host"), info.get("port"), name, user, schema]
            ).encode()
        ).hexdigest()
        if args.production:
            if (
                not db.pgconn.ssl_in_use
                or marker
                or (args.action != "inspect" and args.target != fingerprint)
            ):
                raise ValueError("wrong production target, inspect first")
        elif (
            not local
            or not marker
            or db.execute("SELECT count(*) FROM public.waho_sandbox").fetchone()[0] != 1
        ):
            raise ValueError("sandbox marker required")
        if args.action == "inspect":
            print(
                json.dumps(
                    {
                        "target": fingerprint,
                        "schema": schema,
                        "installed": db.execute(
                            "SELECT to_regnamespace(%s) IS NOT NULL", (schema,)
                        ).fetchone()[0],
                    }
                )
            )
        elif not db.execute("SELECT pg_try_advisory_xact_lock(%s)", (LOCK,)).fetchone()[
            0
        ]:
            raise ValueError("another history operation holds the lock")
        return db
    except Exception:
        db.close()
        raise


def reviewed_records(args):
    # One pass through the reviewed bytes. COPY is rolled back on any mismatch.
    digest = hashlib.sha256()
    total = 0
    with args.titles.open("rb") as stream:
        while line := stream.readline(262145):
            total += len(line)
            if len(line) > 262144 or total > 128 * 1024 * 1024:
                raise ValueError("title artifact limit")
            digest.update(line)
            yield json.loads(line)
    if digest.hexdigest() != args.titles_sha256:
        raise ValueError("unreviewed title artifact")


def titles(db, schema, args, root):
    if not args.titles:
        return 0

    from bulletin_proof import TitleProof
    from psycopg.types.json import Jsonb

    if not re.fullmatch("[a-f0-9]{64}", args.titles_sha256 or ""):
        raise ValueError("unreviewed title artifact")
    proof = TitleProof(root, args.editions)
    db.execute(
        """CREATE TEMP TABLE additions(campus text,subject text,catalog text,strm int,
      title text,url text,digest text,locator text,anchors jsonb,companion jsonb,
      PRIMARY KEY(campus,subject,catalog,strm)) ON COMMIT DROP"""
    )
    with db.cursor().copy("COPY additions FROM STDIN") as dest:
        for r in reviewed_records(args):
            if r["status"] != "enrich":
                continue
            gap = r["reason"] == "bulletin_gap"
            if (
                (not gap and (r["reason"] != "verified_title" or not r.get("schedule")))
                or not proof.matches(
                    r, original_artifact=args.titles_sha256 == ORIGINAL_TITLES
                )
                or not (
                    re.fullmatch(
                        r"https://registrar\.osu\.edu/media/[\w-]+/[\w.-]+\.pdf",
                        r["sourceUrl"],
                    )
                    or (
                        (gap or r["campus"] == "LMA")
                        and re.fullmatch(KB_URL, r["sourceUrl"])
                    )
                )
                or not re.fullmatch("[a-f0-9]{64}", r["sha256"])
                or not 0 < len(r["title"]) <= 300
                or not re.fullmatch(r"page=\d+&column=\d+", r["locator"])
            ):
                raise ValueError("invalid title provenance or title conflict")
            companion = None
            if not gap and (r.get("secondSourceUrl") or r["campus"] == "LMA"):
                if (
                    r["campus"] != "LMA"
                    or not re.fullmatch(KB_URL, r["secondSourceUrl"])
                    or r["sourceUrl"] == r["secondSourceUrl"]
                    or not re.fullmatch("[a-f0-9]{64}", r["secondSha256"])
                    or not re.fullmatch(r"page=\d+&column=\d+", r["secondLocator"])
                ):
                    raise ValueError("invalid campus catalogue provenance")
                companion = Jsonb(
                    dict(
                        url=r["secondSourceUrl"],
                        sha256=r["secondSha256"],
                        locator=r["secondLocator"],
                    )
                )
            dest.write_row(
                (
                    r["campus"],
                    r["subject"],
                    r["catalog"],
                    r["strm"],
                    r["title"],
                    r["sourceUrl"],
                    r["sha256"],
                    r["locator"],
                    None if gap else Jsonb(r["schedule"]),
                    companion,
                )
            )
    invalid, added = db.execute(
        f"""WITH published AS MATERIALIZED (
        SELECT DISTINCT c.campus_code campus,c.subject,c.catalog_number catalog,c.term_code::int strm
        FROM osu_catalog.course_snapshots c JOIN {schema}.catalog_heads h
        ON (h.term_code,h.run_id)=(c.term_code,c.last_seen_run)
        WHERE EXISTS (SELECT 1 FROM additions WHERE anchors IS NULL)
        ), verified AS (
        SELECT s.campus,s.subject,s.catalog,s.strm,
          jsonb_agg(jsonb_build_object('url',d.url,'sha256',d.sha256,'row',s.locator))
            FILTER(WHERE d.doc IS NOT NULL) anchors,
          bool_or(s.grade_doc IS NOT NULL) graded,
          bool_or(l.decision='identity_conflict' OR coalesce(old.disputed,false)) disputed
        FROM incoming_section s LEFT JOIN incoming_source d ON s.schedule_doc=d.doc
        JOIN links l ON (s.strm,s.class_number)=(l.strm,l.class_number)
        LEFT JOIN {schema}.section old ON (s.strm,s.class_number)=(old.strm,old.class_number)
        GROUP BY 1,2,3,4)
        SELECT count(*) FILTER(WHERE
        CASE WHEN a.anchors IS NULL THEN
          v.anchors IS NOT NULL OR NOT (coalesce(v.graded,false) OR e.doc IS NOT NULL)
          OR (p.title IS NULL AND live.strm IS NOT NULL)
        ELSE v.anchors IS NULL OR NOT (a.anchors @> v.anchors AND v.anchors @> a.anchors)
          OR jsonb_array_length(v.anchors)<>jsonb_array_length(a.anchors)
        END
        OR (p.title IS NULL AND v.disputed)
        OR (p.title IS NOT NULL AND (p.title,p.url,p.digest,p.locator,p.companion)
        IS DISTINCT FROM (a.title,a.url,a.digest,a.locator,a.companion))),
        count(*) FILTER (WHERE p.title IS NULL) FROM additions a
        LEFT JOIN verified v USING(campus,subject,catalog,strm)
        LEFT JOIN incoming_enrollment e USING(campus,subject,catalog,strm)
        LEFT JOIN published live USING(campus,subject,catalog,strm)
        LEFT JOIN {schema}.title p USING(campus,subject,catalog,strm)"""
    ).fetchone()
    if invalid:
        raise ValueError("title conflict or missing schedule")
    return added


def backup(schema, destination):
    from psycopg.conninfo import conninfo_to_dict

    info = conninfo_to_dict(os.environ["DATABASE_URL"])
    env = {
        k: os.environ[k]
        for k in ("PATH", "HOME", "PGSSLROOTCERT", "LD_LIBRARY_PATH")
        if k in os.environ
    }
    for name in (
        "user",
        "password",
        "host",
        "port",
        "dbname",
        "sslmode",
        "sslrootcert",
    ):
        if name in info:
            env["PG" + ("DATABASE" if name == "dbname" else name.upper())] = info[name]
    with tempfile.NamedTemporaryFile(dir=destination.parent) as out:
        subprocess.run(
            [
                "pg_dump",
                "--no-password",
                "--strict-names",
                "--schema=" + schema,
                "--format=custom",
                "--no-owner",
                "--no-acl",
            ],
            env=env,
            stdout=out,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=75,
        )
        out.flush()
        os.fsync(out.fileno())
        subprocess.run(
            ["pg_restore", "--exit-on-error", "--file=" + os.devnull, out.name],
            env=env,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=60,
        )
        os.link(out.name, destination)


def execute(db, args, schema, root, manifest):
    from changes import compare, publish, rollback, breakdown
    from reconcile import stage, reconcile, reuse
    from psycopg.types.json import Jsonb

    if args.action == "inspect":
        return
    if args.action == "compare-bulletins":
        from bulletin_audit import inventory, compare as compare_bulletins

        args.output.mkdir(mode=0o700)
        inventory(db, schema, args.output)
        db.rollback()
        compare_bulletins(root, args.editions, args.output)
        return
    if args.action == "backup":
        backup(schema, args.output)
        return
    if args.action == "migrate":
        for key in ["history", "history-stock"]:
            db.execute(
                Path("db/schemas", key + ".sql")
                .read_text()
                .replace("__HISTORY__", schema)
            )
        return
    if args.action == "rollback":
        rollback(db, schema, args.batch)
        return
    legacy = args.batch == "v1-regional"
    stage(db, root, schema, legacy)
    links = reuse(db, schema)
    counts = compare(db, schema, args.approve_prior)
    added = titles(db, schema, args, root)
    title_artifact = args.titles_sha256 if args.titles else None
    metadata = dict(
        new_titles=added,
        title_artifact=title_artifact,
        aliases={"CLASSICS": "CLAS"} if legacy else {},
    )
    summary = dict(links=links, facts=counts, **metadata)
    print(json.dumps(summary), flush=True)
    if args.report:
        with args.report.open("x", encoding="utf8") as report:
            # Legacy readers expect the links and facts rows at the top level.
            json.dump({"summary": summary, **metadata, **breakdown(db)}, report)
    if any(v["conflict"] for v in counts.values()):
        raise ValueError("field conflict, no changes published")
    changed = added or any(
        v["insert"] or v["enrich"] or v["supersede"] for v in counts.values()
    )
    old = db.execute(
        f"SELECT manifest,summary->>'title_artifact' FROM {schema}.batch WHERE name=%s AND rolled_back_at IS NULL",
        (args.batch,),
    ).fetchone()
    if old and (old != (manifest, title_artifact) or changed):
        raise ValueError("active batch identity mismatch")
    if args.action == "verify" and (changed or not old):
        raise ValueError("batch absent or incomplete")
    if args.action == "apply" and changed:
        batch = db.execute(
            f"INSERT INTO {schema}.batch(name,manifest,summary) VALUES(%s,%s,%s) RETURNING id",
            (args.batch, manifest, Jsonb(summary)),
        ).fetchone()[0]
        publish(db, schema, batch, counts)
        if added:
            db.execute(
                f"""INSERT INTO {schema}.title(campus,subject,catalog,strm,title,url,digest,locator,batch_id,companion)
                SELECT a.campus,a.subject,a.catalog,a.strm,a.title,a.url,a.digest,a.locator,%s,a.companion
                FROM additions a LEFT JOIN {schema}.title p USING(campus,subject,catalog,strm) WHERE p.title IS NULL""",
                (batch,),
            )
            if db.execute(
                f"""SELECT EXISTS(SELECT campus,subject,catalog,strm,title,url,digest,locator,companion
                    FROM additions EXCEPT SELECT campus,subject,catalog,strm,title,url,digest,locator,companion FROM {schema}.title)"""
            ).fetchone()[0]:
                raise ValueError("published title mismatch")
    elif not old and args.action == "apply":
        raise ValueError("unchanged content already registered under another batch")
    if args.action == "apply" and changed:
        if any(
            v["conflict"] or v["insert"] or v["enrich"]
            for v in compare_after(db, schema).values()
        ):
            raise ValueError("published projection mismatch")
    result = reconcile(db, root, schema, args.action != "dry-run", legacy)
    print(json.dumps({"compared": result, "bidirectional_differences": 0}))
    if args.action == "dry-run":
        db.rollback()


def compare_after(db, schema):
    from reconcile import FACTS
    from changes import compare

    for name in FACTS:
        db.execute("DROP TABLE pg_temp.delta_" + name)
    return compare(db, schema, False)


def main():
    args = options()
    start = time.monotonic()
    schema = os.environ.get("WAHO_HISTORY_SCHEMA")
    with (
        package_root(args.input, args.sha256)
        if args.input
        else nullcontext((None, None))
    ) as (root, manifest):
        if args.action != "validate":
            with connect(args, schema) as db:
                execute(db, args, schema, root, manifest)
        print(
            json.dumps(
                dict(
                    action=args.action,
                    batch=args.batch,
                    manifest=manifest,
                    seconds=round(time.monotonic() - start, 3),
                )
            )
        )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Connection errors and driver contexts can contain connection data.
        code = getattr(exc, "sqlstate", None)
        message = (
            str(exc)
            if isinstance(exc, ValueError) and type(exc) == ValueError
            else type(exc).__name__
        )
        if code:
            message = code + " " + exc.diag.message_primary
        print("History operation failed:", message, file=sys.stderr)
        sys.exit(1)
