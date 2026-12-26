"""Project public facts for the rolling seasonal comparison. Run via Node."""
import csv
from datetime import date
import json
from pathlib import Path
import sys
from urllib.parse import parse_qs, urlsplit


def records(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def observations(root, dates):
    sources = {row["doc"]: row for row in records(root / "source.csv")}
    by_doc = {}
    for item in dates:
        doc = item["doc"]
        source = sources[doc]
        if doc in by_doc or any(
            item[k] != source[k] for k in ("sha256", "url")
        ):
            raise ValueError("source_date_mismatch")
        for field in ("lastCorrespondence", "publishedAt"):
            if item.get(field) and date.fromisoformat(item[field]).isoformat() != item[field]:
                raise ValueError("invalid_release_date")
        by_doc[doc] = item

    seen = set()

    def emit(row, doc, evidence):
        source = sources[doc]
        term = row["strm"]
        report_term = term
        if source["kind"] == "eari":
            report_term, = parse_qs(urlsplit(source["url"]).query)["strm"]
            if int(report_term) != int(term) + (10 if row["basis"] == "prior_15_day" else 0):
                raise ValueError("invalid_report_term")
        code = row["subject"] + " " + row["catalog"]
        key = (row["campus"], code, term, doc, evidence)
        if key in seen:
            return
        seen.add(key)
        info = by_doc.get(doc, {})
        print(json.dumps({
            "campus": row["campus"], "code": code, "term": term,
            "reportTerm": report_term, "evidence": evidence,
            "publishedAt": info.get("publishedAt"),
            "lastCorrespondence": info.get("lastCorrespondence") if evidence == "grade_observed" else None,
        }, separators=(",", ":")))

    for row in records(root / "section.csv"):
        if row["grade_doc"] and not row["original_strm"]:
            emit(row, row["grade_doc"], "grade_observed")
        if row["schedule_doc"]:
            enrolled = row["enrolled"]
            if not enrolled:
                emit(row, row["schedule_doc"], "schedule_only")
            elif int(enrolled) > 0:
                emit(row, row["schedule_doc"], "enrolled")
    for row in records(root / "enrollment.csv"):
        if row["campus"] == "COL" and int(row["enrollment"]) > 0 and sources[row["doc"]]["eari_check"] == "equal":
            emit(row, row["doc"], "enrolled")


if __name__ == "__main__":
    observations(
        Path(sys.argv[1]) / "data",
        json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")) if len(sys.argv) == 3 else [],
    )
