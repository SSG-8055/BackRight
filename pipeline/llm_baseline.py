"""Check 2b - ask a language model to guess the same later posts from the same information.

    python pipeline/llm_baseline.py ask      writes prompts to reports/llm/prompt_*.txt
    python pipeline/llm_baseline.py score    reads replies from reports/llm/reply_*.txt

Prompts carry no title, so the fair rival is our forecast made before a title is known. They hold the
main facts that forecast uses, in words, and no names. Replies are kept in the repository so the
comparison can be checked without paying for it again.
"""
import json
import re
import sys

import numpy as np
import polars as pl

from common import FORMATS, REPORTS, SEED, TAXONOMY, WORK

OUT, N, PER = REPORTS / "llm", 200, 50
LABEL = [t["label"] for t in TAXONOMY["topics"]] + ["Everything else"]
ASK = """Each line describes a YouTube video about to be published in July to September 2019, using only what was known beforehand. Guess how many views it will have by early November 2019.
Columns: number | topic | format | minutes long | followers | follower growth in 12 weeks | views of the creator's last 10 posts: median | average | latest post | average of last 3 | low and high end of the last 30 | how past posts on this topic did against the creator's usual (number of posts) | the same for this format | trend in topic uploads | posts in last 30 days
Reply with exactly one line per video: number, tab, your best guess as a plain integer. No other text.
"""


KEYS = ["ch", "day", "views", "duration"]


def sample(new: bool) -> pl.DataFrame:
    """One later post from each of N creators. Kept on disk, so replies always match the posts they were about."""
    t, kept = pl.read_parquet(WORK / "test_predictions.parquet").sort("ch", "day"), WORK / "llm_sample.parquet"
    if new:
        t.sample(fraction=1, shuffle=True, seed=SEED).unique("ch", keep="first", maintain_order=True).head(N).select(KEYS).write_parquet(kept)
    return pl.read_parquet(kept).select(KEYS).with_row_index("i").join(t, on=KEYS, how="left").unique("i", keep="first").sort("i")


def line(i: int, r: dict) -> str:
    def v(x):  # three figures are plenty for a guess
        n = 10 ** x
        return f"{n / 1e6:.3g}M" if n >= 999_500 else f"{n / 1e3:.3g}k" if n >= 1000 else f"{n:.0f}"
    pc = lambda x: f"{100 * (10 ** x - 1):+.0f}%"
    m = r["med10"]
    return "|".join(str(c) for c in (
        i, LABEL[r["topic_code"]], FORMATS[r["format_code"]], f"{10 ** r['duration'] / 60:.1f}", v(r["subs"]), pc(r["subs_g12"] or 0),
        v(m), v(r["avg10"]), v(m + r["last1_d"]), v(m + r["last3_d"]), f"{v(m + r['p10_30_d'])}-{v(m + r['p90_30_d'])}",
        f"{pc(r['topic_lift'])} ({r['topic_n']})", f"{pc(r['format_lift'])} ({r['format_n']})",
        f"{100 * (np.exp(r['trend_growth'] or 0) - 1):+.0f}%", r["posts_30d"]))


def main() -> None:
    s = sample(new=sys.argv[1:] == ["ask"])
    if sys.argv[1:] == ["ask"]:
        OUT.mkdir(parents=True, exist_ok=True)
        rows = [line(i + 1, r) for i, r in enumerate(s.to_dicts())]
        for k in range(0, len(rows), PER):
            (OUT / f"prompt_{k // PER + 1}.txt").write_text(ASK + "\n" + "\n".join(rows[k:k + PER]) + "\n")
        print(f"{len(rows)} posts in {len(range(0, len(rows), PER))} prompts")
        return
    guess, shown = {}, {}
    for f in sorted(OUT.glob("prompt_*.txt")):
        for row in f.read_text().splitlines():
            if re.match(r"\d+\|", row):
                shown[int(row.split("|")[0])] = row.split("|")[6:10]  # the recent views the prompt gave
    for f in sorted(OUT.glob("reply_*.txt")):
        for i, g in re.findall(r"^\s*(\d+)\s*[\t.,: ]+\s*([\d,]+)\s*$", f.read_text(), re.M):
            guess[int(i)] = int(g.replace(",", ""))
    idx = np.array(sorted(i for i in guess if 1 <= i <= len(s)))
    if not len(idx):
        sys.exit("no replies to score")
    s = s[(idx - 1).tolist()].with_columns(pl.Series("guess", [guess[i] for i in idx])).drop_nulls("plan_mid")
    # the prompts were written before posts of the same day were ruled out, so some show views our model may not use
    even = np.array([line(r["i"] + 1, r).split("|")[6:10] == shown[r["i"] + 1] for r in s.to_dicts()])
    real, med = np.log10(s["views"].to_numpy() + 1), s["med10"].to_numpy()
    err = {"mae_llm": real - np.log10(s["guess"].to_numpy() + 1), "mae_model": real - (med + s["plan_mid"].to_numpy()), "mae_model_titled": real - (med + s["mid"].to_numpy()),
           "mae_recent": real - s["avg10"].to_numpy()}
    d = np.abs(err["mae_llm"]) - np.abs(err["mae_model"])
    titled = np.abs(err["mae_llm"]) - np.abs(err["mae_model_titled"])
    span = lambda v: [float(x) for x in np.quantile(np.random.default_rng(SEED).choice(v, (4000, len(v))).mean(1), [.025, .975])]
    rep = {"n": len(s), "model": (OUT / "model.txt").read_text().strip(), **{k: float(np.abs(e).mean()) for k, e in err.items()},
           "gap_95": span(d), "gap_95_titled": span(titled), "model_closer": float((d > 0).mean()),
           "same_facts": {"n": int(even.sum()), "mae_llm": float(np.abs(err["mae_llm"][even]).mean()),
                          "mae_model": float(np.abs(err["mae_model"][even]).mean()), "gap_95": span(d[even])}}
    (REPORTS / "llm.json").write_text(json.dumps(rep, indent=1))
    print(rep)


if __name__ == "__main__":
    main()
