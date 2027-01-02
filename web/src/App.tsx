import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Colleague, what } from "./engine/colleague.ts";
import { Backdrop, engrave, strike } from "./Backdrop.tsx";
import { capital, count, day, list, money, percent, rupees, solid } from "./engine/format.ts";
import { language, LANGUAGES, locale, rightToLeft, speak, t } from "./engine/i18n.ts";
import { Intel } from "./engine/model.ts";
import { defaults, MOST_BUDGET, Planner, unhurried, type Needed } from "./engine/planner.ts";
import { apply, cashIn, target, type Op } from "./engine/reader.ts";
import { reveal, type Outcomes, type Result } from "./engine/reveal.ts";
import { phrase, understand } from "./engine/talk.ts";
import { inEnglish } from "./engine/words.ts";
import type { Agent, Brief, Creator, Meta, ModelFile, Plan } from "./engine/types.ts";
import { Detail } from "./Detail.tsx";
import { Intro } from "./Intro.tsx";
import { Calendar, Controls, CreatorMap, Curve, Panel, Promise_, Sheet, StandIns, Stress, Target, Trends, Versions, type Version } from "./Panels.tsx";
import { Proof } from "./Proof.tsx";
import { River } from "./River.tsx";
import { SECTIONS, Sidebar, type Section } from "./Sidebar.tsx";
import { fromLink, linkTo, recall, remember, trusted, type Saved } from "./store.ts";

const HUES = ["var(--h1)", "var(--h2)", "var(--h3)", "var(--h4)", "var(--h5)"];
/** What each example shows, the English the planner reads, and what it is selling. */
const EXAMPLES: [said: string, product: string][] = [
  ["We are launching a sunscreen for college students and we have ₹10 lakh.", "sunscreen"],
  ["Protein bars for people who just joined a gym. 6 lakh, and I can't afford a flop.", "protein bars"],
  ["New budget earbuds, 15 lakh, I want people talking about them. No gambling channels.", "budget earbuds"],
  ["We are launching a budget smartphone for cricket fans. 25 lakh, go bold.", "budget smartphone"],
  ["We are launching travel backpacks for students. 5 lakh, smaller creators only.", "travel backpacks"],
  ["We are launching an investing app for people in India. 20 lakh, play it safe.", "investing app"],
  ["We are promoting dog food to new pet owners. 4 lakh, I want likes.", "dog food"],
  ["We are launching an electric scooter in India. 50 lakh, bigger creators only.", "electric scooter"],
  ["We are launching a shampoo. I need 50 lakh views. What would it cost?", "shampoo"],
];

type Note = { said: string; reply: string; by: "model" | "rules"; tried?: Brief };
type Asked = NonNullable<ReturnType<Colleague["question"]>>;
type Theme = "light" | "dark";

export function App() {
  const [pl, setPl] = useState<Planner | null>(null);
  const [broken, setBroken] = useState(false);
  const [view, setView] = useState<"plan" | "proof">(location.hash === "#proof" ? "proof" : "plan");
  const [lang, setLang] = useState("en"), [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme as Theme) ?? "light");
  const [moving, setMoving] = useState(() => recall("moving", !matchMedia("(prefers-reduced-motion: reduce)").matches));
  const [intro, setIntro] = useState(() => location.hash !== "#proof"), [menu, setMenu] = useState(false), [desk, setDesk] = useState(false);

  const choose = (next: string) => speak(next).then(() => {
    document.documentElement.lang = next; document.documentElement.dir = rightToLeft() ? "rtl" : "ltr";
    remember("language", next); setLang(next);
  }, () => setLang(language()));
  useEffect(() => {
    const own = navigator.language.slice(0, 2), want = recall("language", "");
    if (want || LANGUAGES.some(([c]) => c === own)) choose(want || own);
    const get = (n: string) => fetch(`/data/${n}.json`).then((r) => { if (!r.ok) throw r; return r.json(); });
    Promise.all([get("model"), get("meta"), get("creators")])
      .then(([m, meta, cs]: [ModelFile, Meta, Creator[]]) => setPl(new Planner(new Intel(m, meta), cs)))
      .catch(() => setBroken(true));
    const h = () => { setView(location.hash === "#proof" ? "proof" : "plan"); scrollTo(0, 0); };
    addEventListener("hashchange", h);
    return () => removeEventListener("hashchange", h);
  }, []);
  const flip = () => { const next = theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = next; remember("theme", next); setTheme(next); };

  if (broken) return <main className="start"><p className="say">{t("The creator data didn't load. Check your connection, then reload the page.")}</p></main>;
  return (
    <>
      {intro && <Intro key={lang + theme} onDone={() => setIntro(false)} />}
      <Backdrop moving={moving && !intro} theme={theme} />
      <header className="bar" inert={intro}>
        <a className="brand" href="#" onClick={() => setView("plan")}><img src="/icon.svg" alt="" width="26" height="26" />BackRight</a>
        <nav>
          {view === "proof" ? <a href="#">{t("Back to the plan")}</a> : <a href="#proof">{t("Can I trust the forecasts?")}</a>}
          <button className="link" onClick={() => setIntro(true)}>{t("Watch the intro")}</button>
          <label className="tongue"><span className="hide">{t("Language")}</span>
            <select value={lang} onChange={(e) => choose(e.target.value)}>{LANGUAGES.map(([c, name]) => <option key={c} value={c} lang={c}>{name}</option>)}</select></label>
          <button className="theme" aria-pressed={moving} aria-label={t("Moving background")} title={t("Moving background")} onClick={() => { remember("moving", !moving); setMoving(!moving); }}><svg viewBox="0 0 24 24" aria-hidden="true">{moving
            ? <path d="M3 8c3-4 6-4 9 0s6 4 9 0M3 16c3-4 6-4 9 0s6 4 9 0" /> : <path d="M3 8h18M3 16h18" />}</svg></button>
          <button className="theme" onClick={flip} aria-label={theme === "dark" ? t("Use light mode") : t("Use dark mode")}><svg viewBox="0 0 24 24" aria-hidden="true">{theme === "dark"
            ? <><circle cx="12" cy="12" r="4.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" /></> : <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />}</svg></button>
          {desk && view === "plan" && <button className="plain options" aria-expanded={menu} onClick={() => setMenu(!menu)}>{t("Options")}</button>}
        </nav>
      </header>
      {view === "proof" && pl && <Proof meta={pl.intel.meta} />}
      <div hidden={view === "proof"} inert={intro}><Desk pl={pl} lang={lang} menu={menu} onMenu={setMenu} onDesk={setDesk} /></div>
    </>
  );
}

function Desk({ pl, lang, menu, onMenu, onDesk }: { pl: Planner | null; lang: string; menu: boolean; onMenu: (open: boolean) => void; onDesk: (on: boolean) => void }) {
  const co = useMemo(() => pl && new Colleague(pl), [pl]);
  const [steps, setSteps] = useState<Version[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [busy, setBusy] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [known, setKnown] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<Asked | null>(null);
  const [rival, setRival] = useState<Plan | null>(null);
  const [approved, setApproved] = useState(false);
  const [result, setResult] = useState<{ ours: Result; theirs: Result; rival: Plan } | null>(null);
  const [showing, setShowing] = useState(0), [told, setTold] = useState("");
  const [shown, setShown] = useState<Section[]>(() => { const hidden = recall<Section[]>("hidden", []); return SECTIONS.map(([id]) => id).filter((id) => !hidden.includes(id)); });
  const [saved, setSaved] = useState<Saved[]>(() => recall("plans", []));
  const hues = useRef(new Map<number, string>());

  const now = steps[showing] ?? null;
  useEffect(() => onDesk(!!now), [!!now]);
  const effects = useMemo(() => (co && now ? co.effects(now.plan) : []), [co, now, lang]);
  const colour = useCallback((t: number) => {
    const m = hues.current;
    if (!m.has(t)) m.set(t, HUES[m.size] ?? "var(--soft)");
    return m.get(t)!;
  }, []);

  useEffect(() => engrave(now && now.plan.picks.map((p) => ({ share: p.spend, hue: colour(p.topic) }))), [now]);
  useEffect(() => { if (approved) strike(); }, [approved]);

  const land = (brief: Brief, said: string, answered = known) => {
    const plan = pl!.plan(brief);
    setSteps([...steps, { brief, plan, said }]);
    setShowing(steps.length);
    setRival(null);
    setAsk(null);
    // find the next question after the plan is on screen
    setTimeout(() => setAsk(co!.question(plan, answered)), 900);
    return plan;
  };

  async function handle(said: string, given?: Op[]) {
    if (!pl || !co || busy || !said.trim()) return;
    const meta = pl.intel.meta;
    setBusy(now ? t("Working it through") : t("Reading your brief"));
    const { ops, by } = given ? { ops: given, by: "rules" as const } : await understand(said, meta, now?.plan ?? null, chosen);
    const seen = new Set([...known, ...ops.map((o) => o.op)]);
    setKnown(seen);
    const note = (reply: string, extra: Partial<Note> = {}) => setNotes((n) => [...n, { said, reply, by, ...extra }]);

    if (!now) {
      const brief = apply({ ...structuredClone(defaults), text: said, product: "" }, ops);
      if (!Object.keys(brief.topics).length) {
        note(t("I can't tell who this is for yet. What are you selling, and who should buy it?"));
        return setBusy("");
      }
      const reach = ops.find((x) => x.op === "reach"), paid = ops.some((x) => x.op === "budget");
      if (reach && !paid) {
        // a target and no budget: start from what the target costs
        const found = await unhurried(pl.budgetFor({ ...brief, goal: reach.goal }, reach.value));
        if (found?.plan.picks.length) { land(found.plan.brief, said, seen); note(needs(reach.value, found, co)); return setBusy(""); }
      }
      const plan = land(brief, said, seen);
      note(co.opening(plan));
      return setBusy("");
    }

    const { brief, plan } = now;
    const reply = async (draft: string, extra: Partial<Note> = {}) => {
      const p = given || language() !== "en" ? { text: draft, by: "rules" as const } : await phrase(said, draft, facts(co, plan));
      setNotes((n) => [...n, { said, reply: p.text, by: p.by, ...extra }]);
      setBusy("");
    };
    const o = ops[0];
    if (!ops.length)
      return reply(t("That wouldn't change the plan, as far as I can tell. You can change the budget, the topics, how careful I am, or ask about any creator by their number."));
    if (o.op === "undo") {
      if (!showing) return reply(t("There is nothing to undo yet."));
      back(showing - 1);
      return reply(t("Back to the previous plan."));
    }
    if (o.op === "approve") { approve(); setBusy(""); return note(approvedText()); }
    if (o.op === "why_not") {
      const w = co.whyNot(plan, o.id);
      return reply(w.text, w.tried ? { tried: w.tried.brief } : {});
    }
    if (o.op === "why") {
      setChosen(o.id);
      const p = plan.picks.find((x) => x.c.id === o.id);
      if (!p) { const w = co.whyNot(plan, o.id); return reply(w.text, w.tried ? { tried: w.tried.brief } : {}); }
      const r = co.reasons(p, brief);
      return reply([t("Back {id} for {n:post:posts}.", { id: o.id, n: p.posts }), ...r.good, ...r.unsure].join(" "));
    }
    if (o.op === "compare" || o.op === "why_not_famous") {
      const m = pl.mostFollowed(brief);
      setRival(m);
      const d = plan.total.mid / Math.max(1, m.total.mid);
      return reply(`${t("For the same money, the most-followed creators would be {ids}.", { ids: list(m.picks.slice(0, 4).map((p) => p.c.id)) })} ${t("I'd expect around {a} {w} from them, against {b} from this plan.", { a: count(m.total.mid), b: count(plan.total.mid), w: what(brief) })}${d >= 1.5 ? " " + t("That is {x} times as many.", { x: d.toFixed(1) }) : ""}`);
    }
    const reach = ops.find((x) => x.op === "reach");
    if (reach) {
      const found = await unhurried(pl.budgetFor({ ...brief, goal: reach.goal }, reach.value));
      if (!found) return setBusy("");
      return reply(needs(reach.value, found, co), found.met ? { tried: found.plan.brief } : {});
    }
    if (o.op === "doubt") return reply(`${t("My 80% range is {a} to {b} {w}, so about one time in five the result lands outside it.", { a: count(plan.total.low), b: count(plan.total.high), w: what(brief) })} ${co.couldBeWrong(plan)[0] ?? ""}`);

    const next = land(apply(brief, ops), said, seen);
    setApproved(false); setResult(null);
    return reply(co.changed(plan, next));
  }

  const edit = (ops: Op[], said: string) => handle(said, ops);
  const back = (i: number) => { setShowing(i); setApproved(false); setResult(null); setRival(null); setAsk(null); setChosen(null); };
  const approvedText = () => t("Approved. Nothing has been sent to anyone. You can download the plan, or see what these creators' next posts really did.");
  const start = (brief: Brief, said: string) => { hues.current.clear(); setApproved(false); setResult(null); setChosen(null); const plan = land(brief, said, known); setNotes([{ said, reply: co!.opening(plan), by: "rules" }]); scrollTo(0, 0); };
  const tell = (x: string) => { setTold(x); setTimeout(() => setTold(""), 3500); };
  const keep = (next: Saved[]) => { setSaved(next); remember("plans", next); };
  useEffect(() => { const b = pl && co && fromLink(pl); if (b) { start(b, t("Opened from a link")); history.replaceState(null, "", location.pathname); } }, [pl, co]);
  const approve = () => { setApproved(true); setChosen(null); setAsk(null); };

  async function fastForward() {
    if (!pl || !now) return;
    setBusy(t("Opening the real results"));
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
        <h1>{t("What are you launching, and what can you spend?")}</h1>
        <Talk big placeholder={t(EXAMPLES[0][0])} busy={busy || (pl ? "" : t("Loading creators"))} onSay={handle} action={t("Plan it")} />
        {notes.length > 0 && <p className="say" role="status">{notes.at(-1)!.reply}</p>}
        <div className="examples cases">
          <p>{t("Or start from one of these")}</p>
          {EXAMPLES.map(([e, product]) => <button key={e} className="example" disabled={!!busy || !pl} onClick={() => example(e, product)}>{t(e)}</button>)}
        </div>
        {saved.length > 0 && <div className="examples"><p>{t("Saved plans")}</p>{saved.slice(0, 3).map((s) => <button key={s.at} className="example" disabled={!pl} onClick={() => reopen(s)}>{s.name || t("Untitled plan")}, {money(s.brief.budget)}</button>)}</div>}
        {pl && <p className="fine">{t("BackRight learned from {n} real videos by {c} public channels. It plans as if today were {day}, so its forecasts can be checked against what happened next. Creator prices are simulated.", { n: count(pl.intel.meta.posts), c: count(pl.intel.meta.creatorsStudied), day: day(pl.intel.meta.today) })}</p>}
      </main>
    );

  const { brief, plan } = now, last = notes.at(-1), off = brief.off ?? [];
  const detail = chosen ? plan.picks.find((p) => p.c.id === chosen) : null;
  const settled = co.settled(plan), given = co.givenUp(plan), famous = given[0]?.o.c.id, on = (s: Section) => shown.includes(s), title = (s: Section) => t(SECTIONS.find(([id]) => id === s)![1]);
  const flipAgent = (agent: Agent) => edit([{ op: "agent", id: agent, on: off.includes(agent) }], `${{ trend: "Trend Scout", intel: "Influencer Intel", audit: "Campaign Auditor" }[agent]}: ${off.includes(agent) ? t("on") : t("off")}`);
  const say = () => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance([co.opening(plan), ...plan.picks.slice(0, 3).map((p) => `${p.c.id}. ${co.reasons(p, brief).good[0]}`), co.couldBeWrong(plan)[0]].join(" ")); u.lang = locale().split("-u-")[0]; speechSynthesis.speak(u); };
  const acts: [string, () => void][] = [
    [t("Save this plan"), () => { keep([{ at: Date.now(), name: brief.product, brief }, ...saved].slice(0, 12)); tell(t("Saved on this device")); }],
    [t("Copy a link to it"), () => navigator.clipboard.writeText(linkTo(brief)).then(() => tell(t("Link copied. Anyone who opens it sees this plan.")), () => tell(t("Your browser blocked copying.")))],
    [t("Print or save as PDF"), () => print()],
    [t("Download the plan"), () => save(plan, co, notes)],
    ...("speechSynthesis" in window ? [[t("Read it to me"), say] as [string, () => void]] : []),
    [t("Start another"), fresh],
  ];
  return (
    <div className="frame">
      <Sidebar open={menu} shown={shown} onShow={(s) => { const next = on(s) ? shown.filter((x) => x !== s) : [...shown, s]; setShown(next); remember("hidden", SECTIONS.map(([id]) => id).filter((id) => !next.includes(id))); }} off={off} onAgent={flipAgent} busy={!!busy}
        saved={saved} onOpen={reopen} onForget={(s) => keep(saved.filter((x) => x !== s))} acts={acts} onClose={() => onMenu(false)} />
      <main className="desk" key={lang}>
        <section className="brief" id="plan" aria-label={t("The plan")}>
          <h1>{co.opening(plan)}</h1>
          <p className="took">
            {t("For {product}, I looked at creators on:", { product: brief.product || t("your launch") })}{" "}
            {Object.entries(brief.topics).sort((a, b) => b[1] - a[1]).map(([id]) => (
              <button key={id} className="token" aria-label={t("Leave out {topic}", { topic: co.topic(pl.topicIndex[id]) })} disabled={!!busy || Object.keys(brief.topics).length < 2}
                onClick={() => edit([{ op: "drop_topic", id }], t("Leave out {topic}", { topic: co.topic(pl.topicIndex[id]) }))}>{co.topic(pl.topicIndex[id])}<span aria-hidden="true"> ×</span></button>
            ))}{" "}
            {assumptions(brief, co)}
            {!given_(notes) && !target(inEnglish(steps[0].said)) && !cashIn(inEnglish(brief.text)).length && steps[0].brief.budget === brief.budget && <> {t("You didn't mention a budget, so I assumed {m}.", { m: rupees(brief.budget) })}</>}
          </p>
        </section>

        {on("controls") && <section id="controls" className="panel" aria-label={title("controls")}><Controls brief={brief} busy={!!busy} onEdit={edit} /></section>}

        <section className="talkback" aria-live="polite">
          {last && (notes.length > 1 || target(inEnglish(last.said))) && (
            <div className="note">
              <p className="said">{last.said}</p>
              <p className="reply">{last.reply}</p>
              {last.tried && <button className="plain" onClick={() => { const n = land(last.tried!, t("Use that version")); setApproved(false); setResult(null); setNotes((x) => [...x, { said: t("Use that version"), reply: co.changed(plan, n), by: "rules" }]); }}>{t("Use that version")}</button>}
            </div>
          )}
          {ask && !approved && (
            <div className="ask">
              <p>{ask.ask}</p>
              <p className="soft">{t("Your answer could move {m} to different creators.", { m: money(ask.moves) })}</p>
              <div>{ask.answers.map((a) => (
                <button key={a.say} className="plain" disabled={!!busy} onClick={() => {
                  const k = new Set([...known, ask.key]); setKnown(k);
                  if (a.ops.length) return handle(`${ask.ask} ${a.say}.`, a.ops);
                  setAsk(co.question(plan, k));
                  setNotes((n) => [...n, { said: `${ask.ask} ${a.say}.`, reply: t("Good, that's what I assumed. The plan stands."), by: "rules" }]);
                }}>{a.say}</button>))}</div>
            </div>
          )}
          {!approved && (
            <div className="tries">
              {famous && <button className="plain" disabled={!!busy} onClick={() => edit([{ op: "why_not", id: famous }], t("Why not {id}?", { id: famous }))}>{t("Why not {id}?", { id: famous })}</button>}
              <button className="plain" disabled={!!busy} onClick={() => edit([{ op: "compare" }], t("Compare with the most-followed creators"))}>{t("Compare with the most-followed creators")}</button>
              <button className="plain" disabled={!!busy} onClick={() => edit([{ op: "doubt" }], t("How sure are you?"))}>{t("How sure are you?")}</button>
              {showing > 0 && <button className="plain" disabled={!!busy} onClick={() => edit([{ op: "undo" }], t("Undo"))}>{t("Undo")}</button>}
            </div>
          )}
        </section>

        <div className={"stage" + (detail ? " open" : "")} dir="ltr">
          <River plan={plan} colleague={co} colour={colour} chosen={chosen} onChoose={setChosen} result={result?.ours ?? null} />
          {detail && <Detail key={detail.c.id} pick={detail} plan={plan} colleague={co} colour={colour(detail.topic)} busy={!!busy} onClose={() => setChosen(null)} onEdit={edit} />}
        </div>

        {result && <Verdict r={result} plan={plan} meta={pl.intel.meta} />}
        {rival && !result && (
          <section className="rival">
            <h2>{t("The usual way, for the same money")}</h2>
            <p>{list(rival.picks.map((p) => `${solid(p.c.id)} (${t("{n} followers", { n: count(p.c.subs) })}, ${money(p.price)})`))}. {t("Expected: {a} {w}, against {b} for this plan.", { a: count(rival.total.mid), b: count(plan.total.mid), w: what(brief) })}</p>
          </section>
        )}

        {plan.picks.length > 0 && <div className="panels">
          {on("promise") && <Panel id="promise" title={title("promise")}><Promise_ plan={plan} /></Panel>}
          {on("target") && <Panel id="target" title={title("target")}><Target plan={plan} colleague={co} busy={!!busy} onPick={(value) => edit([{ op: "budget", value }], t("Plan with {m}", { m: money(value) }))} /></Panel>}
          {on("curve") && <Panel id="curve" wide title={title("curve")}><Curve plan={plan} colleague={co} busy={!!busy} onPick={(value) => edit([{ op: "budget", value }], t("Plan with {m}", { m: money(value) }))} /></Panel>}
          {on("standins") && <Panel id="standins" wide title={title("standins")}><StandIns plan={plan} colleague={co} /></Panel>}
          {on("stress") && <Panel id="stress" title={title("stress")}><Stress plan={plan} colleague={co} /></Panel>}
          {on("calendar") && <Panel id="calendar" title={title("calendar")}><Calendar plan={plan} colleague={co} /></Panel>}
          {on("evidence") && (
            <div className="reasons wide" id="evidence">
              {settled.length > 0 && <section><h2>{t("Where the evidence disagreed")}</h2>{settled.map((s) => <div key={s.id} className="point"><h3>{s.title}</h3><p>{s.text}</p></div>)}</section>}
              <section><h2>{t("What each agent changed")}</h2>{effects.map((e) => <div key={e.name} className="point"><h3>{e.name}</h3><p>{e.text}</p></div>)}</section>
              <section><h2>{t("What you give up")}</h2>{given.map(({ o, why }) => (
                <div key={o.c.id} className="point"><h3><bdi>{o.c.id}</bdi>, {t("{n} followers", { n: count(o.c.subs) })}</h3><p>{why}</p>
                  <button className="plain" disabled={!!busy} onClick={() => edit([{ op: "why_not", id: o.c.id }], t("Why not {id}?", { id: o.c.id }))}>{t("Try them anyway")}</button></div>))}</section>
              <section><h2>{t("What could prove me wrong")}</h2><ul>{co.couldBeWrong(plan).map((x) => <li key={x}>{x}</li>)}</ul></section>
            </div>
          )}
          {on("creators") && <Panel id="creators" wide title={title("creators")}><CreatorMap plan={plan} colleague={co} colour={colour} chosen={chosen} busy={!!busy} onChoose={(id) => { setChosen(id); document.querySelector(".stage")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} onTry={(id) => edit([{ op: "why_not", id }], t("Why not {id}?", { id }))} /></Panel>}
          {on("trends") && <Panel id="trends" wide title={title("trends")}><Trends plan={plan} colleague={co} colour={colour} /></Panel>}
          {on("versions") && <Panel id="versions" wide title={title("versions")}><Versions all={steps} now={showing} busy={!!busy} onBack={back} /></Panel>}
        </div>}

        <section className="dock">
          <Talk placeholder={t("Question it or change it")} busy={busy} onSay={handle} action={t("Send")} />
          {!approved
            ? <button className="main go" disabled={!!busy || !plan.picks.length} onClick={() => { approve(); setNotes((n) => [...n, { said: t("Approve"), reply: approvedText(), by: "rules" }]); }}>{t("Approve {m}", { m: money(plan.spend) })}</button>
            : !result && <button className="main go" disabled={!!busy} onClick={fastForward}>{t("See what really happened")}</button>}
          {approved && <button className="plain" onClick={() => save(plan, co, notes)}>{t("Download the plan")}</button>}
          {result && <button className="plain" onClick={fresh}>{t("Start another")}</button>}
        </section>
        <p className="fine">{t("Creator names are hidden and prices are simulated. Forecasts are for sponsored posts, planned as if today were {day}.", { day: day(pl.intel.meta.today) })} {t("The pattern behind this page is printed from this plan: one petal for each creator, as wide as their share of the money.")}</p>
      </main>
      <Sheet plan={plan} colleague={co} />
      <p className={"told" + (told ? " on" : "")} role="status">{told}</p>
    </div>
  );

  function fresh() { setSteps([]); setShowing(0); setNotes([]); setApproved(false); setResult(null); setKnown(new Set()); setChosen(null); setRival(null); setAsk(null); hues.current.clear(); onMenu(false); scrollTo(0, 0); }
  function reopen(s: Saved) { const b = trusted(s.brief, pl!); if (b) start(b, s.name || t("Saved plan")); }
  /** Examples are read in English and shown in the manager's language. */
  async function example(e: string, product: string) {
    const ops: Op[] = (await understand(e, pl!.intel.meta, null, null)).ops.filter((o) => o.op !== "product");
    ops.push({ op: "product", value: t(product) });
    handle(t(e), ops);
  }
}

function Verdict({ r, plan, meta }: { r: { ours: Result; theirs: Result; rival: Plan }; plan: Plan; meta: Meta }) {
  const w = what(plan.brief), { ours, theirs } = r, d = ours.got / Math.max(theirs.got, 1) - 1, top = Math.max(ours.got, theirs.got, 1);
  const inRange = ours.got >= plan.total.low && ours.got <= plan.total.high;
  return (
    <section className="verdict" aria-live="polite">
      <h2>{ours.unposted ? t("What those creators' real posts did") : t("Your plan's posts really got {n} {w}", { n: count(ours.got), w })}</h2>
      <p>
        {t("I forecast {a} to {b}.", { a: count(plan.total.low), b: count(plan.total.high) })} {inRange ? t("The total landed inside my range.") : ours.got < plan.total.low ? t("The total landed below my range.") : t("The total landed above my range.")}{" "}
        {t("{k} of {n:post:posts} landed inside their own range.", { k: ours.inside, n: ours.counted })}{ours.unposted ? " " + t("{n:planned post:planned posts} had no real post to match, so that money stays unspent.", { n: ours.unposted }) : ""}
      </p>
      <div className="duel" role="img" aria-label={`${t("This plan")} ${count(ours.got)}, ${t("Most-followed creators")} ${count(theirs.got)}`}>
        <span>{t("This plan")}</span><i style={{ width: `${(100 * ours.got) / top}%` }} /><b>{count(ours.got)}</b>
        <span>{t("Most-followed creators")}</span><i className="them" style={{ width: `${(100 * theirs.got) / top}%` }} /><b>{count(theirs.got)}</b>
      </div>
      <p>{d >= 0.5 ? t("That is {x} times what the most-followed creators got.", { x: (d + 1).toFixed(1) }) : d >= 0 ? t("That is {p} more than the most-followed creators got.", { p: percent(d) }) : t("The most-followed creators would have done better this time, by {p}.", { p: percent(theirs.got / Math.max(ours.got, 1) - 1) })} {t("Spent: {a} here, {b} there, at the same assumed prices.", { a: money(ours.spent), b: money(theirs.spent) })} {t("One plan proves little.")} <a href="#proof">{t("See how this holds up over many plans")}</a></p>
      <p className="soft">{t("Each planned post is matched to that creator's next real video after {day}. Those videos were not ads for you, so treat this as a test of the forecast, not of a real campaign.", { day: day(meta.today) })}</p>
    </section>
  );
}

function Talk({ big, placeholder, busy, onSay, action }: { big?: boolean; placeholder: string; busy: string; onSay: (t: string) => void; action: string }) {
  const [text, setText] = useState(""), [hearing, setHearing] = useState(false);
  const Speech = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  const send = () => { if (text.trim() && !busy) { onSay(text.trim()); setText(""); } };
  const listen = () => {
    const s = new Speech();
    s.lang = locale().split("-u-")[0]; s.interimResults = true;
    s.onresult = (e: any) => setText([...e.results].map((r: any) => r[0].transcript).join(""));
    s.onend = () => setHearing(false); s.onerror = () => setHearing(false);
    setHearing(true); s.start();
  };
  return (
    <form className={"talk" + (big ? " big" : "")} onSubmit={(e) => { e.preventDefault(); send(); }}>
      <textarea aria-label={placeholder} rows={big ? 3 : 1} value={text} placeholder={busy && !big ? busy + "…" : placeholder} autoFocus={big}
        onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
      <div>
        {Speech && <button type="button" className={"plain mic" + (hearing ? " live" : "")} onClick={listen} disabled={hearing}>{hearing ? t("Listening") : t("Speak")}</button>}
        <button className="main" disabled={!!busy || !text.trim()}>{busy && big ? busy : action}</button>
      </div>
    </form>
  );
}

/** What a target costs, or that it is out of reach. */
function needs(goal: number, found: Needed, co: Colleague) {
  const v = { n: count(goal), w: what(found.plan.brief) };
  return found.met ? `${t("{n} {w} needs a budget of about {m}.", { ...v, m: money(found.plan.brief.budget) })} ${co.opening(found.plan)}`
    : t("I can't get to {n} {w} within these limits, even with {m}. Allow more creators, or a larger share for each.", { ...v, m: money(MOST_BUDGET) });
}

const given_ = (notes: Note[]) => notes.some((n) => cashIn(inEnglish(n.said)).length);

function assumptions(b: Brief, co: Colleague) {
  const s: string[] = [b.goal === "views" ? t("Aim: be seen by suitable people") : t("Aim: get people reacting")];
  if (b.risk === "safe") s.push(t("playing it safe"));
  if (b.risk === "bold") s.push(t("aiming for the high end"));
  if (b.size !== "any") s.push(b.size === "small" ? t("smaller creators") : t("bigger creators"));
  if (b.india) s.push(t("India first"));
  if (b.format) s.push(co.format(co.pl.formatIndex[b.format]));
  if (b.avoid.length) s.push(t("avoiding {topics}", { topics: list(b.avoid.map((a) => (co.pl.topicIndex[a] !== undefined ? co.topic(co.pl.topicIndex[a]) : t(a)))) }));
  return <>{s.join(", ")}.</>;
}

function facts(co: Colleague, plan: Plan): string[] {
  const b = plan.brief;
  return [
    `Budget ${rupees(b.budget)}, spend ${rupees(plan.spend)}. Expected ${count(plan.total.mid)} ${what(b)}, 80% range ${count(plan.total.low)} to ${count(plan.total.high)}.`,
    ...plan.picks.map((p) => { const r = co.reasons(p, b); return `${p.c.id}: ${t("{n:post:posts}", { n: p.posts })}, ${co.kind(p)}, ${rupees(p.spend)} in total, ${count(p.c.subs)} followers, ${count(p.perPost.low)} to ${count(p.perPost.high)} ${what(b)} a post. ${[...r.good, ...r.unsure].join(" ")}`; }),
    ...co.givenUp(plan).map((g) => `Left out ${g.o.c.id}: ${g.why}`), ...co.couldBeWrong(plan),
    "Creator prices are simulated. Creator names are hidden.",
  ];
}

function save(plan: Plan, co: Colleague, notes: Note[]) {
  const b = plan.brief, w = what(b), q = (s: unknown) => `"${String(s).replace(/"/g, '""')}"`;
  const rows = [
    ["Creator", "What to make", "Posts", "Price per post (simulated)", "Spend", `Low ${w}`, `Likely ${w}`, `High ${w}`, "Why", "Watch out for", "Stand-in if they say no"],
    ...plan.picks.map((p) => { const r = co.reasons(p, b); return [p.c.id, capital(co.kind(p)), p.posts, p.price, p.spend, Math.round(p.total.low), Math.round(p.total.mid), Math.round(p.total.high), r.good.join(" "), r.unsure.join(" "), co.pl.standIn(plan, p.c.id).picks.map((x) => `${x.c.id} (${t("{n:post:posts}", { n: x.posts })}, ${rupees(x.spend)})`).join("; ")]; }),
    ["Total", "", plan.picks.reduce((s, p) => s + p.posts, 0), "", plan.spend, Math.round(plan.total.low), Math.round(plan.total.mid), Math.round(plan.total.high), "", "", ""],
    [], ["Your brief", b.text], ["Budget", b.budget], ...co.couldBeWrong(plan).map((x) => ["Could prove this wrong", x]),
    [], ["What you said", "What changed"], ...notes.slice(1).map((n) => [n.said, n.reply]),
  ];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" }));
  a.download = "backright-plan.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
