"""Bind every imported title to a specific edition and printed course."""

import csv
import json
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path


# Only these independently replayed extracts may extend the v2 source index.
# Changing PDF versions, parser output or ordering requires a fresh review.
EXTRACTS = {
    "editions.jsonl": "7bf137a44c6e9a58c2c16da6fdbb54e8081ecb56b25bacf701cb4d9204954de0",
    "recovered.jsonl": "ce5ec8d4f2d89548f5ae0e9c7fe64e0185b82ea17b14744d5b74fed4a956e57d",
    "supplemental.jsonl": "196f7643fbcdbe09112d73c38792b41576e77b85c897415ba68a38c429237c00",
}


def checked_edition(path):
    digest = sha256()
    with path.open("rb") as source:
        for line in source:
            digest.update(line)
            yield json.loads(line)
    if digest.hexdigest() != EXTRACTS[path.name]:
        raise ValueError("unreviewed bulletin digest")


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


def norm(value):
    return " ".join(value.split()).casefold()


class Subjects:
    """Department names only. Never transfer a title or offering across campuses."""

    def __init__(self, pairs):
        self.names = defaultdict(set)
        self.codes = defaultdict(set)
        for year, code, name in pairs:
            if year and name.strip():
                self.names[year, code].add(norm(name))
                self.codes[year, norm(name)].add(code)

    @classmethod
    def from_package(cls, directory):
        path = directory / "regional/regional_sections.csv"
        if not path.exists():
            return cls([])
        with path.open(encoding="utf-8-sig", newline="") as source:
            return cls(
                (edition(r["strm"]), r["subject"], r["subject_raw"])
                for r in csv.DictReader(source)
                if r["scope"] == "historical_schedule"
            )

    def resolve(self, year, code):
        names = self.names.get((year, code), {norm(code)})
        if len(names) != 1:
            return None
        name = next(iter(names))
        return name if self.codes.get((year, name), {code}) == {code} else None


def gap_key(r, subjects):
    year = edition(r["strm"])
    if (
        not year
        or year != r["edition"]
        or r["kind"] != "annual"
        or r.get("schedule")
        or r.get("secondSourceUrl")
        or r["level"] not in set("UGLDMVOP")
        or not r["title"].strip()
        or len(r["title"]) > 300
        or any(c in r["title"] for c in "\r\n\x00")
        or subjects.resolve(year, r["subject"]) != norm(r["heading"])
        or sha256((r["title"] + "\n" + r["body"]).encode()).hexdigest()
        != r["evidenceHash"]
    ):
        return None
    return (year, norm(r["heading"]), r["catalog"])


class TitleProof:
    def __init__(self, directory, editions=None):
        self.documents = {
            (r["academic_start"], "", r["source_url"], r["source_sha256"])
            for r in read(directory, "bulletin_sources")
        }
        self.index = Counter()
        self.entries = {}
        self.subjects = Subjects.from_package(directory)
        for r in read(directory, "bulletin_index"):
            year, number = r["academic_start"], r["catalog"]
            where = locator(r["pdf_page"], r["pdf_column"])
            digest = r["evidence_hash"]
            self.index[year, number, where, digest] += 1
            key = year, norm(r["subject_heading"]), number
            self.entries[key] = (
                None if key in self.entries else (where, digest, r.get("level_raw"))
            )
        self.campus = Counter()
        if editions:
            for name in ("recovered.jsonl", "supplemental.jsonl"):
                for item in checked_edition(editions / name):
                    if item["kind"] != "annual":
                        continue
                    k = item["edition"], norm(item["heading"]), item["catalog"]
                    self.documents.add(
                        (item["edition"], "", item["sourceUrl"], item["sha256"])
                    )
                    self.entries[k] = (
                        None
                        if k in self.entries or item["status"] != "verified"
                        else (item["locator"], item["evidenceHash"], item["level"])
                    )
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

    def matches(self, record, *, original_artifact=False):
        year = edition(record["strm"])
        if not year or year != record["edition"]:
            return False
        campus = record["campus"]
        if record["reason"] == "bulletin_gap":
            key = gap_key(record, self.subjects)
            return bool(
                key
                and (year, "", record["sourceUrl"], record["sha256"]) in self.documents
                and self.entries.get(key)
                == (record["locator"], record["evidenceHash"], record["level"])
            )
        if not original_artifact and (
            not isinstance(record.get("body"), str)
            or any(c in record["title"] for c in "\r\n\x00")
            or sha256((record["title"] + "\n" + record["body"]).encode()).hexdigest()
            != record["evidenceHash"]
        ):
            return False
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
