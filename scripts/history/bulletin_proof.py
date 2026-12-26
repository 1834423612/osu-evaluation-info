"""Bind every imported title to a specific edition and printed course."""

import csv
from collections import Counter
from pathlib import Path


def edition(term):
    year, season = divmod(int(term), 10)
    # Neither the fall nor the previous spring establishes summer coverage.
    if season not in (2, 8):
        return None
    return str(year + 1900 - (season == 2))


def read(directory, stem):
    with (Path(directory) / "bulletin" / (stem + ".csv")).open(
        encoding="utf-8-sig", newline=""
    ) as source:
        yield from csv.DictReader(source)


def locator(page, column):
    return f"page={page}&column={column}"


class TitleProof:
    def __init__(self, directory):
        self.documents = {
            (r["academic_start"], "", r["source_url"], r["source_sha256"])
            for r in read(directory, "bulletin_sources")
        }
        self.index = Counter(
            (
                r["academic_start"],
                r["catalog"],
                locator(r["pdf_page"], r["pdf_column"]),
                r["evidence_hash"],
            )
            for r in read(directory, "bulletin_index")
        )
        self.campus = Counter()
        if (directory / "bulletin/campus_documents.csv").exists():
            self.documents.update(
                (r["year"], r["campus"], r["source_url"], r["sha256"])
                for r in read(directory, "campus_documents")
            )
            self.campus.update(
                (
                    r["year"],
                    r["campus"],
                    r["catalog"],
                    locator(r["page_no"], r["col_no"]),
                )
                for r in read(directory, "campus_bulletin")
            )

    def matches(self, record):
        year = edition(record["strm"])
        if not year or year != record["edition"]:
            return False
        campus = record["campus"]
        if campus == "LMA":
            if (
                record["kind"] != "campus"
                or (year, campus, record["sourceUrl"], record["sha256"])
                not in self.documents
                or self.campus[year, campus, record["catalog"], record["locator"]] != 1
                or record.get("secondEvidenceHash") != record["evidenceHash"]
            ):
                return False
            url, digest, where = (
                record.get("second" + field)
                for field in ("SourceUrl", "Sha256", "Locator")
            )
        elif record["kind"] == "annual" and not record.get("secondSourceUrl"):
            url, digest, where = (
                record["sourceUrl"],
                record["sha256"],
                record["locator"],
            )
        else:
            return False
        return (year, "", url, digest) in self.documents and self.index[
            year, record["catalog"], where, record["evidenceHash"]
        ] == 1
