import { useEffect, useState } from "react";
import { what, type Colleague } from "./engine/colleague.ts";
import { capital, count, percent, plural, rupees } from "./engine/format.ts";
import type { Op } from "./engine/reader.ts";
import { tellingWords } from "./engine/titles.ts";
import type { Pick, Plan, Titles } from "./engine/types.ts";

export function Detail({ pick: p, plan, colleague: co, colour, busy, onClose, onEdit }: {
  pick: Pick; plan: Plan; colleague: Colleague; colour: string; busy: boolean; onClose: () => void; onEdit: (ops: Op[], said: string) => void;
}) {
  const { c } = p, b = plan.brief, r = co.reasons(p, b), doubt = co.doubt(c, b), tr = co.trend(p.topic);
  const [slack, setSlack] = useState<number | null>(null);
  const set = Math.round(((b.views[c.id] ?? 1) - 1) * 100);
  const [mine, setMine] = useState(set);
  useEffect(() => { setSlack(null); const t = setTimeout(() => setSlack(co.pl.slack(plan, c.id)), 60); return () => clearTimeout(t); }, [plan, c.id]);
  useEffect(() => setMine(set), [set]);
  const drivers = co.pl.intel.drivers(c, p.topic, p.format).filter((d) => Math.abs(d.change) >= 0.02).slice(0, 3);
  const words = { topic: "how they do on this topic", format: "how they do in this format", trend: "where the topic is heading", form: "their latest posts", followers: "how their channel is growing" };
  return (
    <aside className="detail" style={{ "--hue": colour } as React.CSSProperties} aria-label={`About ${c.id}`}>
      <button className="plain close" onClick={onClose}>Close</button>
      <h2>Back {c.id} for {plural(p.posts, "post")}</h2>
      <p className="soft">{count(c.subs)} followers. {capital(co.kind(p))}. {rupees(p.price)} a post{b.prices[c.id] ? ", as quoted to you" : ", simulated"}.</p>
      <Posts p={p} usual={co.pl.intel.usual(c)} engage={b.goal === "engagement" ? c.engage ?? 0.01 : 1} label={what(b)} />
      <ul className="why">{r.good.map((x) => <li key={x}>{x}</li>)}</ul>
      {r.unsure.length > 0 && <><h3>Less sure</h3><ul className="why">{r.unsure.map((x) => <li key={x}>{x}</li>)}</ul></>}
      <dl>
        <dt>Trend Scout</dt><dd>{capital(co.topic(p.topic))}: {Math.abs(tr.growth) < 0.02 ? "steady" : `${tr.growth > 0 ? "up" : "down"} ${percent(tr.growth)}`} over six weeks, likely between {signed(tr.low)} and {signed(tr.high)}.</dd>
        <dt>Influencer Intel</dt><dd>{count(p.perPost.low)} to {count(p.perPost.high)} {what(b)} a post.{drivers.length > 0 && <> Moved by {drivers.map((d, i) => <span key={d.what}>{i > 0 && ", "}{words[d.what]} ({signed(d.change)})</span>)}.</>}</dd>
        <dt>Campaign Auditor</dt><dd>{doubt ? "Something to check. Capped at one post." : c.audit.status !== "clear" ? "You vouched for them." : "Nothing unusual for a channel this size."}</dd>
      </dl>
      <label className="mine">
        <span>{mine === 0 ? "Think my forecast is off? Move it" : `You expect ${percent(mine / 100)} ${mine > 0 ? "more" : "less"} than I do`}</span>
        <input type="range" min={-60} max={60} step={5} value={mine} disabled={busy} onChange={(e) => setMine(+e.target.value)}
          onPointerUp={() => commit()} onKeyUp={(e) => e.key.startsWith("Arrow") && commit()} />
      </label>
      <p className="soft">{slack === null ? "Checking how firm this pick is" : slack >= 0.9 ? "They stay in the plan even if my forecast is far too high." : slack < 0.03 ? "This was close. A slightly lower forecast would drop them." : `They stay unless my forecast is more than ${percent(slack)} too high.`}</p>
      <Titled p={p} colleague={co} plan={plan} />
      <div className="acts">
        <button className="plain" disabled={busy} onClick={() => onEdit([{ op: "out", id: c.id }], `Leave out ${c.id}`)}>Leave them out</button>
        {doubt && <button className="plain" disabled={busy} onClick={() => onEdit([{ op: "trust", id: c.id }], `I trust ${c.id}'s numbers`)}>I trust their numbers</button>}
      </div>
    </aside>
  );
  function commit() {
    if (mine !== set) onEdit([{ op: "views", id: c.id, factor: 1 + mine / 100 }], mine ? `Expect ${percent(mine / 100)} ${mine > 0 ? "more" : "less"} from ${c.id}` : `Use your own forecast for ${c.id}`);
  }
}

/** Type a title and see the forecast move. Uses how this creator's earlier titles did. */
function Titled({ p, colleague: co, plan }: { p: Pick; colleague: Colleague; plan: Plan }) {
  const [title, setTitle] = useState(""), [data, setData] = useState<{ own: Titles; everyone: Record<string, number> } | null>(null), [failed, setFailed] = useState(false);
  const wanted = title.trim().length > 0;
  useEffect(() => {
    if (!wanted || data) return;
    Promise.all([`${p.c.id}`, "everyone"].map((n) => fetch(`/data/titles/${n}.json`).then((r) => r.json())))
      .then(([own, everyone]) => { setData({ own, everyone }); setFailed(false); }, () => setFailed(true));
  }, [wanted]);
  const b = plan.brief, k = (b.views[p.c.id] ?? 1) * (b.goal === "engagement" ? p.c.engage ?? 0.01 : 1);
  const r = wanted && data ? co.pl.intel.titled(p.c, p.topic, p.format, title, data.own, data.everyone) : null;
  const d = r ? (r.mid * k) / p.perPost.mid - 1 : 0, words = r ? tellingWords(title, data!.own) : [];
  return (
    <div className="titled">
      <label><span>Have a title in mind? Try it</span>
        <input type="text" value={title} maxLength={100} placeholder={`e.g. ${EXAMPLE(b.product)}`} onChange={(e) => setTitle(e.target.value)} /></label>
      {failed && <p className="soft">I couldn't load this creator's past titles. Check your connection and type again.</p>}
      {r && <p aria-live="polite"><b>{Math.abs(d) < 0.03 ? "About the same as my plan" : `${percent(d)} ${d > 0 ? "more" : "fewer"} ${what(b)} than my plan`}</b>: {count(r.low * k)} to {count(r.high * k)}, most likely near {count(r.mid * k)}.
        {words.length > 0 && <> For this creator, {words.map((w, i) => <span key={w.word}>{i > 0 && ", "}“{w.word}” has done {percent(w.lift)} {w.lift > 0 ? "better" : "worse"} than usual ({plural(w.n, "post")})</span>)}.</>}</p>}
    </div>
  );
}
const EXAMPLE = (product: string) => (product ? `I tried this ${product} for 30 days` : "I tried this for 30 days");

const signed = (x: number) => `${x < 0 ? "−" : "+"}${percent(x)}`;

/** Their recent posts, then the forecast for the next one, on one scale. */
function Posts({ p, usual, engage, label }: { p: Pick; usual: number; engage: number; label: string }) {
  const v = p.c.views.map((x) => x * engage), W = 320, H = 110, all = [...v, p.perPost.low, p.perPost.high];
  const lo = Math.log10(Math.max(1, Math.min(...all))), hi = Math.log10(Math.max(...all));
  const y = (x: number) => 8 + (H - 16) * (1 - (Math.log10(Math.max(1, x)) - lo) / (hi - lo || 1)), step = (W - 60) / v.length;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Last ${v.length} posts. Usual post ${count(usual * engage)} ${label}. Next post forecast ${count(p.perPost.low)} to ${count(p.perPost.high)}.`}>
        <line x1={0} x2={W} y1={y(usual * engage)} y2={y(usual * engage)} className="usual" />
        {v.map((x, i) => <circle key={i} cx={step * (i + 0.5)} cy={y(x)} r={4} className={p.c.viewTopics[i] === p.topic ? "same" : "other"}><title>{count(x)} {label}</title></circle>)}
        <rect x={W - 36} width={16} y={y(p.perPost.high)} height={y(p.perPost.low) - y(p.perPost.high)} rx={8} className="next" />
        <line x1={W - 40} x2={W - 16} y1={y(p.perPost.mid)} y2={y(p.perPost.mid)} className="nextmid" />
      </svg>
      <figcaption>Their last {v.length} posts and my range for the next. Filled dots are on this topic; the line is their usual {count(usual * engage)}.</figcaption>
    </figure>
  );
}
