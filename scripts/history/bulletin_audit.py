"""Exhaustive, read-only comparison of printed courses with public history."""

from collections import Counter, defaultdict
import csv
import hashlib
import json

if __package__:
    from .bulletin_proof import TitleProof, checked_edition, edition, norm
else:
    from bulletin_proof import TitleProof, checked_edition, edition, norm

KEY = ("campus", "subject", "catalog", "strm")


def classify(history, entries, published):
    year = edition(history["strm"])
    if history.get("disputed"):
        return "disputed"
    if not year:
        return "summer_review"
    if not entries:
        return "not_listed"
    if len(entries) != 1 or entries[0]["status"] != "verified":
        return "ambiguous"
    candidate = entries[0]
    if candidate["edition"] != year:
        return "edition_review"
    if candidate["catalog"] != history["catalog"]:
        return "identity_review"
    if history.get("title"):
        return (
            "unchanged"
            if norm(history["title"]) == norm(candidate["title"])
            else "title_conflict"
        )
    if published:
        return (
            "published"
            if len(published) == 1 and norm(published[0]) == norm(candidate["title"])
            else "catalog_conflict"
        )
    if history.get("schedules"):
        return "schedule_review"
    return "enrich"


def key(r):
    return tuple(r[c] for c in KEY)


def records(file):
    with file.open(encoding="utf8") as stream:
        for line in stream:
            yield json.loads(line)


def inventory(db, schema, output):
    queries = {
        "observed": f"""WITH s AS (
            SELECT campus,subject,catalog,strm,
                   count(*) FILTER (WHERE NOT disputed) usable,
                   count(schedule_doc) FILTER (WHERE NOT disputed) schedules,
                   count(*) FILTER (WHERE disputed) disputed
            FROM {schema}.section GROUP BY 1,2,3,4)
            SELECT campus,subject,catalog,strm::text,usable,schedules,disputed,
                   e.doc IS NOT NULL enrolled,t.title,t.digest,t.locator
            FROM s FULL JOIN {schema}.enrollment e USING(campus,subject,catalog,strm)
            LEFT JOIN {schema}.title t USING(campus,subject,catalog,strm)
            ORDER BY 1,2,3,4""",
        "published": f"""SELECT c.campus_code campus,c.subject,c.catalog_number catalog,
                       c.term_code strm,c.title,c.data->>'subjectDesc' heading
            FROM osu_catalog.course_snapshots c JOIN {schema}.catalog_heads h
            ON (h.term_code,h.run_id)=(c.term_code,c.last_seen_run)
            ORDER BY 1,2,3,4,5""",
    }
    for name, sql in queries.items():
        with (
            db.cursor(name=name) as cur,
            (output / (name + ".jsonl")).open("x") as dest,
        ):
            cur.execute("SELECT row_to_json(v) FROM (" + sql + ") v")
            cur.itersize = 10000
            for (row,) in cur:
                print(json.dumps(row, ensure_ascii=False), file=dest)


def compare(root, editions, output):
    proof = TitleProof(root, editions)
    annual = defaultdict(list)
    local = defaultdict(list)
    seen = set()
    for name in ("editions", "supplemental", "recovered"):
        path = editions / (name + ".jsonl")
        for r in checked_edition(path):
            identity = r["edition"], norm(r["heading"]), r["catalog"]
            if name != "editions":
                r["external"] = name
            if r["kind"] == "campus":
                local[r["campus"], *identity].append(r)
            else:
                annual[identity].append(r)
    published = defaultdict(list)
    for r in records(output / "published.jsonl"):
        published[key(r)].append(r["title"] or "")
    counts = Counter()
    by_term = Counter()

    def evaluate(r):
        campus, subject, number, term = key(r)
        year = edition(term)
        heading = proof.subjects.resolve(year, subject)
        identity = year, heading, number
        entries = annual.get(identity, [])
        companion = local.get((campus, *identity), [])
        if not heading and year:
            return "subject_ambiguous", None
        if not entries and year and not any_heading.get((year, heading)):
            return "subject_unresolved", None
        status = classify(r, entries, published.get(key(r), []))
        if entries:
            seen.add(identity)
        item = entries[0] if len(entries) == 1 else None
        if item and status == "enrich":
            if companion and (
                len(companion) != 1
                or companion[0]["status"] != "verified"
                or norm(companion[0]["title"]) != norm(item["title"])
                or companion[0]["level"] != item["level"]
            ):
                status = "campus_difference"
        return status, item

    any_heading = Counter(k[:2] for k in annual)

    def assess(r, scope, writer, changes):
        status, item = evaluate(r)
        info = item or {}
        if status == "enrich":
            proposal = {
                c: item[c]
                for c in (
                    "kind",
                    "edition",
                    "heading",
                    "title",
                    "body",
                    "level",
                    "evidenceHash",
                    "sourceUrl",
                    "locator",
                    "sha256",
                )
            }
            proposal.update(
                dict(zip(KEY, key(r))), reason="bulletin_gap", status="enrich"
            )
            if not proof.matches(proposal):
                status = "index_review"
            else:
                print(
                    json.dumps(proposal, ensure_ascii=False, separators=(",", ":")),
                    file=changes,
                )
        counts[scope, status] += 1
        by_term[scope, r["campus"], r["strm"], status] += 1
        writer.writerow(
            [
                scope,
                *key(r),
                status,
                r.get("title") or "",
                info.get("title", ""),
                info.get("sourceUrl", ""),
                info.get("locator", ""),
            ]
        )

    with (
        (output / "comparison.csv").open(
            "x", newline="", encoding="utf-8-sig"
        ) as report,
        (output / "titles.jsonl").open("x", encoding="utf8") as changes,
    ):
        writer = csv.writer(report)
        writer.writerow(
            ["scope", *KEY, "decision", "stored", "candidate", "source", "location"]
        )
        for r in records(output / "observed.jsonl"):
            assess(r, "history", writer, changes)
        for r in records(output / "published.jsonl"):
            assess(r, "catalog", writer, changes)
    with (output / "terms.csv").open("x", newline="", encoding="utf-8-sig") as stream:
        writer = csv.writer(stream)
        writer.writerow(["scope", "campus", "strm", "decision", "count"])
        for k, n in sorted(by_term.items()):
            writer.writerow([*k, n])
    result = {
        scope: {d: n for (s, d), n in sorted(counts.items()) if scope == s}
        for scope in ("history", "catalog")
    }
    result["matched_printed_keys"] = len(seen)
    result["annual_keys"] = len(annual)
    with (output / "titles.jsonl").open("rb") as stream:
        result["sha256"] = hashlib.file_digest(stream, "sha256").hexdigest()
    (output / "summary.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result))
    return result
