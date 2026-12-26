"""Run the pinned full archive offline in a new, private PostgreSQL 16 cluster."""

import argparse
from collections import Counter, defaultdict
import csv
from getpass import getuser
import hashlib
import io
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ARCHIVE_SHA = "b9fd1df984247c5f95501ec18edc1a184aa609145b7d4bbeaca828c1ad9d9ae0"
MANIFEST_SHA = "bb35033a7fffd94e23c6bcb8eba5a985b5b69eb78e0f84e970611976125662da"
HERE = Path(__file__).resolve().parent
CONTROLS = (
    "prior_sections",
    "current_sections",
    "prior_enrollment",
    "current_enrollment",
)


def check(ok, message):
    if not ok:
        raise ValueError(message)


def unpack(source, target):
    # Only this reviewed edition may supply executable Python or psql commands.
    data = source.read_bytes()
    check(hashlib.sha256(data).hexdigest() == ARCHIVE_SHA, "Unexpected archive digest")
    with ZipFile(io.BytesIO(data)) as archive:
        manifest = archive.read("SHA256SUMS")
        check(
            hashlib.sha256(manifest).hexdigest() == MANIFEST_SHA, "Unexpected manifest"
        )
        files = {
            name: digest
            for digest, name in map(str.split, manifest.decode().splitlines())
        }
        files["SHA256SUMS"] = MANIFEST_SHA
        check(
            len(files) == len(archive.infolist()) == 69, "Missing or duplicate members"
        )
        for item in archive.infolist():
            name = item.filename
            check(
                re.fullmatch(r"[A-Za-z0-9_./-]+", name)
                and not set(name.split("/")) & {"", ".", ".."}
                and stat.S_IFMT(item.external_attr >> 16) in (0, stat.S_IFREG),
                f"Unsafe path {name!r}",
            )
            content = archive.read(item)
            check(
                hashlib.sha256(content).hexdigest() == files.pop(name),
                f"Bad digest {name}",
            )
            path = target / name
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as output:
                output.write(content)
    print("ZIP, 69 paths, 68 member hashes verified", flush=True)


def rows(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def check_eari(replay, facts):
    # Independently sum shared subject reports across colleges before comparing.
    def values(row):
        return Counter({field: int(row[field]) for field in CONTROLS})

    colleges = defaultdict(Counter)
    parents = set()
    links = 0
    for row in rows(replay / "eari_validation.csv"):
        colleges[row["report_term"], row["subject"]].update(values(row))
        parents.add((row["report_term"], row["college"]))
        links += 1
    check(
        (len(parents), links, len(colleges)) == (772, 8726, 8662),
        "EARI parent coverage",
    )
    terms = defaultdict(Counter)
    for row in rows(replay / "eari_reports.csv"):
        key = row["report_term"], row["subject"]
        check(row["parse_state"] == "ok" and colleges.pop(key) == values(row), key)
        terms[key[0]].update(values(row))
    check(not colleges and len(terms) == 43, "EARI report coverage")
    for row in rows(replay / "eari_root_totals.csv"):
        term = row["report_term"]
        check(terms.pop(term) == values(row), f"EARI root totals {term}")
    check(not terms, "Missing EARI root totals")

    # Report replay and package facts have different sort orders.
    sources = {
        (r["url"], r["sha256"]): r["doc"]
        for r in rows(facts / "source.csv")
        if r["kind"] == "eari" and r["eari_check"] == "equal"
    }

    def identity(row):
        return tuple(row[k] for k in ("campus", "subject", "catalog", "strm"))

    expected = {}
    for row in rows(facts / "enrollment.csv"):
        key = identity(row)
        check(key not in expected, f"Duplicate {key}")
        expected[key] = row
    check(len(expected) == 182852, "EARI fact count")
    bases = Counter()
    lookbacks = 0
    for row in rows(replay / "eari_positive.csv"):
        key = identity(row)
        fact = expected.pop(key)
        check(sources[row["report_url"], row["sha256"]] == fact["doc"], key)
        for a, b in (
            ("source_row", "row_no"),
            ("sections_with_enrollment", "enrolled_sections"),
            ("basis", "basis"),
            ("enrollment", "enrollment"),
            ("capacity", "capacity"),
            ("open_seats", "open_seats"),
        ):
            check(row[a] == fact[b], (key, b))
        if row["report_term"] == "SP2027":
            check(row["term"] == "SP2026" and row["basis"] == "prior_15_day", key)
            lookbacks += 1
        bases[row["basis"]] += 1
    check(not expected and lookbacks == 5738, "Missing EARI keys or wrong lookbacks")
    print("43 terms × 4 controls, 8662 reports, 182852 EARI keys verified", dict(bases))


def run_reference(archive, scratch):
    package = scratch / "input"
    unpack(archive, package)
    # No inherited PG variables, .pg_service, remote DSN, startup files or TCP.
    env = {
        "PATH": os.environ["PATH"],
        "HOME": str(scratch),
        "LC_ALL": "C.UTF-8",
        "PYTHONDONTWRITEBYTECODE": "1",
    }
    if os.environ.get("PYTHONPATH"):
        env["PYTHONPATH"] = os.environ["PYTHONPATH"]

    def run(*args, cwd=package, capture=False):
        print("+", *args, flush=True)
        result = subprocess.run(
            args,
            env=env,
            check=True,
            cwd=cwd,
            text=True,
            stdout=subprocess.PIPE if capture else None,
        )
        return result.stdout

    check(
        re.search(r"PostgreSQL\) 16\.", run("postgres", "--version", capture=True)),
        "Need PostgreSQL 16",
    )
    run(sys.executable, "tools/offline_check.py")
    port = "26216"
    database = "waho_reference"
    # User and socket are single argv values. The temporary directory is not user supplied.
    user = getuser()
    data = scratch / "cluster"
    run(
        "initdb",
        "-D",
        data,
        "-U",
        user,
        "--encoding=UTF8",
        "--locale=C",
        "--auth-local=peer",
        "--auth-host=reject",
    )
    pg = ["pg_ctl", "-D", data, "-w"]
    connection = ["-h", scratch, "-p", port, "-U", user]
    psql = ["psql", "-X", "-v", "ON_ERROR_STOP=1", *connection, "-d", database]
    try:
        run(
            *pg,
            "-o",
            f"-c listen_addresses='' -k {scratch} -p {port}",
            "-l",
            scratch / "pg.log",
            "start",
        )
        run("createdb", *connection, "--maintenance-db=postgres", database)
        identity = run(
            *psql,
            "-Atc",
            """SELECT current_setting('data_directory')
            WHERE current_setting('server_version_num')::int/10000 = 16
              AND current_database()='waho_reference' AND inet_server_addr() IS NULL
              AND NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
                              WHERE n.nspname !~ '^(pg_|information_schema)')""",
            capture=True,
        )
        check(identity.strip() == str(data), "Unexpected database or nonempty cluster")
        run(*psql, "-f", "import.psql")
        run(*psql, "-f", "verify.psql")
        fingerprint = [*psql, "-At", "-f", HERE / "reference_fingerprint.sql"]
        before = run(*fingerprint, capture=True)
        print("Before replay:", before, flush=True)
        again = run(*psql, "-f", "import.psql", capture=True)
        print(again)
        check(again.splitlines().count("INSERT 0 0") == 3, "Second import changed rows")
        run(*psql, "-f", "tools/synthetic_test.sql")
        after = run(*fingerprint, capture=True)
        print("After replay and synthetic rollback:", after, flush=True)
        check(
            before == after and after.rstrip().endswith("t|t"),
            "Synthetic rollback mismatch",
        )
        run(*psql, "-f", HERE / "verify-reference.psql")
    finally:
        if (data / "postmaster.pid").exists():
            run(*pg, "stop", "-m", "fast")
    replay = shutil.copytree(package / "eari", scratch / "replay" / "eari")
    run(sys.executable, "eari_parse.py", "--replay", "eari_snapshot.json", cwd=replay)
    run(sys.executable, "eari_check.py", cwd=replay)
    check_eari(replay, package / "data")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    options = parser.parse_args()
    check(sys.version_info >= (3, 11), "Need Python 3.11+")
    with TemporaryDirectory(prefix="waho-v2-", dir="/tmp") as directory:
        run_reference(options.archive, Path(directory))
