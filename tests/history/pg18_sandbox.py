"""Isolate history integration tests from all local and external databases."""

import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]

# Start the real sandbox in a disposable root. Nothing is read from .env.local.
LAUNCHER = """
import {spawnSync} from 'node:child_process';
import {startSandbox} from './scripts/dev-db/start.mjs';
const sandbox = await startSandbox({root:process.env.HISTORY_TEST_ROOT,referenceDump:''});
try {
  const result=spawnSync(process.env.HISTORY_PYTHON,[process.argv[1],'--inside',...process.argv.slice(2)],{
    env:sandbox.env,stdio:'inherit'
  });
  process.exitCode=result.status ?? 1;
} finally {
  await sandbox.stop();
}
"""


def launch(script, *arguments):
    with TemporaryDirectory(prefix="waho-history-test-") as root:
        env = {
            k: os.environ[k]
            for k in ("HOME", "PATH", "PYTHONPATH", "LANG")
            if k in os.environ
        }
        env.update(HISTORY_TEST_ROOT=root, HISTORY_PYTHON=sys.executable)
        return subprocess.run(
            [
                "node",
                "--input-type=module",
                "-e",
                LAUNCHER,
                str(Path(script).resolve()),
                *arguments,
            ],
            cwd=ROOT,
            env=env,
        ).returncode


def connect():
    # The Node dev launcher sets empty libpq service fields. Strip all implicit overrides.
    for variable in tuple(os.environ):
        if variable.startswith("PG"):
            del os.environ[variable]
    import psycopg

    directory = Path(os.environ["HISTORY_TEST_ROOT"]).resolve()
    url = os.environ["DATABASE_URL"]
    if not re.fullmatch(
        r"postgresql://waho_local:[a-f0-9]{64}@127\.0\.0\.1:\d+/waho_[a-f0-9]{12}", url
    ):
        raise RuntimeError("Private sandbox URL required")
    db = psycopg.connect(url, autocommit=True)
    info = db.execute(
        "SELECT current_setting('data_directory'),current_setting('server_version_num')::int/10000"
    ).fetchone()
    if info != (str(directory / "data"), 18):
        db.close()
        raise RuntimeError("Not the fresh PostgreSQL 18 test sandbox")
    db.execute("SET search_path TO pg_catalog, osu_history_dev")
    return db
