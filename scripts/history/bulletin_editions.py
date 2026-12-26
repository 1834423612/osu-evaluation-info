"""Rebuild the semester bulletin evidence outside the database, from reviewed PDFs.

The packaged CSV indexes are controls, not course data. Every row must be
accounted for, including duplicate and multi-career candidates. A verified row
only establishes the printed entry, never an offering, class or current title.
"""

import argparse
from collections import Counter, defaultdict
from hashlib import sha256
from itertools import groupby
import json
import os
from pathlib import Path
import re
import tempfile

if __package__:
    from .enrich_bulletin import Documents, lines, normalized, rows
    from .package import package_root
else:
    from enrich_bulletin import Documents, lines, normalized, rows
    from package import package_root


def courses(source):
    """Decode a two-column edition, retaining the index's exact interior spacing."""
    heading = ""
    current = None
    for page, column, spans in source:
        offset, size, first = spans[0]
        text = " ".join(label for _, _, label in spans)
        if 9.5 < size < 12:
            if current:
                yield current
            current = None
            heading = text
        elif (
            abs(offset) < 4
            and re.fullmatch(r"[0-9]{4}[A-Za-z0-9.]*", first)
            and any(x > 179 for x, _, _ in spans)
        ):
            if current:
                yield current
            current = dict(
                heading=heading,
                catalog=first,
                page=page,
                column=column,
                title=" ".join(t for x, _, t in spans if 15 < x < 181),
                level=" ".join(t for x, _, t in spans if 181 <= x < 215),
                credits=" ".join(t for x, _, t in spans if x >= 215),
                body="",
            )
        elif current is not None:
            if 26 < offset < 34 and not current["body"]:
                current["title"] += " " + text
            else:
                current["body"] = (current["body"] + " " + text).strip()
    if current:
        yield current


def ati_spans(document, edition):
    # Ohio State ATI has narrower pages than the other four regional editions.
    # The course list begins after the curriculum and ends at the back index.
    start = {"2012": 45, "2013": 44}[edition]
    for i in range(start, len(document)):
        page = document[i]
        if re.search(r"\nIndex\s*\n", page.get_text()):
            return
        for block in page.get_text("dict", flags=0)["blocks"]:
            for line in block.get("lines", ()):
                for span in line["spans"]:
                    label = span["text"].strip()
                    if label and span["size"] < 9:
                        column = 1 + int(span["bbox"][0] > page.rect.width / 2)
                        yield i + 1, column, label, span["size"], "Bold" in span["font"]


def ati_entry(entry):
    parts = re.fullmatch(
        r"(.+?)\s+(U)\s+(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?)", entry["title"]
    )
    if parts:
        entry["title"], entry["level"], entry["credits"] = parts.groups()
    return entry


def ati_courses(source):
    heading = ""
    current = None
    for page, column, label, size, bold in source:
        subject = re.search(r"\(([A-Z]{2,10})\)", label) if bold and size > 7 else None
        number = (
            re.match(r"^\*?(\d{4}(?:\.\d+)?[A-Z]?)\s+", label)
            if bold and size < 8
            else None
        )
        if subject or number or (bold and size >= 8):
            if current:
                yield ati_entry(current)
            current = None
            if subject:
                heading = subject[1]
            elif number:
                current = dict(
                    heading=heading,
                    catalog=number[1],
                    page=page,
                    column=column,
                    title=label[number.end() :],
                    level="",
                    credits="",
                    body="",
                )
        elif current is not None:
            field = "title" if bold and not current["body"] else "body"
            current[field] = (current[field] + " " + label).strip()
    if current:
        yield ati_entry(current)


def align_credits(entries, document):
    """Propose corrections only for empty credit cells. Check the raw row first.

    The original x cutoff can absorb a long range into the level. Different
    fonts can also put two spans with the same baseline in separate bbox rows.
    """
    for i, entry in enumerate(entries):
        if entry["credits"]:
            continue
        page = document[entry["page"] - 1]
        left = 47 if entry["column"] == 1 else 315
        spans = [
            (s["origin"][0] - left, s["origin"][1], s["text"].strip())
            for b in page.get_text("dict")["blocks"]
            for line in b.get("lines", ())
            for s in line["spans"]
        ]
        matches = [y for x, y, t in spans if abs(x) < 4 and t == entry["catalog"]]
        if len(matches) != 1:
            continue
        values = [
            t
            for x, y, t in spans
            if 214 <= x < 260
            and abs(y - matches[0]) < 0.1
            and re.fullmatch(r"\d+[½]?(?:\s*-\s*\d+½?)?|\d+\.\d+", t)
        ]
        if len(values) != 1:
            continue
        credit = values[0]
        if entry["level"].endswith(" " + credit):
            entry["_aligned"] = dict(
                indexLevel=entry["level"],
                level=entry["level"].removesuffix(" " + credit),
                indexCredits="",
                credits=credit,
            )
        elif i and entry["level"] in set("UGLDMVOP"):
            previous = entries[i - 1]
            if (
                previous["page"] == entry["page"]
                and previous["column"] == entry["column"]
                and previous["body"].endswith(" " + credit)
            ):
                previous["_aligned"] = dict(
                    body=previous["body"].removesuffix(" " + credit)
                )
                entry["_aligned"] = dict(indexCredits="", credits=credit)


def extract(path, source):
    import pymupdf

    with pymupdf.open(path) as document:
        if len(document) != source["pages"]:
            raise ValueError("bulletin page count mismatch")
        if source["campus"] == "WST":
            return list(ati_courses(ati_spans(document, source["edition"])))
        start = 3 if source["kind"] == "annual" else 0
        # Preserve whitespace, ligatures and unmapped glyphs exactly as the
        # published index did. Embedded images do not contribute text.
        flags = pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES
        entries = list(
            courses(
                (page.number + 1, column, spans)
                for page in document
                if page.number >= start
                for column, spans in lines(page, flags=flags)
            )
        )
        if source["kind"] == "annual":
            align_credits(entries, document)
        return entries


def result(source, entry, duplicate):
    digest = sha256((entry["title"] + "\n" + entry["body"]).encode()).hexdigest()
    if "_aligned" in entry:
        entry = entry.copy()
        entry.update(entry.pop("_aligned"))
        entry["indexEvidenceHash"] = digest
        digest = sha256((entry["title"] + "\n" + entry["body"]).encode()).hexdigest()
    reason = None
    if duplicate:
        reason = "duplicate_identity"
    elif (
        not entry["heading"]
        or not entry["title"].strip()
        or not entry["credits"]
        or entry["level"] not in set("UGLDMVOP")
    ):
        reason = "ambiguous_level_or_title"
    return dict(
        **entry,
        edition=source["edition"],
        campus=source["campus"],
        kind=source["kind"],
        sha256=source["sha256"],
        sourceUrl=source["url"],
        locator=f"page={entry['page']}&column={entry['column']}",
        indexColumn=1 if source["campus"] == "WST" else entry["column"],
        evidenceHash=digest,
        status="review" if reason else "verified",
        reason=reason or "verified_entry",
    )


def check(source, entries, index):
    if not entries or len(entries) != source["count"] or len(index) != len(entries):
        raise ValueError("bulletin row count mismatch")
    keys = Counter((r["heading"], r["catalog"]) for r in entries)
    if source["unique"] is not None and len(keys) != source["unique"]:
        raise ValueError("bulletin unique key count mismatch")
    names = Counter((normalized(r["heading"]), r["catalog"]) for r in entries)
    checked = []
    for i, (entry, control) in enumerate(zip(entries, index, strict=True), 1):
        digest = sha256((entry["title"] + "\n" + entry["body"]).encode()).hexdigest()
        if source["kind"] == "annual":
            expected = dict(
                academic_start=source["edition"],
                pdf_page=str(entry["page"]),
                pdf_column=str(entry["column"]),
                subject_heading=entry["heading"],
                catalog=entry["catalog"],
                level_raw=entry["level"],
                credits_raw=entry["credits"],
                description_bytes=str(len(entry["body"].encode())),
                evidence_hash=digest,
            )
        else:
            # The archived ATI index used the full-size page's 300 pt midpoint.
            # Both printed columns (18 / 234 pt) therefore map to index column 1.
            expected = dict(
                year=source["edition"],
                campus=source["campus"],
                page_no=str(entry["page"]),
                col_no=str(1 if source["campus"] == "WST" else entry["column"]),
                subject_candidate=entry["heading"],
                catalog=entry["catalog"],
            )
        if expected != control:
            raise ValueError(
                f"bulletin index mismatch at {source['edition']} {source['campus']} row {i}"
            )
        checked.append(
            result(
                source, entry, names[normalized(entry["heading"]), entry["catalog"]] > 1
            )
        )
    return checked


def editions(directory):
    """Read controls a single volume at a time. Reject missing or extra volumes."""
    indexes = groupby(
        rows(directory, "bulletin/bulletin_index.csv"), lambda r: r["academic_start"]
    )
    for doc, (year, controls) in zip(
        rows(directory, "bulletin/bulletin_sources.csv"), indexes, strict=True
    ):
        if doc["academic_start"] != year:
            raise ValueError("bulletin edition mismatch")
        yield dict(
            edition=year,
            kind="annual",
            campus="",
            url=doc["source_url"],
            pages=int(doc["pdf_pages"]),
            filename=year[-2:] + ".pdf",
            sha256=doc["source_sha256"],
            count=int(doc["candidate_rows"]),
            unique=int(doc["unique_keys"]),
        ), list(controls)
    regional = groupby(
        rows(directory, "bulletin/campus_bulletin.csv"),
        lambda r: (r["year"], r["campus"]),
    )
    for doc, (identity, controls) in zip(
        rows(directory, "bulletin/campus_documents.csv"), regional, strict=True
    ):
        if (doc["year"], doc["campus"]) != identity:
            raise ValueError("campus bulletin edition mismatch")
        yield dict(
            edition=doc["year"],
            kind="campus",
            campus=doc["campus"],
            url=doc["source_url"],
            pages=int(doc["pages"]),
            filename=doc["filename"],
            sha256=doc["sha256"],
            count=int(doc["candidates"]),
            unique=None,
        ), list(controls)


SUPPLEMENTAL = {
    "2025": (
        "a17bd0c4-e3a8-4775-9467-f0ac2522e669",
        "1aa6f0d5cb7e1ccf3e1662ab549f4631552c4cbacf93c29e4cdf50aab0d1b8ca",
        463,
        13885,
    ),
    "2026": (
        "df5465e8-e67f-478a-b1df-c48b3b7abf02",
        "232734a6f42939e0baef4704042b80333311644cff4d30cf27ead6454c8eef0b",
        455,
        13837,
    ),
}


def pinned_bytes(path, digest):
    with path.open("rb") as f:
        data = f.read(64 * 1024 * 1024 + 1)
    if (
        len(data) > 64 * 1024 * 1024
        or not data.startswith(b"%PDF")
        or sha256(data).hexdigest() != digest
    ):
        raise ValueError("supplemental bulletin digest mismatch")
    return data


def check_cover(text, year):
    if not re.search(
        rf"\b{year}\s*-\s*{int(year)+1}\b", text
    ) or "Course Offerings Bulletin" not in " ".join(text.split()):
        raise ValueError("wrong bulletin cover year")


def split_headers(source):
    """A long catalog code and its title sometimes share a single PDF span."""
    for page, column, spans in source:
        x, size, text = spans[0]
        match = re.fullmatch(r"(\d{4}[A-Za-z0-9.]*)\s+(.+)", text)
        if (
            abs(x) < 4
            and match
            and any(
                181 <= z < 214 and re.fullmatch("[UGDLVMOP ]+", v) for z, _, v in spans
            )
        ):
            spans = [(x, size, match[1]), (30, size, match[2]), *spans[1:]]
        yield page, column, spans


def word_courses(page):
    """Independent word-box reconstruction. No span grouping or heading state."""
    bycolumn = [defaultdict(list), defaultdict(list)]
    for x, y, _, _, text, *_ in page.get_text("words"):
        if y > 54:
            column = int(x > 304)
            bycolumn[column][round(y)].append((x - (315 if column else 47), text))
    for col, byline in enumerate(bycolumn, 1):
        current = None
        for y, parts in sorted(byline.items()):
            parts.sort()
            off, token = parts[0]
            if abs(off - 30) < 4 and current:
                current["title"] += " " + " ".join(s for _, s in parts)
                continue
            if current:
                yield current
                current = None
            if abs(off) > 4 or not re.fullmatch(r"[0-9]{4}[A-Za-z0-9.]*", token):
                continue
            levels = [
                (x, w) for x, w in parts if 183 < x < 214 and w in set("UGLDMVOP")
            ]
            credits = " ".join(w for x, w in parts if x >= 214)
            if not levels or (credits and not re.fullmatch(r"[\d½. -]+", credits)):
                continue
            # A different font can move the credit's upper edge one point up.
            if not credits:
                credit_line = byline.get(y - 1, ())
                if len(credit_line) == 1 and credit_line[0][0] >= 214:
                    credits = credit_line[0][1]
            current = dict(
                page=page.number + 1,
                column=col,
                catalog=token,
                title=" ".join(w for x, w in parts if 15 < x < levels[0][0]),
                level=" ".join(w for _, w in levels),
                credits=credits,
            )
        if current:
            yield current


def validate_words(entry, words):
    # Some long titles include the career letters in the same span.
    # Split only when the word boxes independently identify both pieces.
    if not entry["level"] and entry["title"] == words["title"] + " " + words["level"]:
        entry = entry | {"title": words["title"], "level": words["level"]}
    actual = entry | entry.get("_aligned", {})
    for field in ("page", "column", "catalog", "level", "credits", "title"):
        first, second = actual[field], words[field]
        if field in ("title", "level"):
            first, second = " ".join(first.split()), " ".join(second.split())
        if first != second:
            raise ValueError(
                f"word extraction differs for {field} at page {entry['page']} column {entry['column']}, {entry['catalog']}"
            )
    return entry


def crosscheck(doc, source):
    import pymupdf

    if len(doc) != source["pages"]:
        raise ValueError("bulletin page count mismatch")
    start = 3 if source["kind"] == "annual" else 0
    flags = pymupdf.TEXTFLAGS_DICT & ~pymupdf.TEXT_PRESERVE_IMAGES
    spans = (
        (i + 1, col, row)
        for i in range(start, len(doc))
        for col, row in lines(doc[i], flags=flags)
    )
    entries = list(courses(split_headers(spans)))
    align_credits(entries, doc)
    words = (item for i in range(start, len(doc)) for item in word_courses(doc[i]))
    return [validate_words(r, w) for r, w in zip(entries, words, strict=True)]


def controls(directory, documents):
    for source, index in editions(directory):
        yield source, check(source, extract(documents.path(source), source), index)


def identity(r):
    return normalized(r["heading"]), r["catalog"]


def recovered(directory, documents):
    """Only records absent from the pinned index. Keep separate from importable data."""
    import pymupdf

    for source, index in editions(directory):
        if source["campus"] == "WST":
            continue
        with pymupdf.open(documents.path(source)) as pdf:
            expanded = crosscheck(pdf, source)
        previous = Counter(
            (
                normalized(
                    r["subject_heading"]
                    if "subject_heading" in r
                    else r["subject_candidate"]
                ),
                r["catalog"],
            )
            for r in index
        )
        all_keys = Counter(map(identity, expanded))
        if previous - all_keys:
            raise ValueError("missing indexed bulletin identity")
        extras = [
            result(source, r, all_keys[identity(r)] > 1)
            for r in expanded
            if identity(r) not in previous
        ]
        if len(extras) + len(index) != len(expanded):
            raise ValueError("ambiguous recovered identity")
        yield source | {"expandedRows": len(expanded)}, extras


def supplemental(directory, documents, originals):
    import pymupdf

    # The 2025 KB file has different PDF metadata. Its actual course content
    # must match the registrar's expanded edition and is not exported twice.
    original = next(
        s
        for s, _ in editions(directory)
        if s["kind"] == "annual" and s["edition"] == "2025"
    )
    for year, (uid, digest, pages, count) in SUPPLEMENTAL.items():
        filename = uid + ".pdf"
        source = dict(
            kind="annual",
            campus="",
            edition=year,
            url=f"https://kb.osu.edu/server/api/core/bitstreams/{uid}/content",
            sha256=digest,
            pages=pages,
            count=count,
            filename=filename,
        )
        payload = pinned_bytes(originals / filename, digest)
        with pymupdf.open(stream=payload, filetype="pdf") as doc:
            check_cover(doc[0].get_text(), year)
            entries = crosscheck(doc, source)
        if len(entries) != count or len(set(map(identity, entries))) != count:
            raise ValueError("supplemental bulletin course count mismatch")
        if year == "2025":
            with pymupdf.open(documents.path(original)) as pdf:
                if crosscheck(pdf, original) != entries:
                    raise ValueError("registrar and KB 2025 editions disagree")
            yield source | {"matches": original["sha256"]}, []
        else:
            yield source, [result(source, r, False) for r in entries]


def replay(directory, documents, output, *, originals=None, recover=False):
    output.mkdir(parents=True, exist_ok=True)
    if originals:
        names = ("supplemental.jsonl", "supplemental-summary.json")
        volumes = supplemental(directory, documents, originals)
    elif recover:
        names = ("recovered.jsonl", "recovered-summary.json")
        volumes = recovered(directory, documents)
    else:
        names = ("editions.jsonl", "summary.json")
        volumes = controls(directory, documents)
    if any((output / name).exists() for name in names):
        raise FileExistsError("choose a new bulletin report directory")
    counts = Counter()
    report = []
    seen = set()
    digest = sha256()
    with tempfile.TemporaryDirectory(dir=output) as stage:
        work = Path(stage)
        with (work / names[0]).open("xb") as sink:
            for source, data in volumes:
                key = (source["edition"], source["campus"])
                if key in seen:
                    raise ValueError("duplicate bulletin edition")
                seen.add(key)
                reasons = Counter(r["reason"] for r in data)
                counts.update(reasons)
                report.append(
                    dict(
                        **source,
                        reasons=reasons,
                        correctedCreditCells=sum("indexCredits" in r for r in data),
                        correctedColumns=sum(
                            r["indexColumn"] != r["column"] for r in data
                        ),
                    )
                )
                for row in data:
                    payload = (
                        json.dumps(row, ensure_ascii=False, separators=(",", ":"))
                        + "\n"
                    ).encode()
                    digest.update(payload)
                    sink.write(payload)
                print(source["filename"], len(data), dict(reasons), flush=True)
        if not report:
            raise ValueError("no semester bulletin sources")
        summary = dict(
            sha256=digest.hexdigest(),
            rows=sum(counts.values()),
            pages=sum(r["pages"] for r in report),
            reasons=counts,
            documents=report,
        )
        (work / names[1]).write_text(
            json.dumps(summary, indent=2) + "\n", encoding="utf-8"
        )
        for name in names:
            os.link(work / name, output / name)
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--cache", type=Path, required=True)
    parser.add_argument("--local", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--fetch", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--supplemental",
        type=Path,
        metavar="ORIGINALS",
        help="Verify pinned KB 2025 and 2026 PDFs, emit only 2026",
    )
    mode.add_argument(
        "--recover",
        action="store_true",
        help="Independently check merged headers and output extra candidates",
    )
    args = parser.parse_args()
    with package_root(args.input) as (directory, _):
        summary = replay(
            directory,
            Documents(args.cache, args.local, args.fetch),
            args.output,
            originals=args.supplemental,
            recover=args.recover,
        )
    print(summary["rows"], summary["sha256"])


if __name__ == "__main__":
    main()
