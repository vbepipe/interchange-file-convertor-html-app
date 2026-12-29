"""Opens converted files with software that has nothing to do with this page, and reports those it refuses.

    KEEP=/tmp/converted npm run test:write        convert every test file and keep the results
    pip install -r test/requirements.txt          the libraries used here
    python3 test/verify.py /tmp/converted

PDFs are also checked with qpdf and Poppler (pdftotext), and e-books with EPUBCheck, which needs Java.
What is not installed is skipped, and the last lines say so.
"""

import csv
import json
import pathlib
import shutil
import sqlite3
import subprocess
import sys
import tomllib
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter

skipped = set()


def library(name):
    """A library, or None when it is not installed."""
    try:
        return __import__(name, fromlist=["*"])
    except ImportError:
        skipped.add(name)
        return None


def program(name):
    if shutil.which(name):
        return name
    skipped.add(name)
    return None


docx, pptx, openpyxl, xlrd, yaml, parquet, epubcheck, image = map(
    library, ["docx", "pptx", "openpyxl", "xlrd", "yaml", "pyarrow.parquet", "epubcheck", "PIL.Image"]
)
qpdf, pdftotext = map(program, ["qpdf", "pdftotext"])


def run(*command):
    return subprocess.run(command, capture_output=True, text=True, errors="replace", check=False)


def open_document(path):
    with zipfile.ZipFile(path) as z:
        assert z.infolist()[0].filename == "mimetype", "the mimetype does not come first"
        for name in ("content.xml", "styles.xml", "META-INF/manifest.xml"):
            ET.fromstring(z.read(name))


def pdf(path):
    if qpdf:
        result = run(qpdf, "--check", str(path))
        assert result.returncode == 0, result.stdout[-300:] + result.stderr[-300:]
    if pdftotext:
        result = run(pdftotext, str(path), "-")
        assert not result.stderr.strip(), result.stderr[:300]


def epub(path):
    if epubcheck:
        result = epubcheck.EpubCheck(str(path))
        assert result.valid, [(m.id, m.location, m.message) for m in result.messages][:4]


def sqlite(path):
    with sqlite3.connect(path) as db:
        assert db.execute("pragma integrity_check").fetchone()[0] == "ok"
        assert db.execute("select count(*) from sqlite_master").fetchone()[0], "there are no tables"


def picture(path):
    if image:
        with image.open(path) as im:
            im.load()


def text(path):
    return path.read_text(encoding="utf-8")


CHECKS = {
    ".docx": lambda p: docx and docx.Document(str(p)),
    ".pptx": lambda p: pptx and pptx.Presentation(str(p)),
    ".xlsx": lambda p: openpyxl and openpyxl.load_workbook(p),
    ".xls": lambda p: xlrd and xlrd.open_workbook(p),
    ".ods": open_document,
    ".odt": open_document,
    ".pdf": pdf,
    ".epub": epub,
    ".json": lambda p: json.loads(text(p)),
    ".jsonl": lambda p: [json.loads(line) for line in text(p).splitlines() if line.strip()],
    ".yaml": lambda p: yaml and list(yaml.safe_load_all(text(p))),
    ".toml": lambda p: tomllib.loads(text(p)),
    ".xml": lambda p: ET.parse(p),
    ".csv": lambda p: list(csv.reader(p.open(encoding="utf-8-sig", newline=""))),
    ".tsv": lambda p: list(csv.reader(p.open(encoding="utf-8-sig", newline=""), delimiter="\t")),
    ".sqlite": sqlite,
    ".parquet": lambda p: parquet and parquet.read_table(p),
    **dict.fromkeys([".png", ".jpg", ".webp", ".bmp", ".ico", ".tif", ".tiff"], picture),
}


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    folder = pathlib.Path(sys.argv[1])
    files = sorted(p for p in folder.rglob("*") if p.is_file() and p.suffix in CHECKS)
    if not files:
        sys.exit(f"There are no converted files in {folder}.")
    counts, refused = Counter(), []
    for path in files:
        try:
            CHECKS[path.suffix](path)
            counts[path.suffix] += 1
        except Exception as error:  # whatever a library raises means that it refused the file
            refused.append(f"{path.relative_to(folder)}: {type(error).__name__}: {str(error)[:400]}")
    print(", ".join(f"{n} {suffix}" for suffix, n in sorted(counts.items())))
    if skipped:
        print("Not installed, so not used:", ", ".join(sorted(skipped)))
    print("\n".join(refused) or f"All {len(files)} files were accepted.")
    sys.exit(bool(refused))


if __name__ == "__main__":
    main()
