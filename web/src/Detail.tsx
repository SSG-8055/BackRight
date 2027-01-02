import { useEffect, useState } from "react";
import { what, type Colleague } from "./engine/colleague.ts";
import { capital, count, percent, rupees, signed } from "./engine/format.ts";
import { rightToLeft, t } from "./engine/i18n.ts";
import { unhurried } from "./engine/planner.ts";
import { amounts, type Op } from "./engine/reader.ts";
import { tellingWords } from "./engine/titles.ts";
import type { Pick, Plan, Titles } from "./engine/types.ts";

export function Detail({ pick: p, plan, colleague: co, colour, busy, onClose, onEdit }: {
  pick: Pick; plan: Plan; colleague: Colleague; colour: string; busy: boolean; onClose: () => void; onEdit: (ops: Op[], said: string) => void;
}) {
  const { c } = p, b = plan.brief, r = co.reasons(p, b), doubt = co.doubt(c, b), tr = co.trend(p.topic);
  const [slack, setSlack] = useState<number | null>(null);
  const [sent, setSent] = useState("");
  const [top, setTop] = useState<number | null | undefined>(undefined);
  useEffect(() => { let stop = false; setTop(undefined); unhurried(co.pl.ceiling(plan, c.id), () => stop).then((x) => stop || setTop(x)); return () => { stop = true; }; }, [plan, c.id]);
  const set = Math.round(((b.views[c.id] ?? 1) - 1) * 100);
  const [mine, setMine] = useState(set);
  useEffect(() => { setSlack(null); const id = setTimeout(() => setSlack(co.pl.slack(plan, c.id)), 60); return () => clearTimeout(id); }, [plan, c.id]);
  useEffect(() => setMine(set), [set]);
  const drivers = co.pl.intel.drivers(c, p.topic, p.format).filter((d) => Math.abs(d.change) >= 0.02).slice(0, 3);
  const words = { topic: t("how they do on this topic"), format: t("how they do in this format"), trend: t("where the topic is heading"), form: t("their latest posts"), followers: t("how their channel is growing") };
  return (
    <aside className="detail" style={{ "--hue": colour } as React.CSSProperties} aria-label={c.id} dir={rightToLeft() ? "rtl" : "ltr"}>
      <button className="plain close" onClick={onClose}>{t("Close")}</button>
      <h2>{t("Back {id} for {n:post:posts}.", { id: c.id, n: p.posts }).replace(/[.।。]$/, "")}</h2>
      <p className="soft">{t("{n} followers", { n: count(c.subs) })}. {capital(co.kind(p))}. {b.prices[c.id] ? t("{m} a post, as quoted to you.", { m: rupees(p.price) }) : t("{m} a post, simulated.", { m: rupees(p.price) })}</p>
      <Posts p={p} usual={co.pl.intel.usual(c)} engage={b.goal === "engagement" ? c.engage ?? 0.01 : 1} label={what(b)} />
      <ul className="why">{r.good.map((x) => <li key={x}>{x}</li>)}</ul>
      {r.unsure.length > 0 && <><h3>{t("Less sure")}</h3><ul className="why">{r.unsure.map((x) => <li key={x}>{x}</li>)}</ul></>}
      <dl>
        <dt>Trend Scout</dt><dd>{capital(co.topic(p.topic))}: {signed(tr.growth)}. {t("Likely between {a} and {b}", { a: signed(tr.low), b: signed(tr.high) })}.</dd>
        <dt>Influencer Intel</dt><dd>{b.off?.includes("intel") ? t("Switched off. The plan ignores what it would say.") : <>{t("{a} to {b} {w} a post.", { a: count(p.perPost.low), b: count(p.perPost.high), w: what(b) })}{drivers.length > 0 && <> {t("Moved by: {what}.", { what: drivers.map((d) => `${words[d.what]} (${signed(d.change)})`).join(", ") })}</>}</>}</dd>
        <dt>Campaign Auditor</dt><dd>{doubt ? t("Something to check. Capped at one post.") : b.off?.includes("audit") ? t("Switched off. The plan ignores what it would say.") : c.audit.status !== "clear" ? t("You vouched for them.") : t("Nothing unusual for a channel this size.")}</dd>
      </dl>
      <label className="mine">
        <span>{mine === 0 ? t("Think my forecast is off? Move it") : mine > 0 ? t("You expect {p} more than I do", { p: percent(mine / 100) }) : t("You expect {p} less than I do", { p: percent(mine / 100) })}</span>
        <input type="range" min={-60} max={60} step={5} value={mine} disabled={busy} onChange={(e) => setMine(+e.target.value)}
          onPointerUp={() => commit()} onKeyUp={(e) => e.key.startsWith("Arrow") && commit()} />
      </label>
      <p className="soft">{slack === null ? t("Checking how firm this pick is") : slack >= 0.9 ? t("They stay in the plan even if my forecast is far too high.") : slack < 0.03 ? t("This was close. A slightly lower forecast would drop them.") : t("They stay unless my forecast is more than {p} too high.", { p: percent(slack) })}</p>
      <form className="quote" onSubmit={(e) => { e.preventDefault(); const typed = String(new FormData(e.currentTarget).get("price") ?? ""), m = amounts(typed)[0] ?? Number(typed.replace(/[^\d.]/g, "")); if (m > 0 && m <= 1e9) onEdit([{ op: "price", id: c.id, value: m }], `${c.id}: ${t("{m} a post, as quoted to you.", { m: rupees(m) })}`); }}>
        {top !== undefined && <p>{top === null ? t("You asked to keep them, so no price drops them.") : t("Pay up to {m} a post. Above that, they drop out of the plan.", { m: rupees(top) })}</p>}
        <label htmlFor="quoted">{t("Got a quote? Type the price of one post")}</label>
        <div><input id="quoted" name="price" inputMode="text" maxLength={20} placeholder={rupees(p.price)} disabled={busy} /><button className="plain" disabled={busy}>{t("Use this price")}</button></div>
      </form>
      <Titled p={p} colleague={co} plan={plan} />
      <div className="acts">
        <button className="plain" onClick={() => navigator.clipboard.writeText(t("Hello! We are planning a campaign for {product}, and your {kind} look like a good fit. We have {n:post:posts} in mind. Is that possible, and what would you charge for one post?", { product: b.product || t("your launch"), kind: co.kind(p), n: p.posts })).then(() => setSent(t("Copied. Nothing has been sent.")), () => setSent(t("Your browser blocked copying.")))}>{t("Copy an invitation")}</button>
        <button className="plain" disabled={busy} onClick={() => onEdit([{ op: "out", id: c.id }], t("Leave out {topic}", { topic: c.id }))}>{t("Leave them out")}</button>
        {doubt && <button className="plain" disabled={busy} onClick={() => onEdit([{ op: "trust", id: c.id }], `${c.id}: ${t("I trust their numbers")}`)}>{t("I trust their numbers")}</button>}
      </div>
      {sent && <p className="soft" role="status">{sent}</p>}
    </aside>
  );
  function commit() {
    if (mine !== set) onEdit([{ op: "views", id: c.id, factor: 1 + mine / 100 }], `${c.id}: ${mine > 0 ? t("You expect {p} more than I do", { p: percent(mine / 100) }) : mine ? t("You expect {p} less than I do", { p: percent(mine / 100) }) : t("Use your own forecast")}`);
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
      <label><span>{t("Have a title in mind? Try it")}</span>
        <input type="text" value={title} maxLength={100} placeholder="I tried this for 30 days" onChange={(e) => setTitle(e.target.value)} /></label>
      {failed && <p className="soft">{t("I couldn't load this creator's past titles. Check your connection and type again.")}</p>}
      {r && <p aria-live="polite"><b>{Math.abs(d) < 0.03 ? t("About the same as my plan") : t("{p} against my plan", { p: signed(d) })}</b>: {t("{a} to {b} {w}, most likely near {m}.", { a: count(r.low * k), b: count(r.high * k), m: count(r.mid * k), w: what(b) })}
        {words.length > 0 && <> {t("For this creator, earlier titles with these words did:")} {words.map((w) => `“${w.word}” ${signed(w.lift)}`).join(", ")}.</>}</p>}
    </div>
  );
}
/** Their recent posts, then the forecast for the next one, on one scale. */
function Posts({ p, usual, engage, label }: { p: Pick; usual: number; engage: number; label: string }) {
  const v = p.c.views.map((x) => x * engage), W = 320, H = 110, all = [...v, p.perPost.low, p.perPost.high];
  const lo = Math.log10(Math.max(1, Math.min(...all))), hi = Math.log10(Math.max(...all));
  const y = (x: number) => 8 + (H - 16) * (1 - (Math.log10(Math.max(1, x)) - lo) / (hi - lo || 1)), step = (W - 60) / v.length;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${count(usual * engage)} ${label}; ${count(p.perPost.low)} – ${count(p.perPost.high)}`}>
        <line x1={0} x2={W} y1={y(usual * engage)} y2={y(usual * engage)} className="usual" />
        {v.map((x, i) => <circle key={i} cx={step * (i + 0.5)} cy={y(x)} r={4} className={p.c.viewTopics[i] === p.topic ? "same" : "other"}><title>{count(x)} {label}</title></circle>)}
        <rect x={W - 36} width={16} y={y(p.perPost.high)} height={y(p.perPost.low) - y(p.perPost.high)} rx={8} className="next" />
        <line x1={W - 40} x2={W - 16} y1={y(p.perPost.mid)} y2={y(p.perPost.mid)} className="nextmid" />
      </svg>
      <figcaption>{t("Their last {n} posts and my range for the next. Filled dots are on this topic; the line is their usual {m}.", { n: v.length, m: count(usual * engage) })}</figcaption>
    </figure>
  );
}
