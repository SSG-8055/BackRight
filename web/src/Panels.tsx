/** The optional sections of the desk. Each answers one question a manager asks about a plan. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { what, type Colleague } from "./engine/colleague.ts";
import { capital, count, day, money, percent, rupees, signed } from "./engine/format.ts";
import { ics, later, schedule } from "./engine/calendar.ts";
import { t } from "./engine/i18n.ts";
import { MOST_BUDGET, unhurried, type Knock, type Needed, type StandIn } from "./engine/planner.ts";
import type { Op } from "./engine/reader.ts";
import type { Brief, Option, Plan, Range } from "./engine/types.ts";
import { Switch } from "./Sidebar.tsx";

export function Panel({ id, title, children, wide }: { id: string; title: string; children: ReactNode; wide?: boolean }) {
  return <section id={id} className={"panel" + (wide ? " wide" : "")} aria-label={title}><h2>{title}</h2>{children}</section>;
}

function useWidth() {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(520);
  useLayoutEffect(() => { const o = new ResizeObserver(([e]) => setW(e.contentRect.width)); o.observe(box.current!); return () => o.disconnect(); }, []);
  return [box, w] as const;
}

const LADDER = [1e5, 1.5e5, 2e5, 3e5, 4e5, 5e5, 6e5, 8e5, 1e6, 1.2e6, 1.5e6, 2e6, 2.5e6, 3e6, 4e6, 5e6];
const near = (b: number) => LADDER.reduce((best, x, i) => (Math.abs(Math.log(x / b)) < Math.abs(Math.log(LADDER[best] / b)) ? i : best), 0);

export function Controls({ brief: b, busy, onEdit }: { brief: Brief; busy: boolean; onEdit: (ops: Op[], said: string) => void }) {
  const [cash, setCash] = useState<number | null>(null), [most, setMost] = useState<number | null>(null), [cap, setCap] = useState<number | null>(null);
  useEffect(() => { setCash(null); setMost(null); setCap(null); }, [b]);
  const slide = (value: number, set: (n: number) => void, commit: () => void, range: { min: number; max: number; step?: number }, label: string, says: string) => (
    <label className="slide"><span>{label}</span><b>{says}</b>
      <input type="range" {...range} value={value} disabled={busy} aria-valuetext={says} onChange={(e) => set(+e.target.value)} onPointerUp={commit} onKeyUp={(e) => e.key.startsWith("Arrow") && commit()} /></label>
  );
  const money_ = cash === null ? b.budget : LADDER[cash];
  const choice = <T extends string>(label: string, now: T, all: [T, string][], op: (v: T) => Op) => (
    <fieldset disabled={busy}><legend>{label}</legend><div className="choice">{all.map(([v, name]) => <button key={v} type="button" aria-pressed={now === v} onClick={() => now !== v && onEdit([op(v)], `${label}: ${name}`)}>{name}</button>)}</div></fieldset>
  );
  return (
    <div className="controls">
      {slide(cash ?? near(b.budget), setCash, () => cash !== null && money_ !== b.budget && onEdit([{ op: "budget", value: money_ }], `${t("Budget")}: ${money(money_)}`), { min: 0, max: LADDER.length - 1 }, t("Budget"), money(money_))}
      {slide(most ?? b.maxCreators, setMost, () => most !== null && most !== b.maxCreators && onEdit([{ op: "creators", value: most }], `${t("Most creators")}: ${most}`), { min: 1, max: 15 }, t("Most creators"), String(most ?? b.maxCreators))}
      {slide(cap ?? Math.round(b.maxShare * 100), setCap, () => cap !== null && cap !== Math.round(b.maxShare * 100) && onEdit([{ op: "share", value: cap / 100 }], `${t("Most for one creator")}: ${cap}%`), { min: 10, max: 100, step: 5 }, t("Most for one creator"), `${cap ?? Math.round(b.maxShare * 100)}%`)}
      {choice(t("Risk"), b.risk, [["safe", t("Careful")], ["balanced", t("Balanced")], ["bold", t("Bold")]], (value) => ({ op: "risk", value }))}
      {choice(t("Aim for"), b.goal, [["views", capital(t("views"))], ["engagement", capital(t("likes"))]], (value) => ({ op: "goal", value }))}
      {choice(t("Creator size"), b.size, [["any", t("Any")], ["small", t("Smaller")], ["large", t("Bigger")]], (value) => ({ op: "size", value }))}
      <div className="flip"><span>{t("Favour creators who post about India")}</span><Switch on={b.india} disabled={busy} label={t("Favour creators who post about India")} onFlip={() => onEdit([{ op: "india", value: !b.india }], t("Favour creators who post about India"))} /></div>
    </div>
  );
}

/** Normal tail, good to three figures. */
const above = (z: number) => { const k = 1 / (1 + 0.2316419 * Math.abs(z)), p = (Math.exp(-z * z / 2) / 2.50663) * k * (0.31938 + k * (-0.35656 + k * (1.78148 + k * (-1.82126 + k * 1.33027)))); return z > 0 ? p : 1 - p; };
/** The range gives three points: one result in ten falls below low, half below mid, one in ten above high. This is the smooth curve through them. */
const bend = (r: Range) => { const u = Math.log(r.high / r.mid), d = Math.log(r.mid / r.low), z = 1.2816; return [(u + d) / (2 * z), (u - d) / (2 * z * z)]; };
const atChance = (r: Range, z: number) => { const [a, b] = bend(r); return r.mid * Math.exp(a * z + b * z * z); };
export const chance = (r: Range, x: number) => { const [a, b] = bend(r), y = Math.log(x / r.mid); return above((2 * y) / (a + Math.sqrt(Math.max(1e-9, a * a + 4 * b * y)))); };

/** What number can I tell my boss? */
export function Promise_({ plan }: { plan: Plan }) {
  const r = plan.total, lo = r.low * 0.6, hi = r.high * 1.35, X = (k: number) => lo * (hi / lo) ** k, K = (x: number) => Math.log(x / lo) / Math.log(hi / lo);
  const [k, setK] = useState(() => K(atChance(r, -0.8416))), w = what(plan.brief), goal = X(k), p = chance(r, goal), N = 90;
  useEffect(() => setK(K(atChance(r, -0.8416))), [plan]);
  if (r.high < r.low * 1.01) return <p>{t("Switch Influencer Intel on to see this. Recent averages have no range.")}</p>;
  const dens = (q: number) => { const e = 0.01; return Math.max(0, chance(r, X(q - e)) - chance(r, X(q + e))); }, top = Math.max(...Array.from({ length: N }, (_, i) => dens(i / (N - 1))));
  return (
    <div className="promise">
      <p className="figure"><b>{p > 0.95 ? t("over {p}", { p: "95%" }) : p < 0.05 ? t("under {p}", { p: "5%" }) : percent(p)}</b> {t("chance of at least {n} {w}", { n: count(goal), w })}</p>
      <svg viewBox="0 0 450 110" role="img" aria-label={t("chance of at least {n} {w}", { n: count(goal), w })} preserveAspectRatio="none">
        {Array.from({ length: N }, (_, i) => { const q = i / (N - 1), h = (dens(q) / top) * 100; return <line key={i} x1={q * 444 + 3} x2={q * 444 + 3} y1={108} y2={107 - h} className={q >= k ? "yes" : "no"} />; })}
      </svg>
      <input type="range" min={0} max={1} step={0.005} value={k} aria-label={t("Target")} aria-valuetext={count(goal)} onChange={(e) => setK(+e.target.value)} />
      <p>{t("If you must promise a number, say {n}. That leaves about an 80% chance of keeping it.", { n: count(atChance(r, -0.8416)) })}</p>
    </div>
  );
}

/** I need this many views. What must I spend? */
export function Target({ plan, colleague: co, onPick, busy }: { plan: Plan; colleague: Colleague; onPick: (budget: number) => void; busy: boolean }) {
  const r = plan.total, b = plan.brief, w = what(b), ranged = r.high > r.low * 1.01;
  const [times, setTimes] = useState(1.5), [sure, setSure] = useState(false), [found, setFound] = useState<Needed | null>(null), goal = r.mid * times;
  useEffect(() => setTimes(1.5), [plan]);
  useEffect(() => {
    let stop = false; setFound(null);
    const id = setTimeout(() => unhurried(co.pl.budgetFor(b, goal, sure && ranged ? (x) => atChance(x, -0.8416) : (x) => x.mid, plan.options), () => stop).then((n) => n && setFound(n)), 350);
    return () => { stop = true; clearTimeout(id); };
  }, [plan, goal, sure]);
  const budget = found?.plan.brief.budget ?? 0;
  return (
    <div className="target">
      <p className="figure"><b>{count(goal)}</b> {w}</p>
      <input type="range" min={-2} max={2} step={0.05} value={Math.log2(times)} aria-label={t("Target")} aria-valuetext={`${count(goal)} ${w}`} onChange={(e) => setTimes(2 ** +e.target.value)} />
      {ranged && <fieldset><legend>{t("How sure do you need to be?")}</legend><div className="choice">
        <button type="button" aria-pressed={!sure} onClick={() => setSure(false)}>{t("Even chance")}</button>
        <button type="button" aria-pressed={sure} onClick={() => setSure(true)}>{t("About 80% sure")}</button></div></fieldset>}
      <p aria-live="polite" className={found ? "" : "soft"}>{!found ? t("Working out the budget") : found.met ? t("{n} {w} needs a budget of about {m}.", { n: count(goal), w, m: money(budget) })
        : t("I can't get to {n} {w} within these limits, even with {m}. Allow more creators, or a larger share for each.", { n: count(goal), w, m: money(MOST_BUDGET) })}</p>
      {found?.met && budget !== b.budget && <div className="tries"><button className="plain" disabled={busy} onClick={() => onPick(budget)}>{t("Plan with {m}", { m: money(budget) })}</button></div>}
    </div>
  );
}

/** Who to call next when a creator declines. */
export function StandIns({ plan, colleague: co }: { plan: Plan; colleague: Colleague }) {
  const [rows, setRows] = useState<StandIn[]>([]), w = what(plan.brief), move = (x: number) => (Math.abs(x) < 0.005 ? percent(0) : signed(x));
  useEffect(() => {
    let stop = false; setRows([]);
    function* each() { const all: StandIn[] = []; for (const p of plan.picks) { all.push(co.pl.standIn(plan, p.c.id)); yield; } return all; }
    const id = setTimeout(() => unhurried(each(), () => stop).then((all) => all && setRows(all)), 200);
    return () => { stop = true; clearTimeout(id); };
  }, [plan]);
  return (
    <>
      <p>{t("Who would step in for each creator, using only the money they free up. Everyone else stays as planned.")}</p>
      <div className="scroll"><table className="standins">
        <thead><tr><th>{t("Creators")}</th><th>{t("Stand-in")}</th><th>{t("Change in expected {w}", { w })}</th></tr></thead>
        <tbody>{rows.map((s) => <tr key={s.id}><td><bdi>{s.id}</bdi></td>
          <td>{s.picks.length ? s.picks.map((p) => <span key={p.c.id}><b><bdi>{p.c.id}</bdi></b>, {co.kind(p)}. {t("{n:post:posts}", { n: p.posts })}, {rupees(p.spend)}</span>) : t("Nobody suitable fits. The money stays unspent.")}</td>
          <td>{t("Suitable {w}: {a}. All {w}: {b}.", { w, a: move(s.suitable), b: move(s.all) })}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}

/** What bad luck would do to this plan. */
export function Stress({ plan, colleague: co }: { plan: Plan; colleague: Colleague }) {
  const [rows, setRows] = useState<Knock[]>([]), w = what(plan.brief), base = plan.total.mid, top = Math.max(base, ...rows.map((r) => r.total.mid));
  useEffect(() => {
    let stop = false; setRows([]);
    const id = setTimeout(() => unhurried(co.pl.stress(plan), () => stop).then((x) => x && setRows(x)), 250);
    return () => { stop = true; clearTimeout(id); };
  }, [plan]);
  const name = (k: Knock) => k.kind === "prices" ? t("Every price comes in 20% higher") : k.kind === "budget" ? t("The budget is cut by a quarter")
    : k.kind === "silent" ? t("{id} never posts, and nobody replaces them", { id: k.id }) : t("{id} only gets the low end of my range", { id: k.id });
  const bar = (v: number, them = false) => <span className="track"><i className={them ? "them" : ""} style={{ width: `${(100 * v) / (top || 1)}%` }} /></span>;
  return (
    <>
      <p>{t("Money shocks are planned again. A creator who lets you down is simply lost.")}</p>
      <div className="knocks">
        <div><span>{t("This plan")}</span>{bar(base)}<b>{count(base)} {w}</b></div>
        {rows.map((r) => { const d = r.total.mid / base - 1; return (
          <div key={r.kind}><span>{name(r)}{r.stay !== null && <small>{t("{k} of {n} creators stay in the plan.", { k: r.stay, n: plan.picks.length })}</small>}</span>{bar(r.total.mid, true)}<b>{count(r.total.mid)} <small>{Math.abs(d) < 0.005 ? percent(0) : signed(d)}</small></b></div>); })}
      </div>
    </>
  );
}

const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

/** Who posts when, and when to stop and look before paying for the rest. */
export function Calendar({ plan, colleague: co }: { plan: Plan; colleague: Colleague }) {
  const [start, setStart] = useState(() => later(today(), 7)), { slots, checkpoint } = useMemo(() => schedule(plan, start), [plan, start]);
  const kinds = new Map(plan.picks.map((p) => [p.c.id, co.kind(p)])), nth = (s: { n: number; of: number }) => t("Post {a} of {b}", { a: s.n, b: s.of });
  const check = checkpoint && t("Checkpoint on {day}: look at the first posts before paying the remaining {m}. My forecasts are for about {n} days of views, so expect much less by then.", { day: day(checkpoint.date), m: money(checkpoint.held), n: Math.round(10 ** co.pl.intel.meta.ageDays) });
  const save = () => {
    const a = document.createElement("a"), name = plan.brief.product || "BackRight";
    a.href = URL.createObjectURL(new Blob([ics([...slots.map((s) => ({ date: s.date, title: `${s.id}: ${nth(s)}, ${name}`, note: `${kinds.get(s.id)}. ${rupees(s.spend)}` })), ...(checkpoint ? [{ date: checkpoint.date, title: `BackRight: ${name}`, note: check! }] : [])])], { type: "text/calendar" }));
    a.download = "backright-calendar.ics"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <>
      <p>{t("Everyone's first post goes out in week one. Later posts wait at least two weeks, so you can see how the first did. This is a rule of thumb, not a forecast.")}</p>
      <div className="when"><label>{t("First day")} <input type="date" value={start} onChange={(e) => /^\d{4}-\d\d-\d\d$/.test(e.target.value) && setStart(e.target.value)} /></label>
        <button className="plain" onClick={save}>{t("Add to my calendar")}</button></div>
      {check && <p><b>{check}</b></p>}
      <ol className="slots">{slots.map((s) => <li key={s.id + s.n}><b>{day(s.date)}</b><span><bdi>{s.id}</bdi>, {kinds.get(s.id)}. {nth(s)}, {rupees(s.spend)}</span></li>)}</ol>
    </>
  );
}

/** What would more money buy, and when does it stop being worth it? */
export function Curve({ plan, colleague: co, onPick, busy }: { plan: Plan; colleague: Colleague; onPick: (budget: number) => void; busy: boolean }) {
  const b = plan.brief, [box, W] = useWidth(), [pts, setPts] = useState<{ budget: number; ours: Range; famous: number }[]>([]), [on, setOn] = useState<number | null>(null);
  useEffect(() => {
    let stop = false; const got: typeof pts = [], steps = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5].map((k) => Math.round((b.budget * k) / 500) * 500).filter((x) => x <= 1e7 && x >= 2e4);
    setPts([]); setOn(null);
    const next = () => {
      if (stop) return;
      const budget = steps[got.length];
      if (!budget) return setPts([...got]);
      const q = budget === b.budget ? plan : co.pl.plan({ ...b, budget }, plan.options);
      got.push({ budget, ours: q.total, famous: co.pl.mostFollowed({ ...b, budget }, plan.options).total.mid });
      setTimeout(next, 0);
    };
    const id = setTimeout(next, 500);
    return () => { stop = true; clearTimeout(id); };
  }, [plan]);
  const H = 250, L = 8, B = 28, w = what(b), here = pts.find((p) => p.budget === b.budget), more = pts.find((p) => p.budget >= b.budget * 1.45);
  if (!pts.length || !here) return <div ref={box} className="wait"><p className="soft">{t("Planning again at other budgets")}</p></div>;
  const maxX = pts.at(-1)!.budget, maxY = Math.max(...pts.map((p) => p.ours.high)), X = (v: number) => L + 6 + ((W - L - 20) * v) / maxX, Y = (v: number) => 14 + (H - B - 14) * (1 - v / maxY);
  const path = (f: (p: (typeof pts)[0]) => number) => pts.map((p, i) => `${i ? "L" : "M"}${X(p.budget).toFixed(1)},${Y(f(p)).toFixed(1)}`).join("");
  const show = pts[on ?? pts.indexOf(here)], extra = more ? (more.ours.mid - here.ours.mid) / (more.budget - here.budget) : 0, worth = extra / (here.ours.mid / here.budget) - 1;
  const lines = [0, 0.2, 0.4, 0.6, 0.8, 1];
  return (
    <div ref={box} className="curve">
      <p className="readout"><b>{money(show.budget)}</b> {t("buys around {n} {w}, from {a} to {b}", { n: count(show.ours.mid), w, a: count(show.ours.low), b: count(show.ours.high) })}</p>
      <svg width={W} height={H} role="img" aria-label={pts.map((p) => `${money(p.budget)}: ${count(p.ours.mid)}`).join(", ")} onPointerLeave={() => setOn(null)}
        onPointerMove={(e) => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setOn(pts.reduce((m, p, i) => (Math.abs(X(p.budget) - x) < Math.abs(X(pts[m].budget) - x) ? i : m), 0)); }}>
        {[0.5, 1].map((k) => <g key={k}><line x1={L} x2={W} y1={Y(maxY * k)} y2={Y(maxY * k)} className="grid" /><text x={L} y={Y(maxY * k) - 5} className="axis">{count(maxY * k)}</text></g>)}
        <line x1={L} x2={W} y1={Y(0)} y2={Y(0)} className="base" />
        {lines.map((k) => <path key={k} d={path((p) => p.ours.low + (p.ours.high - p.ours.low) * k ** 1.3)} className="thread" />)}
        <path d={path((p) => p.ours.mid)} className="ours" /><path d={path((p) => p.famous)} className="theirs" />
        <line x1={X(show.budget)} x2={X(show.budget)} y1={14} y2={Y(0)} className="mark" />
        {pts.map((p) => <circle key={p.budget} cx={X(p.budget)} cy={Y(p.ours.mid)} r={p === here ? 6 : 4} className={p === here ? "here" : "dot"} />)}
        {pts.filter((p, i) => p === here || i === 0 || i === pts.length - 1).map((p) => <text key={p.budget} x={X(p.budget)} y={H - 8} className="axis" textAnchor={p.budget === maxX ? "end" : "middle"}>{money(p.budget)}</text>)}
      </svg>
      <ul className="key"><li className="a">{t("This plan")}</li><li className="b">{t("Most-followed creators")}</li></ul>
      {more && <p>{extra <= 0 ? t("More money would not add much here. The good fits are already in.") : t("Another {m} would add around {n} {w}. Each of those rupees buys {p} than the ones you have.", { m: money(more.budget - here.budget), n: count(more.ours.mid - here.ours.mid), w, p: Math.abs(worth) < 0.03 ? t("about as much") : worth < 0 ? t("{p} less", { p: percent(worth) }) : t("{p} more", { p: percent(worth) }) })}</p>}
      <div className="tries">{pts.filter((p) => p !== here && [0.5, 1.5, 2].some((k) => Math.abs(p.budget / b.budget - k) < 0.01)).map((p) => <button key={p.budget} className="plain" disabled={busy} onClick={() => onPick(p.budget)}>{t("Plan with {m}", { m: money(p.budget) })}</button>)}</div>
    </div>
  );
}

/** Everyone suitable, by what they cost and what a post should bring. Value improves towards the top left. */
export function CreatorMap({ plan, colleague: co, colour, chosen, onChoose, onTry, busy }: { plan: Plan; colleague: Colleague; colour: (topic: number) => string; chosen: string | null; onChoose: (id: string | null) => void; onTry: (id: string) => void; busy: boolean }) {
  const [box, W] = useWidth(), [id, setId] = useState<string | null>(null), inn = useMemo(() => new Set(plan.picks.map((p) => p.c.id)), [plan]);
  const all = useMemo(() => [...plan.options].sort((a, b) => +inn.has(a.c.id) - +inn.has(b.c.id)), [plan]), b = plan.brief, w = what(b), H = W < 600 ? 340 : 430, B = 40;
  const ends = (f: (o: Option) => number, lo: number, hi: number) => { const v = all.map(f).sort((x, y) => x - y); return [v[Math.floor(v.length * lo)] * 0.9, v[Math.ceil((v.length - 1) * hi)] * 1.1]; };
  const [x0, x1] = ends((o) => o.price, 0, 1), [y0, y1] = ends((o) => o.perPost.mid, 0.01, 1), at = (v: number, a: number, z: number) => Math.min(1, Math.max(0, Math.log(v / a) / Math.log(z / a)));
  const L = Math.max(58, ...[1e5, 1e6].map((v) => count(v).length * 9 + 12));
  const X = (v: number) => L + (W - L - 12) * at(v, x0, x1), Y = (v: number) => 12 + (H - B - 12) * (1 - at(v, y0, y1));
  const o = all.find((x) => x.c.id === (id ?? chosen)) ?? null;
  const find = (e: React.PointerEvent | React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best: Option | null = null, d = 26 ** 2;
    for (const q of all) { const k = (X(q.price) - x) ** 2 + (Y(q.perPost.mid) - y) ** 2 - (inn.has(q.c.id) ? 60 : 0); if (k < d) { d = k; best = q; } }
    return best?.c.id ?? null;
  };
  const ticks = (lo: number, hi: number) => [1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8].filter((v) => v > lo * 1.1 && v < hi);
  return (
    <div ref={box} className="map">
      <p>{t("{n} creators post about these topics. Higher means more {w} a post, further left means cheaper, so the best value sits top left.", { n: all.length, w })}</p>
      <svg width={W} height={H} role="img" aria-label={t("Price and forecast for every creator compared")} onPointerMove={(e) => e.pointerType === "mouse" && setId(find(e))} onPointerLeave={(e) => e.pointerType === "mouse" && !o?.blocked && setId(null)} onClick={(e) => { const hit = find(e); setId(hit); if (hit && inn.has(hit)) onChoose(hit); }}>
        {ticks(y0, y1).map((v) => <g key={v}><line x1={L} x2={W} y1={Y(v)} y2={Y(v)} className="grid" /><text x={L - 8} y={Y(v) + 4} className="axis" textAnchor="end">{count(v)}</text></g>)}
        {[1e3, 3e3, 1e4, 3e4, 1e5, 3e5, 1e6].filter((v) => v > x0 && v < x1).reduce<number[]>((a, v) => (a.length && X(v) - X(a.at(-1)!) < money(v).length * 7.5 ? a : [...a, v]), []).map((v) => <text key={v} x={X(v)} y={H - 20} className="axis" textAnchor="middle">{money(v)}</text>)}
        <text x={(L + W) / 2} y={H - 3} className="axis" textAnchor="middle">{t("Price of one post, simulated")}</text>
        {all.map((q) => { const on = inn.has(q.c.id), held = !!q.blocked; return <circle key={q.c.id} cx={X(q.price)} cy={Y(q.perPost.mid)} r={on ? 8 : 3.6} className={on ? "in" : held ? "held" : "out"} style={on ? { fill: colour(q.topic) } : undefined} />; })}
        {o && <circle cx={X(o.price)} cy={Y(o.perPost.mid)} r={13} className="ring" />}
      </svg>
      <ul className="key"><li className="in">{t("In the plan")}</li><li className="out">{t("Left out")}</li><li className="held">{t("Ruled out or held for checks")}</li></ul>
      <div className="card" aria-live="polite">
        {o ? <><p><b><bdi>{o.c.id}</bdi></b>, {co.kind(o)}. {t("{n} followers", { n: count(o.c.subs) })}. {t("{m} a post, {a} to {b} {w}", { m: rupees(o.price), a: count(o.perPost.low), b: count(o.perPost.high), w })}.</p>
          <p className="soft">{inn.has(o.c.id) ? t("In the plan") + "." : co.shortfall(o, plan)}</p></> : <p className="soft">{t("Point at a dot, or type a creator's number, to see who it is.")}</p>}
        <form onSubmit={(e) => { e.preventDefault(); const q = new FormData(e.currentTarget).get("who")?.toString().toUpperCase().replace(/^C?\s*/, "C") ?? ""; if (co.pl.byId.has(q)) { if (inn.has(q)) onChoose(q); else onTry(q); setId(q); } }}>
          <input name="who" aria-label={t("Creator number")} placeholder={plan.options[0]?.c.id} defaultValue={o?.c.id} key={o?.c.id} inputMode="text" />
          <button className="plain" disabled={busy}>{!o || inn.has(o.c.id) ? t("Show them") : t("Try them anyway")}</button>
        </form>
      </div>
    </div>
  );
}

/** Each topic's share of uploads, and Trend Scout's forecast for the next six weeks. */
export function Trends({ plan, colleague: co, colour }: { plan: Plan; colleague: Colleague; colour: (topic: number) => string }) {
  const ids = Object.entries(plan.brief.topics).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id]) => co.pl.topicIndex[id]), used = new Set(plan.picks.map((p) => p.topic));
  const r = co.pl.intel.meta.reports.trend;
  return (
    <>
      <div className="trends">{ids.map((i) => {
        const tr = co.trend(i), base = tr.share.slice(-4).reduce((s, x) => s + x, 0) / 4, W = 260, H = 84, all = [...tr.share, base * (1 + tr.low), base * (1 + tr.high)], lo = Math.min(...all), hi = Math.max(...all);
        const X = (k: number) => 4 + (k / 46) * (W - 8), Y = (v: number) => 8 + (H - 16) * (1 - (v - lo) / (hi - lo || 1)), end = X(45), now = X(39);
        return (
          <figure key={i} style={{ color: used.has(i) ? colour(i) : "var(--soft)" }}>
            <figcaption><b>{capital(co.topic(i))}</b><span>{Math.abs(tr.growth) < 0.005 ? t("steady") : signed(tr.growth)}</span></figcaption>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${capital(co.topic(i))}: ${signed(tr.growth)} (${signed(tr.low)} ${signed(tr.high)})`}>
              <path d={tr.share.map((v, k) => `${k ? "L" : "M"}${X(k).toFixed(1)},${Y(v).toFixed(1)}`).join("")} className="past" />
              {[0, 0.17, 0.33, 0.5, 0.67, 0.83, 1].map((k) => <path key={k} d={`M${now},${Y(base)}L${end},${Y(base * (1 + tr.low + (tr.high - tr.low) * k))}`} className="fan" />)}
              <circle cx={end} cy={Y(base * (1 + tr.growth))} r={3.5} fill="currentColor" />
            </svg>
            <p className="soft">{t("Likely between {a} and {b}", { a: signed(tr.low), b: signed(tr.high) })}</p>
          </figure>
        );
      })}</div>
      <p className="soft">{t("Forty weeks of each topic's share of uploads, then the next six. In testing the direction was right {p} of the time, so treat this as a nudge.", { p: percent(r.direction_right) })}</p>
    </>
  );
}

export type Version = { brief: Brief; plan: Plan; said: string };

/** Every version so far, side by side. */
export function Versions({ all, now, onBack, busy }: { all: Version[]; now: number; onBack: (i: number) => void; busy: boolean }) {
  const best = Math.max(...all.map((v) => v.plan.total.mid / Math.max(v.plan.spend, 1)));
  return (
    <div className="scroll"><table className="versions">
      <thead><tr><th>{t("What you said")}</th><th>{t("Budget")}</th><th>{t("Creators")}</th><th>{t("Expected")}</th><th>{t("Range")}</th><th>{t("Per thousand")}</th><th /></tr></thead>
      <tbody>{all.map((v, i) => { const r = v.plan.total; return (
        <tr key={i} className={i === now ? "now" : ""}><td>{v.said}</td><td>{money(v.brief.budget)}</td><td>{v.plan.picks.length}</td><td>{count(r.mid)} {what(v.brief)}</td><td>{r.high > r.low * 1.01 ? `${count(r.low)} – ${count(r.high)}` : "–"}</td>
          <td>{r.mid ? rupees(v.plan.spend / (r.mid / 1000)) : "–"}{all.length > 1 && r.mid / Math.max(v.plan.spend, 1) === best && <small>{t("best value")}</small>}</td>
          <td>{i === now ? t("Showing") : <button className="plain" disabled={busy} onClick={() => onBack(i)}>{t("Use this")}</button>}</td></tr>); })}</tbody>
    </table></div>
  );
}

/** One page for the person who signs off. Only seen when printed or saved as PDF. */
export function Sheet({ plan, colleague: co }: { plan: Plan; colleague: Colleague }) {
  const b = plan.brief, w = what(b);
  return (
    <article className="sheet" aria-hidden="true">
      <h1>BackRight: {b.product || t("your launch")}</h1>
      <p className="lead">{co.opening(plan)}</p>
      <p>{t("Budget")}: {rupees(b.budget)}. {t("Spend")}: {rupees(plan.spend)}.</p>
      <table><thead><tr><th>{t("Creators")}</th><th>{t("Posts")}</th><th>{t("Spend")}</th><th>{t("Expected")}</th><th>{t("Range")}</th></tr></thead>
        <tbody>{plan.picks.map((p) => { const r = co.reasons(p, b); return <tr key={p.c.id}><td><b>{p.c.id}</b>, {co.kind(p)}<br />{r.good[0]} {r.unsure[0]}</td><td>{p.posts}</td><td>{rupees(p.spend)}</td><td>{count(p.total.mid)} {w}</td><td>{count(p.total.low)} – {count(p.total.high)}</td></tr>; })}</tbody></table>
      <h2>{t("What could prove me wrong")}</h2><ul>{co.couldBeWrong(plan).map((x) => <li key={x}>{x}</li>)}</ul>
      <h2>{t("What you give up")}</h2><ul>{co.givenUp(plan).map(({ o, why }) => <li key={o.c.id}>{o.c.id}: {why}</li>)}</ul>
    </article>
  );
}

