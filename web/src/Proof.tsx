import { capital, count, day, percent } from "./engine/format.ts";
import { language, t as say } from "./engine/i18n.ts";
import type { Meta } from "./engine/types.ts";

/** The four checks, with the failures left in. Every figure comes from reports/*.json. */
export function Proof({ meta }: { meta: Meta }) {
  const m = meta.reports.model, t = meta.reports.trend, a = meta.reports.audit, plan = meta.reports.plan, llm = meta.reports.llm;
  const err = (x: number) => `${(10 ** x).toFixed(2)}×`;
  const bars: [string, number][] = [["BackRight, post ready to go live", m.scores.BackRight.mae_log10], ["BackRight, before there is a title", m.scores["BackRight, before a title"].mae_log10], ["Median of last ten posts", m.scores["Recent median"].mae_log10], ["Creator's recent average", m.scores["Recent average"].mae_log10]];
  const cut = m.error_cut_percent["Recent average"], best = m.error_cut_percent["Recent median"], early = m.error_cut_percent_plan["Recent median"];
  const top = Object.entries(m.slices.topic as Record<string, any>).map(([id, s]) => ({ label: meta.topics.find((x) => x.id === id)?.label ?? id, gain: 1 - s.mae_model / s.mae_recent, ...s })).sort((x, y) => x.gain - y.gain);
  return (
    <main className="proof" lang="en" dir="ltr">
      <h1>{language() === "en" ? "Can you trust the forecasts?" : say("Can I trust the forecasts?")}</h1>
      {language() !== "en" && <p className="soft">{say("The full test report is in English.")}</p>}
      <p className="lead">BackRight learned from posts before {day(m.dates.train_to)}. It was then tested on {m.rows.test.toLocaleString("en-IN")} later posts by {m.rows.creators_test.toLocaleString("en-IN")} creators, published from {day(m.dates.today)} on, that it had never seen.</p>

      <section>
        <h2>It beats the creator's recent average</h2>
        <p>On average a forecast misses by a factor of {err(bars[0][1])}. Using the creator's recent average misses by {err(bars[3][1])}. That is {cut[0].toFixed(1)}% less error (95% interval {cut[1].toFixed(1)}% to {cut[2].toFixed(1)}%). Against the toughest simple rule we tried, the median of the last ten posts, the gain is {best[0].toFixed(1)}%.</p>
        <p>A plan is made before any title exists, so it has less to go on. At that point the gain over the median is {early[0].toFixed(1)}%. Typing a title in a creator's panel sharpens the forecast.</p>
        <Bars rows={bars.map(([n, v]) => [n, v, err(v)])} ours={2} />
        {llm && <p>{llm.gap_95[0] > 0 ? "It also beats a language model." : "Against a language model, it is too close to call before there is a title."} We gave {llm.model} the main facts for {llm.n} of those posts, without titles. Its guesses missed by {err(llm.mae_llm)}, against {err(llm.mae_model)} for BackRight. Once the title is known, BackRight's miss falls to {err(llm.mae_model_titled)}, but the language model was not shown titles.</p>}
      </section>

      <section>
        <h2>Its 80% ranges hold {percent(m.coverage.all)} of real results</h2>
        <p>{percent(m.coverage.below)} of posts did worse than the range and {percent(m.coverage.above)} did better. The ranges are wide: the top is typically {m.range_width_factor.toFixed(1)} times the bottom, because single posts are hard to predict.</p>
        <Bars rows={Object.entries(m.coverage.by_size as Record<string, [number, number]>).map(([n, [c]]) => [`${n} followers`, c, percent(c)])} max={1} mark={0.8} />
      </section>

      {plan && (
        <section>
          <h2>Its plans beat the most-followed creators, but not a careful average</h2>
          <p>We made {plan.n} plans for {plan.briefs} products, using only what was known on each start date, then counted what those creators' next posts really got. For the same money, BackRight's picks got {plan.views.famous.typical.toFixed(1)} times the views of the most-followed creators, and won {percent(plan.views.famous.won)} of the time.</p>
          <Bars rows={[["Against the most-followed creators", plan.views.famous.typical, `${plan.views.famous.typical.toFixed(1)}×`], ["Against the same planner using recent averages", plan.views.average.typical, `${plan.views.average.typical.toFixed(2)}×`]]} />
          <p>The harder test gives the same planner each creator's recent average instead of the trained model. There, the model made no clear difference: {plan.views.average.typical.toFixed(2)} times the views (95% interval {plan.views.average.low.toFixed(2)} to {plan.views.average.high.toFixed(2)}). Most of the gain comes from buying by views, price and fit rather than fame. What the model adds is a better forecast for each post and a range you can plan around.</p>
          <p>The plan's total landed inside its 80% range {percent(plan.total_inside)} of the time, in the {plan.totals_checked} plans where every creator posted as often as planned.</p>
        </section>
      )}

      <section>
        <h2>Where it fails</h2>
        <ul>
          <li>It cannot see a breakout coming. {percent(m.breakouts.share) === "0%" ? "Fewer than 1%" : percent(m.breakouts.share)} of posts did ten times better than usual, and only {percent(m.breakouts.inside_range ?? 0)} of those landed inside the range.</li>
          <li>It helps least on {top.slice(0, 3).map((x) => x.label.toLowerCase()).join(", ")}, where it cuts error by {top.slice(0, 3).map((x) => `${(100 * x.gain).toFixed(0)}%`).join(", ")}.</li>
          <li>Trend Scout only just {t.mae_model < t.mae_no_change ? "beats" : "misses"} assuming nothing changes: its average miss is {percent(t.mae_model)}, against {percent(t.mae_no_change)}. It called the direction right {percent(t.direction_right)} of the time, and its 80% ranges held only {percent(t.range_coverage)}. It was tested on only {t.origins_tested} starting weeks.</li>
          <li>Topic trends barely sharpen a forecast. Taking them away changes the average miss by {Math.abs(m.ablation["without trend"] / m.ablation.everything - 1) < 0.001 ? "less than 0.1" : (100 * Math.abs(m.ablation["without trend"] / m.ablation.everything - 1)).toFixed(1)}%. They matter for choosing topics, not for predicting a single post.</li>
          <li>The auditor has never seen confirmed fraud. It was tested on tampering we made up: {Object.entries(a.simulated_tampering_auc as Record<string, number>).map(([k, v]) => `${k}, ranked above an honest creator ${percent(v)} of the time`).join("; ")}.</li>
        </ul>
      </section>

      <section>
        <h2>What to keep in mind</h2>
        <ul>
          <li>The data is <a href="https://zenodo.org/record/4650046">YouNiverse</a> (Ribeiro and West, 2021, CC BY 4.0): {count(meta.posts)} videos by {count(meta.creatorsStudied)} English-language YouTube channels. It is not a sample of Indian creators.</li>
          <li>We know upload days but not times, so posts from the same day never inform each other. View counts were read once, in late 2019. Earlier posts' counts therefore include views gained after the new post went live. The recent average has the same advantage.</li>
          <li>Follower counts were recorded weekly at the time, so forecasts only use what was known then.</li>
          <li>Prices are simulated, and the most-followed comparison pays the same ones.</li>
        </ul>
      </section>

      <section>
        <h2>By topic</h2>
        <div className="scroll"><table>
          <thead><tr><th>Topic</th><th>Posts tested</th><th>Typical miss</th><th>Average, log scale</th><th>In 80% range</th></tr></thead>
          <tbody>{[...top].sort((x, y) => y.n - x.n).map((x) => <tr key={x.label}><td>{capital(x.label)}</td><td>{x.n.toLocaleString("en-IN")}</td><td>{err(x.mae_model)}</td><td>{err(x.mae_recent)}</td><td>{percent(x.coverage)}</td></tr>)}</tbody>
        </table></div>
      </section>
    </main>
  );
}

function Bars({ rows, max, mark, ours = 1 }: { rows: [string, number, string][]; max?: number; mark?: number; ours?: number }) {
  const top = max ?? Math.max(...rows.map((r) => r[1]));
  return (
    <div className="bars">
      {rows.map(([n, v, l], i) => (
        <div key={n}><span>{n}</span><div className="track"><i className={i >= ours && !mark ? "them" : ""} style={{ width: `${(100 * v) / top}%` }} />{mark && <em style={{ left: `${(100 * mark) / top}%` }} />}</div><b>{l}</b></div>
      ))}
      {mark && <p className="soft">The upright line marks {percent(mark)}.</p>}
    </div>
  );
}
