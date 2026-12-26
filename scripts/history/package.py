"""Offline, bounded history package validation. Never run code from inputs."""

import csv
import hashlib
import re
import shutil
import tempfile
import zipfile
from contextlib import contextmanager
from pathlib import Path

V2 = "b9fd1df984247c5f95501ec18edc1a184aa609145b7d4bbeaca828c1ad9d9ae0"
V2_MANIFEST = "bb35033a7fffd94e23c6bcb8eba5a985b5b69eb78e0f84e970611976125662da"
GRADE = r"https://foia\.grades\.llc/schools/osu/requests/[a-f0-9]{8}"
LINKS = {
    "A_E_only": GRADE,
    "reported_all_marks": GRADE,
    "regional": r"https://solutions\.org\.ohio-state\.edu/(MNS|MRN|NWK)/_Flat/\1(?:Full\d{4}|\d{5})\.html",
    "lima": r"https://lima\.osu\.edu/(?:media/\d+|sites/default/files/documents/\d{4}/\d{2}/(?:[A-Za-z0-9_.()-]|%20)+\.pdf)",
    "eari": r"https://eari\.osu\.edu/enrollment/queries/PSEnroll4\.asp\?DPT=[A-Z0-9_-]+&YrQtr=\d{5}&strm=1\d{2}[248]",
}
COURSE_FILES = (
    "data/section.csv",
    "data/enrollment.csv",
    "audit/course_term.csv",
    "audit/grade_summary.csv",
)
REQUIRED = {"data/source.csv", *COURSE_FILES}
MAX_BYTES = 512 * 1024 * 1024
# Keep original strings. Follow historyCodePattern (src/lib/history/query.ts)
# and the stricter subject alphabet in the history tables.
SUBJECT = re.compile(r"[A-Z][A-Z0-9]{0,19}")
CATALOG = re.compile(r"[0-9]{3,5}(?:\.[0-9]{1,3})?[A-Z]{0,2}")

# The pinned Lima source register identifies eight reports without a term
# in the filename. Upload directories alone never establish the semester.
LIMA_REPORTS = {
    "/media/411": 1142,
    "/media/409": 1148,
    "/media/396": 1192,
    "/media/394": 1198,
    "/media/389": 1214,
    "/media/384": 1224,
    "/media/1519": 1254,
    "/sites/default/files/documents/2026/08/15th%20Day%20Report.pdf": 1264,
}
SEASONS = {
    2: ("SP", "Spring", "2"),
    4: ("SU", "Summer", "3"),
    8: ("AU", "Autumn", "4"),
}


def validate_course_keys(root):
    # Reject the whole delivery before COPY. Identify the exact source line
    # without echoing untrusted CSV values or rewriting the reviewed package.
    for name in COURSE_FILES:
        with (root / name).open(encoding="utf8", newline="") as f:
            rows = csv.reader(f)
            header = next(rows, [])
            if header.count("subject") != 1 or header.count("catalog") != 1:
                raise ValueError(f"{name}: invalid course header")
            subject, catalog = header.index("subject"), header.index("catalog")
            for row in rows:
                if (
                    len(row) != len(header)
                    or not SUBJECT.fullmatch(row[subject])
                    or not CATALOG.fullmatch(row[catalog])
                ):
                    raise ValueError(
                        f"{name}:{rows.line_num}: unsupported course key or row, "
                        "isolate the original row for review"
                    )


def validate_source(doc, kind, url):
    if not re.fullmatch(r"[1-9][0-9]{0,18}", doc) or int(doc) >= (1 << 60):
        raise ValueError("invalid document id")
    if kind not in LINKS or len(url) > 512 or not re.fullmatch(LINKS[kind], url):
        raise ValueError("invalid source link")
    return doc


def schedule_covers(kind, url, campus, strm):
    """Require a matching report for each distinct campus and observed term."""
    if kind not in ("regional", "lima") or not re.fullmatch(LINKS[kind], url):
        return False
    year, season = divmod(strm, 10)
    if season not in SEASONS:
        return False
    short, name, quarter = SEASONS[season]
    year = str(1900 + year)
    if kind == "regional":
        prefix = f"https://solutions.org.ohio-state.edu/{campus}/_Flat/{campus}"
        return url == f"{prefix}{year}{quarter}.html" or (
            campus == "MRN" and strm == 1228 and url == prefix + "Full2022.html"
        )
    if campus != "LMA":
        return False
    path = url.removeprefix("https://lima.osu.edu")
    if path in LIMA_REPORTS:
        return LIMA_REPORTS[path] == strm
    filename = path.rsplit("/", 1)[-1].replace("%20", " ")
    if filename == f"15Reg{name}{year}.pdf":
        return True
    # One Spring 2025 filename has "SP 2515th" with no intervening space.
    tags = re.findall(r"(SP|SU|AU)[_ ]?([0-9]{2})(?=15th|[^0-9])", filename)
    return tags == [(short, year[-2:])]


def legacy_subject(subject, campus, source):
    # v1 regional HTML subject heading, see regional/regional_extract.py.
    if (
        source == "v1-regional"
        and campus in {"MRN", "MNS", "NWK"}
        and subject == "CLASSICS"
    ):
        return "CLAS"
    return subject


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def safe_member(path):
    if (
        any(p in ("", ".", "..") for p in path.split("/"))
        or "\\" in path
        or ":" in path
    ):
        raise ValueError("invalid member")


@contextmanager
def package_root(path, expected=None):
    # A private copy also closes the gap between validation and COPY.
    with tempfile.TemporaryDirectory(prefix="waho-history-") as work:
        root = Path(work)
        if path.is_file():
            if path.stat().st_size > MAX_BYTES:
                raise ValueError("oversized archive")
            z = root / ".input"
            shutil.copyfile(path, z)
            if digest(z) != (expected or V2):
                raise ValueError("archive digest mismatch")
            with zipfile.ZipFile(z) as archive:
                infos = archive.infolist()
                if len(infos) > 2048 or sum(i.file_size for i in infos) > MAX_BYTES:
                    raise ValueError("archive limit")
                for info in infos:
                    name = info.filename
                    safe_member(name)
                    if info.is_dir() or (info.external_attr >> 28) == 10:
                        raise ValueError("invalid member type")
                    target = root / name
                    target.parent.mkdir(exist_ok=True, parents=True)
                    with archive.open(info) as src, target.open("xb") as dest:
                        shutil.copyfileobj(src, dest)
            z.unlink()
        else:
            size = 0
            for i, item in enumerate(path.rglob("*")):
                if i > 2048 or item.is_symlink():
                    raise ValueError("unsafe directory")
                if item.is_dir():
                    continue
                name = item.relative_to(path).as_posix()
                safe_member(name)
                size += item.stat().st_size
                if not item.is_file() or size > MAX_BYTES:
                    raise ValueError("input limit")
                (root / name).parent.mkdir(exist_ok=True, parents=True)
                shutil.copyfile(item, root / name)
        manifest = root / "SHA256SUMS"
        version = digest(manifest)
        if not path.is_file() and version != (expected or V2_MANIFEST):
            raise ValueError("manifest digest mismatch")
        members = set()
        for line in manifest.read_text(encoding="utf8").splitlines():
            sha, name = line.split("  ", 1)
            safe_member(name)
            if name in members or digest(root / name) != sha:
                raise ValueError("member checksum mismatch")
            members.add(name)
        if not REQUIRED <= members or members != {
            p.relative_to(root).as_posix()
            for p in root.rglob("*")
            if p.is_file() and p != manifest
        }:
            raise ValueError("wrong member set")
        with (root / "data/source.csv").open(encoding="utf8", newline="") as f:
            for r in csv.DictReader(f):
                validate_source(r["doc"], r["kind"], r["url"])
        validate_course_keys(root)
        yield root, version
