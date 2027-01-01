"""Step 7 - pack what the web app needs. Everything a plan sees is frozen at TODAY.

creators.json   the pool, with no names or platform ids; chosen only on what was known at TODAY
outcomes.json   what those creators' posts really did afterwards; the app opens it only after approval
model.json      the trained trees
meta.json       topics, trend forecasts and test results
"""
import json
import math
import os
import shutil
from datetime import date

import numpy as np
import polars as pl

from common import APP_DATA, DETAILS, FEATURES, FORMATS, INTERIM, MODEL, REPORTS, SEED, SNAP, TAXONOMY, TEST_TO, TITLE, TODAY, TOPICS, WORK, by_group
from features import COMMON, SEEN, SERIES_SHRINK, SHRINK, WORD, WORD_SHRINK, add_features, trend_inputs

POOL, MIN_RECENT = 1500, 4
DRAW = int(os.environ.get("BACKRIGHT_DRAW", SEED))  # the plan test repeats with other random pools
OTHER = len(TOPICS) - 1
TRY = "My new video: how to make the BEST review of 2019!"  # a made-up title, to prove the app reads titles as the pipeline does
DAY = 4  # plans assume a Thursday post
SAFETY = list(TAXONOMY["safety"])

# SIMULATED price list: rupees for one post, from audience size, topic and a random haggle.
# No creator quoted these. The most-followed comparison pays the same prices.
RATE = {"finance": 1.5, "business": 1.35, "phones": 1.25, "gadgets": 1.25, "cars": 1.2, "makeup": 1.15, "skincare": 1.2,
        "coding": 1.2, "travel": 1.1, "gaming": .8, "battle": .75, "sandbox": .75, "music": .75, "kids": .8, "comedy": .85}


def price(subs: float, topic: str, noise: float) -> int:
    raw = 8 * subs ** 0.73 * RATE.get(topic, 1.0) * math.exp(0.22 * noise)
    return int(max(3000, round(raw / 500) * 500))


def r(x, n=4):
    return None if x is None or (isinstance(x, float) and not math.isfinite(x)) else round(float(x), n)


def code(w: str) -> int:
    """32-bit FNV-1a. The app hashes typed words the same way, so no title text has to be shipped."""
    h = 2166136261
    for b in w.encode():
        h = ((h ^ b) * 16777619) & 0xFFFFFFFF
    return h


def title_tables(past: pl.DataFrame, alias: dict, history: pl.DataFrame) -> None:
    """For the title tester: how each creator's earlier posts did by title word and by opening."""
    d = pl.col
    out = APP_DATA / "titles"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir()
    found = d("title").fill_null("").str.to_lowercase().str.extract_all(WORD)
    raw = (pl.scan_parquet(INTERIM / "posts.parquet").filter(d("ch").is_in(list(alias))).select(
        found.list.unique(maintain_order=True).list.head(12).alias("text"), found.list.head(2).list.join(" ").alias("opening")).collect())
    words = raw.select(d("text").explode()).unique().drop_nulls().with_columns(
        (d("text").hash(SEED) % 4294967291).cast(pl.UInt32).alias("words"))
    openings = raw.select("opening").unique().with_columns(d("opening").hash(SEED).alias("series"))
    word_code, opening_code = ({k: code(t) for t, k in x.iter_rows()} for x in (words, openings))
    ok = past.filter(d("y").is_not_null()).with_columns(d("y").clip(-1.5, 1.5).alias("y0"))
    tables: dict = {i: {"w": {}, "o": {}} for i in alias.values()}
    for c, w, s, n in (ok.select("ch", "words", "y0").explode("words").drop_nulls("words").group_by("ch", "words")
                       .agg(d("y0").sum().alias("s"), pl.len().alias("n")).filter(d("n") >= SEEN).sort("ch", "words").iter_rows()):
        tables[alias[c]]["w"][word_code[w]] = [round(s / (n + WORD_SHRINK), 3), n]
    for c, o, s, n, e in (ok.group_by("ch", "series", maintain_order=True).agg(
            d("y0").sum().alias("s"), pl.len().alias("n"), d("y0").ewm_mean(half_life=3, ignore_nulls=True).last().alias("e"))
            .filter(d("n") >= SEEN).sort("ch", "series").iter_rows()):
        tables[alias[c]]["o"][opening_code[o]] = [round(s / (n + SERIES_SHRINK), 3), n, round(e, 3)]
    for i, t in tables.items():
        (out / f"{i}.json").write_text(json.dumps(t, separators=(",", ":")))
    now = history.filter(d("from") <= TODAY).sort("from").group_by("words").agg(d("g").last())
    everyone = {word_code[w]: round(g, 3) for w, g in now.sort("words").iter_rows() if w in word_code}
    (out / "everyone.json").write_text(json.dumps(everyone, separators=(",", ":")))


def main() -> None:
    APP_DATA.mkdir(parents=True, exist_ok=True)
    d = pl.col
    weekly = pl.read_parquet(INTERIM / "weekly.parquet")
    audit = pl.read_parquet(SNAP / "audit.parquet")

    # active, 10k to 3M followers, mostly posting about something we can name
    today = pl.lit(TODAY)
    active = by_group(lambda b: b.filter(d("day").is_between(today.dt.offset_by("-60d"), today, "left")).group_by("ch").agg(pl.len().alias("m")).filter(d("m") >= MIN_RECENT))
    home = by_group(lambda b: b.filter(d("day") < TODAY).sort("ch", "day").group_by("ch", maintain_order=True).tail(40)
            .group_by("ch", "topic_code").agg(pl.len().alias("k"))
            .sort(["ch", "k", "topic_code"], descending=[False, True, False]).group_by("ch", maintain_order=True).agg(d("topic_code").first().alias("home"),
                                                     (d("k").first() / d("k").sum()).alias("focus")))
    can = (active.join(audit, on="ch").join(home, on="ch")
           .filter(d("subs").is_between(4, 6.48) & (d("home") != OTHER) & (d("focus") >= .3)).sort("ch"))
    # an even spread over topics, picked at random within each, so no one is chosen for doing well
    per = max(1, POOL // can["home"].n_unique())
    pool = can.sample(fraction=1, shuffle=True, seed=DRAW).group_by("home", maintain_order=True).head(per)
    pool = pool.sample(fraction=1, shuffle=True, seed=DRAW + 1).with_row_index("i")
    ids = pool["ch"].to_list()
    print(f"{len(can):,} eligible creators, {len(pool):,} in the pool")

    # one blank post per creator dated TODAY gives the inputs exactly as training saw them
    mine = by_group(lambda b: b.filter(d("ch").is_in(ids)))
    hist = mine.filter(d("day") < TODAY)
    trends = trend_inputs(pl.read_parquet(WORK / "topic_weeks.parquet"))  # each week holds only earlier weeks' facts
    weekly = weekly.filter(d("ch").is_in(ids))
    found = pl.DataFrame({"title": [TRY]}).select(d("title").str.to_lowercase().str.extract_all(WORD).alias("w")).select(
        d("w").list.eval((pl.element().hash(SEED) % 4294967291).cast(pl.UInt32)).list.unique(maintain_order=True).list.head(12).alias("words"),
        d("w").list.head(2).list.join(" ").hash(SEED).alias("series"))
    blank_rows = pl.DataFrame({"ch": ids, "day": [TODAY] * len(ids)}).with_columns(d("ch").cast(hist.schema["ch"])).join(found, how="cross")
    t = add_features(pl.concat([hist, blank_rows], how="diagonal_relaxed").sort("ch", "day", maintain_order=True), weekly, trends, pl.read_parquet(WORK / "word_history.parquet"))
    now = {x["ch"]: x for x in t.filter(d("day") == TODAY).to_dicts()}
    past = t.filter(d("day") < TODAY)
    tables: dict = {}
    for kind, key in (("topic", "topic_code"), ("format", "format_code"), ("cat", "cat_code"), ("dur", "dur_code"), ("dow", "dow")):
        g = past.filter(d("y").is_not_null()).group_by("ch", key, maintain_order=True).agg(
            d("y").clip(-1.5, 1.5).sum().alias("s"), pl.len().alias("n"), d("y").clip(-1.5, 1.5).ewm_mean(half_life=3, ignore_nulls=True).last().alias("e"))
        for c, k, s, n, e in g.iter_rows():
            tables.setdefault((c, kind), {})[int(k)] = [round(s / (n + SHRINK), 4), n, round(e, 4)]
    tail = {x["ch"]: x for x in past.group_by("ch", maintain_order=True).agg(
        d("lv").tail(24), d("topic_code").tail(24).alias("tp"), d("duration").tail(20).median().alias("dur"),
        d("cat_code").tail(20).mode().sort().first().alias("cat"), d("dur_code").tail(20).median().round().alias("dur_code"),
        d("day").tail(20).diff().dt.total_days().median().alias("gap"), d("lr").tail(20).median().alias("lr"),
        d("india").tail(40).mean().alias("india"), d("unsafe").tail(40).mean().alias("unsafe"),
        *[d(f"flag_{i}").tail(40).mean().alias(f"flag_{i}") for i in range(len(SAFETY))],
        d("sponsor").tail(40).mean().alias("sponsored")).to_dicts()}
    subs_line = {c: s for c, s in weekly.filter(d("ch").is_in(ids) & (d("datetime").cast(pl.String) < str(TODAY)))
                 .sort("ch", "datetime").group_by("ch").agg(d("subs").tail(27).gather_every(2)).iter_rows()}

    rng = np.random.default_rng(DRAW)
    # inputs that do not depend on what the post is about
    chosen = {"topic_code", "topic_lift", "topic_n", "topic_ew", "format_code", "format_lift", "format_n", "format_ew", "trend_growth", "trend_lift",
              "cat_code", "cat_lift", "cat_n", "duration", "duration_d", "dur_lift", "dur_n", "dow", "dow_lift", "sponsor", "promo_code", "gap_days", "age_days"}
    keep = [f for f in FEATURES if f not in chosen and f not in TITLE and f not in DETAILS]
    out = []
    for p in pool.iter_rows(named=True):
        c, h = p["ch"], tail[p["ch"]]
        x = now[c]
        noise = float(rng.normal())
        if x["med10"] is None or x["subs"] is None:
            continue
        subs = 10 ** x["subs"]
        cat, dur, dow = (tables.get((c, k), {}).get(int(v), [0, 0]) for k, v in (("cat", h["cat"]), ("dur", h["dur_code"]), ("dow", DAY)))
        out.append({
            "id": f"C{p['i'] + 101}", "home": p["home"], "focus": r(p["focus"], 2), "subs": int(round(subs, -2)),
            "price": price(subs, TOPICS[p["home"]], noise),
            "x": {f: r(x[f]) for f in keep} | {"cat_code": h["cat"], "cat_lift": cat[0], "cat_n": cat[1], "dur_lift": dur[0], "dur_n": dur[1], "dow_lift": dow[0]},
            "dur": r(h["dur"]), "tl": r(x["title_len_usual"], 1), "tc": r(x["title_caps_usual"], 3), "gap": r(h["gap"] or 7, 1),
            "topics": tables.get((c, "topic"), {}), "formats": tables.get((c, "format"), {}),
            "views": [int(10 ** v) for v in h["lv"]], "viewTopics": h["tp"], "subsLine": [int(s) for s in subs_line[c]],
            "india": r(h["india"], 2), "unsafe": r(h["unsafe"], 2), "sponsored": r(h["sponsored"], 2),
            "flags": {SAFETY[i]: r(h[f"flag_{i}"], 2) for i in range(len(SAFETY)) if (h[f"flag_{i}"] or 0) >= .08},
            "engage": r(10 ** h["lr"], 4) if h["lr"] is not None else None,
            "audit": {"status": p["status"], "unusual": r(p["unusual"], 3), "reasons": json.loads(p["reasons"])},
        })
    (APP_DATA / "creators.json").write_text(json.dumps(out, separators=(",", ":")))

    alias = dict(zip(pool["ch"], [f"C{i + 101}" for i in pool["i"]]))
    later: dict = {v["id"]: [] for v in out}
    for c, day, tp, fm, v, l in (mine.filter(d("day").is_between(TODAY, TEST_TO)).sort("ch", "day")
                                 .select("ch", "day", "topic_code", "format_code", "views", "likes").iter_rows()):
        if alias[c] in later:
            later[alias[c]].append([(day - TODAY).days, tp, fm, v, l])
    (APP_DATA / "outcomes.json").write_text(json.dumps(later, separators=(",", ":")))
    (APP_DATA / "model.json").write_text((MODEL / "influencer_intel.json").read_text())

    size = pl.scan_parquet(WORK / "base/*.parquet").select(pl.len().alias("n"), d("ch").n_unique().alias("c")).collect()
    tr = json.loads((SNAP / "trends.json").read_text())
    crawl = mine.filter(d("crawled").is_not_null())["crawled"].dt.epoch("d").median()
    meta = {"today": str(TODAY), "testTo": str(TEST_TO), "ageDays": r(math.log10(crawl - (TODAY - date(1970, 1, 1)).days - 14)),
            "topics": TAXONOMY["topics"] + [{"id": "other", "label": "Everything else", "words": []}],
            "formats": TAXONOMY["formats"] + [{"id": "plain", "label": "usual uploads", "words": []}],
            "trendWeeks": tr["weeks"], "trends": tr["topics"], "topicLift": [x["lift"] for x in tr["topics"]],
            "reports": {n: json.loads((REPORTS / f"{n}.json").read_text()) for n in ("model", "trend", "audit", "plan", "llm")
                        if (REPORTS / f"{n}.json").exists()},
            "posts": size["n"][0], "creatorsStudied": size["c"][0]}
    (APP_DATA / "meta.json").write_text(json.dumps(meta, separators=(",", ":")))

    if SNAP != WORK:
        return
    # reference predictions, so the web engine can prove it computes the same thing
    import lightgbm as lgb
    from train import blank, matrix
    title_tables(past.filter(d("ch").is_in([c for c, i in alias.items() if i in later])), {c: i for c, i in alias.items() if i in later}, pl.read_parquet(WORK / "word_history.parquet"))
    probe = pl.read_parquet(WORK / "test_predictions.parquet", n_rows=150)
    x = np.concatenate([matrix(probe), blank(matrix(probe[:50]), "plan")]).astype(float)
    ref = {k: lgb.Booster(model_file=str(MODEL / f"influencer_intel_{k}.txt")).predict(x).tolist() for k in ("low", "mid", "high")}
    (APP_DATA.parent.parent / "engine-check.json").write_text(json.dumps({"x": [[r(v, 9) for v in row] for row in x], "y": ref,
        "title": TRY, "titled": {alias[c]: {f: r(now[c][f], 5) for f in TITLE if f.startswith(("word", "all", "series"))} for c in list(alias)[:40] if alias[c] in later}}))


if __name__ == "__main__":
    main()
