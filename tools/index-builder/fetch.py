"""Download the latest MusicBrainz dump and keep only the columns the builder needs.

Usage: python fetch.py <output dir> [dump site]

The archives are unpacked while they download, because the full tables take 18 GB. The kept columns take about 2 GB.
Needs curl, lbzip2, cut and grep.
"""
import hashlib
import shutil
import subprocess
import sys
import tarfile
import threading
from pathlib import Path

from tables import ARCHIVES, LINE_FILTERS, SCHEMA, TABLES

SITE = "https://data.metabrainz.org/pub/musicbrainz/data/fullexport"
CHUNK = 1 << 20


def read_text(url):
    return subprocess.run(["curl", "-fsSL", "--retry", "5", url], check=True, capture_output=True, text=True).stdout


def save_columns(source, table, target):
    """Pipe one table through cut, which is much faster than splitting lines in Python."""
    cut = ["cut", "-f", ",".join(str(i + 1) for i in TABLES[table])]
    with open(target, "wb") as out:
        if table in LINE_FILTERS:
            first = subprocess.Popen(["grep", "-F", LINE_FILTERS[table]], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
            last = subprocess.Popen(cut, stdin=first.stdout, stdout=out)
            first.stdout.close()
        else:
            first = last = subprocess.Popen(cut, stdin=subprocess.PIPE, stdout=out)
        shutil.copyfileobj(source, first.stdin, CHUNK)
        first.stdin.close()
        if first.wait() or last.wait():
            sys.exit(f"Could not trim the table {table}")


def unpack(stream, folder):
    for member in stream:
        table = member.name.removeprefix("mbdump/")
        if member.name == "SCHEMA_SEQUENCE":
            schema = int(stream.extractfile(member).read())
            if schema != SCHEMA:
                sys.exit(f"MusicBrainz now uses schema {schema}, not {SCHEMA}. See tables.py.")
        elif table in TABLES:
            print(f"{table}, {member.size / 1e6:,.0f} MB", flush=True)
            save_columns(stream.extractfile(member), table, folder / table)


def fetch(url, expected, folder):
    download = subprocess.Popen(["curl", "-fsSL", url], stdout=subprocess.PIPE)
    unzip = subprocess.Popen(["lbzip2", "-dc"], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    digest = hashlib.sha256()

    def pump():
        with unzip.stdin:
            while chunk := download.stdout.read(CHUNK):
                digest.update(chunk)
                unzip.stdin.write(chunk)

    thread = threading.Thread(target=pump, daemon=True)
    thread.start()
    with tarfile.open(fileobj=unzip.stdout, mode="r|", bufsize=CHUNK) as stream:
        unpack(stream, folder)
    while unzip.stdout.read(CHUNK):  # padding after the last file, so that the whole archive is hashed
        pass
    thread.join()
    if download.wait() or unzip.wait():
        sys.exit(f"Could not download {url}")
    if digest.hexdigest() != expected:
        sys.exit(f"{url} does not match its checksum")


def main(folder, site=SITE):
    folder.mkdir(parents=True, exist_ok=True)
    dump = f"{site}/{read_text(f'{site}/LATEST').strip()}"
    print(dump, flush=True)
    sums = {name.lstrip("*"): digest for digest, name in (line.split() for line in read_text(f"{dump}/SHA256SUMS").splitlines())}
    for archive in ARCHIVES:
        fetch(f"{dump}/{archive}", sums[archive], folder)
    if missing := [t for t in TABLES if not (folder / t).exists()]:
        sys.exit(f"The dump has no {', '.join(missing)}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), *sys.argv[2:])
