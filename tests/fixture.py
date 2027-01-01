"""A small invented dataset, used only to test the code. No result in the report comes from it."""
from pathlib import Path

import numpy as np
import pandas as pd


def make(out: Path, creators=400, seed=1):
    rng = np.random.default_rng(seed)
    out.mkdir(parents=True, exist_ok=True)
    words = ["sunscreen routine", "makeup tutorial", "iphone review", "chicken recipe", "study vlog", "fortnite live",
             "gym workout tips", "travel vlog", "funny prank", "random"]
    posts, weekly = [], []
    weeks = pd.date_range("2017-04-03", "2019-09-23", freq="7D")
    for c in range(creators):
        ch, size = f"c{c:05d}", rng.uniform(4, 6.3)
        growth = rng.normal(0.004, 0.004)
        subs = 10 ** (size + growth * (np.arange(len(weeks)) - len(weeks)))
        weekly.append(pd.DataFrame(dict(ch=ch, category="Howto & Style", datetime=weeks.astype(str), views=0.0,
                      delta_views=subs * rng.uniform(.1, .4, len(weeks)), subs=subs, delta_subs=0.0,
                      videos=0, delta_videos=1, activity=1)))
        days = np.sort(rng.integers(0, 800, rng.integers(40, 160)))
        home, form = int(rng.integers(0, 10)), 0.0
        for k in days:
            form = .8 * form + rng.normal(0, .15)
            w = home if rng.random() < .6 else rng.integers(0, 10)
            lv = size - .8 + form + (.2 if w == home else -.1) + rng.standard_t(4) * .2
            v = int(10 ** max(lv, 0))
            up = pd.Timestamp("2017-07-01") + pd.Timedelta(days=int(k))
            posts.append((ch, str(up), "2019-11-05 00:00:00", v, int(v * .03), int(v * .001), int(rng.integers(30, 1500)),
                          "Howto & Style", words[w], words[w].replace(" ", ","), 2, 100, 1, False, False))
    cols = "ch upload_date crawl_date views likes dislikes duration category title tags n_tags desc_len n_links sponsor promo_code".split()
    pd.DataFrame(posts, columns=cols).to_parquet(out / "posts.parquet", index=False)
    pd.concat(weekly).to_parquet(out / "weekly.parquet", index=False)


if __name__ == "__main__":
    import sys
    make(Path(sys.argv[1]))
