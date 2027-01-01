"""Step 1 - fetch the public YouNiverse files from Zenodo (CC BY 4.0).

Ribeiro & West, "YouNiverse: Large-Scale Channel and Video Metadata from
English-Speaking YouTube", ICWSM 2021. https://zenodo.org/record/4650046

Downloads resume if interrupted, and every file is checked against the MD5 that
Zenodo publishes.

    python pipeline/download.py --out data/raw
"""
import argparse
import hashlib
import json
import shutil
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RECORD = "https://zenodo.org/api/records/4650046"
FILES = ["df_channels_en.tsv.gz", "df_timeseries_en.tsv.gz", "yt_metadata_en.jsonl.gz"]
CHUNK = 64 * 1024 * 1024


def md5(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        while chunk := f.read(1 << 22):
            h.update(chunk)
    return h.hexdigest()


def read_record() -> dict:
    for attempt in range(8):
        try:
            with urllib.request.urlopen(RECORD, timeout=30) as r:
                return json.load(r)
        except OSError as e:  # Zenodo sometimes stalls or answers 5xx
            print(f"Zenodo listing failed ({e}); trying again", flush=True)
            time.sleep(5 * (attempt + 1))
    sys.exit("Zenodo is not answering; try again later")


def fetch(url: str, size: int, dest: Path, connections: int) -> None:
    """Download in 64 MB chunks over a few connections; finished chunks survive a restart."""
    parts = dest.with_suffix(dest.suffix + ".parts")
    parts.mkdir(exist_ok=True)
    starts = range(0, size, CHUNK)

    def get(start: int) -> None:
        end = min(start + CHUNK, size) - 1
        part, want = parts / f"{start:015d}", end - start + 1
        if part.exists() and part.stat().st_size == want:
            return
        part_tmp = part.with_suffix(".tmp")
        for attempt in range(20):
            r = subprocess.run(["curl", "-fsSL", "--speed-limit", "20000", "--speed-time", "60",
                                "-r", f"{start}-{end}", "-o", str(part_tmp), url])
            if r.returncode == 0 and part_tmp.stat().st_size == want:
                part_tmp.rename(part)
                return
            time.sleep(min(60, 5 * (attempt + 1)))
        raise RuntimeError(f"chunk at {start} kept failing; run again to resume")

    with ThreadPoolExecutor(connections) as pool:
        for n, _ in enumerate(pool.map(get, starts), 1):
            if n % 10 == 0 or n == len(starts):
                print(f"  {n}/{len(starts)} chunks", flush=True)
    with dest.open("wb") as out:
        for start in starts:
            with (parts / f"{start:015d}").open("rb") as f:
                shutil.copyfileobj(f, out, 1 << 22)
    shutil.rmtree(parts)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=Path("data/raw"))
    ap.add_argument("--only", nargs="*", default=FILES)
    ap.add_argument("--connections", type=int, default=6)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)

    listing = {f["key"]: f for f in read_record()["files"]}

    for name in a.only:
        meta, dest = listing[name], a.out / name
        done = dest.with_suffix(dest.suffix + ".ok")
        if done.exists():
            print(f"{name}: already verified")
            continue
        print(f"{name}: {meta['size'] / 1e9:.2f} GB", flush=True)
        if not dest.exists() or dest.stat().st_size != meta["size"]:
            fetch(meta["links"]["self"], meta["size"], dest, a.connections)
        if md5(dest) != meta["checksum"].removeprefix("md5:"):
            sys.exit(f"{name}: checksum mismatch; delete it and run again")
        done.touch()
        print(f"{name}: verified", flush=True)


if __name__ == "__main__":
    main()
