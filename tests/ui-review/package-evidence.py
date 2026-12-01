"""Package selected review artifacts with portable HTML links and integrity checks."""
import argparse
import hashlib
import html
import json
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile, ZIP_DEFLATED

parser = argparse.ArgumentParser()
parser.add_argument("root", type=Path)
parser.add_argument("archive", type=Path)
parser.add_argument("entries", nargs="+", help="relative files/directories to include")
args = parser.parse_args()
root = args.root.resolve()
paths = set()
for entry in args.entries:
    source = (root / entry).resolve()
    source.relative_to(root)
    if not source.exists():
        raise FileNotFoundError(source)
    for path in source.rglob("*") if source.is_dir() else [source]:
        if path.is_file() and path.name not in {"progress.json", "checkpoint.json", "checkpoint.tmp"}:
            paths.add(path.relative_to(root))
class Links(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key not in {"href", "src"} or not value:
                continue
            target = urlsplit(value)
            if target.scheme or target.netloc or not target.path:
                continue
            candidate = (current.parent / unquote(target.path)).resolve().relative_to(root)
            if candidate not in paths:
                raise ValueError(f"{current.relative_to(root)} links to missing {candidate}")

for name in sorted(paths):
    current = root / name
    if name.suffix == ".html":
        Links().feed(current.read_text())
    if name.name == "manifest.json":
        manifest = json.loads(current.read_text())
        if isinstance(manifest, list):
            for row in manifest:
                if row.get("file") and row.get("sha256"):
                    shot = current.parent / row["file"]
                    if hashlib.sha256(shot.read_bytes()).hexdigest() != row["sha256"]:
                        raise ValueError(f"Screenshot mismatch: {shot}")
with ZipFile(args.archive, "x", ZIP_DEFLATED, compresslevel=2, allowZip64=True) as archive:
    checksums = []
    indices=[]
    for path in sorted(paths):
        f = root / path
        with f.open("rb") as stream:
            checksums.append(hashlib.file_digest(stream, "sha256").hexdigest() + "  " + path.as_posix())
        archive.write(f, path.as_posix())
        if path.name in {"390.html","1440.html","index.html","results.json","summary.json","coverage.md","coverage.zh-CN.md","scope.md","scope.zh-CN.md","final-summary.md","final-summary.zh-CN.md"}:
            indices.append('<li><a href="'+html.escape(path.as_posix())+'">'+html.escape(path.as_posix())+'</a></li>')
    if Path("index.html") not in paths:
        archive.writestr("index.html", '<!doctype html><meta charset="utf-8"><title>UI review</title><h1>UI review / 界面核验</h1><ul>'+"".join(indices)+"</ul>")
    archive.writestr("SHA256SUMS", "\n".join(checksums)+"\n")
with ZipFile(args.archive) as archive:
    broken = archive.testzip()
    if broken:
        raise ValueError("CRC mismatch: "+broken)
print(len(paths),"source files, all packaged relative HTML links, screenshot hashes and archive CRC verified")
