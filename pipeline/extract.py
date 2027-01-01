"""Step 2 - cut the raw files down to what BackRight learns from, with no creator names.

Keeps videos uploaded from 2017-07-01 by channels that (a) appear in the weekly
channel time series, (b) had at least 10,000 subscribers at some point and
(c) posted at least 25 times in the window. Channel ids become one-way hashes;
names, video ids and descriptions are dropped (a few description facts, such as
"mentions a sponsor", are kept as flags).

    python pipeline/extract.py --raw data/raw --out data/interim
"""
import argparse
import hashlib
import multiprocessing as mp
import re
import shutil
import subprocess
from itertools import islice
from pathlib import Path

import orjson
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

SINCE = "2017-07-01"
MIN_SUBS, MIN_POSTS, BUCKETS = 10_000, 25, 32

SPONSOR = re.compile(
    r"sponsored by|paid promotion|paid partnership|in partnership with|#ad\b|#sponsored|"
    r"thanks to .{2,40} for sponsoring|this video (?:is|was) sponsored", re.I)
CODE = re.compile(r"(?:use|with) (?:my )?(?:code|coupon)|discount code|% off", re.I)
SCHEMA = pa.schema([
    ("ch", pa.string()), ("upload_date", pa.string()), ("crawl_date", pa.string()),
    ("views", pa.int64()), ("likes", pa.int64()), ("dislikes", pa.int64()),
    ("duration", pa.int32()), ("category", pa.string()), ("title", pa.string()),
    ("tags", pa.string()), ("n_tags", pa.int16()), ("desc_len", pa.int32()),
    ("n_links", pa.int16()), ("sponsor", pa.bool_()), ("promo_code", pa.bool_()),
])
_keep: set[str] = set()


def anon(channel_id: str) -> str:
    return hashlib.sha1(("backright:" + channel_id).encode()).hexdigest()[:12]


def as_int(x) -> int | None:
    try:
        return int(x)
    except (TypeError, ValueError):
        return None


def init(keep):
    global _keep
    _keep = keep


def parse(lines: list[bytes]):
    rows = []
    for line in lines:
        try:
            d = orjson.loads(line)
        except orjson.JSONDecodeError:
            continue
        up = str(d.get("upload_date") or "")
        if up < SINCE or d.get("channel_id") not in _keep:
            continue
        views = as_int(d.get("view_count"))
        if views is None:
            continue
        desc = d.get("description") or ""
        tags = d.get("tags") or ""
        rows.append((
            anon(d["channel_id"]), up[:19], str(d.get("crawl_date") or "")[:19], views,
            as_int(d.get("like_count")), as_int(d.get("dislike_count")),
            as_int(d.get("duration")), d.get("categories") or "", (d.get("title") or "")[:120],
            tags[:240], min(tags.count(",") + 1 if tags else 0, 999), len(desc),
            min(desc.count("http"), 999), bool(SPONSOR.search(desc)), bool(CODE.search(desc)),
        ))
    return len(lines), rows


def batches(stream, n=20_000):
    while chunk := list(islice(stream, n)):
        yield chunk


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", type=Path, default=Path("data/raw"))
    ap.add_argument("--out", type=Path, default=Path("data/interim"))
    ap.add_argument("--workers", type=int, default=max(1, mp.cpu_count() - 1))
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)

    ts = pd.concat(
        c[c["datetime"] >= "2017-04-01"] for c in
        pd.read_csv(a.raw / "df_timeseries_en.tsv.gz", sep="\t", chunksize=2_000_000))
    peak = ts.groupby("channel")["subs"].max()
    keep = set(peak[peak >= MIN_SUBS].index)
    print(f"channels in time series: {len(peak):,}; with {MIN_SUBS:,}+ subscribers: {len(keep):,}", flush=True)

    tmp = a.out / "_parts"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir()
    writers = [pq.ParquetWriter(tmp / f"{b:02d}.parquet", SCHEMA, compression="zstd") for b in range(BUCKETS)]
    pending: list[list] = [[] for _ in range(BUCKETS)]

    def flush(b):
        if pending[b]:
            writers[b].write_table(pa.table(
                [pa.array(c, t) for c, t in zip(zip(*pending[b]), SCHEMA.types)], schema=SCHEMA))
            pending[b] = []

    seen = kept = 0
    # rapidgzip (pip install rapidgzip) unpacks on several cores; plain gzip gives the same bytes
    fast = shutil.which("rapidgzip")
    unzip = [fast, "-d", "-c", "-P", "2"] if fast else ["gzip", "-dc"]
    proc = subprocess.Popen([*unzip, str(a.raw / "yt_metadata_en.jsonl.gz")],
                            stdout=subprocess.PIPE, bufsize=1 << 24)
    limit = mp.BoundedSemaphore(a.workers * 6)  # stop the reader from outrunning the workers

    def feed():
        for batch in batches(proc.stdout):
            limit.acquire()
            yield batch

    with mp.Pool(a.workers, init, (keep,)) as pool:
        for n, rows in pool.imap_unordered(parse, feed()):
            limit.release()
            before = seen // 5_000_000
            seen += n
            kept += len(rows)
            for r in rows:
                b = int(r[0][:4], 16) % BUCKETS
                pending[b].append(r)
                if len(pending[b]) >= 50_000:
                    flush(b)
            if seen // 5_000_000 > before:
                print(f"read {seen:,} videos, kept {kept:,}", flush=True)
    if proc.wait() != 0:
        raise SystemExit("the metadata archive did not decompress cleanly")
    for b in range(BUCKETS):
        flush(b)
        writers[b].close()

    final: set[str] = set()
    posts = 0
    out = None
    for b in range(BUCKETS):
        df = pd.read_parquet(tmp / f"{b:02d}.parquet")
        df = df[df.groupby("ch")["views"].transform("size") >= MIN_POSTS].sort_values(["ch", "upload_date"])
        table = pa.Table.from_pandas(df, schema=SCHEMA, preserve_index=False)
        out = out or pq.ParquetWriter(a.out / "posts.parquet", SCHEMA, compression="zstd", compression_level=9)
        out.write_table(table)
        final |= set(df["ch"].unique())
        posts += len(df)
    out.close()
    shutil.rmtree(tmp)

    ts["ch"] = ts.pop("channel").map(anon)
    ts[ts["ch"].isin(final)].to_parquet(a.out / "weekly.parquet", index=False, compression="zstd")
    chans = pd.read_csv(a.raw / "df_channels_en.tsv.gz", sep="\t")
    chans["ch"] = chans.pop("channel").map(anon)
    chans.drop(columns=[c for c in chans if c.startswith("name")])[chans["ch"].isin(final)] \
        .to_parquet(a.out / "channels.parquet", index=False, compression="zstd")
    print(f"done: {seen:,} videos read; {posts:,} posts from {len(final):,} channels kept")


if __name__ == "__main__":
    main()
