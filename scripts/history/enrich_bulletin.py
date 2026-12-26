"""Resolve explicit title gaps against versioned OSU PDFs, independently of catalog publication."""

import argparse
from collections import Counter, defaultdict
import csv
from email.utils import parsedate_to_datetime
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler


if __package__:
    from .package import package_root
else:
    from package import package_root


MAX_BYTES = 64 * 1024 * 1024
KEY = ("campus", "subject", "catalog", "strm")
PDF_PATHS = {
    "registrar.osu.edu": r"/media/[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+\.pdf",
    "kb.osu.edu": r"/server/api/core/bitstreams/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}/content",
}


def key(row):
    return tuple(row[field] for field in KEY)


def normalized(value):
    return " ".join(value.split()).casefold()


def retry_after(header, now):
    if not header:
        return 0
    if header.isdigit():
        return int(header)
    try:
        return max(0, parsedate_to_datetime(header).timestamp() - now)
    except (TypeError, ValueError, OverflowError):
        return 0


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Documents:
    """Sequential host pacing, bounded responses, atomic checkpoints by content SHA."""

    def __init__(self, cache, local, fetch):
        self.cache, self.local, self.fetch = cache, local, fetch
        self.cache.mkdir(parents=True, exist_ok=True)
        self.opener = build_opener(NoRedirect())
        self.next_request = {}

    def download(self, url, host):
        for attempt in range(4):
            wait = self.next_request.get(host, 0) - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self.next_request[host] = time.monotonic() + 1
            try:
                with self.opener.open(url, timeout=45) as response:
                    return response.read(MAX_BYTES + 1)
            except HTTPError as error:
                if error.code not in (429, 503):
                    raise
                delay = max(
                    2**attempt,
                    retry_after(error.headers.get("Retry-After"), time.time()),
                )
                self.next_request[host] = time.monotonic() + delay
                error.close()
                if attempt == 3:
                    raise
                time.sleep(delay)
        raise RuntimeError("Exhausted retries")

    def path(self, doc):
        link = urlsplit(doc["url"])
        digest = doc["sha256"]
        if (
            link.scheme != "https"
            or link.netloc not in PDF_PATHS
            or link.query
            or link.fragment
            or not re.fullmatch(PDF_PATHS[link.netloc], link.path)
            or not re.fullmatch("[a-f0-9]{64}", digest)
            or not re.fullmatch(r"[A-Za-z0-9]+\.pdf", doc["filename"])
        ):
            raise ValueError("untrusted_document")
        cached = self.cache / (digest + ".pdf")
        original = self.local / doc["filename"] if self.local else None
        source = cached if cached.exists() else original
        if source and source.is_file():
            with source.open("rb") as stream:
                body = stream.read(MAX_BYTES + 1)
        elif self.fetch:
            body = self.download(doc["url"], link.hostname)
        else:
            raise FileNotFoundError("pdf_not_cached")
        if (
            len(body) > MAX_BYTES
            or not body.startswith(b"%PDF")
            or sha256(body).hexdigest() != digest
        ):
            raise ValueError("document_digest_mismatch")
        if source != cached:
            with tempfile.NamedTemporaryFile(dir=self.cache, delete=False) as temp:
                temp.write(body)
            os.replace(temp.name, cached)
        return cached


def invalid_target(target, facts):
    if key(target) not in facts:
        return "no_observed_key"
    year, season = divmod(int(target["strm"]), 10)
    # Summer's applicable edition is not established by the edition year alone.
    if season not in (2, 8) or target["edition"] != str(1900 + year - int(season == 2)):
        return "unverified_edition"
    if (
        target["kind"] not in {"annual", "campus"}
        or not target["subject_heading"].strip()
    ):
        return "unverified_heading"
    return None


def entry_evidence(target, index, entries, schedules=()):
    """Keep printed bodies local. Protect existing values and reject ambiguous identity."""
    if len(entries) != 1:
        return dict(status="review", reason="ambiguous_or_missing_text")
    entry = entries[0]
    if (
        normalized(entry["heading"]) != normalized(target["subject_heading"])
        or entry["catalog"] != target["catalog"]
    ):
        return dict(status="review", reason="unexpected_identity")
    if any(
        entry[field] != index[field]
        for field in ("heading", "catalog", "page", "column")
    ):
        return dict(status="review", reason="unexpected_locator")
    title = entry["title"].strip()
    digest = sha256((entry["title"] + "\n" + entry["body"]).encode()).hexdigest()
    if target["kind"] == "annual" and (
        entry["level"] != index["level"] or digest != index["evidence_hash"]
    ):
        return dict(status="review", reason="text_differs_from_index")
    result = dict(status="review", candidate=title, evidenceHash=digest)
    if schedules:
        result["schedule"] = [
            dict(
                url=r["source_url"],
                row=r["source_row"],
                sha256=r["source_sha256"],
                title=r["title"],
            )
            for r in schedules
        ]
    if not title or entry["level"] not in {"U", "G", "L", "D", "M", "V", "O", "P"}:
        return dict(**result, reason="ambiguous_level_or_title")
    if target["current_title"] and normalized(target["current_title"]) != normalized(
        title
    ):
        return dict(**result, before=target["current_title"], reason="title_conflict")
    return result


def compare(target, index, entries, schedules):
    result = entry_evidence(target, index, entries, schedules)
    if "reason" in result:
        return result
    entry = entries[0]
    title = result["candidate"]
    if not schedules or any(
        normalized(row["subject_raw"]) != normalized(entry["heading"])
        for row in schedules
    ):
        return dict(**result, reason="unverified_subject_mapping")
    # A printed name alone does not bind a heading to an OSU subject code.
    if any(
        normalized(row["title"]) != normalized(title)
        and normalized(
            re.sub(
                r"\s+\((?:ONLINE|DISTANCE ENHANCED|HYBRID: online & classroom)\)$",
                "",
                row["title"],
                flags=re.I,
            )
        )
        != normalized(title)
        for row in schedules
    ):
        return dict(**result, reason="schedule_title_conflict")
    links = [
        dict(url=r["source_url"], row=r["source_row"], sha256=r["source_sha256"])
        for r in schedules
    ]
    return dict(
        status="unchanged" if target["current_title"] else "enrich",
        reason="verified_title",
        title=target["current_title"] or title,
        schedule=links,
        evidenceHash=result["evidenceHash"],
    )


def literal_lima(target):
    return (
        target["kind"] == "campus"
        and target["campus"] == "LMA"
        and normalized(target["subject"]) == normalized(target["subject_heading"])
    )


def compare_lima(target, index, entries, links, annual_index, annual_entries):
    # The Lima schedule supplies a code, but no full heading or title.
    # Require literal heading equality and the same text in both pinned editions.
    result = entry_evidence(target, index, entries)
    if "reason" in result:
        return result
    if not literal_lima(target):
        return result | dict(reason="unverified_subject_mapping")
    if not links:
        return result | dict(reason="unverified_schedule")
    result["schedule"] = links
    check = entry_evidence(target | dict(kind="annual"), annual_index, annual_entries)
    if "reason" in check:
        return result | dict(reason="annual_" + check["reason"])
    result["secondEvidenceHash"] = check["evidenceHash"]
    if (
        check["evidenceHash"] != result["evidenceHash"]
        or entries[0]["level"] != annual_entries[0]["level"]
        or entries[0]["title"] != annual_entries[0]["title"]
    ):
        return result | dict(
            reason="campus_annual_difference", secondCandidate=check["candidate"]
        )
    title = result.pop("candidate")
    return result | dict(
        status="unchanged" if target["current_title"] else "enrich",
        reason="verified_title",
        title=target["current_title"] or title,
    )


def lines(page, *, flags=0):
    # Reconstruct the two printed columns using the coordinates of OSU's template.
    columns = [defaultdict(list), defaultdict(list)]
    for block in page.get_text("dict", flags=flags)["blocks"]:
        for line in block.get("lines", []):
            for span in line["spans"]:
                x, y = span["bbox"][:2]
                label = span["text"].strip()
                if y > 54 and label:
                    column = int(x > 304)
                    columns[column][round(y)].append(
                        (x - (315 if column else 47), span["size"], label)
                    )
    for column, groups in enumerate(columns, 1):
        for y in sorted(groups):
            yield column, sorted(groups[y])


def read_candidates(path, document, wanted):
    import pymupdf

    found = defaultdict(list)
    with pymupdf.open(path) as pdf:
        if len(pdf) != document["pages"]:
            raise ValueError("page_count_mismatch")
        current = None
        heading = ""
        for page in pdf:
            for column, spans in lines(page):
                offset, size, first = spans[0]
                text = " ".join(label for _, _, label in spans)
                if 9.5 < size < 12:
                    current = None
                    heading = text
                elif (
                    abs(offset) < 4
                    and re.fullmatch(r"[0-9]{4}[A-Za-z0-9.]*", first)
                    and any(x > 179 for x, _, _ in spans)
                ):
                    current = None
                    item = (normalized(heading), first)
                    if item in wanted:
                        current = dict(
                            heading=heading,
                            catalog=first,
                            page=page.number + 1,
                            column=column,
                            title=" ".join(t for x, _, t in spans if 15 < x < 181),
                            level=" ".join(t for x, _, t in spans if 181 <= x < 215),
                            body="",
                        )
                        found[item].append(current)
                elif current is not None:
                    field = (
                        "title" if 26 < offset < 34 and not current["body"] else "body"
                    )
                    current[field] = (current[field] + " " + text).strip()
    return found


def read_targets(path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        rows = csv.DictReader(source)
        columns = (*KEY, "subject_heading", "edition", "current_title", "kind")
        if not rows.fieldnames or sorted(columns) != sorted(rows.fieldnames):
            raise ValueError(f"Expected CSV columns {columns}")
        targets = list(rows)
        if any(None in target or None in target.values() for target in targets):
            raise ValueError("Incomplete target or unexpected extra fields")
    if not targets or len(targets) != len({key(t) for t in targets}):
        raise ValueError("Expected distinct, nonempty history keys")
    return targets


def generate_targets(regional, lima, lima_years):
    """Only terms observed in historical schedule rows can become requests."""
    groups = defaultdict(set)
    for row in regional:
        if row["scope"] == "historical_schedule":
            groups[key(row)].add(row["subject_raw"])
    for row in lima:
        year, season = divmod(int(row["strm"]), 10)
        if (
            row["campus"] == "LMA"
            and season in (2, 8)
            and str(1900 + year - int(season == 2)) in lima_years
        ):
            groups[key(row)].add(row["subject"])
    targets = []
    for identity, headings in sorted(groups.items()):
        campus, _, _, term = identity
        year, season = divmod(int(term), 10)
        targets.append(
            dict(zip(KEY, identity))
            | dict(
                subject_heading=next(iter(headings)) if len(headings) == 1 else "",
                edition=str(1900 + year - int(season == 2)),
                current_title="",
                kind="campus" if campus == "LMA" else "annual",
            )
        )
    return targets


def matches_lima(fact, row, doc):
    return bool(
        doc
        and doc["kind"] == "lima"
        and fact["campus"] == "LMA"
        and key(fact) == key(row)
        and fact["class_number"] == row["class_number"]
        and row["page_lines"] == fact["locator"]
        and row["source_url"] == doc["url"]
        and urlsplit(doc["url"]).netloc == "lima.osu.edu"
        and urlsplit(doc["url"]).scheme == "https"
    )


def rows(directory, name):
    with (directory / name).open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def matches_schedule(fact, row, docs):
    doc = docs.get(fact["schedule_doc"])
    return bool(
        doc
        and doc["kind"] == "regional"
        and row["scope"] == "historical_schedule"
        and key(fact) == key(row)
        and row["class_number"] == fact["class_number"]
        and doc["sha256"] == row["source_sha256"]
        and doc["url"] == row["source_url"]
        and urlsplit(doc["url"]).netloc == "solutions.org.ohio-state.edu"
        and urlsplit(doc["url"]).scheme == "https"
        and fact["locator"] == row["source_row"]
    )


class Package:
    """Read just the facts, source versions and edition index needed by the targets."""

    def __init__(self, directory, targets):
        wanted = {key(t) for t in targets}
        docs = {row["doc"]: row for row in rows(directory, "data/source.csv")}
        sections = {
            (row["strm"], row["class_number"]): row
            for row in rows(directory, "data/section.csv")
            if key(row) in wanted
        }
        self.facts = {key(row) for row in sections.values()}
        self.facts.update(
            key(r) for r in rows(directory, "data/enrollment.csv") if key(r) in wanted
        )
        self.schedules = defaultdict(list)
        for row in rows(directory, "regional/regional_sections.csv"):
            fact = sections.get((row["strm"], row["class_number"]))
            if fact and matches_schedule(fact, row, docs):
                self.schedules[key(fact)].append(row)
        linked = defaultdict(set)
        for row in sections.values():
            if row["schedule_doc"]:
                linked[key(row)].add(row["class_number"])
        for course in list(self.schedules):
            expected = linked[course]
            observed = [r["class_number"] for r in self.schedules[course]]
            if set(observed) != expected or len(observed) != len(expected):
                del self.schedules[course]

        self.lima_links = defaultdict(list)
        if any(literal_lima(t) for t in targets):
            lima_docs = {
                (row["strm"], row["source_url"], row["sha256"])
                for row in rows(directory, "regional/lima_sources.csv")
                if row["campus"] == "LMA"
            }
            observed = defaultdict(list)
            for row in rows(directory, "regional/lima_sections.csv"):
                fact = sections.get((row["strm"], row["class_number"]))
                if not fact:
                    continue
                doc = docs.get(fact["schedule_doc"])
                if (
                    matches_lima(fact, row, doc)
                    and (row["strm"], doc["url"], doc["sha256"]) in lima_docs
                ):
                    observed[key(fact)].append(row["class_number"])
                    self.lima_links[key(fact)].append(
                        dict(url=doc["url"], row=fact["locator"], sha256=doc["sha256"])
                    )
            for course, numbers in observed.items():
                if set(numbers) != linked[course] or len(numbers) != len(
                    linked[course]
                ):
                    del self.lima_links[course]

        self.documents = defaultdict(list)
        self.index = defaultdict(list)
        wanted_titles = {self.lookup(t) for t in targets}
        wanted_titles.update(
            self.lookup(t | dict(kind="annual")) for t in targets if literal_lima(t)
        )
        for row in rows(directory, "bulletin/bulletin_sources.csv"):
            year = row["academic_start"]
            self.documents["annual", year, ""].append(
                dict(
                    url=row["source_url"],
                    pages=int(row["pdf_pages"]),
                    filename=year[-2:] + ".pdf",
                    sha256=row["source_sha256"],
                )
            )
        for row in rows(directory, "bulletin/campus_documents.csv"):
            self.documents["campus", row["year"], row["campus"]].append(
                dict(
                    url=row["source_url"],
                    pages=int(row["pages"]),
                    filename=row["filename"],
                    sha256=row["sha256"],
                )
            )
        for row in rows(directory, "bulletin/bulletin_index.csv"):
            lookup = (
                "annual",
                row["academic_start"],
                "",
                normalized(row["subject_heading"]),
                row["catalog"],
            )
            if lookup in wanted_titles:
                self.index[lookup].append(
                    dict(
                        heading=row["subject_heading"],
                        catalog=row["catalog"],
                        page=int(row["pdf_page"]),
                        column=int(row["pdf_column"]),
                        level=row["level_raw"],
                        evidence_hash=row["evidence_hash"],
                    )
                )
        for row in rows(directory, "bulletin/campus_bulletin.csv"):
            lookup = (
                "campus",
                row["year"],
                row["campus"],
                normalized(row["subject_candidate"]),
                row["catalog"],
            )
            if lookup in wanted_titles:
                self.index[lookup].append(
                    dict(
                        heading=row["subject_candidate"],
                        catalog=row["catalog"],
                        page=int(row["page_no"]),
                        column=int(row["col_no"]),
                    )
                )

    @staticmethod
    def lookup(target):
        campus = target["campus"] if target["kind"] == "campus" else ""
        return (
            target["kind"],
            target["edition"],
            campus,
            normalized(target["subject_heading"]),
            target["catalog"],
        )


def resolve(package, targets, documents):
    batches = defaultdict(list)
    for target in targets:
        result = {k: target[k] for k in (*KEY, "edition", "kind")}
        lookup = package.lookup(target)
        reason = invalid_target(target, package.facts)
        if reason or len(package.documents[lookup[:3]]) != 1:
            yield dict(
                **result,
                status="review",
                reason=reason or "unknown_or_ambiguous_edition",
            )
        elif len(package.index[lookup]) != 1:
            yield dict(
                **result, status="review", reason="unknown_or_ambiguous_index_key"
            )
        else:
            index = package.index[lookup][0]
            result["locator"] = f"page={index['page']}&column={index['column']}"
            batches[lookup[:3]].append((target, index, result))

    for edition, batch in batches.items():
        doc = package.documents[edition][0]
        for _, _, result in batch:
            result.update(sourceUrl=doc["url"], sha256=doc["sha256"])
        try:
            path = documents.path(doc)
            wanted = {package.lookup(t)[3:] for t, _, _ in batch}
            entries = read_candidates(path, doc, wanted)
            second_keys = set()
            for target, _, result in batch:
                if not literal_lima(target):
                    continue
                lookup = package.lookup(target | dict(kind="annual"))
                annual_docs = package.documents[lookup[:3]]
                indexes = package.index[lookup]
                if (
                    len(annual_docs) != 1
                    or len(indexes) != 1
                    or annual_docs[0]["sha256"] == doc["sha256"]
                ):
                    continue
                annual = annual_docs[0]
                annual_index = indexes[0]
                result.update(
                    secondSourceUrl=annual["url"],
                    secondSha256=annual["sha256"],
                    secondLocator=f"page={annual_index['page']}&column={annual_index['column']}",
                )
                second_keys.add(lookup[3:])
            if second_keys:
                other = read_candidates(documents.path(annual), annual, second_keys)
        except (OSError, ValueError, ImportError, RuntimeError) as error:
            status = "review" if isinstance(error, ValueError) else "unavailable"
            if isinstance(error, HTTPError):
                reason = f"http_{error.code}"
            elif isinstance(error, (ValueError, FileNotFoundError)):
                reason = str(error)
            else:
                reason = type(error).__name__
            for _, _, result in batch:
                yield dict(**result, status=status, reason=reason)
            continue
        for target, index, result in batch:
            choices = entries[package.lookup(target)[3:]]
            if literal_lima(target):
                if "secondSourceUrl" not in result:
                    yield dict(
                        **result, status="review", reason="ambiguous_annual_evidence"
                    )
                    continue
                lookup = package.lookup(target | dict(kind="annual"))
                resolved = result | compare_lima(
                    target,
                    index,
                    choices,
                    package.lima_links[key(target)],
                    package.index[lookup][0],
                    other[lookup[3:]],
                )
            else:
                resolved = result | compare(
                    target, index, choices, package.schedules[key(target)]
                )
            if resolved["status"] == "enrich":
                resolved["body"] = choices[0]["body"]
            yield resolved


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--bind-text",
        action="store_true",
        help="Include the local text proof for new title deliveries",
    )
    for name in ("input", "cache", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument(
        "--local", type=Path, help="Local YY.pdf or campus document directory"
    )
    parser.add_argument(
        "--fetch", action="store_true", help="Fetch missing pinned OSU PDFs"
    )
    parser.add_argument(
        "--expected-sha256", help="Trusted ZIP digest or directory manifest digest"
    )
    parser.add_argument(
        "--targets", type=Path, help="Additional distinct target keys as CSV"
    )
    parser.add_argument(
        "--regional-targets",
        action="store_true",
        help="Check historical regional HTML schedule keys",
    )
    parser.add_argument(
        "--early-lima-targets",
        action="store_true",
        help="Check Lima terms with matching campus editions",
    )
    args = parser.parse_args()
    if not (args.targets or args.regional_targets or args.early_lima_targets):
        parser.error("Provide --targets, --regional-targets or --early-lima-targets")
    if (
        args.output.resolve().is_relative_to(args.input.resolve())
        or args.cache.resolve().is_relative_to(args.input.resolve())
        or (args.targets and args.output.resolve() == args.targets.resolve())
    ):
        parser.error("Use separate output and cache paths outside the input directory")
    manual = read_targets(args.targets) if args.targets else []
    with package_root(args.input, args.expected_sha256) as (root, _):
        targets = (
            generate_targets(
                (
                    rows(root, "regional/regional_sections.csv")
                    if args.regional_targets
                    else []
                ),
                (
                    rows(root, "regional/lima_sections.csv")
                    if args.early_lima_targets
                    else []
                ),
                (
                    {
                        r["year"]
                        for r in rows(root, "bulletin/campus_documents.csv")
                        if r["campus"] == "LMA"
                    }
                    if args.early_lima_targets
                    else set()
                ),
            )
            + manual
        )
        if not targets or len(targets) != len({key(t) for t in targets}):
            parser.error(
                "Expected distinct, nonempty history keys across all target sets"
            )
        package = Package(root, targets)
    docs = Documents(args.cache, args.local, args.fetch)
    summary = Counter()
    reasons = Counter()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", dir=args.output.parent, encoding="utf8", delete=False
    ) as temp:
        for result in resolve(package, targets, docs):
            if not args.bind_text:
                result.pop("body", None)
            summary[result["status"]] += 1
            reasons[result["reason"]] += 1
            print(json.dumps(result, ensure_ascii=False, sort_keys=True), file=temp)
    os.replace(temp.name, args.output)
    print(
        json.dumps(
            dict(targets=len(targets), status=summary, reasons=reasons), sort_keys=True
        )
    )


if __name__ == "__main__":
    main()
