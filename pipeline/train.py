"""Step 4 - train and test Influencer Intel.

Three LightGBM models learn the low, middle and high of a post's log views relative
to that creator's recent median. A plan is made before
any title exists, so in part of the training rows the title, or everything about the
write-up, is blanked. One set of models then serves both moments:

    plan    nothing is known but the creator, the kind of post and its usual length
    title   the title is known too (the app's title tester)
    full    the post is written up and ready to go live

Ranges are then corrected on the two months before
TODAY (split conformal, per moment and audience size) so that "80%" should mean 80%.

Train: 2018-01 to 2019-04. Range correction: 2019-05 and 2019-06. Test: 2019-07 on.
"""
import argparse
import json
from datetime import timedelta

import lightgbm as lgb
import numpy as np
import polars as pl
from scipy.stats import spearmanr
from sklearn.metrics import roc_auc_score

from common import CALIB_FROM, DETAILS, FEATURES, FORMATS, HISTORY, MODEL, REPORTS, SEED, TEST_TO, TITLE, TODAY, TOPICS, TRAIN_FROM, TREND, WEEKLY, WORK

MAX_TRAIN, MAX_CALIB = 6_000_000, 800_000
# More trees kept helping on May and June, but less and less: 800 middle trees beat 600 by 0.2%. The app has to download these.
ROUNDS = {"low": 300, "mid": 600, "high": 300}
ALPHAS = {"low": 0.1, "mid": 0.5, "high": 0.9}
PARAMS = dict(learning_rate=0.08, num_leaves=127, min_data_in_leaf=400, feature_fraction=0.5,
              bagging_fraction=0.7, bagging_freq=1, lambda_l2=10.0, max_bin=255, verbosity=-1,
              seed=SEED, deterministic=True, force_row_wise=True, num_threads=4)
MISSING = -999.0  # outside every input's real range; the web app uses the same value
MOMENTS = {"plan": TITLE + DETAILS, "title": DETAILS, "full": []}  # what is still unknown at each
BANDS = [4.7, 5.4, 6.0]  # log10 subscribers: under 50k, 50k-250k, 250k-1M, over 1M
BAND_NAMES = ["Under 50k", "50k to 250k", "250k to 1M", "Over 1M"]


def matrix(t: pl.DataFrame, cols=FEATURES) -> np.ndarray:
    return t.select(pl.col(c).cast(pl.Float32).fill_nan(None).fill_null(MISSING) for c in cols).to_numpy()


def blank(x: np.ndarray, moment: str, cols=FEATURES) -> np.ndarray:
    x = x.copy()
    x[:, [i for i, c in enumerate(cols) if c in MOMENTS[moment]]] = MISSING
    return x


def dataset(t: pl.DataFrame, cols=FEATURES) -> lgb.Dataset:
    """Training rows, 35% of them seen as at planning time and 20% as when only the title is known."""
    x, u = matrix(t, cols), np.random.default_rng(SEED).random(len(t))
    for i, c in enumerate(cols):
        if c in DETAILS:
            x[u < 0.55, i] = MISSING
        elif c in TITLE:
            x[u < 0.35, i] = MISSING
    return lgb.Dataset(x, t["y"].to_numpy(), feature_name=list(cols), params=PARAMS).construct()


def fit(d: lgb.Dataset, scale: float) -> dict[str, lgb.Booster]:
    out = {}
    for name, alpha in ALPHAS.items():
        rounds = max(1, int(ROUNDS[name] * scale))
        out[name] = lgb.train(PARAMS | dict(objective="quantile", alpha=alpha), d, rounds)
        print(f"  {name}: {rounds} trees", flush=True)
    return out


def predict(models, x) -> np.ndarray:
    return np.sort(np.column_stack([models[k].predict(x) for k in ALPHAS]), axis=1)


def band(subs) -> np.ndarray:
    return np.digitize(subs, BANDS)


def conformal(q, y, subs, level=0.8) -> list[float]:
    """How far to widen (or tighten) both ends so 80% of the calibration posts fall inside."""
    miss = np.maximum(q[:, 0] - y, y - q[:, 2])
    b, out = band(subs), []
    for i in range(len(BANDS) + 1):
        m = miss[b == i] if (b == i).sum() >= 100 else miss
        out.append(float(np.quantile(m, min(1, level * (1 + 1 / len(m))), method="higher")))
    return out


def widen(q, subs, adj):
    w = np.asarray(adj)[band(subs)]
    return np.column_stack([np.minimum(q[:, 0] - w, q[:, 1]), q[:, 1], np.maximum(q[:, 2] + w, q[:, 1])])


def point_scores(err, y=None, pred_y=None) -> dict:
    a = np.abs(err)
    s = {"mae_log10": a.mean(), "typical_factor": 10 ** np.median(a), "within_2x": (a <= np.log10(2)).mean()}
    if pred_y is not None and np.ptp(pred_y) > 0:
        s["rank_corr_vs_usual"] = spearmanr(pred_y, y).statistic
        s["auc_beats_usual"] = roc_auc_score(y > 0, pred_y)
    return {k: round(float(v), 4) for k, v in s.items()}


def gain_ci(base_err, model_err, who, n=400) -> list[float]:
    """Error cut versus a baseline, in percent, resampling whole creators."""
    _, idx = np.unique(who, return_inverse=True)
    b, m = np.bincount(idx, np.abs(base_err)), np.bincount(idx, np.abs(model_err))
    rng = np.random.default_rng(SEED)
    r = [100 * (1 - m[s].sum() / b[s].sum()) for s in (rng.integers(0, len(b), len(b)) for _ in range(n))]
    return [round(float(v), 2) for v in (100 * (1 - m.sum() / b.sum()), *np.quantile(r, [0.025, 0.975]))]


def shared_luck(q, y, who) -> float:
    """How much two posts by one creator miss in the same direction (0 to 1). Used to add up a plan's range."""
    up = np.maximum(q[:, 2] - q[:, 1], 1e-3) / 1.2816
    dn = np.maximum(q[:, 1] - q[:, 0], 1e-3) / 1.2816
    z = np.clip(np.where(y > q[:, 1], (y - q[:, 1]) / up, (y - q[:, 1]) / dn), -4, 4)
    _, i = np.unique(who, return_inverse=True)
    n, s, ss = np.bincount(i), np.bincount(i, z), np.bincount(i, z * z)
    pairs = n * (n - 1)
    m = pairs > 0
    return float(np.clip(((s[m] ** 2 - ss[m]) / pairs[m]).mean() / (z * z).mean(), 0, 0.95))


def export(models, adj: dict, luck) -> None:
    """Write the trees as flat arrays that the web app can evaluate itself."""
    out = {"features": FEATURES, "bands": BANDS, "widen": adj, "sharedLuck": round(luck, 3), "models": {}}
    for name, m in models.items():
        f, t, l, r, v, roots = [], [], [], [], [], []

        def walk(node) -> int:
            if "leaf_value" in node and "split_feature" not in node:
                v.append(round(node["leaf_value"], 6))
                return -len(v)
            assert node["decision_type"] == "<="
            i = len(f)
            f.append(node["split_feature"]); t.append(node["threshold"]); l.append(0); r.append(0)
            l[i], r[i] = walk(node["left_child"]), walk(node["right_child"])
            return i

        for tree in m.dump_model()["tree_info"]:
            roots.append(walk(tree["tree_structure"]))
        out["models"][name] = {"f": f, "t": [float(f"{x:.9g}") for x in t], "l": l, "r": r, "v": v, "roots": roots}
    (MODEL / "influencer_intel.json").write_text(json.dumps(out, separators=(",", ":")))


def rows(lo, hi, most=None) -> tuple[pl.DataFrame, int]:
    """Posts from lo up to hi, the same share of each group of creators when there are more than we need."""
    files = sorted((WORK / "features").glob("*.parquet"))
    day = pl.col("day")
    n = pl.scan_parquet(files).filter((day >= lo) & (day < hi)).select(pl.len()).collect().item()
    share = min(1.0, most / n) if most else 1.0
    parts = (pl.read_parquet(f).filter((day >= lo) & (day < hi)) for f in files)
    return pl.concat(p if share == 1 else p.sample(fraction=share, seed=SEED) for p in parts), n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-train", type=int, default=MAX_TRAIN)
    ap.add_argument("--scale", type=float, default=1.0, help="fewer trees, for a quick test of the code")
    ap.add_argument("--report-only", action="store_true", help="test the saved models again")
    a = ap.parse_args()
    MODEL.mkdir(exist_ok=True); REPORTS.mkdir(exist_ok=True)

    tr, available = rows(TRAIN_FROM, CALIB_FROM, a.max_train)
    n_train, creators = len(tr), tr["ch"].n_unique()
    small = tr.sample(min(len(tr), 800_000), seed=SEED)
    print(f"train {n_train:,} of {available:,}", flush=True)
    if a.report_only:
        models = {k: lgb.Booster(model_file=str(MODEL / f"influencer_intel_{k}.txt")) for k in ALPHAS}
        del tr
    else:
        d = dataset(tr)
        del tr
        models = fit(d, a.scale)
        del d
        for k, m in models.items():
            m.save_model(MODEL / f"influencer_intel_{k}.txt")

    ca, _ = rows(CALIB_FROM, TODAY, MAX_CALIB)
    x, y, subs = matrix(ca), ca["y"].to_numpy(), ca["subs"].to_numpy()
    adj = {}
    for k in MOMENTS:
        q = predict(models, blank(x, k))
        adj[k] = conformal(q, y, subs)
        if k == "plan":
            luck = shared_luck(widen(q, subs, adj[k]), y, ca["ch"].to_numpy())
    n_calib = len(ca)
    export(models, adj, luck)
    del ca, x, q

    te, _ = rows(TODAY, TEST_TO + timedelta(days=1))
    x, y, subs, who = matrix(te), te["y"].to_numpy(), te["subs"].to_numpy(), te["ch"].to_numpy()
    raw = {k: predict(models, blank(x, k)) for k in ("plan", "full")}
    ranges = {k: widen(raw[k], subs, adj[k]) for k in raw}
    part = np.sort(np.random.default_rng(SEED).choice(len(y), min(len(y), 600_000), replace=False))  # a sample is enough for this one
    titled = widen(predict(models, blank(x[part], "title")), subs[part], adj["title"])
    q = ranges["full"]
    med = te["med10"].to_numpy()
    errs = {"BackRight": y - q[:, 1], "BackRight, before a title": y - ranges["plan"][:, 1]}
    for label, col in {"Recent average": "avg10", "Recent average (log scale)": "geo10", "Recent median": "med10"}.items():
        errs[label] = y - (te[col].to_numpy() - med)
    pred_y = {k: y - e for k, e in errs.items()}
    bases = [k for k in errs if not k.startswith("BackRight")]
    covered = lambda q: (y >= q[:, 0]) & (y <= q[:, 2])
    inside = covered(q)
    rep = {
        "rows": {"train": n_train, "train_available": available, "calibration": n_calib, "test": len(te),
                 "creators_train": creators, "creators_test": te["ch"].n_unique()},
        "dates": {"train_to": str(CALIB_FROM), "today": str(TODAY), "test_to": str(TEST_TO)},
        "scores": {k: point_scores(e, y, pred_y[k]) for k, e in errs.items()},
        "error_cut_percent": {k: gain_ci(errs[k], errs["BackRight"], who) for k in bases},
        "error_cut_percent_plan": {k: gain_ci(errs[k], errs["BackRight, before a title"], who) for k in bases},
        "coverage": {"all": float(inside.mean()), "before_correction": float(covered(raw["full"]).mean()),
                     "below": float((y < q[:, 0]).mean()), "above": float((y > q[:, 2]).mean()),
                     "plan": float(covered(ranges["plan"]).mean()), "title": float(((y[part] >= titled[:, 0]) & (y[part] <= titled[:, 2])).mean()),
                     "by_size": {n: [float(inside[band(subs) == i].mean()), int((band(subs) == i).sum())]
                                 for i, n in enumerate(BAND_NAMES) if (band(subs) == i).any()},
                     "by_month": {str(k[0]): float(inside[g["i"].to_numpy()].mean()) for k, g in
                                  te.select(pl.col("day").dt.strftime("%Y-%m")).with_row_index("i").group_by("day")}},
        "mae_title_only": float(np.abs(y[part] - titled[:, 1]).mean()),
        "shared_luck": luck,
        "range_width_factor": float(np.median(10 ** (q[:, 2] - q[:, 0]))),
        "range_width_factor_plan": float(np.median(10 ** (ranges["plan"][:, 2] - ranges["plan"][:, 0]))),
    }

    # where it fails
    def slices(col, names):
        c = te[col].to_numpy()
        return {n: {"n": int((c == i).sum()), "mae_model": float(np.abs(errs["BackRight"][c == i]).mean()),
                    "mae_recent": float(np.abs(errs["Recent average (log scale)"][c == i]).mean()),
                    "coverage": float(inside[c == i].mean())}
                for i, n in enumerate(names) if (c == i).sum() >= 100}
    hit = y > 1  # ten times the creator's usual
    rep["slices"] = {"topic": slices("topic_code", TOPICS), "format": slices("format_code", FORMATS)}
    rep["breakouts"] = {"n": int(hit.sum()), "share": float(hit.mean()),
                        "inside_range": float(inside[hit].mean()) if hit.any() else None}

    # does each group of inputs earn its place? smaller fits, middle model only
    drop = lambda out: [f for f in FEATURES if f not in out]
    groups = {"everything": FEATURES, "post history alone": HISTORY, "without weekly channel history": drop(WEEKLY),
              "without topic and format": drop([f for f in FEATURES if f.startswith(("topic", "format", "cat", "trend"))]),
              "without title and write-up": drop(TITLE + DETAILS), "without trend": drop(TREND)}
    some = te.sample(min(len(te), 600_000), seed=SEED)
    rep["ablation"] = {}
    for name, cols in groups.items():
        m = lgb.train(PARAMS | dict(objective="quantile", alpha=0.5), lgb.Dataset(matrix(small, cols), small["y"].to_numpy()), 150)
        rep["ablation"][name] = round(float(np.abs(some["y"].to_numpy() - m.predict(matrix(some, cols))).mean()), 5)

    imp = models["mid"].feature_importance("gain")
    rep["importance"] = {f: round(float(v), 4) for f, v in
                         sorted(zip(FEATURES, imp / imp.sum()), key=lambda p: -p[1])}
    (REPORTS / "model.json").write_text(json.dumps(rep, indent=1))
    te.select("ch", "day", "views", "y", *FEATURES, "avg10", "geo10").with_columns(
        *[pl.Series(n, q[:, i]) for i, n in enumerate(("low", "mid", "high"))],
        *[pl.Series(f"plan_{n}", ranges["plan"][:, i]) for i, n in enumerate(("low", "mid", "high"))],
    ).write_parquet(WORK / "test_predictions.parquet")
    print(json.dumps({k: rep[k] for k in ("scores", "error_cut_percent", "ablation")}, indent=1))
    print("coverage", rep["coverage"])


if __name__ == "__main__":
    main()
