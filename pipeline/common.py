"""Shared dates, paths and names. Every script reads its settings from here."""
import json
import os
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INTERIM = ROOT / "data/interim"
WORK = ROOT / "data/work"
MODEL = ROOT / "model"
REPORTS = ROOT / "reports"
APP_DATA = ROOT / "web/public/data"
SNAP = WORK  # where one day's trend forecast and audit are kept

# The prototype treats TODAY as the present. Nothing after it may influence a plan.
TODAY = date(2019, 7, 1)
if os.environ.get("BACKRIGHT_TODAY"):  # the plan test replays other start dates; the model is not retrained
    TODAY = date.fromisoformat(os.environ["BACKRIGHT_TODAY"])
    SNAP = WORK / str(TODAY)
    APP_DATA = SNAP / ("app" + os.environ.get("BACKRIGHT_DRAW", ""))
    SNAP.mkdir(parents=True, exist_ok=True)
TRAIN_FROM = date(2018, 1, 1)
CALIB_FROM = date(2019, 5, 1)     # last two months before TODAY set the ranges
TEST_TO = date(2019, 9, 15)       # later posts had too little time to gather views before the crawl
SEED = 7

TAXONOMY = json.loads((ROOT / "pipeline/taxonomy.json").read_text())
TOPICS = [t["id"] for t in TAXONOMY["topics"]] + ["other"]
FORMATS = [f["id"] for f in TAXONOMY["formats"]] + ["plain"]

# Inputs of the Influencer Intel model, in the order the exported trees expect.
# "_d" means "compared with this creator's own median", "_lift" how far earlier posts of that kind beat it.
HISTORY = [
    # the creator's own recent posts
    "med10", "geo10_d", "avg10_d", "med5_d", "med30_d", "med100_d", "last1_d", "last2_d", "last3_d",
    "ew2_d", "ew6_d", "ew25_d", "sd10", "q25_d", "q75_d", "p10_30_d", "p90_30_d", "n_prior",
    # rhythm
    "gap_days", "posts_7d", "posts_30d",
]
WEEKLY = ["subs", "subs_g4", "subs_g12", "views_per_sub_4w", "views_momentum", "reach_ratio"]  # recorded at the time
KIND = [
    # what the post is, and how this creator does with that kind of post
    "topic_code", "topic_lift", "topic_n", "topic_ew", "format_code", "format_lift", "format_n", "format_ew",
    "cat_code", "cat_lift", "cat_n", "duration", "duration_d", "dur_lift", "dur_n", "dow", "dow_lift", "sponsor", "promo_code",
]
TREND = ["trend_growth", "trend_lift"]
# known once there is a title: its shape, and how earlier posts sharing its words or its opening did
# ("word_" for this creator, "all_" for every creator in earlier months)
TITLE = ["title_len", "title_len_d", "title_caps", "title_caps_d", "title_marks", "word_mean", "word_max", "word_min", "word_lift",
         "word_rare", "word_new", "all_mean", "all_max", "all_min", "series_lift", "series_n", "series_ew"]
# known once the post is written up
DETAILS = ["n_tags", "n_tags_d", "desc", "desc_d", "n_links", "n_links_d"]
FEATURES = [*HISTORY, *WEEKLY, *KIND, *TREND, "like_rate", "dislike_share", "age_days", *TITLE, *DETAILS]
CATEGORIES = ["Autos & Vehicles", "Comedy", "Education", "Entertainment", "Film and Animation", "Gaming", "Howto & Style", "Music",
              "News & Politics", "Nonprofits & Activism", "People & Blogs", "Pets & Animals", "Science & Technology", "Sports", "Travel & Events"]


def by_group(f):
    """Apply f to each group of whole creators and stack the results."""
    import polars as pl
    return pl.concat(f(pl.read_parquet(p)) for p in sorted((WORK / "base").glob("*.parquet")))
