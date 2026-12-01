"""Package selected review artifacts with portable HTML links and integrity checks."""
import argparse
import hashlib
import html
import json
import os
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile, ZIP_DEFLATED

parser = argparse.ArgumentParser()
parser.add_argument("root", type=Path)
parser.add_argument("archive", type=Path)
parser.add_argument("entries", nargs="+", help="relative files/directories to include")
args = parser.parse_args()
root = args.root.resolve(strict=True)
paths = {}
checksum_name = Path("SHA256SUMS")
for entry in args.entries:
    source = Path(os.path.abspath(root / entry))
    source.relative_to(root)
    source.resolve(strict=True).relative_to(root)
    for path in source.rglob("*") if source.is_dir() else [source]:
        name = path.relative_to(root)
        if name == checksum_name or path.name in {"progress.json", "checkpoint.json", "checkpoint.tmp"}:
            continue
        if path.is_file():
            resolved = path.resolve(strict=True)
            resolved.relative_to(root)
            paths[name] = resolved


def require_member(document, reference, members):
    target = Path(reference)
    if target.is_absolute():
        raise ValueError(f"{document} has a non-relative reference: {reference}")
    member = Path(os.path.normpath(document.parent / target))
    if member not in members:
        raise ValueError(f"{document} references an unselected file: {reference}")
    return member


class Links(HTMLParser):
    def __init__(self, document):
        super().__init__()
        self.document = document

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key not in {"href", "src"} or not value:
                continue
            target = urlsplit(value)
            if target.scheme or target.netloc or not target.path:
                continue
            require_member(self.document, unquote(target.path), archive_names)

archive_names = paths.keys() | {Path("index.html"), checksum_name}
for name in sorted(paths):
    current = paths[name]
    if name.suffix == ".html":
        Links(name).feed(current.read_text())
    if name.name == "manifest.json":
        manifest = json.loads(current.read_text())
        if isinstance(manifest, list):
            for row in manifest:
                if row.get("file"):
                    shot = paths[require_member(name, row["file"], paths)]
                    if row.get("sha256") and hashlib.sha256(shot.read_bytes()).hexdigest() != row["sha256"]:
                        raise ValueError(f"Screenshot mismatch: {shot}")
with ZipFile(args.archive, "x", ZIP_DEFLATED, compresslevel=2, allowZip64=True) as archive:
    checksums = []
    indices=[]
    for path in sorted(paths):
        f = paths[path]
        with f.open("rb") as stream:
            checksums.append(hashlib.file_digest(stream, "sha256").hexdigest() + "  " + path.as_posix())
        archive.write(f, path.as_posix())
        if path.name in {"390.html","1440.html","index.html","results.json","summary.json","coverage.md","coverage.zh-CN.md","scope.md","scope.zh-CN.md","final-summary.md","final-summary.zh-CN.md"}:
            indices.append('<li><a href="'+html.escape(path.as_posix())+'">'+html.escape(path.as_posix())+'</a></li>')
    if Path("index.html") not in paths:
        archive.writestr("index.html", '<!doctype html><meta charset="utf-8"><title>UI review</title><h1>UI review / 界面核验</h1><ul>'+"".join(indices)+"</ul>")
    archive.writestr(checksum_name.as_posix(), "\n".join(checksums)+"\n")
with ZipFile(args.archive) as archive:
    broken = archive.testzip()
    if broken:
        raise ValueError("CRC mismatch: "+broken)
print(len(paths),"source files, all packaged relative HTML links, screenshot hashes and archive CRC verified")
