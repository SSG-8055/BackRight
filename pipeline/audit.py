"""Step 6 - Campaign Auditor: does a creator's record look like that of similar-sized creators?

An isolation forest scores how unusual the record is as a whole. Five plain checks say
why, each as a distance from creators of a similar size. A flag is a reason to look,
never a verdict on the person.
"""
import json

import numpy as np
import polars as pl
from sklearn.ensemble import IsolationForest
from sklearn.metrics import roc_auc_score

from common import REPORTS, SEED, SNAP, TODAY, INTERIM, by_group
from train import band

CHECKS = {
    "quiet_audience": "Few followers are watching",
    "like_rate_odd": "Likes don't match views",
    "follower_jump": "Followers jumped without extra views",
    "one_hit": "One video carries the average",
    "dislikes": "Unusually disliked",
}


def record(weekly: pl.DataFrame) -> pl.DataFrame:
    d = pl.col
    p = by_group(lambda base: base.filter(d("day") < TODAY).sort("ch", "day").group_by("ch", maintain_order=True).tail(30)
         .group_by("ch").agg(d("lv").median().alias("lv"), d("lr").median().alias("lr"), d("ds").median().alias("ds"),
                             (d("views").max() / (d("views").sum() + 1)).alias("top_share"), pl.len().alias("n")))
    w = (weekly.with_columns(d("datetime").cast(pl.String).str.slice(0, 10).str.to_date().alias("wk"))
         .filter((d("wk") < TODAY) & (d("wk") >= pl.lit(TODAY).dt.offset_by("-26w"))).sort("ch", "wk")
         .with_columns(d("subs").clip(1).log10().alias("ls"))
         .with_columns((d("ls") - d("ls").shift(1).over("ch")).alias("gs"),
                       ((d("delta_views").clip(0) + 1).log10()).alias("dv"))
         .with_columns((d("dv") - d("dv").shift(1).over("ch")).alias("gv"))
         .group_by("ch").agg(d("ls").last().alias("subs"),
                             (d("gs") - 0.25 * d("gv").clip(0)).max().alias("jump"),
                             pl.len().alias("weeks")))
    return p.join(w, on="ch").filter((d("n") >= 10) & (d("weeks") >= 8)).drop_nulls().sort("ch")


def signals(r: pl.DataFrame) -> np.ndarray:
    """Five columns, each 'how far above similar creators', in robust standard units."""
    b = band(r["subs"].to_numpy())
    raw = np.column_stack([-(r["lv"] - r["subs"]).to_numpy(), r["lr"].to_numpy(), r["jump"].to_numpy(),
                           r["top_share"].to_numpy(), r["ds"].to_numpy()]).astype(float)
    z = np.zeros_like(raw)
    for g in np.unique(b):
        m = b == g
        mid = np.median(raw[m], 0)
        spread = 1.4826 * np.median(np.abs(raw[m] - mid), 0)
        z[m] = (raw[m] - mid) / np.maximum(spread, 0.25 * raw[m].std(0) + 1e-6)
    z[:, 1] = np.abs(z[:, 1])
    return np.clip(z, -8, 8)


def main() -> None:
    weekly = pl.read_parquet(INTERIM / "weekly.parquet")
    r = record(weekly)
    z = signals(r)
    forest = IsolationForest(n_estimators=300, max_samples=min(4096, len(r)), random_state=SEED, n_jobs=4).fit(z)
    odd = -forest.score_samples(z)
    pct = odd.argsort().argsort() / len(odd)
    reasons = [[(k, round(float(v), 1)) for k, v in sorted(zip(CHECKS, row), key=lambda c: -c[1]) if v >= 3] for row in z]
    status = ["hold" if p >= .97 and len(w) >= 2 else "check" if (p >= .88 and w) else "clear" for p, w in zip(pct, reasons)]
    r.with_columns(pl.Series("unusual", pct), pl.Series("status", status),
                   pl.Series("reasons", [json.dumps(x) for x in reasons])).write_parquet(SNAP / "audit.parquet")

    # invented tampering, to see whether the auditor would notice it
    rng = np.random.default_rng(SEED)
    pick = rng.choice(len(r), min(2000, len(r) // 4), replace=False)
    rep = {"creators": len(r), "status": {s: status.count(s) for s in ("clear", "check", "hold")},
           "flag_counts": {k: int((z[:, i] >= 3).sum()) for i, k in enumerate(CHECKS)}, "simulated_tampering_auc": {}}
    honest = np.delete(odd, pick)
    fakes = {"bought followers (+60% in a week)": dict(subs=np.log10(1.6), jump=np.log10(1.6)),
             "bought views (3x, same likes)": dict(lv=np.log10(3), lr=-np.log10(3))}
    for name, change in fakes.items():
        f = r.with_row_index("i").with_columns(
            (pl.when(pl.col("i").is_in(pick.tolist())).then(pl.col(c) + v if c != "jump" else pl.max_horizontal(c, pl.lit(v)))
             .otherwise(pl.col(c))).alias(c) for c, v in change.items())
        s = -forest.score_samples(signals(f)[pick])
        rep["simulated_tampering_auc"][name] = float(roc_auc_score(np.r_[np.zeros(len(honest)), np.ones(len(s))], np.r_[honest, s]))
    ((REPORTS if SNAP.name == "work" else SNAP) / "audit.json").write_text(json.dumps(rep, indent=1))
    print(rep)


if __name__ == "__main__":
    main()
