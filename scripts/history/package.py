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
REQUIRED = {
    "data/source.csv",
    "data/section.csv",
    "data/enrollment.csv",
    "audit/course_term.csv",
    "audit/grade_summary.csv",
}
MAX_BYTES = 512 * 1024 * 1024


def validate_source(doc, kind, url):
    if not re.fullmatch(r"[1-9][0-9]{0,18}", doc) or int(doc) >= (1 << 60):
        raise ValueError("invalid document id")
    if kind not in LINKS or len(url) > 512 or not re.fullmatch(LINKS[kind], url):
        raise ValueError("invalid source link")
    return doc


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
        yield root, version
