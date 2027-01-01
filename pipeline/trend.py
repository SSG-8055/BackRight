"""Step 5 - Trend Scout: which topics will take a bigger share of uploads in the next six weeks.

A ridge model on each topic's recent momentum, its attention and what it did at the
same time last year. It is judged against "nothing changes" on weeks after TODAY.
"""
import json
from datetime import timedelta

import numpy as np
import polars as pl
from scipy.stats import spearmanr
from sklearn.linear_model import RidgeCV

from common import REPORTS, SNAP, TODAY, TOPICS, WORK

AHEAD = 6


def table(weeks: pl.DataFrame):
    p = weeks.pivot(on="topic_code", index="week", values="share", aggregate_function="first").sort("week")
    l = weeks.pivot(on="topic_code", index="week", values="lift", aggregate_function="first").sort("week")
    cols = [str(i) for i in range(len(TOPICS))]
    return p["week"].to_list(), p.select(cols).fill_null(0).to_numpy(), l.select(cols).fill_null(0).to_numpy()


def inputs(share, lift, i):
    """Known at the start of week i: only rows before i."""
    log = np.log(share + 1e-4)
    m = lambda a, b: log[max(a, 0):b].mean(0)
    now = m(i - 4, i)
    last_year = m(i - 52, i - 52 + AHEAD) - m(i - 56, i - 52) if i >= 57 else np.zeros(share.shape[1])
    return np.column_stack([now - m(i - 8, i - 4), now - m(i - 13, i - 4), m(i - 2, i) - now,
                            lift[i - 4:i].mean(0), last_year, np.full(share.shape[1], float(i >= 57))])


def target(share, i):
    log = np.log(share + 1e-4)
    return log[i:i + AHEAD].mean(0) - log[i - 4:i].mean(0)


def main() -> None:
    w = pl.read_parquet(WORK / "topic_weeks.parquet")
    # uploads fade out where the crawl ended; keep weeks at least 80% as busy as a normal one
    busy = w.group_by("week").agg(pl.col("n").sum())
    w = w.join(busy.filter(pl.col("n") >= 0.8 * pl.col("n").quantile(0.75)).select("week"), on="week")
    weeks, share, lift = table(w)
    now = next(i for i, w in enumerate(weeks) if w >= TODAY)
    last = len(weeks)

    idx = range(14, now - AHEAD + 1)  # every target ends before TODAY
    x, y = np.vstack([inputs(share, lift, i) for i in idx]), np.concatenate([target(share, i) for i in idx])
    model = RidgeCV(np.logspace(-2, 3, 12)).fit(x, y)
    miss = np.abs(y - model.predict(x)).reshape(len(idx), -1)
    # small topics jump around more, so each gets its own range, steadied by the average topic
    reach = 0.7 * np.quantile(miss, 0.8, axis=0) + 0.3 * np.quantile(miss, 0.8)
    rows = []
    for i in range(now, last - AHEAD + 1):  # later weeks, model frozen at TODAY
        rows.append((target(share, i), model.predict(inputs(share, lift, i))))
    rep = {"weeks_ahead": AHEAD, "origins_tested": len(rows)}
    if rows:
        y, p = (np.concatenate(v) for v in zip(*rows))
        rep |= {"mae_model": float(np.abs(y - p).mean()), "mae_no_change": float(np.abs(y).mean()),
                "rank_corr": float(spearmanr(y, p).statistic), "direction_right": float((np.sign(y) == np.sign(p)).mean())}
    pred = model.predict(inputs(share, lift, now))
    if rows:
        rep["range_coverage"] = float((np.abs(y - p) <= np.tile(reach, len(rows))).mean())
    out = [{"id": t, "growth": round(float(np.expm1(pred[k])), 4), "low": round(float(np.expm1(pred[k] - reach[k])), 4),
            "high": round(float(np.expm1(pred[k] + reach[k])), 4), "lift": round(float(lift[now - 4:now, k].mean()), 4),
            "log_growth": round(float(pred[k]), 5), "share": [round(float(s), 6) for s in share[now - 40:now, k]]}
           for k, t in enumerate(TOPICS)]
    (SNAP / "trends.json").write_text(json.dumps({"weeks": [str(w) for w in weeks[now - 40:now]], "topics": out}))
    ((REPORTS if SNAP == WORK else SNAP) / "trend.json").write_text(json.dumps(rep, indent=1))
    print(rep)


if __name__ == "__main__":
    main()
