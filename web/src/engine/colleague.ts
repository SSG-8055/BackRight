/** Everything BackRight says. Each figure here is read from the plan, the models or the manager. */
import { capital, count, list, money, percent, rupees, signed } from "./format.ts";
import { language, t } from "./i18n.ts";
import type { Planner } from "./planner.ts";
import type { Op } from "./reader.ts";
import type { Agent, Brief, Creator, Option, Pick, Plan } from "./types.ts";

export const what = (b: Brief) => t(b.goal === "engagement" ? "likes" : "views");

export class Colleague {
  readonly pl: Planner;
  constructor(pl: Planner) { this.pl = pl; }

  topic = (i: number) => { const s = this.pl.intel.meta.topics[i].label; return language() === "en" ? (/^(DIY|Film and TV|Minecraft)/.test(s) ? s : s.toLowerCase()) : t(s); };
  format = (i: number) => t(this.pl.intel.meta.formats[i].label);
  trend = (i: number) => this.pl.intel.meta.trends[i];

  /** e.g. "skincare tutorials" */
  kind(o: Option) {
    const f = this.pl.intel.meta.formats[o.format], topic = this.topic(o.topic);
    return topic.endsWith(f.label) ? topic : f.id === "plain" ? t("{topic} posts", { topic }) : t("{topic} {format}", { topic, format: t(f.label) });
  }

  doubt(c: Creator, b: Brief) { return this.pl.limited(c, b); }

  /** Why this one, in the order that matters. */
  reasons(p: Option, b: Brief): { good: string[]; unsure: string[] } {
    const { c } = p, good: string[] = [], unsure: string[] = [];
    const [lift, n] = c.topics[p.topic] ?? [0, 0];
    const tr = this.trend(p.topic);
    const up = p.perPost.mid / (b.views[c.id] ?? 1) / (b.goal === "engagement" ? c.engage ?? .01 : 1) / this.pl.intel.usual(c) - 1;
    const w = what(b), topic = this.topic(p.topic), seen = !b.off?.includes("intel"), trend = !b.off?.includes("trend") ? tr?.growth ?? 0 : 0;
    if (seen && up >= .05) good.push(t("I expect about {p} more views than their usual post.", { p: percent(up) }));
    if (lift >= .04 && n >= 6) good.push(t("Their {topic} posts have done {p} better than their usual ones.", { topic, p: percent(10 ** lift - 1) }));
    const share = 10 ** (c.x.reach_ratio ?? 0);
    if (share >= 1.5) good.push(t("A usual post gets {x} times as many views as they have followers.", { x: share.toFixed(1) }));
    else if (share >= .25) good.push(t("A usual post gets views worth {p} of their followers, so people are still watching.", { p: percent(share) }));
    if (trend >= .01) good.push(t("{topic} is forecast to take {p} more of all uploads over the next six weeks.", { topic: capital(topic), p: percent(trend) }));
    if ((c.x.subs_g12 ?? 0) >= .06) good.push(t("Their followers grew {p} in twelve weeks.", { p: percent(10 ** (c.x.subs_g12 ?? 0) - 1) }));
    if (!good.length) good.push(t("At {price} a post, they give more suitable {w} for the money than anyone I left out.", { price: rupees(p.price), w }));
    if (seen && up <= -.08) unsure.push(t("I expect about {p} fewer views than their usual post.", { p: percent(up) }));
    if (n < 12) unsure.push(t("They have only {n:post:posts} on {topic} to judge by.", { n, topic }));
    if ((c.x.sd10 ?? 0) > .45) unsure.push(t("Their recent posts swing widely, so the range is wide."));
    if (trend <= -.025) unsure.push(t("{topic} is forecast to lose {p} of its share of uploads.", { topic: capital(topic), p: percent(trend) }));
    if (this.doubt(c, b)) unsure.push(this.auditLine(c));
    return { good: good.slice(0, 3), unsure: unsure.slice(0, 2) };
  }

  auditLine(c: Creator) {
    const labels: Record<string, string> = {
      quiet_audience: "few of their followers are watching", like_rate_odd: "their likes don't match their views",
      follower_jump: "their followers jumped without extra views", one_hit: "one video carries their average", dislikes: "their posts are unusually disliked",
    };
return t("Compared with creators of a similar size, {signs}. That is worth checking, not proof of anything.", { signs: list(c.audit.reasons.slice(0, 2).map(([k]) => t(labels[k]))) });
  }

  /** Where the agents disagreed, and what I did about it. */
  settled(plan: Plan): { id: string; title: string; text: string }[] {
    const b = plan.brief, out: { id: string; title: string; text: string }[] = [];
    const strong = [...plan.options].filter((o) => o.blocked !== "you ruled them out").sort((p, q) => q.worth / q.price - p.worth / p.price);
    const cut = Math.min(...plan.picks.map((p) => p.worth / p.price));
    const slowing = new Set<number>(); // say it once per topic
    for (const o of strong) {
      if (out.length >= 3) break;
      const { c } = o, tr = this.trend(o.topic), id = c.id, topic = this.topic(o.topic), w = what(b);
      const picked = plan.picks.find((p) => p.c.id === c.id);
      if (c.audit.status === "hold" && this.doubt(c, b) && !picked && o.worth / o.price >= cut)
        out.push({ id, title: t("{id} is off the plan until someone checks their numbers", { id }), text: `${t("The forecast alone would have earned them a place.")} ${this.auditLine(c)}` });
      else if (picked && c.audit.status !== "clear" && this.doubt(c, b))
        out.push({ id, title: t("{id} gets one post, planned from the low end", { id }), text: `${t("The forecast is strong, but the audit is not clean, so I capped what you could lose at {m}.", { m: rupees(picked.spend) })} ${this.auditLine(c)}` });
      else if (picked && !b.off?.includes("trend") && tr.growth <= -.025 && !slowing.has(o.topic) && slowing.add(o.topic))
        out.push({ id, title: t("{id} is in even though {topic} is slowing", { id, topic }), text: t("Trend Scout expects the topic to lose {p} of its share of uploads in six weeks. Influencer Intel still expects around {n} {w} a post. I took the drop off their value, and they still earn their place.", { p: percent(tr.growth), n: count(picked.perPost.mid), w }) });
    }
    // a growing topic that got no money
    const used = new Set(plan.picks.map((p) => p.topic));
    const [up] = Object.keys(b.topics).map((id) => this.pl.topicIndex[id]).filter((i) => !b.off?.includes("trend") && this.trend(i).growth >= .01 && !used.has(i)).sort((x, y) => this.trend(y).growth - this.trend(x).growth);
    const best = up === undefined ? undefined : strong.find((o) => o.topic === up && !o.blocked && o.price <= b.budget * b.maxShare);
    if (best && out.length < 3 && best.worth / best.price < cut)
      out.push({ id: best.c.id, title: t("Nothing goes to {topic}, though it is growing", { topic: this.topic(up) }), text: t("Trend Scout expects it to gain {p} of its share of uploads. The best value there is {id}, and each rupee still buys {q} less suitable reach than the weakest creator in the plan.", { p: percent(this.trend(up).growth), id: best.c.id, q: percent(1 - best.worth / best.price / cut) }) });
    return out;
  }

  /** What each agent saw, before saying what it changed. */
  private saw(agent: "trend" | "intel" | "audit", plan: Plan): string {
    if (agent === "trend") {
      const ids = Object.keys(plan.brief.topics).map((id) => this.pl.topicIndex[id]).sort((x, y) => this.trend(y).growth - this.trend(x).growth);
      const g = (i: number) => this.trend(i).growth, ends = [...new Set([ids[0], ids[ids.length - 1]])];
      if (ends.every((i) => Math.abs(g(i)) < .005)) return t("Expects no real shift in these topics over the next six weeks.");
      return t("Six-week outlook: {topics}.", { topics: list(ends.map((i) => `${this.topic(i)} ${signed(g(i))}`)) });
    }
    if (agent === "intel") return t("Forecast the next post of {n} suitable creators.", { n: plan.options.length });
    const of = (k: string) => plan.options.filter((o) => o.c.audit.status === k).length;
    return t("Checked {n} creators, held back {held} and marked {check} for care.", { n: plan.options.length, held: of("hold"), check: of("check") });
  }

  /** Each agent's effect, measured by planning again without it. */
  effects(plan: Plan): { agent: Agent; name: string; moved: number; text: string }[] {
    const b = plan.brief, inn = new Set(plan.picks.map((p) => p.c.id));
    return ([["trend", "Trend Scout"], ["intel", "Influencer Intel"], ["audit", "Campaign Auditor"]] as const).map(([agent, name]) => {
      if (b.off?.includes(agent)) return { agent, name, moved: 0, text: t("Switched off. The plan ignores what it would say.") };
      const alt = this.pl.without(agent, b), out = new Set(alt.picks.map((p) => p.c.id)), moved = shifted(plan, alt);
      const added = [...inn].filter((x) => !out.has(x)).slice(0, 3), kept = [...out].filter((x) => !inn.has(x)).slice(0, 3);
      if (moved < 1000) return { agent, name, moved: 0, text: `${this.saw(agent, plan)} ${t("The plan would be the same without it.")}` };
      return { agent, name, moved, text: [this.saw(agent, plan), t("That moved {m}.", { m: money(moved) }), added.length && t("It put {ids} in.", { ids: list(added) }), kept.length && t("It kept {ids} out.", { ids: list(kept) }),
        !added.length && !kept.length && t("It changed how many posts each creator gets.")].filter(Boolean).join(" ") };
    });
  }

  /** Strong names that did not make it, and why. */
  givenUp(plan: Plan): { o: Option; why: string }[] {
    const inn = new Set(plan.picks.map((p) => p.c.id));
    const rest = plan.options.filter((o) => !inn.has(o.c.id) && o.blocked !== "you ruled them out");
    const famous = [...rest].sort((a, b) => b.c.subs * (b.fit > .3 ? 1 : .2) - a.c.subs * (a.fit > .3 ? 1 : .2))[0];
    const views = [...rest].filter((o) => o !== famous).sort((a, b) => b.worth - a.worth)[0];
    return [famous, views].filter(Boolean).map((o) => ({ o, why: this.shortfall(o, plan) }));
  }

  shortfall(o: Option, plan: Plan) {
    const b = plan.brief;
    const w = what(b);
    if (o.blocked) return this.barred(o.blocked);
    const cost = o.price / (o.perPost.mid / 1000), ours = plan.spend / (plan.total.mid / 1000);
    if (o.price > b.budget * b.maxShare) return t("One post costs {m}, more than the {p} of budget I allow any one creator.", { m: money(o.price), p: percent(b.maxShare) });
    if (cost > ours * 1.1) return t("{a} per thousand {w}, against {b} for this plan.", { a: rupees(cost), b: rupees(ours), w });
    if (o.fit < .5) return t("Good numbers, but only some of their posts suit this brief.");
    return t("Close, but the places went to creators who fit the remaining budget better.");
  }

  /** The planner's reason for leaving someone out, as a sentence. */
  barred(why: string) {
    const topic = why.match(/^they (?:mostly )?post about (.+)$/)?.[1];
    return topic ? t("They post about {topic}.", { topic: t(this.pl.intel.meta.topics.find((x) => x.label.toLowerCase() === topic)?.label ?? topic) }) : t(capital(why) + ".");
  }

  /** What would make me wrong, and what to watch. */
  couldBeWrong(plan: Plan): string[] {
    const b = plan.brief, out: string[] = [];
    if (!plan.picks.length) return out;
    const top = plan.picks[0];
    const wide = [...plan.picks].sort((p, q) => q.perPost.high / q.perPost.low - p.perPost.high / p.perPost.low)[0];
    const w = what(b);
    if (top.spend / plan.spend > .22) out.push(`${t("{p} of the money rides on {id}.", { p: percent(top.spend / plan.spend), id: top.c.id })}${b.off?.includes("intel") ? "" : " " + (top.posts > 1 ? t("If their first post gets under {n} {w}, hold the rest and move the money.", { n: count(top.perPost.low), w }) : t("If their post gets under {n} {w}, expect the total near the low end.", { n: count(top.perPost.low), w }))}`);
    if (b.off?.includes("intel")) out.push(t("Influencer Intel is off, so this plan trusts recent averages and has no range."));
    else if (wide !== top) out.push(t("{id} is my least certain forecast: {a} to {b} {w} a post.", { id: wide.c.id, a: count(wide.perPost.low), b: count(wide.perPost.high), w }));
    if (b.off?.includes("audit")) out.push(t("Campaign Auditor is off, so nobody's numbers were questioned."));
    const thin = plan.picks.filter((p) => (p.c.topics[p.topic]?.[1] ?? 0) < 12 && p !== wide);
    if (thin.length) out.push(t("Few posts on this topic from {ids}, so I am leaning on their other work.", { ids: list(thin.slice(0, 3).map((p) => p.c.id)) }));
    const fading = [...new Set(plan.picks.map((p) => p.topic))].filter((i) => this.trend(i).low < -.12);
    if (fading.length) out.push(t("Interest could shift: {topic} could lose {p} of its share in six weeks if things go badly.", { topic: this.topic(fading[0]), p: percent(this.trend(fading[0]).low) }));
    out.push(t("Creator prices here are simulated. A real quote could change who is worth backing."));
    return out.slice(0, 4);
  }

  opening(plan: Plan): string {
    const b = plan.brief;
    if (!plan.picks.length) return t("I can't build a plan from {m} with these limits. Raise the budget, or allow more topics.", { m: money(b.budget) });
    const posts = plan.picks.reduce((s, p) => s + p.posts, 0), w = what(b), { low, mid, high } = plan.total;
    const back = t("Back {n:creator:creators} for {m:post:posts}.", { n: plan.picks.length, m: posts });
    return `${back} ${high > low * 1.01 ? t("Expect around {mid} {w}, and plan for anything from {low} to {high}.", { mid: count(mid), low: count(low), high: count(high), w }) : t("Recent averages suggest around {mid} {w}.", { mid: count(mid), w })}`;
  }

  /** What a change did to the plan. */
  changed(was: Plan, now: Plan): string {
    const a = new Map(was.picks.map((p) => [p.c.id, p])), z = new Map(now.picks.map((p) => [p.c.id, p]));
    const left = [...a.keys()].filter((k) => !z.has(k)), came = [...z.keys()].filter((k) => !a.has(k));
    const moved = [...z.keys()].filter((k) => a.has(k) && a.get(k)!.posts !== z.get(k)!.posts);
    if (!left.length && !came.length && !moved.length) return t("That doesn't change who I'd back. The plan stands.");
    const d = now.total.mid / was.total.mid - 1, v = { p: percent(d), n: count(now.total.mid), w: what(now.brief) };
    return [left.length && t("Out: {ids}.", { ids: list(left) }), came.length && t("In: {ids}.", { ids: list(came) }),
      moved.length && t("Posts changed: {ids}.", { ids: list(moved.map((k) => `${k} (${a.get(k)!.posts} → ${z.get(k)!.posts})`)) }),
      was.brief.goal !== now.brief.goal || was.brief.off?.includes("intel") !== now.brief.off?.includes("intel") ? t("I now expect around {n} {w}.", v)
        : Math.abs(d) < .01 ? t("Expected {w} stay about the same, around {n}.", v) : d > 0 ? t("Expected {w} rise {p}, to around {n}.", v) : t("Expected {w} fall {p}, to around {n}.", v)].filter(Boolean).join(" ");
  }

  /** "Why not this creator?" answered by actually trying it. */
  whyNot(plan: Plan, id: string): { text: string; tried: Plan | null } {
    const c = this.pl.byId.get(id);
    if (!c) return { text: t("I don't have a creator called {id}.", { id }), tried: null };
    if (plan.picks.some((p) => p.c.id === id)) return { text: t("{id} is already in the plan.", { id }), tried: null };
    const b: Brief = { ...plan.brief, keep: [...plan.brief.keep, id], out: plan.brief.out.filter((x) => x !== id) };
    const o = this.pl.option(c, b)!;
    const mostly = o.fit < .3 ? t("They mostly post about {topic}.", { topic: this.topic(c.home) }) : "";
    const tried = this.pl.plan(b);
    if (!tried.picks.some((p) => p.c.id === id)) return { text: `${t("One post from {id} costs {a}, which doesn't fit in {b}.", { id, a: rupees(o.price), b: money(b.budget) })} ${mostly}`, tried: null };
    const lost = plan.picks.filter((p) => !tried.picks.some((q) => q.c.id === p.c.id)).map((p) => p.c.id);
    const d = tried.worth / plan.worth - 1;
    const was = this.pl.option(c, plan.brief), views = tried.total.mid / plan.total.mid - 1, w = what(b);
    return {
      tried,
      text: [t("I tried it."), lost.length ? t("These would make way: {ids}.", { ids: list(lost) }) : t("Nobody has to leave."),
        t("Suitable {w}: {a}. All {w}: {b}.", { w, a: signed(d), b: signed(views) }),
        was ? this.shortfall(was.blocked ? was : o, plan) : t("They rarely post on these topics."), mostly, this.doubt(c, b) ? this.auditLine(c) : ""].filter(Boolean).join(" "),
    };
  }

  /** The one unanswered question that would move the most money, or null when none would move much. */
  question(plan: Plan, known: Set<string>): { key: string; ask: string; moves: number; answers: { say: string; ops: Op[] }[] } | null {
    const b = plan.brief;
    const tries: { key: string; ask: string; alt: Partial<Brief>; yes: string; no: string; ops: Op[] }[] = [
      { key: "goal", ask: t("Do you want people to see it, or to react to it?"), alt: { goal: "engagement" }, yes: t("React to it"), no: t("See it"), ops: [{ op: "goal", value: "engagement" }] },
      { key: "india", ask: t("Should I favour creators who post about India?"), alt: { india: true }, yes: t("Yes, favour them"), no: t("No, anywhere"), ops: [{ op: "india", value: true }] },
      { key: "risk", ask: t("Would a weak result be a real problem for you?"), alt: { risk: "safe" }, yes: t("Yes, play it safe"), no: t("No, go for the most"), ops: [{ op: "risk", value: "safe" }] },
      { key: "size", ask: t("Is it fine to back creators nobody in the office has heard of?"), alt: { size: "large" }, yes: t("No, bigger names only"), no: t("Yes, that's fine"), ops: [{ op: "size", value: "large" }] },
    ];
    let best: ReturnType<Colleague["question"]> = null;
    for (const q of tries) {
      if (known.has(q.key)) continue;
      const alt = this.pl.plan({ ...b, ...q.alt });
      if (alt.picks.length < 2) continue;
      const moves = shifted(plan, alt);
      if (moves >= .25 * plan.spend && moves > (best?.moves ?? 0))
        best = { key: q.key, ask: q.ask, moves, answers: [{ say: q.no, ops: [] }, { say: q.yes, ops: q.ops }] };
    }
    return best;
  }
}

/** Rupees that sit with different creators in the two plans. */
export function shifted(a: Plan, b: Plan) {
  const ids = new Set([...a.picks, ...b.picks].map((p) => p.c.id));
  const of = (p: Plan, id: string) => p.picks.find((x: Pick) => x.c.id === id)?.spend ?? 0;
  let s = 0;
  for (const id of ids) s += Math.abs(of(a, id) - of(b, id));
  return s / 2;
}
