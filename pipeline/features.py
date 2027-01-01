"""Step 3 - turn raw posts into model inputs, using only what came before each post.

For every post, creator-level inputs are computed from strictly earlier posts, and
subscriber figures come from the last weekly reading before the upload day. The data gives
upload days but not times, so posts from the same day never inform each other.

One caveat is unavoidable with this dataset: earlier posts' view counts were read at
the crawl in late 2019, not on the day the new post went live. Both the model and the
recent-average baseline see the same counts, so the comparison between them is fair.
"""
import os
import re
import shutil
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

WORKERS = int(os.environ.get("BACKRIGHT_WORKERS", 3))  # about 4 GB of memory each

import numpy as np
import polars as pl

from common import CALIB_FROM, CATEGORIES, FEATURES, FORMATS, INTERIM, SEED, TAXONOMY, TODAY, TOPICS, TRAIN_FROM, WORK

SHRINK = 5.0  # pretend each creator starts with five average posts in every topic and format
WORD = r"[\p{L}\p{N}]{2,}"
DUR_EDGES = [1.78, 2.26, 2.6, 2.79, 3.08, 3.56]  # log10 seconds: about 1, 3, 7, 10, 20 and 60 minutes
WORD_SHRINK, SERIES_SHRINK, SEEN = 3.0, 2.0, 2  # a word or opening counts once it was used on SEEN earlier posts
COMMON = 400  # uses before a word gets a figure for all creators together


def pattern(words: list[str]) -> str:
    alts = "|".join(re.escape(w).replace(r"\ ", " ") for w in sorted(words, key=len, reverse=True))
    return rf"(?:^|[^a-z0-9])(?:{alts})(?:$|[^a-z0-9])"


def classify(df: pl.DataFrame) -> pl.DataFrame:
    """Give each post one topic, one format, safety flags and an India signal."""
    text = df.select(pl.col("title").fill_null("").str.to_lowercase().alias("t"),
                     pl.col("tags").fill_null("").str.to_lowercase().alias("g"))
    scores = text.select(
        (3 * pl.col("t").str.contains(pattern(t["words"])).cast(pl.Int8)
         + pl.col("g").str.contains(pattern(t["words"])).cast(pl.Int8)).alias(t["id"])
        for t in TAXONOMY["topics"])
    m = scores.to_numpy()
    topic = np.where(m.max(1) > 0, m.argmax(1), len(TOPICS) - 1).astype(np.int8)
    del m, scores
    fm = text.select(pl.col("t").str.contains(pattern(f["words"])).alias(f["id"])
                     for f in TAXONOMY["formats"]).to_numpy()
    fmt = np.where(fm.any(1), fm.argmax(1), len(FORMATS) - 1).astype(np.int8)
    unsafe = [w for ws in TAXONOMY["safety"].values() for w in ws]
    extra = text.select(
        pl.col("t").str.contains(pattern(unsafe)).alias("unsafe"),
        (pl.col("t").str.contains(pattern(TAXONOMY["india"]))
         | pl.col("g").str.contains(pattern(TAXONOMY["india"]))).alias("india"),
        *[pl.col("t").str.contains(pattern(ws)).alias(f"flag_{i}")
          for i, ws in enumerate(TAXONOMY["safety"].values())])
    return df.with_columns(pl.Series("topic_code", topic), pl.Series("format_code", fmt), *extra.get_columns())


def base_table(posts: pl.DataFrame) -> pl.DataFrame:
    """Types, title facts and log views. One row per post, sorted by creator and day."""
    d = pl.col
    letters = d("title").str.count_matches(r"[A-Za-z]")
    found = d("title").fill_null("").str.to_lowercase().str.extract_all(WORD)
    return classify(posts).with_columns(
        d("upload_date").str.slice(0, 10).str.to_date().alias("day"),
        d("crawl_date").str.slice(0, 10).str.to_date(strict=False).alias("crawled"),
        (d("views") + 1).log10().alias("lv"),
        d("title").str.len_chars().alias("title_len"),
        (d("title").str.count_matches(r"[A-Z]") / (letters + 1)).alias("title_caps"),
        d("title").str.count_matches(r"[!?]").alias("title_marks"),
        (d("duration").clip(1) + 0.0).log10().alias("duration"),
        ((d("likes") + 1) / (d("views") + 100)).log10().alias("lr"),
        ((d("dislikes") + 1) / (d("likes") + d("dislikes") + 5)).alias("ds"),
        found.list.eval((pl.element().hash(SEED) % 4294967291).cast(pl.UInt32)).list.unique(maintain_order=True).list.head(12).alias("words"),
        found.list.head(2).list.join(" ").hash(SEED).alias("series"),
        (d("desc_len") + 1).log10().alias("desc"),
        d("category").replace_strict({c: i for i, c in enumerate(CATEGORIES)}, default=-1, return_dtype=pl.Int8).alias("cat_code"),
        pl.sum_horizontal((d("duration").clip(1) + 0.0).log10() >= e for e in DUR_EDGES).cast(pl.Int8).alias("dur_code"),
    ).drop("title", "tags", "upload_date", "crawl_date").sort("ch", "day")


def past(expr: pl.Expr) -> pl.Expr:
    return expr.shift(1).over("ch")


def topic_sums(t: pl.DataFrame) -> pl.DataFrame:
    return (t.filter(pl.col("y").is_not_null()).with_columns(pl.col("day").dt.truncate("1w").alias("week"))
            .group_by("week", "topic_code").agg(pl.len().alias("n"), pl.col("y").cast(pl.Float64).sum().alias("s")))


def topic_weeks(sums: pl.DataFrame) -> pl.DataFrame:
    """Weekly share of uploads and average lift for each topic, over the same set of creators."""
    w = sums.group_by("week", "topic_code").agg(pl.col("n").sum(), pl.col("s").sum()).with_columns(
        (pl.col("s") / pl.col("n")).alias("lift")).drop("s")
    grid = w.select("week").unique().join(
        pl.DataFrame({"topic_code": np.arange(len(TOPICS), dtype=np.int8)}), how="cross")
    w = grid.join(w, on=["week", "topic_code"], how="left").with_columns(
        pl.col("n").fill_null(0), pl.col("lift").fill_null(0.0))
    return w.with_columns((pl.col("n") / pl.col("n").sum().over("week")).alias("share")).sort("topic_code", "week")


def trend_inputs(weeks: pl.DataFrame) -> pl.DataFrame:
    """What was known about each topic at the start of a week (all values from earlier weeks)."""
    s = pl.col("share")
    return weeks.with_columns(
        (s.rolling_mean(4).shift(1).over("topic_code") + 1e-5).alias("a"),
        (s.rolling_mean(8).shift(5).over("topic_code") + 1e-5).alias("b"),
        pl.col("lift").rolling_mean(4).shift(1).over("topic_code").alias("trend_lift"),
    ).with_columns((pl.col("a") / pl.col("b")).log().alias("trend_growth")).select(
        "week", "topic_code", "trend_growth", "trend_lift")


def weekly_inputs(weekly: pl.DataFrame) -> pl.DataFrame:
    d = pl.col
    w = (weekly.with_columns(d("datetime").cast(pl.String).str.slice(0, 10).str.to_date().alias("wk"))
         .sort("ch", "wk").with_columns((d("subs").clip(1)).log10().alias("subs")))
    dv4 = d("delta_views").clip(0).rolling_mean(4, min_samples=2).over("ch")
    dv12 = d("delta_views").clip(0).rolling_mean(12, min_samples=4).over("ch")
    return w.with_columns(
        (d("subs") - d("subs").shift(4).over("ch")).alias("subs_g4"),
        (d("subs") - d("subs").shift(12).over("ch")).alias("subs_g12"),
        ((dv4 + 1).log10() - d("subs")).alias("views_per_sub_4w"),
        ((dv4 + 1).log10() - (dv12 + 1).log10()).alias("views_momentum"),
    ).with_columns((d("wk") + pl.duration(days=1)).alias("known"))  # usable from the following day


def at_day_start(t: pl.DataFrame, names: list[str], *key: str) -> pl.DataFrame:
    """Give every post of a day the value held by that day's first post."""
    first = t.select("ch", *key, "day").with_row_index("at").select(pl.col("at").first().over("ch", *key, "day"))[:, 0]
    return t.with_columns(t[n].gather(first).alias(n) for n in names)


def month_words(t: pl.DataFrame) -> pl.DataFrame:
    """Monthly count and summed lift of each title word, over every creator in this group."""
    return (t.filter(pl.col("y").is_not_null()).select("words", pl.col("day").dt.truncate("1mo").alias("month"), pl.col("y").clip(-1.5, 1.5).cast(pl.Float64))
            .explode("words").drop_nulls("words").group_by("words", "month").agg(pl.len().cast(pl.Int64).alias("n"), pl.col("y").sum().alias("s")))


def word_history(parts) -> pl.DataFrame:
    """What was known at the start of each month about how each common word does for everybody."""
    d = pl.col
    m = pl.concat(parts).group_by("words", "month").agg(d("n").sum(), d("s").sum())
    m = m.join(m.group_by("words").agg(d("n").sum().alias("total")).filter(d("total") >= COMMON).select("words"), on="words").sort("words", "month")
    # a value holds from the month after it was counted until the word's next reading
    return m.with_columns(d("n").cum_sum().over("words").alias("n"), d("s").cum_sum().over("words").alias("s")).filter(d("n") >= COMMON // 2).select(
        "words", d("month").dt.offset_by("1mo").alias("from"), (d("s") / (d("n") + 50)).cast(pl.Float32).alias("g")).sort("from")


def shared_inputs(t: pl.DataFrame, history: pl.DataFrame) -> pl.DataFrame:
    d = pl.col
    w = t.select("row", "day", "words").explode("words").drop_nulls("words").sort("day")
    w = w.join_asof(history, left_on="day", right_on="from", by="words", strategy="backward", check_sortedness=False)
    return w.group_by("row").agg(d("g").mean().alias("all_mean"), d("g").max().alias("all_max"), d("g").min().alias("all_min"))


def word_inputs(t: pl.DataFrame, y0: pl.Expr) -> pl.DataFrame:
    """How this creator's earlier posts did when their titles used the same words."""
    d = pl.col
    w = t.select("row", "ch", "day", "words", y0.alias("y0"), d("y").is_not_null().cast(pl.Int32).alias("ok")).explode("words").drop_nulls("words")
    w = w.with_columns(d("y0").cum_sum().shift(1, fill_value=0.0).over("ch", "words").alias("s"),
                       d("ok").cum_sum().shift(1, fill_value=0).over("ch", "words").alias("n"))
    w = at_day_start(w, ["s", "n"], "words").with_columns(
        pl.when(d("n") >= SEEN).then("s").otherwise(0.0).alias("s"), pl.when(d("n") >= SEEN).then("n").otherwise(0).alias("n"))
    lift, rare = d("s") / (d("n") + WORD_SHRINK), (d("n") > 0) / (d("n") + 2.0).log()
    return w.group_by("row").agg(
        lift.mean().alias("word_mean"), lift.max().alias("word_max"), lift.min().alias("word_min"),
        (d("s").sum() / (d("n").sum() + SHRINK)).alias("word_lift"), (d("n") == 0).mean().alias("word_new"),
        ((lift * rare).sum() / rare.sum()).fill_nan(0.0).alias("word_rare"))


def add_features(t: pl.DataFrame, weekly: pl.DataFrame, trends: pl.DataFrame, history: pl.DataFrame) -> pl.DataFrame:
    """t comes from base_table; a row whose lv is null is a post we want a prediction for."""
    d, lv = pl.col, pl.col("lv")
    ew = lambda h: past(lv.ewm_mean(half_life=h, ignore_nulls=True))
    mid = lambda c: past(d(c).cast(pl.Float32).rolling_median(10, min_samples=3))
    own = {
        "med10": past(lv.rolling_median(10, min_samples=3)), "geo10": past(lv.rolling_mean(10, min_samples=3)),
        "avg10": past((d("views") + 1.0).rolling_mean(10, min_samples=3)).log10(),
        "med5": past(lv.rolling_median(5, min_samples=3)), "med30": past(lv.rolling_median(30, min_samples=3)),
        "med100": past(lv.rolling_median(100, min_samples=10)),
        "last1": past(lv), "last2": lv.shift(2).over("ch"), "last3": past(lv.rolling_mean(3, min_samples=1)),
        "ew2": ew(2), "ew6": ew(6), "ew25": ew(25), "sd10": past(lv.rolling_std(10, min_samples=3)),
        "q25": past(lv.rolling_quantile(0.25, window_size=10, min_samples=4)), "q75": past(lv.rolling_quantile(0.75, window_size=10, min_samples=4)),
        "p10_30": past(lv.rolling_quantile(0.1, window_size=30, min_samples=3)), "p90_30": past(lv.rolling_quantile(0.9, window_size=30, min_samples=3)),
        "like_rate": past(d("lr").rolling_median(10, min_samples=3)), "dislike_share": past(d("ds").rolling_median(10, min_samples=3)),
        **{f"{c}_usual": mid(c) for c in ("duration", "title_len", "title_caps", "n_tags", "desc", "n_links")},
        "n_prior": d("day").cum_count().over("ch") - 1, "gap_days": (d("day") - d("day").shift(1).over("ch")).dt.total_days(),
    }
    t = at_day_start(t.with_columns(e.alias(k) for k, e in own.items()), list(own))
    t = t.with_row_index("row").with_columns(
        d("day").dt.weekday().alias("dow"), (d("crawled") - d("day")).dt.total_days().clip(1).log10().alias("age_days"), (lv - d("med10")).alias("y"))
    code = t["ch"].rank("dense").cast(pl.Int64).to_numpy() * 100_000 + t["day"].to_physical().to_numpy()
    t = t.with_columns(pl.Series(f"posts_{k}d", np.searchsorted(code, code) - np.searchsorted(code, code - k)) for k in (7, 30))
    y0 = d("y").fill_null(0.0).clip(-1.5, 1.5)
    for name, key, shrink in (("topic", "topic_code", SHRINK), ("format", "format_code", SHRINK), ("cat", "cat_code", SHRINK),
                              ("dur", "dur_code", SHRINK), ("dow", "dow", SHRINK), ("series", "series", SERIES_SHRINK)):
        t = t.with_columns(d("y").is_not_null().cast(pl.Int32).cum_sum().shift(1, fill_value=0).over("ch", key).alias("n"),
                           y0.cum_sum().shift(1, fill_value=0.0).over("ch", key).alias("s"),
                           d("y").clip(-1.5, 1.5).ewm_mean(half_life=3, ignore_nulls=True).shift(1).over("ch", key).alias("e"))
        t = at_day_start(t, ["n", "s", "e"], key)
        if name == "series":
            seen = d("n") >= SEEN
            t = t.with_columns(pl.when(seen).then("n").otherwise(0).alias("n"), pl.when(seen).then("s").otherwise(0.0).alias("s"), pl.when(seen).then("e").alias("e"))
        t = t.with_columns((d("s") / (d("n") + shrink)).alias(f"{name}_lift"), d("n").alias(f"{name}_n"), d("e").alias(f"{name}_ew"))
    t = t.join(word_inputs(t, y0), on="row", how="left").join(shared_inputs(t, history), on="row", how="left").drop("n", "s", "e")
    t = (t.with_columns(d("day").dt.truncate("1w").alias("week"))
         .join(trends, on=["week", "topic_code"], how="left"))
    w = weekly_inputs(weekly).select("ch", "known", "subs", "subs_g4", "subs_g12", "views_per_sub_4w", "views_momentum")
    t = t.sort("day").join_asof(w.sort("known"), left_on="day", right_on="known", by="ch",
                                strategy="backward", tolerance="45d", check_sortedness=False)
    return t.with_columns(
        *[(d(k) - d("med10")).alias(f"{k}_d") for k in ("geo10", "avg10", "med5", "med30", "med100", "last1", "last2", "last3", "ew2", "ew6", "ew25", "q25", "q75", "p10_30", "p90_30")],
        *[(d(c).cast(pl.Float32) - d(f"{c}_usual")).alias(f"{c}_d") for c in ("duration", "title_len", "title_caps", "n_tags", "desc", "n_links")],
        (d("med10") - d("subs")).alias("reach_ratio"),
    ).sort("row")


def build(g: str) -> tuple[pl.DataFrame, pl.DataFrame]:
    """Read one group of creators, keep its base table, and return its weekly topic sums and monthly word sums."""
    posts = pl.scan_parquet(INTERIM / "posts.parquet").filter(pl.col("ch").str.starts_with(g)).collect()
    base = base_table(posts).with_columns(pl.col(pl.Float64).cast(pl.Float32))
    base.write_parquet(WORK / "base" / f"{g}.parquet")
    t = at_day_start(base.with_columns(past(pl.col("lv").rolling_median(10, min_samples=3)).alias("m")), ["m"])
    print(f"group {g}: {len(base):,} posts", flush=True)
    t = t.with_columns((pl.col("lv") - pl.col("m")).alias("y"))
    return topic_sums(t), month_words(t)


def inputs(g: str) -> dict:
    d = pl.col
    weekly = pl.scan_parquet(INTERIM / "weekly.parquet").filter(d("ch").str.starts_with(g)).collect()
    t = add_features(pl.read_parquet(WORK / "base" / f"{g}.parquet"), weekly, trend_inputs(pl.read_parquet(WORK / "topic_weeks.parquet")),
                     pl.read_parquet(WORK / "word_history.parquet")).filter(
        (d("day") >= TRAIN_FROM) & d("y").is_not_null() & d("subs").is_not_null() & d("avg10").is_not_null() & (d("n_prior") >= 5))
    t.select(list(dict.fromkeys(["ch", "day", "views", "y", *FEATURES, "avg10", "geo10"]))).with_columns(
        pl.col(pl.Float64).cast(pl.Float32)).write_parquet(WORK / "features" / f"{g}.parquet")
    return {"train": t.filter(d("day") < CALIB_FROM).height, "calibration": t.filter(d("day").is_between(CALIB_FROM, TODAY, "left")).height,
            "later": t.filter(d("day") >= TODAY).height}


def main() -> None:
    """Works through creators in sixteen groups, two at a time, so 33 million posts fit in ordinary memory."""
    for name in ("base", "features"):
        shutil.rmtree(WORK / name, ignore_errors=True)
        (WORK / name).mkdir(parents=True)
    groups = "0123456789abcdef"
    with ProcessPoolExecutor(WORKERS, mp_context=get_context("spawn"), max_tasks_per_child=1) as run:
        topics, words = zip(*run.map(build, groups))
        topic_weeks(pl.concat(topics)).write_parquet(WORK / "topic_weeks.parquet")
        word_history(words).write_parquet(WORK / "word_history.parquet")
        counts = list(run.map(inputs, groups))
    print("usable rows", {k: f"{sum(c[k] for c in counts):,}" for k in counts[0]})


if __name__ == "__main__":
    main()
