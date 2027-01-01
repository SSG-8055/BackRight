import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Colleague, what } from "./engine/colleague.ts";
import { capital, count, list, money, percent, plural, rupees } from "./engine/format.ts";
import { Intel } from "./engine/model.ts";
import { defaults, Planner } from "./engine/planner.ts";
import { amounts, apply, type Op } from "./engine/reader.ts";
import { reveal, type Outcomes, type Result } from "./engine/reveal.ts";
import { phrase, understand } from "./engine/talk.ts";
import type { Brief, Creator, Meta, ModelFile, Plan } from "./engine/types.ts";
import { Detail } from "./Detail.tsx";
import { Proof } from "./Proof.tsx";
import { River } from "./River.tsx";

const HUES = ["#c01f74", "#0e7db4", "#b57a00", "#6a55c2", "#2e8b3a"];
const EXAMPLES = [
  "We are launching a sunscreen for college students and we have ₹10 lakh.",
  "Protein bars for people who just joined a gym. 6 lakh, and I can't afford a flop.",
  "New budget earbuds, 15 lakh, I want people talking about them. No gambling channels.",
];

const APPROVED = "Approved. Nothing has been sent to anyone. You can download the plan, or see what these creators' next posts really did.";

type Note = { said: string; reply: string; by: "model" | "rules"; tried?: Brief };
type Step = { brief: Brief; plan: Plan };
type Asked = NonNullable<ReturnType<Colleague["question"]>>;

export function App() {
  const [pl, setPl] = useState<Planner | null>(null);
  const [broken, setBroken] = useState(false);
  const [view, setView] = useState<"plan" | "proof">(location.hash === "#proof" ? "proof" : "plan");

  useEffect(() => {
    const get = (n: string) => fetch(`/data/${n}.json`).then((r) => { if (!r.ok) throw r; return r.json(); });
    Promise.all([get("model"), get("meta"), get("creators")])
      .then(([m, meta, cs]: [ModelFile, Meta, Creator[]]) => setPl(new Planner(new Intel(m, meta), cs)))
      .catch(() => setBroken(true));
    const h = () => { setView(location.hash === "#proof" ? "proof" : "plan"); scrollTo(0, 0); };
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, []);

  if (broken) return <main className="start"><p className="say">The creator data didn't load. Check your connection, then reload the page.</p></main>;
  return (
    <>
      <header className="bar">
        <a className="brand" href="#" onClick={() => setView("plan")}><img src="/icon.svg" alt="" width="26" height="26" />BackRight</a>
        <nav>{view === "proof" ? <a href="#">Back to the plan</a> : <a href="#proof">Can I trust the forecasts?</a>}</nav>
      </header>
      {view === "proof" && pl && <Proof meta={pl.intel.meta} />}
      <div hidden={view === "proof"}><Desk pl={pl} /></div>
    </>
  );
}

function Desk({ pl }: { pl: Planner | null }) {
  const co = useMemo(() => pl && new Colleague(pl), [pl]);
  const [steps, setSteps] = useState<Step[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [busy, setBusy] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [known, setKnown] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<Asked | null>(null);
  const [rival, setRival] = useState<Plan | null>(null);
  const [approved, setApproved] = useState(false);
  const [result, setResult] = useState<{ ours: Result; theirs: Result; rival: Plan } | null>(null);
  const hues = useRef(new Map<number, string>());

  const now = steps.at(-1) ?? null;
  const effects = useMemo(() => (co && now ? co.effects(now.plan) : []), [co, now]);
  const colour = useCallback((t: number) => {
    const m = hues.current;
    if (!m.has(t)) m.set(t, HUES[m.size] ?? "#5b6478");
    return m.get(t)!;
  }, []);

  const land = (brief: Brief, answered = known) => {
    const plan = pl!.plan(brief);
    setSteps((s) => [...s, { brief, plan }]);
    setRival(null);
    setAsk(null);
    // find the next question after the plan is on screen
    setTimeout(() => setAsk(co!.question(plan, answered)), 900);
    return plan;
  };

  async function handle(said: string, given?: Op[]) {
    if (!pl || !co || busy || !said.trim()) return;
    const meta = pl.intel.meta;
    setBusy(now ? "Working it through" : "Reading your brief");
    const { ops, by } = given ? { ops: given, by: "rules" as const } : await understand(said, meta, now?.plan ?? null, chosen);
    const seen = new Set([...known, ...ops.map((o) => o.op)]);
    setKnown(seen);
    const note = (reply: string, extra: Partial<Note> = {}) => setNotes((n) => [...n, { said, reply, by, ...extra }]);

    if (!now) {
      const brief = apply({ ...structuredClone(defaults), text: said, product: "" }, ops);
      if (!Object.keys(brief.topics).length) {
        note("I can't tell who this is for yet. What are you selling, and who should buy it?");
        return setBusy("");
      }
      const plan = land(brief, seen);
      note(co.opening(plan) + (ops.some((o) => o.op === "budget") ? "" : ` You didn't mention a budget, so I assumed ${rupees(brief.budget)}.`));
      return setBusy("");
    }

    const { brief, plan } = now;
    const reply = async (draft: string, extra: Partial<Note> = {}) => {
      const p = given ? { text: draft, by: "rules" as const } : await phrase(said, draft, facts(co, plan));
      setNotes((n) => [...n, { said, reply: p.text, by: p.by, ...extra }]);
      setBusy("");
    };
    const o = ops[0];
    if (!ops.length)
      return reply("That wouldn't change the plan, as far as I can tell. You can change the budget, the topics, how careful I am, or ask about any creator by their number.");
    if (o.op === "undo") {
      if (steps.length < 2) return reply("There is nothing to undo yet.");
      setSteps((s) => s.slice(0, -1)); setApproved(false); setResult(null);
      return reply("Back to the previous plan.");
    }
    if (o.op === "approve") { approve(); setBusy(""); return note(APPROVED); }
    if (o.op === "why_not") {
      const w = co.whyNot(plan, o.id);
      return reply(w.text, w.tried ? { tried: w.tried.brief } : {});
    }
    if (o.op === "why") {
      setChosen(o.id);
      const p = plan.picks.find((x) => x.c.id === o.id);
      if (!p) { const w = co.whyNot(plan, o.id); return reply(w.text, w.tried ? { tried: w.tried.brief } : {}); }
      const r = co.reasons(p, brief);
      return reply(`Back ${o.id} for ${plural(p.posts, "post")}. ${[...r.good, ...r.unsure].join(" ")}`);
    }
    if (o.op === "compare" || o.op === "why_not_famous") {
      const m = pl.mostFollowed(brief);
      setRival(m);
      const d = plan.total.mid / Math.max(1, m.total.mid) - 1;
      return reply(`Buying the most-followed creators on these topics gets you ${plural(m.picks.length, "creator")} for ${money(m.spend)}: ${list(m.picks.slice(0, 4).map((p) => p.c.id))}. I'd expect around ${count(m.total.mid)} ${what(brief)} from them, against ${count(plan.total.mid)} from this plan${d > 0 ? `, which is ${d >= 1 ? `${(d + 1).toFixed(1)} times as many` : `${percent(d)} more`}` : ""}.`);
    }
    if (o.op === "doubt") return reply(`My 80% range is ${count(plan.total.low)} to ${count(plan.total.high)} ${what(brief)}, so about one time in five the result lands outside it. ${co.couldBeWrong(plan)[0] ?? ""}`);

    const next = land(apply(brief, ops), seen);
    setApproved(false); setResult(null);
    return reply(co.changed(plan, next));
  }

  const edit = (ops: Op[], said: string) => handle(said, ops);
  const approve = () => { setApproved(true); setChosen(null); setAsk(null); };

  async function fastForward() {
    if (!pl || !now) return;
    setBusy("Opening the real results");
    const later: Outcomes = await fetch("/data/outcomes.json").then((r) => r.json());
    const m = pl.mostFollowed(now.brief);
    setChosen(null);
    setResult({ ours: reveal(now.plan, later, pl), theirs: reveal(m, later, pl), rival: m });
    setBusy("");
    document.querySelector(".river")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (!now || !pl || !co)
    return (
      <main className="start">
        <Guilloche />
        <h1>What are you launching, and what can you spend?</h1>
        <Talk big placeholder="We are launching a sunscreen for college students and we have ₹10 lakh." busy={busy || (pl ? "" : "Loading creators")} onSay={handle} action="Plan it" />
        {notes.length > 0 && <p className="say" role="status">{notes.at(-1)!.reply}</p>}
        <div className="examples">
          <p>Or start from one of these</p>
          {EXAMPLES.map((e) => <button key={e} className="example" disabled={!!busy || !pl} onClick={() => handle(e)}>{e}</button>)}
        </div>
        {pl && <p className="fine">BackRight learned from {count(pl.intel.meta.posts)} real videos by {count(pl.intel.meta.creatorsStudied)} public channels. It plans as if today were {day(pl.intel.meta.today)}, so its forecasts can be checked against what happened next. Creator prices are simulated.</p>}
      </main>
    );

  const { brief, plan } = now, last = notes.at(-1);
  const detail = chosen ? plan.picks.find((p) => p.c.id === chosen) : null;
  const famous = co.givenUp(plan)[0]?.o.c.id;
  const settled = co.settled(plan), given = co.givenUp(plan);
  return (
    <main className="desk">
      <section className="brief" aria-label="Your brief">
        <h1>{co.opening(plan)}</h1>
        <p className="took">
          For {brief.product || "your launch"}, I looked at creators on{" "}
          {Object.entries(brief.topics).sort((a, b) => b[1] - a[1]).map(([id], i) => (
            <span key={id}>{i > 0 && ", "}<button className="token" title="Leave this topic out" disabled={!!busy || Object.keys(brief.topics).length < 2}
              onClick={() => edit([{ op: "drop_topic", id }], `Leave out ${co.topic(pl.topicIndex[id])}`)}>{co.topic(pl.topicIndex[id])}<span aria-hidden="true"> ×</span></button></span>
          ))}
          {assumptions(brief, co)}
          {!notes.some((n) => amounts(n.said).length) && !amounts(brief.text).length && <> You didn't mention a budget, so I assumed <b>{rupees(brief.budget)}</b>.</>}
        </p>
      </section>

      <section className="talkback" aria-live="polite">
        {last && (
          <div className="note">
            {notes.length > 1 && <p className="said">{last.said}</p>}
            {notes.length > 1 && <p className="reply">{last.reply}</p>}
            {last.tried && <button className="plain" onClick={() => { const t = last.tried!; const n = land(t); setNotes((x) => [...x, { said: "Use that version", reply: co.changed(plan, n), by: "rules" }]); }}>Use that version</button>}
          </div>
        )}
        {ask && !approved && (
          <div className="ask">
            <p>{ask.ask}</p>
            <p className="soft">Your answer could move {money(ask.moves)} to different creators.</p>
            <div>{ask.answers.map((a) => (
              <button key={a.say} className="plain" disabled={!!busy} onClick={() => {
                const k = new Set([...known, ask.key]); setKnown(k);
                if (a.ops.length) return handle(`${ask.ask} ${a.say}.`, a.ops);
                setAsk(co.question(plan, k));
                setNotes((n) => [...n, { said: `${ask.ask} ${a.say}.`, reply: "Good, that's what I assumed. The plan stands.", by: "rules" }]);
              }}>{a.say}</button>))}</div>
          </div>
        )}
        {!approved && (
          <div className="tries">
            {[brief.budget > 6e5 ? "Cut the budget to ₹6,00,000" : "What if I had ₹10,00,000?", famous && `Why not ${famous}?`, brief.risk !== "safe" && "Play it safe", "Compare with the most-followed creators"]
              .filter((x): x is string => !!x).map((t) => <button key={t} className="plain" disabled={!!busy} onClick={() => handle(t)}>{t}</button>)}
            {steps.length > 1 && <button className="plain" disabled={!!busy} onClick={() => handle("Undo", [{ op: "undo" }])}>Undo</button>}
          </div>
        )}
      </section>

      <div className={"stage" + (detail ? " open" : "")}>
        <River plan={plan} colleague={co} colour={colour} chosen={chosen} onChoose={setChosen} result={result?.ours ?? null} />
        {detail && <Detail key={detail.c.id} pick={detail} plan={plan} colleague={co} colour={colour(detail.topic)} busy={!!busy} onClose={() => setChosen(null)} onEdit={edit} />}
      </div>

      {result && <Verdict r={result} plan={plan} meta={pl.intel.meta} />}
      {rival && !result && (
        <section className="rival">
          <h2>The usual way, for the same money</h2>
          <p>{list(rival.picks.map((p) => `${p.c.id} (${count(p.c.subs)} followers, ${money(p.price)})`))}. Expected: {count(rival.total.mid)} {what(brief)}, against {count(plan.total.mid)} for this plan.</p>
        </section>
      )}

      <div className="reasons">
        {settled.length > 0 && (
          <section>
            <h2>Where the evidence disagreed</h2>
            {settled.map((s) => <div key={s.id} className="point"><h3>{s.title}</h3><p>{s.text}</p></div>)}
          </section>
        )}
        <section>
          <h2>What each agent changed</h2>
          {effects.map((e) => <div key={e.name} className="point"><h3>{e.name}</h3><p>{e.text}</p></div>)}
        </section>
        <section>
          <h2>What you give up</h2>
          {given.map(({ o, why }) => (
            <div key={o.c.id} className="point"><h3>{o.c.id}, {count(o.c.subs)} followers</h3><p>{why}</p>
              <button className="plain" disabled={!!busy} onClick={() => handle(`Why not ${o.c.id}?`)}>Try them anyway</button></div>
          ))}
        </section>
        <section>
          <h2>What could prove me wrong</h2>
          <ul>{co.couldBeWrong(plan).map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
      </div>

      <section className="dock">
        <Talk placeholder="Question it or change it" busy={busy} onSay={handle} action="Send" />
        {!approved
          ? <button className="main go" disabled={!!busy || !plan.picks.length} onClick={() => { approve(); setNotes((n) => [...n, { said: "Approve", reply: APPROVED, by: "rules" }]); }}>Approve {money(plan.spend)}</button>
          : !result && <button className="main go" disabled={!!busy} onClick={fastForward}>See what really happened</button>}
        {approved && <button className="plain" onClick={() => save(plan, co, notes)}>Download the plan</button>}
        {result && <button className="plain" onClick={() => { setSteps([]); setNotes([]); setApproved(false); setResult(null); setKnown(new Set()); setChosen(null); setRival(null); hues.current.clear(); scrollTo(0, 0); }}>Start another</button>}
      </section>
      <p className="fine">Creator names are hidden and prices are simulated. Forecasts are for sponsored posts, planned as if today were {day(pl.intel.meta.today)}.</p>
    </main>
  );
}

function Verdict({ r, plan, meta }: { r: { ours: Result; theirs: Result; rival: Plan }; plan: Plan; meta: Meta }) {
  const w = what(plan.brief), { ours, theirs } = r, d = ours.got / Math.max(theirs.got, 1) - 1, top = Math.max(ours.got, theirs.got, 1);
  const inRange = ours.got >= plan.total.low && ours.got <= plan.total.high;
  return (
    <section className="verdict" aria-live="polite">
      <h2>{ours.unposted ? "What those creators' real posts did" : `Your plan's posts really got ${count(ours.got)} ${w}`}</h2>
      <p>
        I forecast {count(plan.total.low)} to {count(plan.total.high)}, so the total landed {inRange ? "inside" : ours.got < plan.total.low ? "below" : "above"} my range.{" "}
        {ours.inside} of {plural(ours.counted, "post")} landed inside their own range.{ours.unposted ? ` ${plural(ours.unposted, "planned post")} had no real post to match, so that money stays unspent.` : ""}
      </p>
      <div className="duel" role="img" aria-label={`This plan ${count(ours.got)}, most-followed creators ${count(theirs.got)}`}>
        <span>This plan</span><i style={{ width: `${(100 * ours.got) / top}%` }} /><b>{count(ours.got)}</b>
        <span>Most-followed creators</span><i className="them" style={{ width: `${(100 * theirs.got) / top}%` }} /><b>{count(theirs.got)}</b>
      </div>
      <p>{d >= 0 ? `That is ${d >= 1 ? `${(d + 1).toFixed(1)} times what` : `${percent(d)} more than`} the most-followed creators got` : `The most-followed creators would have done better this time, by ${percent(theirs.got / Math.max(ours.got, 1) - 1)}`}, spending {money(ours.spent)} here and {money(theirs.spent)} there at the same assumed prices. One plan proves little, so <a href="#proof">see how this holds up over many plans</a>.</p>
      <p className="soft">Each planned post is matched to that creator's next real video after {day(meta.today)}. Those videos were not ads for you, so treat this as a test of the forecast, not of a real campaign.</p>
    </section>
  );
}

function Talk({ big, placeholder, busy, onSay, action }: { big?: boolean; placeholder: string; busy: string; onSay: (t: string) => void; action: string }) {
  const [text, setText] = useState(""), [hearing, setHearing] = useState(false);
  const Speech = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const send = () => { if (text.trim() && !busy) { onSay(text.trim()); setText(""); } };
  const listen = () => {
    const s = new Speech();
    s.lang = "en-IN"; s.interimResults = true;
    s.onresult = (e: any) => setText([...e.results].map((r: any) => r[0].transcript).join(""));
    s.onend = () => setHearing(false); s.onerror = () => setHearing(false);
    setHearing(true); s.start();
  };
  return (
    <form className={"talk" + (big ? " big" : "")} onSubmit={(e) => { e.preventDefault(); send(); }}>
      <textarea aria-label={placeholder} rows={big ? 3 : 1} value={text} placeholder={busy && !big ? busy + "…" : placeholder} autoFocus={big}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
      <div>
        {Speech && <button type="button" className={"plain mic" + (hearing ? " live" : "")} onClick={listen} disabled={hearing}>{hearing ? "Listening" : "Speak"}</button>}
        <button className="main" disabled={!!busy || !text.trim()}>{busy && big ? busy : action}</button>
      </div>
    </form>
  );
}

/** Rosette of the kind printed on banknotes. */
function Guilloche() {
  const d = useMemo(() => Array.from({ length: 22 }, (_, k) => "M" + Array.from({ length: 241 }, (_, i) => {
    const a = (i / 240) * 2 * Math.PI, r = 150 + 92 * Math.sin(6 * a + k * 0.29) * Math.cos(k * 0.07) + k * 5.5;
    return `${(400 + 1.5 * r * Math.cos(a)).toFixed(1)},${(300 + r * Math.sin(a)).toFixed(1)}`;
  }).join("L")).join(""), []);
  return <svg className="rosette" viewBox="0 0 800 600" aria-hidden="true"><path d={d} /></svg>;
}

function assumptions(b: Brief, co: Colleague) {
  const s: string[] = [b.goal === "views" ? "to be seen by the most suitable people" : "to get people reacting"];
  if (b.risk === "safe") s.push("playing it safe");
  if (b.risk === "bold") s.push("aiming for the high end");
  if (b.size !== "any") s.push(b.size === "small" ? "using smaller creators" : "using bigger creators");
  if (b.india) s.push("favouring creators who post about India");
  if (b.format) s.push(`leaning on ${co.pl.intel.meta.formats[co.pl.formatIndex[b.format]].label}`);
  if (b.avoid.length) s.push(`avoiding ${list(b.avoid.map((a) => (co.pl.topicIndex[a] !== undefined ? co.topic(co.pl.topicIndex[a]) : a)))}`);
  return <>, {list(s)}.</>;
}

function facts(co: Colleague, plan: Plan): string[] {
  const b = plan.brief;
  return [
    `Budget ${rupees(b.budget)}, spend ${rupees(plan.spend)}. Expected ${count(plan.total.mid)} ${what(b)}, 80% range ${count(plan.total.low)} to ${count(plan.total.high)}.`,
    ...plan.picks.map((p) => { const r = co.reasons(p, b); return `${p.c.id}: ${plural(p.posts, "post")}, ${co.kind(p)}, ${rupees(p.spend)} in total, ${count(p.c.subs)} followers, ${count(p.perPost.low)} to ${count(p.perPost.high)} ${what(b)} a post. ${[...r.good, ...r.unsure].join(" ")}`; }),
    ...co.givenUp(plan).map((g) => `Left out ${g.o.c.id}: ${g.why}`), ...co.couldBeWrong(plan),
    "Creator prices are simulated. Creator names are hidden.",
  ];
}

export const day = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

function save(plan: Plan, co: Colleague, notes: Note[]) {
  const b = plan.brief, w = what(b), q = (s: unknown) => `"${String(s).replace(/"/g, '""')}"`;
  const rows = [
    ["Creator", "What to make", "Posts", "Price per post (simulated)", "Spend", `Low ${w}`, `Likely ${w}`, `High ${w}`, "Why", "Watch out for"],
    ...plan.picks.map((p) => { const r = co.reasons(p, b); return [p.c.id, capital(co.kind(p)), p.posts, p.price, p.spend, Math.round(p.total.low), Math.round(p.total.mid), Math.round(p.total.high), r.good.join(" "), r.unsure.join(" ")]; }),
    ["Total", "", plan.picks.reduce((s, p) => s + p.posts, 0), "", plan.spend, Math.round(plan.total.low), Math.round(plan.total.mid), Math.round(plan.total.high), "", ""],
    [], ["Your brief", b.text], ["Budget", b.budget], ...co.couldBeWrong(plan).map((x) => ["Could prove this wrong", x]),
    [], ["What you said", "What changed"], ...notes.slice(1).map((n) => [n.said, n.reply]),
  ];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" }));
  a.download = "backright-plan.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
