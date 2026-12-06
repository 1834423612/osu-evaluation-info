#!/usr/bin/env python3
"""Refresh conservative RMP-to-OSU identity candidates from local official data."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

if __package__:
    from .course_matching import SubjectLexicon, course_token, course_parts, resolve_course
    from .identity_research import compatible_name_index, compatible_official_users
    from .matching_data import (
        reference_data, review_groups, reviewed_label_periods, audit_course_links, save_course_links,
        load_professors, execute_json_batches, stored_course_links, semantic_diff,
        plan_fingerprint,
    )
    from .mapping_coverage import stored_profile_coverage
else:
    from course_matching import SubjectLexicon, course_token, course_parts, resolve_course
    from identity_research import compatible_name_index, compatible_official_users
    from matching_data import (
        reference_data, review_groups, reviewed_label_periods, audit_course_links, save_course_links,
        load_professors, execute_json_batches, stored_course_links, semantic_diff,
        plan_fingerprint,
    )
    from mapping_coverage import stored_profile_coverage

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = ROOT / "db" / "schemas" / "rmp-app.sql"
LOCK_ID = 7241102917
DEFAULT_TERM_WINDOW = 0
SCHEMA_VERSION = "rmp-app-v4"
OSU_EMAIL = re.compile(r"^([a-z][a-z0-9_-]*\.\d+)@(?:buckeyemail\.)?osu\.edu$", re.I)


def normalize_name(value: str | None) -> str:
    """Compare names conservatively while ignoring case, accents, spaces and punctuation."""
    if not value:
        return ""
    folded = unicodedata.normalize("NFKD", value).casefold()
    return "".join(char for char in folded if char.isalnum())


def normalize_course_key(value: str | None) -> str | None:
    """Return only OSU-shaped course codes; raw review values remain untouched."""
    if not value:
        return None
    if re.search(r"[A-Za-z]\s+[A-Za-z]", value):
        return None
    normalized = re.sub(r"[\s_-]", "", value.upper())
    if not re.fullmatch(r"[A-Z]{2,20}\d{3,5}(?:\.\d{1,3})?[A-Z]{0,2}", normalized):
        return None
    return normalized


def osu_username(email: str | None) -> str | None:
    if not email:
        return None
    match = OSU_EMAIL.fullmatch(email.strip())
    return match.group(1).lower() if match else None


def confidence_score(
    *, name_exact: bool, campus_match: bool, department_match: bool, course_overlap: int
) -> int:
    return (
        (55 if name_exact else 0)
        + (15 if campus_match else 0)
        + (15 if department_match else 0)
        + (15 if course_overlap > 0 else 0)
    )


def should_auto_accept(
    *,
    name_exact: bool,
    campus_match: bool,
    department_match: bool,
    course_overlap: int,
    unique_for_professor: bool,
) -> bool:
    """Require four signals and exactly one official identity per source profile."""
    return all(
        (
            name_exact,
            campus_match,
            department_match,
            course_overlap > 0,
            unique_for_professor,
        )
    )


def apply_manual_reservations(
    candidates: list[dict[str, Any]], reserved: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Reserve reviewed profiles; independent RMP profiles can share an OSU account."""
    profiles = {int(item['professor_id']) for item in reserved}
    for item in candidates:
        if item["state"] == "accepted" and (
            int(item["professor_id"]) in profiles
        ):
            item["state"] = "candidate"
            item["evidence"]["manual_decision_reserved"] = True
    return candidates


def parse_args(argv: list[str] | None = None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dsn", help="PostgreSQL connection string; defaults to DATABASE_URL/.env.local")
    parser.add_argument("--term-window", type=int, default=DEFAULT_TERM_WINDOW,
                        help="Use the newest N complete terms; 0 (default) audits all available history.")
    parser.add_argument("--require-schema", action="store_true",
                        help="Require installed migrations; never run DDL (scheduled refreshes).")
    parser.add_argument("--audit-report", metavar="PATH", help="Write the full course/identity coverage audit as JSON.")
    parser.add_argument("--coverage-only", action="store_true",
                        help="Read stored profile totals and missing counts for every campus; never write or install schemas.")
    parser.add_argument("--expected-plan-sha256", help="Apply only the exact plan from a read-only audit.")
    parser.add_argument("--dry-run", action="store_true", help="Report candidates without changing mapping rows.")
    parser.add_argument(
        "--export-candidates",
        metavar="PATH",
        help="Write current pending candidate evidence as UTF-8 JSONL; requires --dry-run.",
    )
    parser.add_argument("--accept", action="append", default=[], metavar="RMP_ID:OSU_USERNAME",
                        help="Record a reviewed accepted mapping; repeat for multiple decisions.")
    parser.add_argument("--reject", action="append", default=[], metavar="RMP_ID:OSU_USERNAME",
                        help="Record a reviewed rejected mapping; repeat for multiple decisions.")
    parser.add_argument("--reviewed-identities", type=Path,
                        help="JSON object mapping RMP_ID:OSU_USERNAME to an individual source-backed reason.")
    parser.add_argument("--reason", default="Manual review through the mapping CLI",
                        help="Reason retained in the local mapping decision audit log.")
    args = parser.parse_args(argv)
    if not 0 <= args.term_window <= 16:
        parser.error("--term-window must be between 0 and 16.")
    if args.expected_plan_sha256 and (
        not re.fullmatch(r"[a-f0-9]{64}", args.expected_plan_sha256)
        or not args.require_schema or args.dry_run or args.coverage_only or not args.audit_report
    ):
        parser.error("--expected-plan-sha256 requires --require-schema and --audit-report on an apply run.")
    if args.export_candidates and not args.dry_run:
        parser.error("--export-candidates requires --dry-run.")
    if args.coverage_only and (args.accept or args.reject or args.export_candidates or args.reviewed_identities):
        parser.error("--coverage-only cannot change decisions or export candidate proposals.")
    try:
        reviewed = json.loads(args.reviewed_identities.read_text(encoding="utf-8")) if args.reviewed_identities else {}
        if not isinstance(reviewed, dict) or any(not isinstance(reason, str) or not reason.strip()
                                                or len(reason) > 2500 for reason in reviewed.values()):
            raise ValueError("Reviewed identities need one nonempty source-backed reason per RMP_ID:OSU_USERNAME.")
        args.decisions = parse_decisions([*args.accept, *reviewed], args.reject)
        args.decision_reasons = {key.lower(): reason.strip() for key, reason in reviewed.items()}
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    return args


def parse_decisions(accepted: list[str], rejected: list[str]) -> list[tuple[int, str, str]]:
    result: dict[tuple[int, str], str] = {}
    for state, values in (("accepted", accepted), ("rejected", rejected)):
        for value in values:
            raw_id, sep, username = value.partition(":")
            username = username.lower()
            if not sep or not raw_id.isdigit() or int(raw_id) < 1 or not osu_username(username + "@osu.edu"):
                raise ValueError("Manual mappings must have the form RMP_ID:lastname.number.")
            key = (int(raw_id), username)
            if key in result and result[key] != state:
                raise ValueError("A mapping cannot be accepted and rejected in the same command.")
            result[key] = state
    accepted_professors = [professor for (professor, _), state in result.items() if state == "accepted"]
    if len(set(accepted_professors)) != len(accepted_professors):
        raise ValueError("Each RMP profile can be accepted for only one OSU username.")
    return [(professor, username, state) for (professor, username), state in result.items()]


def export_candidates(
    path: str | Path,
    candidates: list[dict[str, Any]],
    professors: list[dict[str, Any]],
    identities: dict[str, dict[str, Any]],
) -> int:
    """Write pending exact-name candidates with their review evidence as JSONL."""
    profiles = {int(profile["legacy_id"]): profile for profile in professors}
    pending = sorted(
        (item for item in candidates if item["state"] == "candidate"),
        key=lambda item: (
            -int(item["score"]),
            int(item["professor_id"]),
            str(item["username"]),
        ),
    )
    destination = Path(path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with destination.open("w", encoding="utf-8", newline="\n") as report:
        for item in pending:
            profile = profiles.get(int(item["professor_id"]), {})
            identity = identities.get(str(item["username"]), {})
            row = {
                "rmp_profile_id": item["professor_id"],
                "rmp_name": " ".join(
                    part
                    for part in (
                        str(profile.get("first_name") or "").strip(),
                        str(profile.get("last_name") or "").strip(),
                    )
                    if part
                ),
                "rmp_department": profile.get("department"),
                "rmp_school_ids": sorted(profile.get("school_ids", [])),
                "rmp_course_codes": profile.get("course_codes", []),
                "osu_username": item["username"],
                "osu_display_name": identity.get("display_name"),
                "osu_name_variants": identity.get("names", []),
                "state": item["state"],
                "score": item["score"],
                "evidence": item["evidence"],
            }
            report.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    return len(pending)


def load_dsn(explicit: str | None) -> str:
    if explicit and explicit.strip():
        return explicit.strip()
    value = os.environ.get("DATABASE_URL", "").strip()
    if value:
        return value
    env_path = ROOT / ".env.local"
    if env_path.is_file():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            key, sep, raw = line.partition("=")
            if sep and key.strip() == "DATABASE_URL":
                return raw.strip().strip("\"'")
    raise RuntimeError("DATABASE_URL is missing from the environment and .env.local.")


def _object(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _campus(value: str | None) -> str:
    raw = (value or "").strip().upper()
    aliases = {"COLUMBUS": "COL", "LIMA": "LMA", "MANSFIELD": "MNS",
               "MARION": "MRN", "NEWARK": "NWK", "WOOSTER": "WST", "ATI": "WST"}
    return aliases.get(raw, raw)


def dict_rows(cursor) -> list[dict[str, Any]]:
    columns = [column.name for column in cursor.description]
    return [dict(zip(columns, row)) for row in cursor.fetchall()]


def connect_database(dsn: str):
    try:
        import psycopg
    except ImportError as exc:
        raise RuntimeError("Install psycopg with: python3 -m pip install 'psycopg[binary]>=3.2'") from exc
    conn = psycopg.connect(dsn, connect_timeout=5, application_name="osu-rmp-mapping-sync", autocommit=True)
    conn.execute("SET lock_timeout = '2s'")
    conn.execute("SET statement_timeout = '60s'")
    conn.execute("SET idle_in_transaction_session_timeout = '15s'")
    return conn


def ensure_schema(conn) -> None:
    """Run additive DDL once, then build the large lookup index without write locks."""
    exists = conn.execute("SELECT to_regclass('osu_rmp.app_migration') IS NOT NULL").fetchone()[0]
    installed = exists and conn.execute(
        "SELECT EXISTS (SELECT 1 FROM osu_rmp.app_migration WHERE version=%s)", (SCHEMA_VERSION,)
    ).fetchone()[0]
    if not installed:
        conn.execute(SCHEMA.read_text(encoding="utf-8"))
        conn.execute((SCHEMA.parent / "rmp-course-matching.sql").read_text(encoding="utf-8"))
    index = conn.execute(
        "SELECT i.indisvalid FROM pg_index i WHERE i.indexrelid=to_regclass('osu_rmp.idx_rmp_review_course_recent')"
    ).fetchone()
    if index and not index[0]:
        conn.execute("DROP INDEX CONCURRENTLY osu_rmp.idx_rmp_review_course_recent")
        index = None
    if not index:
        # Index creation can outlast a normal application query, without holding
        # the table write lock required by a regular CREATE INDEX.
        conn.execute("SET statement_timeout = '10min'")
        try:
            conn.execute(
                "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rmp_review_course_recent "
                "ON osu_rmp.review (professor_id, osu_rmp.course_key(class_name), "
                "osu_rmp.review_day(date_text) DESC, legacy_id DESC) WHERE active"
            )
        finally:
            conn.execute("SET statement_timeout = '60s'")
    index = conn.execute(
        "SELECT indisvalid FROM pg_index WHERE indexrelid=to_regclass('osu_rmp.idx_rmp_review_token_recent')"
    ).fetchone()
    if index and not index[0]:
        conn.execute("DROP INDEX CONCURRENTLY osu_rmp.idx_rmp_review_token_recent")
        index = None
    if not index:
        conn.execute("SET statement_timeout = '10min'")
        try:
            conn.execute("""CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_rmp_review_token_recent
                ON osu_rmp.review(professor_id,osu_rmp.review_course_token(class_name),
                  osu_rmp.review_day(date_text) DESC,legacy_id DESC) WHERE active""")
        finally:
            conn.execute("SET statement_timeout = '60s'")


def catalog_rows(conn, term_window: int) -> tuple[list[dict[str, Any]], list[str]]:
    if not conn.execute("SELECT to_regclass('osu_catalog.snapshot_versions') IS NOT NULL").fetchone()[0]:
        return [], []
    # Published generations remain immutable during new or failed refreshes.
    selected = conn.execute(
        """SELECT DISTINCT ON (term.code) term.code, v.run_id
             FROM osu_catalog.snapshot_versions v
             JOIN osu_catalog.sync_runs r ON r.id=v.run_id
             CROSS JOIN LATERAL jsonb_array_elements_text(r.terms) term(code)
             WHERE v.published_at IS NOT NULL AND r.status='complete'
             ORDER BY term.code DESC,v.published_at DESC LIMIT %s""", (term_window or None,)
    ).fetchall()
    if not selected:
        return [], []
    rows = []
    # The snapshot primary key begins with generation/term. Keep those equality
    # predicates fixed so each page is an index seek rather than a corpus sort.
    for term, run_id in selected:
        after = ""
        while True:
            batch = dict_rows(conn.execute(
            """WITH batch AS MATERIALIZED (
                 SELECT s.term_code,s.class_number,s.campus_code,s.subject,s.catalog_number,s.fetched_at,
                        s.data->'meetings' AS meetings
                 FROM osu_catalog.section_snapshots s
                 WHERE s.last_seen_run=%s::uuid AND s.term_code=%s AND s.class_number>%s
                   AND s.subject ~ '^[A-Z][A-Z-]{1,19}$'
                   AND s.catalog_number ~ '^[0-9]{3,5}([.][0-9]{1,3})?[A-Z]{0,2}$'
                 ORDER BY s.class_number LIMIT 500
             )
             SELECT s.term_code, s.class_number, s.campus_code, s.subject,
                    s.catalog_number, s.fetched_at,
                    instructor->>'email' AS email,
                    instructor->>'displayName' AS display_name
             FROM batch s
             LEFT JOIN LATERAL jsonb_array_elements(
                 CASE WHEN jsonb_typeof(s.meetings) = 'array'
                      THEN s.meetings ELSE '[]'::jsonb END
             ) meeting ON true
             LEFT JOIN LATERAL jsonb_array_elements(
                 CASE WHEN jsonb_typeof(meeting->'instructors') = 'array'
                      THEN meeting->'instructors' ELSE '[]'::jsonb END
             ) instructor ON true
             ORDER BY s.term_code,s.class_number""",
                (str(run_id), term, after),
            ))
            if not batch:
                break
            next_key = batch[-1]["class_number"]
            if next_key == after:
                raise RuntimeError("Official catalog pagination did not advance")
            after = next_key
            # Empty sections still advance the keyset; only real teacher facts
            # enter the model. Meetings/instructors in a section stay together.
            rows.extend(row for row in batch if row["email"] and row["display_name"])
    return rows, [r[0] for r in selected]


def retained_catalog_rows(conn, refreshed_terms: list[str]) -> list[dict[str, Any]]:
    """Preserve the last mapping evidence while an in-place catalog refresh is partial."""
    if not conn.execute("SELECT to_regclass('osu_catalog.snapshot_versions') IS NOT NULL").fetchone()[0]:
        return []
    return dict_rows(conn.execute(
        """SELECT ic.latest_term AS term_code,ic.source_record_key,ic.campus_code,ic.subject,
                   ic.catalog_number,ic.last_seen_at AS fetched_at,i.osu_email AS email,
                   i.display_name,ic.source
            FROM osu_rmp.instructor_course ic
            JOIN osu_rmp.instructor_identity i ON i.name_dot_number=ic.name_dot_number
            WHERE ic.active AND ic.source='official_catalog' AND NOT (ic.latest_term=ANY(%s))
              AND EXISTS (SELECT 1 FROM osu_catalog.sync_runs r
                WHERE r.status <> 'complete' AND r.terms ? ic.latest_term
                  AND r.started_at > coalesce((SELECT max(done.completed_at)
                    FROM osu_catalog.sync_runs done WHERE done.status='complete'
                      AND done.terms ? ic.latest_term), ic.last_seen_at))""", (refreshed_terms,)
    ))


def evaluation_rows(conn, term_window: int) -> tuple[list[dict[str, Any]], list[str]]:
    """Official evaluations provide usable identities before catalog collection."""
    if not conn.execute("SELECT to_regclass('osu_eval.instructor') IS NOT NULL").fetchone()[0]:
        return [], []
    terms = [row[0] for row in conn.execute(
        "SELECT label FROM osu_eval.term ORDER BY sort_key DESC LIMIT %s", (term_window or None,)
    ).fetchall()]
    if not terms:
        return [], []
    unique_rows, after = {}, 0
    while True:
        batch = dict_rows(conn.execute(
        """SELECT e.id AS evidence_id,t.label AS term_code,t.sort_key AS term_sort_key,
                   s.class_number,s.campus_code,su.code AS subject,
                   c.catalog AS catalog_number,e.updated_at AS fetched_at,
                   i.name_dot_number || '@osu.edu' AS email,
                   coalesce(n.first_name || ' ' || n.last_name,i.current_full_name) AS display_name
            FROM osu_eval.evaluation e
            JOIN osu_eval.instructor i ON i.id=e.instructor_id
            JOIN osu_eval.section s ON s.id=e.section_id
            JOIN osu_eval.term t ON t.id=s.term_id
            JOIN osu_eval.course c ON c.id=s.course_id AND NOT c.catalog_unknown
            JOIN osu_eval.subject su ON su.id=c.subject_id
            LEFT JOIN LATERAL (
                SELECT first_name,last_name FROM osu_eval.instructor_name_observation
                WHERE instructor_id=i.id AND term_id=t.id
                ORDER BY last_seen_run_id DESC,first_name,last_name LIMIT 1
            ) n ON true
            WHERE t.label=ANY(%s) AND e.id>%s AND EXISTS (
                SELECT 1 FROM osu_eval.evaluation_source_state es
                WHERE es.evaluation_id=e.id AND es.active
            ) ORDER BY e.id LIMIT 1000""", (terms, after)
        ))
        if not batch:
            break
        next_id = batch[-1]["evidence_id"]
        if next_id <= after:
            raise RuntimeError("Official evaluation pagination did not advance")
        after = next_id
        for row in batch:
            row.pop("evidence_id")
            # Preserve the former SELECT DISTINCT semantics across page bounds.
            unique_rows.setdefault(tuple(row.items()), row)
    for row in unique_rows.values():
        row["source"] = "official_evaluation"
    return list(unique_rows.values()), terms


def official_departments(conn) -> tuple[dict[str, set[str]], dict[str, int]]:
    exists = conn.execute("SELECT to_regclass('osu_eval.instructor') IS NOT NULL").fetchone()[0]
    if not exists:
        return {}, {}
    rows, after = [], ""
    while True:
        batch = conn.execute(
        """WITH selected AS MATERIALIZED (
               SELECT id,name_dot_number FROM osu_eval.instructor WHERE name_dot_number>%s
               ORDER BY name_dot_number LIMIT 500
             )
             SELECT i.name_dot_number,
                    array_remove(array_agg(DISTINCT s.department), NULL) AS departments,
                    min(i.id) AS instructor_id
             FROM selected i
             LEFT JOIN osu_eval.evaluation e ON e.instructor_id = i.id
             LEFT JOIN osu_eval.section s ON s.id = e.section_id
             GROUP BY i.name_dot_number ORDER BY i.name_dot_number""", (after,)
        ).fetchall()
        if not batch:
            break
        next_name = batch[-1][0]
        if next_name == after:
            raise RuntimeError("Official department pagination did not advance")
        after = next_name
        rows.extend(batch)
    departments: dict[str, set[str]] = {}
    instructor_ids: dict[str, int] = {}
    for username, values, instructor_id in rows:
        departments[username] = {normalize_name(v) for v in _list(values) if v}
        instructor_ids[username] = int(instructor_id)
    return departments, instructor_ids


def load_department_aliases(conn) -> dict[str, set[str]]:
    if not conn.execute("SELECT to_regclass('osu_rmp.department_alias') IS NOT NULL").fetchone()[0]:
        return {}
    aliases: dict[str, set[str]] = defaultdict(set)
    for rmp_label, official_label in conn.execute(
        "SELECT rmp_department,official_department FROM osu_rmp.department_alias"
    ).fetchall():
        aliases[normalize_name(rmp_label)].add(normalize_name(official_label))
    return aliases


def include_official_name_history(conn, identities: dict[str, dict[str, Any]]) -> None:
    """Add only aliases observed under that exact official OSU username."""
    if not conn.execute(
        "SELECT to_regclass('osu_eval.instructor_name_observation') IS NOT NULL"
    ).fetchone()[0]:
        return
    usernames = sorted(identities)
    for offset in range(0, len(usernames), 500):
        aliases = conn.execute(
        """SELECT i.name_dot_number,
                  array_agg(DISTINCT n.first_name || ' ' || n.last_name)
           FROM osu_eval.instructor i
           JOIN osu_eval.instructor_name_observation n ON n.instructor_id=i.id
           WHERE i.name_dot_number=ANY(%s)
           GROUP BY i.name_dot_number""",
            (usernames[offset:offset + 500],),
        ).fetchall()
        for username, values in aliases:
            identities[username]["names"] = sorted(set(identities[username]["names"]) | set(values))


def collect_catalog_facts(rows: list[dict[str, Any]]) -> tuple[dict[str, dict[str, Any]], list[tuple[Any, ...]]]:
    names: dict[str, set[str]] = defaultdict(set)
    courses: dict[str, set[tuple[str, str, str, str, str, str, str]]] = defaultdict(set)
    latest: dict[str, tuple[str, Any, str]] = {}
    for row in rows:
        username = osu_username(row.get("email"))
        display_name = str(row.get("display_name") or "").strip()
        if not username or not display_name:
            continue
        term = str(row.get("term_code") or "")
        names[username].add(display_name)
        course = normalize_course_key(f"{row.get('subject') or ''}{row.get('catalog_number') or ''}")
        campus = _campus(row.get("campus_code"))
        if course and campus:
            class_number = str(row.get("class_number") or "")
            courses[username].add((str(row.get("source") or "official_catalog"), term,
                                   class_number, str(row.get("source_record_key") or ""), campus,
                                   str(row.get("subject") or "").upper(),
                                   str(row.get("catalog_number") or "")))
        previous = latest.get(username)
        # Catalog term codes and evaluation labels use different formats. Prefer
        # current catalog identities, then compare their source's term ordering.
        sort_term = str(row.get("term_sort_key") or term)
        priority = "1" if row.get("source") != "official_evaluation" else "0"
        key = (priority + sort_term, str(row.get("fetched_at") or ""), display_name)
        if previous is None or key > previous:
            latest[username] = key
    identities: dict[str, dict[str, Any]] = {}
    course_rows: list[tuple[Any, ...]] = []
    for username, values in names.items():
        display = latest[username][2]
        email = username + "@osu.edu"
        identities[username] = {"email": email, "display_name": display,
                                "names": sorted(values), "courses": set()}
    for username, facts in courses.items():
        for source, term, class_number, old_source_key, campus, subject, catalog in facts:
            course_key = normalize_course_key(subject + catalog)
            identities[username]["courses"].add(course_key)
            source_key = old_source_key or f"{term}:{campus}:{class_number}"
            course_rows.append((username, source, source_key, campus,
                                course_key, subject, catalog, term))
    return identities, course_rows


def catalog_candidates(
    professors: list[dict[str, Any]], identities: dict[str, dict[str, Any]],
    schools: dict[int, str], department_evidence: dict[str, set[str]],
    department_aliases: dict[str, set[str]] | None = None,
    subject_lexicon: SubjectLexicon | None = None,
) -> list[dict[str, Any]]:
    department_aliases = department_aliases or {}
    by_name: dict[str, list[str]] = defaultdict(list)
    for username, item in identities.items():
        for name in item["names"]:
            normalized = normalize_name(name)
            if normalized and username not in by_name[normalized]:
                by_name[normalized].append(username)

    name_index = compatible_name_index(identities)
    potential: list[dict[str, Any]] = []
    professor_counts: Counter[int] = Counter()
    for profile in professors:
        professor_id = int(profile["legacy_id"])
        full_name = f"{profile.get('first_name') or ''} {profile.get('last_name') or ''}"
        normalized = normalize_name(full_name)
        if not normalized:
            continue
        raw_courses = {
            str(_object(entry).get("courseName") or "") for entry in _list(profile.get("course_codes"))
        } | set(profile.get("review_codes", []))
        professor_courses = {key for raw in raw_courses if (key := normalize_course_key(raw))}
        rmp_departments = normalize_name(str(profile.get("department") or ""))
        rmp_campuses = {schools[sid] for sid in profile.get("school_ids", []) if sid in schools}
        exact_users = set(by_name.get(normalized, []))
        profile_name = {field: str(profile.get(field) or "") for field in ("first_name", "last_name")}
        compatible_users = compatible_official_users(profile_name, name_index)
        for username in sorted(exact_users | compatible_users):
            name_exact = username in exact_users
            item = identities[username]
            osu_campuses = {fact[3] for fact in item.get("course_facts", [])}
            campus_intersection = sorted(rmp_campuses & osu_campuses)
            official_depts = department_evidence.get(username, set())
            alias_matches = sorted(department_aliases.get(rmp_departments, set()) & official_depts)
            dept_match = bool(rmp_departments and (rmp_departments in official_depts or alias_matches))
            academic_subjects = subject_lexicon.resolve(str(profile.get("department") or "")) if subject_lexicon else set()
            course_details, qualifying_campuses, course_intersection = [], [], set()
            supported = False
            for campus in campus_intersection:
                same_campus_courses = {fact[4] for fact in item.get("course_facts", []) if fact[3] == campus}
                taught_subjects = {course_token(fact[5]) for fact in item.get("course_facts", []) if fact[3] == campus}
                academic_match = sorted(academic_subjects & taught_subjects)
                matches = professor_courses & same_campus_courses
                if subject_lexicon:
                    for raw in sorted(raw_courses):
                        # A candidate's own teaching history cannot verify its
                        # identity by supplying the missing numeric subject.
                        if (parsed := course_parts(raw)) and not parsed[0]:
                            continue
                        resolved = resolve_course(raw, same_campus_courses, subject_lexicon,
                                                  department=str(profile.get("department") or ""), taught=same_campus_courses)
                        if resolved["state"] == "accepted":
                            matches.add(resolved["course_key"])
                            course_details.append({"raw": raw, "campus": campus, **resolved})
                course_intersection.update(matches)
                if matches and (dept_match or academic_match):
                    supported = True
                    if name_exact or len(matches) >= 2:
                        qualifying_campuses.append(campus)
            # Regional evaluation "departments" are often campus administrative
            # labels. An official subject taught at this same campus supplies the
            # academic signal; no campus or department aliases are invented.
            subject_department_match = bool(academic_subjects & {
                course_token(fact[5]) for fact in item.get("course_facts", []) if fact[3] in rmp_campuses
            })
            dept_match = dept_match or subject_department_match
            if not campus_intersection and not course_intersection and not dept_match:
                continue
            entry = {
                "professor_id": professor_id,
                "username": username,
                "name_exact": name_exact,
                "name_match_kind": "exact" if name_exact else "compatible_middle_name",
                "official_name_matches": sorted(
                    name for name in item["names"] if normalize_name(name) == normalized or (
                        not name_exact and compatible_official_users(
                            profile_name, compatible_name_index({username: {"names": [name]}})
                        )
                    )
                ),
                "campus_match": bool(campus_intersection),
                "campus_codes": qualifying_campuses or campus_intersection,
                "department_match": dept_match,
                "department_alias_matches": alias_matches,
                "rmp_department": profile.get("department"),
                "osu_departments": sorted(department_evidence.get(username, set())),
                "course_matches": sorted(course_intersection),
                "course_match_details": course_details,
                "subject_department_match": subject_department_match,
                "qualifying_campuses": qualifying_campuses,
                "official_sources": sorted({fact[1] for fact in item.get("course_facts", [])}),
                "rmp_courses": sorted(professor_courses),
                "school_ids": sorted(profile.get("school_ids", [])),
            }
            potential.append(entry)
            # Same-name entries without matching course and department evidence
            # do not compete with a complete, exact identity candidate.
            if supported:
                professor_counts[professor_id] += 1
    for entry in potential:
        entry["identity_candidate_count"] = professor_counts[entry["professor_id"]]
        accepted = should_auto_accept(
            name_exact=entry["name_exact"] or bool(entry["qualifying_campuses"]),
            campus_match=entry["campus_match"],
            department_match=entry["department_match"], course_overlap=len(entry["course_matches"]) if entry["qualifying_campuses"] else 0,
            unique_for_professor=professor_counts[entry["professor_id"]] == 1,
        )
        entry["state"] = "accepted" if accepted else "candidate"
        entry["score"] = confidence_score(
            name_exact=entry["name_exact"], campus_match=entry["campus_match"],
            department_match=entry["department_match"], course_overlap=len(entry["course_matches"]),
        )
        entry["evidence"] = {k: v for k, v in entry.items() if k not in {"professor_id", "username", "state", "score"}}
    return potential


def _manual_candidates(args, candidates: list[dict[str, Any]]) -> None:
    """Reserve identities named by this invocation before automatic upserts."""
    accepted = {(professor, username) for professor, username, state in args.decisions if state == "accepted"}
    accepted_profiles = {professor for professor, _, state in args.decisions if state == "accepted"}
    for item in candidates:
        if item["state"] == "accepted" and (
            item["professor_id"] in accepted_profiles
        ) and (item["professor_id"], item["username"]) not in accepted:
            item["state"] = "candidate"
            item["evidence"]["manual_decision_reserved"] = True


def stable_sha256(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False,
                                     default=str).encode()).hexdigest()


def refresh_fingerprint(candidates: list[dict[str, Any]], source_terms: list[dict[str, Any]]) -> str:
    """Stable snapshot identity: unchanged evidence does not create audit churn."""
    snapshot = {
        "terms": sorted(source_terms, key=lambda item: (item["source"], item["term"])),
        "candidates": sorted(candidates, key=lambda item: (item["professor_id"], item["username"])),
    }
    return hashlib.sha256(json.dumps(snapshot, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def _write_manual_decisions(conn, args) -> None:
    for professor_id, username, state in args.decisions:
        reason = args.decision_reasons.get(f"{professor_id}:{username}", args.reason)
        evidence = {"method": "manual", "reason": reason}
        if not conn.execute("SELECT 1 FROM osu_rmp.professor WHERE legacy_id=%s", (professor_id,)).fetchone():
            raise RuntimeError(f"RMP profile {professor_id} does not exist.")
        if not conn.execute("SELECT 1 FROM osu_rmp.instructor_identity WHERE name_dot_number=%s", (username,)).fetchone():
            raise RuntimeError(f"OSU identity {username} does not exist in the recent official snapshots.")
        old = conn.execute(
            "SELECT state,method,evidence FROM osu_rmp.professor_identity_map WHERE professor_id=%s AND name_dot_number=%s",
            (professor_id, username),
        ).fetchone()
        if old == (state, "manual", evidence):
            continue
        if state == "accepted":
            conflicts = conn.execute(
                """SELECT m.professor_id,m.name_dot_number,m.method FROM osu_rmp.professor_identity_map m
                   WHERE m.state='accepted' AND NOT (m.professor_id=%s AND m.name_dot_number=%s)
                     AND m.professor_id=%s""",
                (professor_id, username, professor_id),
            ).fetchall()
            if any(row[2] == "manual" for row in conflicts):
                raise RuntimeError(f"Manual mapping conflict for {professor_id}:{username}.")
            superseded = conn.execute(
                """UPDATE osu_rmp.professor_identity_map SET state='stale',updated_at=now()
                   WHERE state='accepted' AND method='evidence-v1' AND professor_id=ANY(%s)
                   RETURNING professor_id,name_dot_number""",
                ([row[0] for row in conflicts],),
            ).fetchall()
            for old_professor_id, old_username in superseded:
                conn.execute(
                    """INSERT INTO osu_rmp.mapping_decision_log
                         (professor_id,name_dot_number,previous_state,new_state,reason)
                       VALUES (%s,%s,'accepted','stale',%s)""",
                    (old_professor_id, old_username, f"Superseded: {reason}"),
                )
        conn.execute(
            """INSERT INTO osu_rmp.professor_identity_map
                   (professor_id,name_dot_number,state,method,score,evidence)
               VALUES (%s,%s,%s,'manual',%s,%s::jsonb)
               ON CONFLICT (professor_id,name_dot_number) DO UPDATE SET
                 state=EXCLUDED.state,method='manual',score=EXCLUDED.score,
                 evidence=EXCLUDED.evidence,updated_at=now()""",
            (professor_id, username, state, 100 if state == "accepted" else 0, json.dumps(evidence)),
        )
        conn.execute(
            """INSERT INTO osu_rmp.mapping_decision_log
                 (professor_id,name_dot_number,previous_state,new_state,reason)
               VALUES (%s,%s,%s,%s,%s)""",
            (professor_id, username, old[0] if old else None, state, reason),
        )


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        conn = connect_database(load_dsn(args.dsn))
    except RuntimeError as exc:
        print(f"[error] {exc}", file=sys.stderr)
        return 2
    locked = False
    try:
        if args.coverage_only:
            conn.execute("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
            if not conn.execute("SELECT to_regclass('osu_rmp.professor_identity_map') IS NOT NULL").fetchone()[0]:
                raise RuntimeError("Install the RMP application schema before reading mapping coverage.")
            coverage = stored_profile_coverage(conn)
            conn.execute("COMMIT")
            print(json.dumps(coverage, ensure_ascii=False, sort_keys=True, indent=2))
            if args.audit_report:
                destination = Path(args.audit_report)
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_text(json.dumps(coverage, ensure_ascii=False, sort_keys=True, indent=2), encoding="utf-8")
            return 0
        locked = bool(conn.execute("SELECT pg_try_advisory_lock(%s)", (LOCK_ID,)).fetchone()[0])
        if not locked:
            print("[error] Another RMP mapping refresh is already running.", file=sys.stderr)
            return 2
        if args.dry_run:
            schema_ready = conn.execute(
                "SELECT to_regclass('osu_rmp.app_migration') IS NOT NULL"
            ).fetchone()[0]
            if schema_ready:
                schema_ready = conn.execute(
                    "SELECT EXISTS (SELECT 1 FROM osu_rmp.app_migration WHERE version=%s)",
                    ("rmp-app-v1",),
                ).fetchone()[0]
            if not schema_ready:
                raise RuntimeError(
                    "Read-only dry runs require the RMP application schema; "
                    "run the normal sync once to install it."
                )
        elif args.require_schema:
            if not conn.execute("SELECT EXISTS (SELECT 1 FROM osu_rmp.app_migration WHERE version=%s)",
                                (SCHEMA_VERSION,)).fetchone()[0]:
                raise RuntimeError("Install the RMP application migrations before the scheduled refresh.")
            if not conn.execute("SELECT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid=to_regclass('osu_rmp.idx_rmp_review_token_recent') AND indisvalid)").fetchone()[0]:
                raise RuntimeError("Install the RMP review-token index before the scheduled refresh.")
        else:
            ensure_schema(conn)
        conn.execute("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
        conn.execute("SET LOCAL idle_in_transaction_session_timeout='2min'")
        print("[mapping] reading published catalog facts", flush=True)
        catalog, catalog_terms = catalog_rows(conn, args.term_window)
        print("[mapping] reading official evaluation history", flush=True)
        evaluations, evaluation_terms = evaluation_rows(conn, args.term_window)
        source_rows = catalog + retained_catalog_rows(conn, catalog_terms) + evaluations
        terms = sorted(set(catalog_terms + evaluation_terms), reverse=True)
        if not terms:
            raise RuntimeError("No complete OSU catalog or official evaluation snapshots are available.")
        print(f"[mapping] loaded {len(source_rows)} official observations", flush=True)
        identities, course_rows = collect_catalog_facts(source_rows)
        if not identities:
            raise RuntimeError("No OSU instructors with valid osu.edu usernames were found in official snapshots.")
        include_official_name_history(conn, identities)
        departments, official_ids = official_departments(conn)
        facts_by_user: dict[str, list[tuple[Any, ...]]] = defaultdict(list)
        for fact in course_rows:
            facts_by_user[fact[0]].append(fact)
        for username in identities:
            identities[username]["departments"] = sorted(departments.get(username, set()))
            identities[username]["official_instructor_id"] = official_ids.get(username)
            identities[username]["course_facts"] = facts_by_user[username]

        schools_rows = conn.execute("SELECT legacy_id, campus_code FROM osu_rmp.school").fetchall()
        school_codes = {int(sid): _campus(code) for sid, code in schools_rows}
        print("[mapping] reading bounded RMP profile/review batches", flush=True)
        professors = load_professors(conn)
        reviews = review_groups(conn)
        profile_index = {int(profile["legacy_id"]): profile for profile in professors}
        for professor_id, raw_course, _count in reviews:
            profile_index[int(professor_id)].setdefault("review_codes", []).append(raw_course or "")
        subject_lexicon, inventory = reference_data(conn, course_rows)
        print(f"[mapping] reconciling {len(professors)} profiles against {len(subject_lexicon.codes)} official subjects", flush=True)
        candidates = catalog_candidates(professors, identities, school_codes, departments,
                                        load_department_aliases(conn), subject_lexicon)
        manual_rows = conn.execute(
            """SELECT m.professor_id,m.name_dot_number,
                      coalesce(array_agg(DISTINCT s.campus_code) FILTER (WHERE s.campus_code IS NOT NULL),'{}')
               FROM osu_rmp.professor_identity_map m
               LEFT JOIN osu_rmp.professor_school ps ON ps.professor_id=m.professor_id
               LEFT JOIN osu_rmp.school s ON s.legacy_id=ps.school_id
               WHERE m.method='manual' AND m.state='accepted'
               GROUP BY m.professor_id,m.name_dot_number"""
        ).fetchall()
        manual_reserved = [{"professor_id": row[0], "username": row[1],
                            "campus_codes": [_campus(code) for code in row[2]]}
                           for row in manual_rows]
        apply_manual_reservations(candidates, manual_reserved)
        _manual_candidates(args, candidates)
        existing = conn.execute("SELECT professor_id,name_dot_number,state,method FROM osu_rmp.professor_identity_map").fetchall()
        rejected = {(row[0], row[1]) for row in existing if row[3] == "manual" and row[2] == "rejected"}
        rejected.update((pid, user) for pid, user, state in args.decisions if state == "rejected")
        for item in candidates:
            if (item["professor_id"], item["username"]) in rejected:
                item["state"] = "candidate"
                item["evidence"]["manual_rejection_reserved"] = True
        research = {}
        if conn.execute("SELECT to_regclass('osu_rmp.identity_research_result') IS NOT NULL").fetchone()[0]:
            research = {pid: {"state": state, "reason": reason} for pid, state, reason in conn.execute(
                "SELECT professor_id,state,reason FROM osu_rmp.identity_research_result"
            )}
        existing_pairs = {(pid, user) for pid, user, state, _method in existing if state == "accepted"}
        for item in candidates:
            pid, user = item["professor_id"], item["username"]
            if (item["state"] == "accepted" and (pid, user) not in existing_pairs
                and research.get(pid, {}).get("state") == "ambiguous"):
                item["state"] = "candidate"
                item["evidence"]["competing_official_research_accounts"] = True
        course_links, audit_summary = audit_course_links(
            professors, reviews, candidates, identities, school_codes, inventory, subject_lexicon, existing, args.decisions,
            review_periods=reviewed_label_periods(conn),
        )
        audit_summary["database_source_counts"] = dict_rows(conn.execute("""SELECT
            (SELECT count(*) FROM osu_rmp.professor) profiles,
            (SELECT count(*) FROM osu_rmp.professor WHERE NOT active) inactive_profiles,
            (SELECT count(*) FROM osu_rmp.review) reviews,
            (SELECT count(*) FROM osu_rmp.review WHERE NOT active) inactive_reviews,
            (SELECT count(*) FROM osu_rmp.legacy_supplement WHERE kind='review' AND matched_review_id IS NULL) pending_legacy_reviews"""))[0]
        audit_summary["source_fingerprints"] = dict_rows(conn.execute("""SELECT
            (SELECT md5(string_agg(legacy_id::text||':'||updated_at::text||':'||active::text,',' ORDER BY legacy_id))
             FROM osu_rmp.review) reviews,
            (SELECT md5(string_agg(legacy_id::text||':'||updated_at::text||':'||active::text,',' ORDER BY legacy_id))
             FROM osu_rmp.professor) profiles"""))[0]
        legacy = conn.execute("""SELECT l.professor_id,s.campus_code,l.payload#>>'{record,course}'
            FROM osu_rmp.legacy_supplement l JOIN osu_rmp.school s ON s.legacy_id=l.school_id
            WHERE l.kind='review' AND l.matched_review_id IS NULL""").fetchall()
        audit_summary["legacy_pending_evidence"] = [{"professor_id": pid, "campus_code": campus,
            "raw_course": raw, "excluded_from_scores": True,
            **resolve_course(raw or "", inventory.get(campus, set()), subject_lexicon,
                             department=profile_index.get(pid, {}).get("department") or "")}
            for pid, campus, raw in legacy]
        before_pairs = {(row[0], row[1]) for row in existing if row[2] == "accepted"}
        after_pairs = {(c["professor_id"], c["username"]) for c in candidates if c["state"] == "accepted"}
        after_pairs.update((row[0], row[1]) for row in existing if row[2] == "accepted" and row[3] == "manual")
        for pid, user, state in args.decisions:
            after_pairs.discard((pid, user))
            if state == "accepted":
                after_pairs = {pair for pair in after_pairs if pair[0] != pid}
                after_pairs.add((pid, user))
        identity_changes = {"before_accepted": len(before_pairs), "proposed_accepted": len(after_pairs),
            "newly_accepted": sorted(after_pairs - before_pairs), "no_longer_unambiguous": sorted(before_pairs - after_pairs)}
        report = {}
        if args.audit_report:
            stored_links = stored_course_links(conn)
            has_decisions = conn.execute("SELECT to_regclass('osu_rmp.course_decision') IS NOT NULL").fetchone()[0]
            manual_course_decisions = [r[0] for r in conn.execute("""
                SELECT to_jsonb(d) FROM osu_rmp.course_decision d
                ORDER BY professor_id,campus_code,raw_course_token
            """)] if has_decisions else []
            course_changes = semantic_diff(stored_links, course_links)
            report = {
                "summary": audit_summary, "source_terms": terms, "course_links": course_links,
                "identity_candidates": candidates, "identity_changes": identity_changes,
                "course_changes": course_changes, "manual_course_decision_count": len(manual_course_decisions),
                "reviewed_identity_decisions": [
                    {"professor_id": pid, "username": user, "state": state,
                     "reason": args.decision_reasons.get(f"{pid}:{user}", args.reason)}
                    for pid, user, state in args.decisions
                ],
                "profiles": [
                    {"professor_id": pid, "school_ids": profile["school_ids"], "research": research.get(pid)}
                    for pid, profile in profile_index.items()
                ],
                "plan_sha256": stable_sha256({
                    "sources": audit_summary["source_fingerprints"],
                    "terms": terms, "official_facts": sorted(course_rows),
                    "identity_candidates": candidates, "existing_identities": sorted(existing),
                    "identity_decisions": args.decisions, "decision_reasons": args.decision_reasons,
                    "default_decision_reason": args.reason if args.decisions else None,
                    "course_plan": plan_fingerprint(course_links),
                    "current_courses": plan_fingerprint(stored_links),
                    "manual_course_decisions": manual_course_decisions,
                }),
            }
            if args.expected_plan_sha256 and report["plan_sha256"] != args.expected_plan_sha256:
                raise RuntimeError("The reviewed RMP plan is stale. Run another read-only audit.")
        conn.execute("COMMIT")
        print("[course-audit] " + json.dumps(audit_summary, sort_keys=True))
        if args.audit_report:
            destination = Path(args.audit_report)
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open("x" if args.expected_plan_sha256 else "w", encoding="utf-8") as output:
                json.dump({**report, "status": "dry-run" if args.dry_run else "prepared"}, output,
                          ensure_ascii=False, sort_keys=True, default=str)
            print(f"[mapping] plan_sha256={report['plan_sha256']} course_transitions={len(report['course_changes'])}")
        print(f"[mapping] terms={','.join(terms)} identities={len(identities)} profiles={len(professors)} "
              f"name evidence candidates={len(candidates)} accepted={sum(c['state']=='accepted' for c in candidates)}")
        if args.dry_run:
            if args.decisions:
                print("[mapping] dry-run: manual decisions were validated but not saved")
            if args.export_candidates:
                exported = export_candidates(
                    args.export_candidates, candidates, professors, identities
                )
                print(
                    f"[mapping] exported {exported} pending candidates to "
                    f"{args.export_candidates}"
                )
            return 0

        with conn.transaction():
            conn.execute(
                "CREATE TEMP TABLE rmp_identity_stage (username text,display_name text,osu_email text,"
                "official_instructor_id bigint,names jsonb,departments jsonb) ON COMMIT DROP"
            )
            identities_json = [{"username": username, "display_name": item["display_name"], "osu_email": item["email"],
                                "official_instructor_id": item["official_instructor_id"], "names": item["names"],
                                "departments": item["departments"]} for username, item in identities.items()]
            execute_json_batches(conn,
                """INSERT INTO rmp_identity_stage
                   SELECT x.username,x.display_name,x.osu_email,x.official_instructor_id,x.names,x.departments
                   FROM jsonb_to_recordset(%s::jsonb) x(username text,display_name text,osu_email text,
                     official_instructor_id bigint,names jsonb,departments jsonb)""",
                identities_json,
            )
            conn.execute(
                """INSERT INTO osu_rmp.instructor_identity
                     (name_dot_number,display_name,osu_email,official_instructor_id,names,departments)
                   SELECT username,display_name,osu_email,official_instructor_id,names,departments FROM rmp_identity_stage
                   ON CONFLICT (name_dot_number) DO UPDATE SET display_name=EXCLUDED.display_name,
                     osu_email=EXCLUDED.osu_email,official_instructor_id=coalesce(EXCLUDED.official_instructor_id,
                     osu_rmp.instructor_identity.official_instructor_id),names=EXCLUDED.names,
                     departments=EXCLUDED.departments,updated_at=now()
                   WHERE ROW(osu_rmp.instructor_identity.display_name,osu_rmp.instructor_identity.osu_email,
                     osu_rmp.instructor_identity.official_instructor_id,osu_rmp.instructor_identity.names,
                     osu_rmp.instructor_identity.departments) IS DISTINCT FROM ROW(EXCLUDED.display_name,
                     EXCLUDED.osu_email,coalesce(EXCLUDED.official_instructor_id,
                     osu_rmp.instructor_identity.official_instructor_id),EXCLUDED.names,EXCLUDED.departments)"""
            )
            conn.execute(
                """CREATE TEMP TABLE rmp_course_stage (username text,source text,source_record_key text,
                   campus_code text,course_key text,subject text,catalog_number text,latest_term text) ON COMMIT DROP"""
            )
            if course_rows:
                execute_json_batches(conn,
                    """INSERT INTO rmp_course_stage
                       SELECT x.username,x.source,x.source_record_key,x.campus_code,x.course_key,x.subject,
                              x.catalog_number,x.latest_term
                       FROM jsonb_to_recordset(%s::jsonb) x(username text,source text,source_record_key text,
                         campus_code text,course_key text,subject text,catalog_number text,latest_term text)""",
                    [{"username": row[0], "source": row[1], "source_record_key": row[2],
                                  "campus_code": row[3], "course_key": row[4], "subject": row[5],
                                  "catalog_number": row[6], "latest_term": row[7]} for row in course_rows],
                )
            conn.execute("CREATE INDEX ON rmp_course_stage (username,source,source_record_key)")
            conn.execute("ANALYZE rmp_course_stage")
            conn.execute(
                """CREATE TEMP TABLE rmp_source_term_stage (source text,term text) ON COMMIT DROP"""
            )
            source_terms = ([{"source": "official_catalog", "term": term} for term in catalog_terms]
                            + [{"source": "official_evaluation", "term": term} for term in evaluation_terms])
            if source_terms:
                conn.execute(
                    """INSERT INTO rmp_source_term_stage
                       SELECT x.source,x.term FROM jsonb_to_recordset(%s::jsonb) x(source text,term text)""",
                    (json.dumps(source_terms),),
                )
            conn.execute(
                """UPDATE osu_rmp.instructor_course ic SET active=false
                   WHERE ic.active AND EXISTS (SELECT 1 FROM rmp_source_term_stage st
                     WHERE st.source=ic.source AND st.term=ic.latest_term)
                     AND NOT EXISTS (SELECT 1 FROM rmp_course_stage x WHERE x.username=ic.name_dot_number
                       AND x.source=ic.source AND x.source_record_key=ic.source_record_key)"""
            )
            conn.execute(
                """INSERT INTO osu_rmp.instructor_course
                     (name_dot_number,source,source_record_key,campus_code,course_key,subject,catalog_number,latest_term)
                   SELECT username,source,source_record_key,campus_code,course_key,subject,catalog_number,latest_term
                   FROM rmp_course_stage ON CONFLICT (name_dot_number,source,source_record_key) DO UPDATE SET
                     campus_code=EXCLUDED.campus_code,course_key=EXCLUDED.course_key,subject=EXCLUDED.subject,
                     catalog_number=EXCLUDED.catalog_number,latest_term=EXCLUDED.latest_term,active=true,last_seen_at=now()
                   WHERE NOT osu_rmp.instructor_course.active OR
                     ROW(osu_rmp.instructor_course.campus_code,osu_rmp.instructor_course.course_key,
                       osu_rmp.instructor_course.subject,osu_rmp.instructor_course.catalog_number,
                       osu_rmp.instructor_course.latest_term) IS DISTINCT FROM
                     ROW(EXCLUDED.campus_code,EXCLUDED.course_key,EXCLUDED.subject,
                       EXCLUDED.catalog_number,EXCLUDED.latest_term)"""
            )
            conn.execute("""CREATE TEMP TABLE rmp_candidate_stage (professor_id bigint,username text,state text,
               score integer,evidence jsonb) ON COMMIT DROP""")
            if candidates:
                execute_json_batches(conn,
                    """INSERT INTO rmp_candidate_stage
                       SELECT x.professor_id,x.username,x.state,x.score,x.evidence
                       FROM jsonb_to_recordset(%s::jsonb) x(professor_id bigint,username text,state text,
                         score integer,evidence jsonb)""",
                    [{"professor_id": c["professor_id"], "username": c["username"], "state": c["state"],
                                  "score": c["score"], "evidence": c["evidence"]} for c in candidates],
                )
            fingerprint = refresh_fingerprint(candidates, source_terms)
            refresh_row = conn.execute(
                """INSERT INTO osu_rmp.mapping_refresh
                     (source_terms,candidate_sha256,identity_count,course_fact_count,candidate_count,accepted_count)
                   VALUES (%s::jsonb,%s,%s,%s,%s,%s)
                   ON CONFLICT (candidate_sha256) DO NOTHING RETURNING id""",
                (json.dumps(source_terms), fingerprint, len(identities), len(course_rows),
                 len(candidates), sum(item["state"] == "accepted" for item in candidates)),
            ).fetchone()
            if refresh_row:
                conn.execute(
                    """INSERT INTO osu_rmp.mapping_refresh_item
                         (refresh_id,professor_id,name_dot_number,proposed_state,score,evidence)
                       SELECT %s,professor_id,username,state,score,evidence FROM rmp_candidate_stage""",
                    (refresh_row[0],),
                )
            conn.execute("CREATE INDEX ON rmp_candidate_stage (professor_id,username)")
            conn.execute("ANALYZE rmp_candidate_stage")
            # Release only obsolete accepted pairs before inserting replacements;
            # unchanged records keep their row versions and avoid needless WAL.
            conn.execute("""UPDATE osu_rmp.professor_identity_map m SET state='stale',updated_at=now()
               WHERE m.method='evidence-v1' AND m.state='accepted'
                 AND NOT EXISTS (SELECT 1 FROM rmp_candidate_stage x WHERE x.professor_id=m.professor_id
                   AND x.username=m.name_dot_number AND x.state='accepted')""")
            conn.execute("""UPDATE osu_rmp.professor_identity_map m SET state='stale',updated_at=now()
               WHERE m.method='evidence-v1' AND m.state='candidate'
                 AND NOT EXISTS (SELECT 1 FROM rmp_candidate_stage x WHERE x.professor_id=m.professor_id
                   AND x.username=m.name_dot_number)""")
            conn.execute("""INSERT INTO osu_rmp.professor_identity_map
                 (professor_id,name_dot_number,state,method,score,evidence)
               SELECT professor_id,username,state,'evidence-v1',score,evidence FROM rmp_candidate_stage
               ON CONFLICT (professor_id,name_dot_number) DO UPDATE SET state=EXCLUDED.state,
                 score=EXCLUDED.score,evidence=EXCLUDED.evidence,updated_at=now()
               WHERE osu_rmp.professor_identity_map.method='evidence-v1'
                 AND ROW(osu_rmp.professor_identity_map.state,osu_rmp.professor_identity_map.score,
                   osu_rmp.professor_identity_map.evidence) IS DISTINCT FROM
                   ROW(EXCLUDED.state,EXCLUDED.score,EXCLUDED.evidence)""")
            _write_manual_decisions(conn, args)
            save_course_links(conn, course_links, audit_summary)
            conn.execute("UPDATE osu_rmp.app_migration SET applied_at=now() WHERE version=%s", (SCHEMA_VERSION,))
        if args.audit_report:
            receipt = destination.with_name(destination.name + ".receipt.json")
            receipt.write_text(json.dumps({"status": "committed", "plan_sha256": report["plan_sha256"],
                "identity_changes": identity_changes, "course_transitions": len(report["course_changes"])},
                indent=2), encoding="utf-8")
        print(f"[mapping] saved {len(identities)} identities, {len(course_rows)} official course facts, {len(candidates)} mapping candidates")
        return 0
    except Exception as exc:
        try:
            conn.rollback()
        except Exception:
            pass
        print(f"[error] {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    finally:
        if locked:
            try:
                conn.execute("SELECT pg_advisory_unlock(%s)", (LOCK_ID,))
            except Exception:
                pass
        conn.close()


if __name__ == "__main__":
    raise SystemExit(main())
