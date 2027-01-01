"""Builds docs/BackRight-report.pdf from reports/*.json, so no figure is typed by hand.

    python docs/report/build.py      writes docs/report/report.html, then prints it with Chromium
"""
import json
import math
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
R = {n: json.loads(p.read_text()) for n in ("model", "trend", "audit", "plan", "llm") if (p := ROOT / f"reports/{n}.json").exists()}
m, t, a, p, llm = R["model"], R["trend"], R["audit"], R["plan"], R.get("llm")
meta = json.loads((ROOT / "web/public/data/meta.json").read_text())
name = {x["id"]: x["label"] for x in meta["topics"]}
INK, PINK, GREY, RULE = "#1b2440", "#c01f74", "#8d97a8", "#c9d3cd"


def inr(n):
    s = str(int(round(n)))
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while head:
        parts.insert(0, head[-2:])
        head = head[:-2]
    return ",".join(parts + [tail])


pc = lambda x, d=0: f"{100 * x:.{d}f}%"
fac = lambda x: f"{10 ** x:.2f}×"


def bars(rows, label, top=None, mark=None, w=640):
    """rows: (name, value, text, strong)"""
    left, right, h = 230, 60, 24
    top = top or max(r[1] for r in rows)
    out = [f'<svg viewBox="0 0 {w} {h * len(rows) + 4}" role="img" aria-label="{label}">']
    for i, (n, v, s, strong) in enumerate(rows):
        y, bw = i * h + 3, (w - left - right) * v / top
        out.append(f'<text x="{left - 10}" y="{y + 13}" text-anchor="end">{n}</text><rect x="{left}" y="{y}" width="{bw:.1f}" height="17" rx="3" fill="{PINK if strong else GREY}"/>'
                   f'<text x="{left + bw + 7:.1f}" y="{y + 13}" font-weight="600">{s}</text>')
    if mark:
        x = left + (w - left - right) * mark / top
        out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="0" y2="{h * len(rows)}" stroke="{INK}" stroke-width="1.5"/>')
    return "".join(out) + "</svg>"


def forest(rows, label, w=640):
    """rows: (name, middle, low, high) on a log axis around 1x"""
    left, right, h, lo, hi = 300, 70, 24, math.log(0.8), math.log(16)
    X = lambda v: left + (w - left - right) * (math.log(v) - lo) / (hi - lo)
    n = len(rows)
    out = [f'<svg viewBox="0 0 {w} {h * n + 22}" role="img" aria-label="{label}">']
    for v in (1, 2, 4, 8, 16):
        out.append(f'<line x1="{X(v):.1f}" x2="{X(v):.1f}" y1="0" y2="{h * n}" stroke="{INK if v == 1 else RULE}" stroke-width="{1.4 if v == 1 else 1}"/><text x="{X(v):.1f}" y="{h * n + 15}" text-anchor="middle" fill="#586277">{v}×</text>')
    for i, (s, mid, a_, b_) in enumerate(rows):
        y = i * h + 12
        out.append(f'<text x="{left - 14}" y="{y + 4}" text-anchor="end">{s}</text><line x1="{X(a_):.1f}" x2="{X(b_):.1f}" y1="{y}" y2="{y}" stroke="{PINK}" stroke-width="4" stroke-linecap="round"/>'
                   f'<circle cx="{X(mid):.1f}" cy="{y}" r="5.5" fill="{PINK}" stroke="#fff" stroke-width="1.5"/><text x="{w - right + 12}" y="{y + 4}" font-weight="600">{mid:.2f}×</text>')
    return "".join(out) + "</svg>"


sc, cut, cov = m["scores"], m["error_cut_percent"], m["coverage"]
b = p["views"]
suit = p["suitable"]
ab = m["ablation"]
toughest = min(cut, key=lambda k: cut[k][0])
best, early = cut[toughest], m["error_cut_percent_plan"][toughest]
rise = lambda k: f"{100 * (ab[k] / ab['everything'] - 1):.1f}%"
tp = {k: v for k, v in m["slices"]["topic"].items() if k != "other"}
gain = sorted(tp, key=lambda k: 1 - tp[k]["mae_model"] / tp[k]["mae_recent"])
g = lambda k: f"{name[k].lower()} ({100 * (1 - tp[k]['mae_model'] / tp[k]['mae_recent']):.0f}%)"
hard = sorted(tp, key=lambda k: -tp[k]["mae_model"])[:3]
tamper = a["simulated_tampering_auc"]
size = cov["by_size"]
worst = p["worst"][:3]

if llm:
    lo, hi = llm["gap_95"]
    even = llm["same_facts"]
    short = f"{100 * (1 - llm['mae_model'] / llm['mae_llm']):.0f}% lower" if lo > 0 else "too close to call"
    verdict = "BackRight was more accurate" if lo > 0 else "The language model was more accurate" if hi < 0 else "The difference is too small to call"
    llm_text = (f"<p>We gave {llm['model']} the main facts our planning forecast uses, rounded and without titles, for {llm['n']} of the later posts, one per creator. Its average miss was {fac(llm['mae_llm'])}, against {fac(llm['mae_model'])} for BackRight without titles "
                f"and {fac(llm['mae_recent'])} for the recent average on the same posts. <b>{verdict}</b>: the gap in average error is {llm['mae_llm'] - llm['mae_model']:.3f} on a log scale (95% interval {lo:.3f} to {hi:.3f}). "
                f"We wrote those prompts before we ruled out posts from the same day, so many gave the language model recent views that our model may no longer use. On the {even['n']} posts where both had the same recent views, BackRight missed by {fac(even['mae_model'])} against {fac(even['mae_llm'])}, but we split them only after seeing the result. Once a title is known, BackRight's miss falls to {fac(llm['mae_model_titled'])}. The language model was not shown titles, so that is not a like-for-like win. The language model's own training may include what happened in 2019, which could only help it.</p>")
else:
    llm_text = "<p><mark>Language model comparison: waiting for its guesses.</mark></p>"

box = lambda x, y, w, a_, b_, fill="#eef2ee", ink=INK: (f'<rect x="{x}" y="{y}" width="{w}" height="46" rx="7" fill="{fill}" stroke="{RULE}"/><text x="{x + w / 2}" y="{y + 20}" text-anchor="middle" font-weight="700" style="fill:{ink}">{a_}</text>'
                                                      f'<text x="{x + w / 2}" y="{y + 36}" text-anchor="middle" font-size="10.5" style="fill:{ink}">{b_}</text>')
link = lambda d: f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="1.3" marker-end="url(#a)"/>'
flow = ('<svg class="flow" viewBox="0 0 760 200" role="img" aria-label="How a sentence becomes a plan"><defs><marker id="a" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="#1b2440"/></marker></defs>'
        + box(0, 65, 120, "Manager", "a sentence") + box(150, 65, 140, "Language model", "words into a brief") + box(325, 0, 180, "Trend Scout", "topics gaining share") + box(325, 65, 180, "Influencer Intel", "views, low to high")
        + box(325, 130, 180, "Campaign Auditor", "numbers worth checking") + box(540, 65, 90, "Planner", "best use of ₹") + box(660, 65, 100, "One plan", "with reasons", PINK, "#fff")
        + link("M120 88H148") + link("M290 82C308 82 306 23 323 23") + link("M290 88H323") + link("M290 94C308 94 306 153 323 153") + link("M505 23C524 23 520 82 538 82") + link("M505 88H538") + link("M505 153C524 153 520 94 538 94") + link("M630 88H658") + link("M415 46V63")
        + link("M710 111V191H60V113") + '<text x="640" y="186" text-anchor="end" font-size="10.5">questions, quotes, pushback</text></svg>')

css = (HERE / "report.css").read_text()
html = f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>BackRight report</title><style>{css}</style><body>
<header><h1>BackRight</h1><p>A co-pilot that decides which creators to back, how much to give each, and what to expect. Report for EnCode x Live2.ai 2027, "Spend It Right".</p></header>

<section class="lead"><p>A brand manager types one sentence, such as "We are launching a sunscreen for college students and we have ₹10 lakh". BackRight answers with a costed plan, says why, what it gave up and what could prove it wrong, and plans again when challenged. Behind it is a model trained on real posts.</p>
<table class="key"><tr><th>Forecast error against the creator's recent average</th><td>{cut['Recent average'][0]:.0f}% lower</td></tr>
<tr><th>Against the toughest simple rule, the median of ten posts</th><td>{best[0]:.0f}% lower</td></tr>
<tr><th>Forecast error against a language model's guess</th><td>{short}</td></tr>
<tr><th>Real results inside an 80% range</th><td>{pc(cov['all'], 1)}</td></tr>
<tr><th>Views against the most-followed creators, same money</th><td>{b['famous']['typical']:.1f} times</td></tr>
<tr><th>Views against the same planner using recent averages</th><td>no clear difference</td></tr></table></section>

<img class="shot" src="plan.png" alt="BackRight's plan for a sunscreen launch">
<p class="cap">The plan for that sentence, with the controls hidden. Threads show where the money goes. Shapes on the right show the range of views forecast for each creator.</p>

<h2>Data</h2>
<p>We used YouNiverse (Ribeiro and West, 2021, CC BY 4.0), a public record of English-language YouTube. After cleaning, it gave us {inr(meta['posts'])} posts by {inr(meta['creatorsStudied'])} public channels, with weekly follower and view counts up to late 2019. Channel ids were hashed and names removed. Titles were used to find topics and formats and as model inputs. They are not shown or shared; the app carries only coded words.</p>
<p>We looked for recent Instagram and Indian data with a creator's history over time and an open licence. The open sets we found were small or had no history, so we could not test on later posts properly, and we chose depth and honest testing over freshness.</p>
<p><b>Same-day posts:</b> the data gives upload days, not times, so posts from the same day never inform each other. <b>Recorded later:</b> view, like and dislike counts were read once, in late 2019, not at the moment each new post went live. A creator's earlier posts had therefore gained some extra views by then. The recent average we compare against has the same advantage. Follower counts were recorded weekly at the time, so we use only what was known. <b>Simulated:</b> creator prices. They rise with audience size and vary at random, and the app labels them.</p>

<h2>Model and system</h2>
{flow}
<p><b>Influencer Intel</b> predicts how a post will do compared with that creator's usual post, the median of their last ten. Three gradient-boosted tree models (LightGBM) give a low, middle and high number of views from {len(json.loads((ROOT / 'model/influencer_intel.json').read_text())['features'])} inputs: recent posts, results by topic, format and length, follower growth, how many followers still watch, posting pace, the topic trend, and how earlier posts did when their titles used the same words or opening. They learned from {inr(m['rows']['train'])} posts drawn from {inr(m['rows']['train_available'])} published between January 2018 and April 2019. Posts from May and June 2019 guided our choices and then corrected the width of the ranges.</p>
<p>A plan is made before any title exists. So we hid the title in part of the training data, and one set of models serves both moments: planning, and the day a post is ready to go live. In the app, typing a title shows how the forecast moves.</p>
<p><b>Trend Scout</b> forecasts each topic's share of uploads six weeks ahead with a ridge regression on weekly history. <b>Campaign Auditor</b> compares each creator with others of similar size, using an isolation forest and five plain checks, such as followers jumping without extra views. Of {inr(a['creators'])} creators it cleared {inr(a['status']['clear'])}, marked {inr(a['status']['check'])} to check and held back {inr(a['status']['hold'])}. A flag is something to check, not an accusation.</p>
<p><b>The planner</b> turns these into one answer. It finds the set of creators and posts with the most suitable expected views for the money, as an exact knapsack problem. When agents disagree, one rule settles it: the audit limits how much can be lost on a creator, and the forecast decides everything within that limit. The app explains each case and the manager can overrule it. All of this runs in the browser in about a second, so any pushback, such as "C134 quoted ₹90,000", produces a new plan and a sentence on what changed.</p>
<table class="settle"><tr><th>When they disagree</th><th>What happens</th></tr>
<tr><td>Strong forecast, but numbers look very unusual</td><td>Off the plan until someone checks. The manager can vouch for them.</td></tr>
<tr><td>Strong forecast, but something to check</td><td>One post at most, valued from the low end of the range.</td></tr>
<tr><td>Strong creator, but the topic is slowing</td><td>Their value is cut by the forecast drop. They stay only if they still win.</td></tr>
<tr><td>Manager disagrees with a forecast</td><td>Their adjustment is used and the plan is made again.</td></tr></table>
<p><b>The language model</b> reads the manager's words, in any of 20 languages or Hinglish, and phrases replies. It never supplies a number: a budget counts only if the manager said it, and a reply containing any figure outside the plan's facts is thrown away. If it is unavailable, a built-in reader takes over.</p>
<p><b>The manager stays in charge.</b> They can type, or use sliders for budget, risk and limits. They can switch an agent off to see the plan without it, read the chance of reaching any number they might promise, see what more or less money would buy, and return to any earlier version.</p>

<h2>Test 1: later posts, against two simple baselines</h2>
<p>We tested on {inr(m['rows']['test'])} posts by {inr(m['rows']['creators_test'])} creators, published from 1 July to 15 September 2019. The average miss, as a multiple of the true views:</p>
{bars([("BackRight, post ready to go live", sc['BackRight']['mae_log10'], fac(sc['BackRight']['mae_log10']), 1), ("BackRight, before there is a title", sc['BackRight, before a title']['mae_log10'], fac(sc['BackRight, before a title']['mae_log10']), 1), ("Median of last ten posts", sc['Recent median']['mae_log10'], fac(sc['Recent median']['mae_log10']), 0), ("Recent average, log scale", sc['Recent average (log scale)']['mae_log10'], fac(sc['Recent average (log scale)']['mae_log10']), 0), ("Creator's recent average", sc['Recent average']['mae_log10'], fac(sc['Recent average']['mae_log10']), 0)], "Average miss by method")}
<p class="cap">Shorter is better. Bars are average absolute error in log10 views.</p>
<p>Error is {cut['Recent average'][0]:.1f}% lower than the recent average (95% interval {cut['Recent average'][1]:.1f}% to {cut['Recent average'][2]:.1f}%). A plain average is easily pulled up by one hit, so we also tried tougher rules. Against the best of them, the gain is {best[0]:.1f}% ({best[1]:.1f}% to {best[2]:.1f}%). Before there is a title, as in a plan, it is {early[0]:.1f}% ({early[1]:.1f}% to {early[2]:.1f}%). BackRight is within a factor of two on {pc(sc['BackRight']['within_2x'])} of posts, against {pc(sc['Recent average']['within_2x'])} for the recent average.</p>
{llm_text}
<p>An earlier version, tested on these same later posts, beat the best simple rule by only 8%. That result made us look for better inputs. We chose them, and the model's size, on May and June posts alone.</p>

<h2>Test 2: do the 80% ranges hold?</h2>
<p>{pc(cov['all'], 1)} of later posts landed inside their range, {pc(cov['below'], 1)} below and {pc(cov['above'], 1)} above. It holds for every audience size: {', '.join(f"{pc(v[0], 1)} for {k[0].lower() + k[1:]}" for k, v in size.items())} followers. Ranges made before there is a title hold {pc(cov['plan'], 1)}. The ranges are honest but wide: the top is typically {m['range_width_factor']:.0f} times the bottom, or {m['range_width_factor_plan']:.0f} times when planning, because single posts are hard to predict.</p>
<p>Whole plans were harder. Choosing the best-looking creators also chooses some the model overrates, and our first plan totals were too high and too narrow. We measured this on plans dated May and June, and corrected it. On later plans, {pc(p['total_inside'])} of {p['totals_checked']} totals then landed inside.</p>

<h2>Test 3: would the picks have been better?</h2>
<p>We wrote {p['briefs']} invented launches before seeing any result and planned each at three budgets, on three start dates, with three random pools of about 1,460 creators: {p['n']} plans. Each planned post was matched to that creator's next real posts. Rivals had the same budget, pool and assumed prices. An earlier planner that maximised the middle forecast had already been run on these dates and did no better than usual views. That led us to try others. We picked the present one, which maximises expected views, on plans dated May and June only.</p>
{forest([("Most-followed creators", b['famous']['typical'], b['famous']['low'], b['famous']['high']), ("Same planner, recent averages", b['average']['typical'], b['average']['low'], b['average']['high']), ("Same planner, usual (median) views", b['median']['typical'], b['median']['low'], b['median']['high'])], "Views per rupee against each rival")}
<p class="cap">Real views per rupee, BackRight divided by each rival. Typical plan with 95% interval, resampling whole launches. Right of 1× means BackRight did better.</p>
<p>BackRight got {b['famous']['typical']:.1f} times the views of the most-followed creators and won {pc(b['famous']['won'])} of the time. <b>But the trained model did not improve the plan's total.</b> Given plain recent averages, the same planner did as well ({b['average']['typical']:.2f} times, interval {b['average']['low']:.2f} to {b['average']['high']:.2f}). Counting only views that suit the product, BackRight was {100 * (suit['average']['typical'] - 1):.0f}% ahead, which is also within chance ({suit['average']['low']:.2f} to {suit['average']['high']:.2f}). Most of the advantage over fame comes from buying by views, price and fit. The size of that advantage also depends on our simulated prices.</p>
<p>The model still changes which creators are chosen, and it adds what an average cannot: a more accurate forecast for each post, a range that holds, and reasons.</p>

<h2>Where it fails</h2>
<ul>
<li><b>Breakouts.</b> {pc(m['breakouts']['share'])} of posts did at least ten times better than usual. Only {pc(m['breakouts']['inside_range'])} of them landed inside the range.</li>
<li><b>Some topics.</b> The gain over a log-scale average is smallest for {', '.join(g(k) for k in gain[:3])}. Forecasts miss by the most for {', '.join(name[k].lower() for k in hard)}.</li>
<li><b>Trends.</b> Trend Scout's average miss was {pc(t['mae_model'], 1)}, against {pc(t['mae_no_change'], 1)} for assuming no change. It called the direction right {pc(t['direction_right'])} of the time, over only {t['origins_tested']} starting weeks, and its 80% ranges held only {pc(t['range_coverage'])}. Removing trends from Influencer Intel raises error by {rise('without trend') if ab['without trend'] / ab['everything'] > 1.001 else 'less than 0.1%'}, which is almost nothing. Removing topic and format raises it by {rise('without topic and format')}, and removing the title and write-up by {rise('without title and write-up')}.</li>
<li><b>Suspicious numbers.</b> We have no confirmed fraud to test on. On tampering we made up, the auditor ranked bought followers above an honest creator {pc(list(tamper.values())[0])} of the time, but bought views only {pc(list(tamper.values())[1])}, not far above a coin toss.</li>
<li><b>Losing plans.</b> The worst was {worst[0]['brief']}, which got {worst[0]['ratio']} times the views of the famous creators. When few creators fit a product, one popular rival can win.</li>
</ul>

<h2>Limits</h2>
<p>The posts were ordinary videos, not ads, so this tests the forecasts and not a real campaign. Views are not sales. The data is from 2019, in English, on YouTube, and is not a sample of Indian creators, so a live product would need fresh data from the platforms brands use now. Before trusting the budget split with real money, we would run small paid tests, replace simulated prices with real quotes, and check the auditor against confirmed cases.</p>
<p class="cap">Every figure here is read from the files in reports/, which ./run.sh rebuilds from the raw data.</p>
</body></html>"""
(HERE / "report.html").write_text(html)
subprocess.run(["node", "-e", """
const {chromium}=require('playwright');(async()=>{const b=await chromium.launch(),q=await b.newPage();
await q.goto('file://'+process.argv[1]);await q.pdf({path:process.argv[2],format:'A4',preferCSSPageSize:true,printBackground:true});await b.close()})()
""", str(HERE / "report.html"), str(HERE.parent / "BackRight-report.pdf")], check=True)
