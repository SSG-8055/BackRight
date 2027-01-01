/** Everything BackRight says. Each figure here is read from the plan, the models or the manager. */
import { capital, count, list, money, percent, plural, rupees } from "./format.ts";
import type { Planner } from "./planner.ts";
import type { Op } from "./reader.ts";
import type { Brief, Creator, Option, Pick, Plan } from "./types.ts";

export const what = (b: Brief) => (b.goal === "engagement" ? "likes" : "views");

export class Colleague {
  readonly pl: Planner;
  constructor(pl: Planner) { this.pl = pl; }

  topic = (i: number) => this.pl.intel.meta.topics[i].label.toLowerCase();
  format = (i: number) => this.pl.intel.meta.formats[i].label;
  trend = (i: number) => this.pl.intel.meta.trends[i];

  /** e.g. "skincare tutorials" */
  kind(o: Option) {
    const f = this.pl.intel.meta.formats[o.format];
    return this.topic(o.topic).endsWith(f.label) ? this.topic(o.topic) : f.id === "plain" ? `${this.topic(o.topic)} posts` : `${this.topic(o.topic)} ${f.label}`;
  }

  doubt(c: Creator, b: Brief) { return c.audit.status !== "clear" && !b.trusted.includes(c.id); }

  /** Why this one, in the order that matters. */
  reasons(p: Option, b: Brief): { good: string[]; unsure: string[] } {
    const { c } = p, good: string[] = [], unsure: string[] = [];
    const [lift, n] = c.topics[p.topic] ?? [0, 0];
    const tr = this.trend(p.topic);
    const up = p.perPost.mid / (b.views[c.id] ?? 1) / (b.goal === "engagement" ? c.engage ?? .01 : 1) / this.pl.intel.usual(c) - 1;
    if (up >= .05) good.push(`I expect about ${percent(up)} more views than their usual post.`);
    if (lift >= .04 && n >= 6) good.push(`Their ${this.topic(p.topic)} posts have done ${percent(10 ** lift - 1)} better than their usual ones.`);
    const watch = (c.x.reach_ratio ?? 0);
    const share = 10 ** watch;
    if (share >= .25) good.push(share >= 1 ? `A usual post gets ${share >= 1.5 ? `${share.toFixed(1)} times as many views as they have followers` : "about as many views as they have followers"}.` : `A usual post gets views worth ${percent(share)} of their followers, so people are still watching.`);
    if ((tr?.growth ?? 0) >= .01) good.push(`${capital(this.topic(p.topic))} is forecast to take ${percent(tr.growth)} more of all uploads over the next six weeks.`);
    if ((c.x.subs_g12 ?? 0) >= .06) good.push(`Their followers grew ${percent(10 ** (c.x.subs_g12 ?? 0) - 1)} in twelve weeks.`);
    if (!good.length) good.push(`At ${rupees(p.price)} a post, they give more suitable ${what(b)} for the money than anyone I left out.`);
    if (up <= -.08) unsure.push(`I expect about ${percent(up)} fewer views than their usual post.`);
    if (n < 12) unsure.push(`They have only ${plural(n, `${this.topic(p.topic)} post`)} to judge by.`);
    if ((c.x.sd10 ?? 0) > .45) unsure.push("Their recent posts swing widely, so the range is wide.");
    if ((tr?.growth ?? 0) <= -.025) unsure.push(`${capital(this.topic(p.topic))} is forecast to lose ${percent(tr.growth)} of its share of uploads.`);
    if (this.doubt(c, b)) unsure.push(this.auditLine(c));
    return { good: good.slice(0, 3), unsure: unsure.slice(0, 2) };
  }

  auditLine(c: Creator) {
    const labels: Record<string, string> = {
      quiet_audience: "few of their followers are watching", like_rate_odd: "their likes don't match their views",
      follower_jump: "their followers jumped without extra views", one_hit: "one video carries their average", dislikes: "their posts are unusually disliked",
    };
    return `Compared with creators of a similar size, ${list(c.audit.reasons.slice(0, 2).map(([k]) => labels[k]))}. That is worth checking, not proof of anything.`;
  }

  /** Where the agents disagreed, and what I did about it. */
  settled(plan: Plan): { id: string; title: string; text: string }[] {
    const b = plan.brief, out: { id: string; title: string; text: string }[] = [];
    const strong = [...plan.options].filter((o) => o.blocked !== "you ruled them out").sort((p, q) => q.worth / q.price - p.worth / p.price);
    const cut = Math.min(...plan.picks.map((p) => p.worth / p.price));
    const slowing = new Set<number>(); // say it once per topic
    for (const o of strong) {
      if (out.length >= 3) break;
      const { c } = o, tr = this.trend(o.topic), rising = tr.growth >= .01 ? `${capital(this.topic(o.topic))} is growing and ` : "";
      const picked = plan.picks.find((p) => p.c.id === c.id);
      if (c.audit.status === "hold" && this.doubt(c, b) && !picked && o.worth / o.price >= cut)
        out.push({ id: c.id, title: `${c.id} is off the plan until someone checks their numbers`, text: `${rising || ""}${rising ? "the" : "The"} forecast alone would have earned them a place. ${this.auditLine(c)}` });
      else if (picked && c.audit.status !== "clear" && this.doubt(c, b))
        out.push({ id: c.id, title: `${c.id} gets one post, planned from the low end`, text: `${rising || ""}${rising ? "the" : "The"} forecast is strong, but the audit is not clean, so I capped what you could lose at ${rupees(picked.spend)}. ${this.auditLine(c)}` });
      else if (picked && tr.growth <= -.025 && !slowing.has(o.topic) && slowing.add(o.topic))
        out.push({ id: c.id, title: `${c.id} is in even though ${this.topic(o.topic)} is slowing`, text: `Trend Scout expects the topic to lose ${percent(tr.growth)} of its share of uploads in six weeks. Influencer Intel still expects around ${count(picked.perPost.mid)} ${what(b)} a post. I took the drop off their value, and they still earn their place.` });
    }
    // a growing topic that got no money
    const used = new Set(plan.picks.map((p) => p.topic));
    const [up] = Object.keys(b.topics).map((id) => this.pl.topicIndex[id]).filter((t) => this.trend(t).growth >= .01 && !used.has(t)).sort((x, y) => this.trend(y).growth - this.trend(x).growth);
    const best = up === undefined ? undefined : strong.find((o) => o.topic === up && !o.blocked && o.price <= b.budget * b.maxShare);
    if (best && out.length < 3 && best.worth / best.price < cut)
      out.push({ id: best.c.id, title: `Nothing goes to ${this.topic(up)}, though it is growing`, text: `Trend Scout expects it to gain ${percent(this.trend(up).growth)} of its share of uploads. The best value there is ${best.c.id}, and each rupee still buys ${percent(1 - best.worth / best.price / cut)} less suitable reach than the weakest creator in the plan.` });
    return out;
  }

  /** What each agent saw, before saying what it changed. */
  private saw(agent: "trend" | "intel" | "audit", plan: Plan): string {
    if (agent === "trend") {
      const t = Object.keys(plan.brief.topics).map((id) => this.pl.topicIndex[id]).sort((x, y) => this.trend(y).growth - this.trend(x).growth);
      const [hi, lo] = [t[0], t[t.length - 1]], say = (i: number) => Math.abs(this.trend(i).growth) < .005 ? `${this.topic(i)} steady` : `${this.topic(i)} ${this.trend(i).growth >= 0 ? "up" : "down"} ${percent(this.trend(i).growth)}`;
      const flat = Math.abs(this.trend(hi).growth) < .005 && Math.abs(this.trend(lo).growth) < .005;
      return flat ? "Expects no real shift in these topics over the next six weeks." : `Expects ${hi === lo ? say(hi) : `${say(hi)} and ${say(lo)}`} over the next six weeks.`;
    }
    if (agent === "intel") return `Forecast the next post of ${plan.options.length} suitable creators.`;
    const held = plan.options.filter((o) => o.c.audit.status === "hold").length, check = plan.options.filter((o) => o.c.audit.status === "check").length;
    return `Checked ${plan.options.length} creators, held back ${held} and marked ${check} for care.`;
  }

  /** Each agent's effect, measured by planning again without it. */
  effects(plan: Plan): { name: string; text: string }[] {
    const b = plan.brief, inn = new Set(plan.picks.map((p) => p.c.id));
    return ([["trend", "Trend Scout"], ["intel", "Influencer Intel"], ["audit", "Campaign Auditor"]] as const).map(([agent, name]) => {
      const alt = this.pl.without(agent, b), out = new Set(alt.picks.map((p) => p.c.id)), moved = shifted(plan, alt);
      const added = [...inn].filter((x) => !out.has(x)), kept = [...out].filter((x) => !inn.has(x));
      if (moved < 1000) return { name, text: `${this.saw(agent, plan)} The plan would be the same without it.` };
      const swap = added.length && kept.length ? ` It put ${list(added.slice(0, 3))} in and kept ${list(kept.slice(0, 3))} out.`
        : kept.length ? ` It kept ${list(kept.slice(0, 3))} out.` : added.length ? ` It put ${list(added.slice(0, 3))} in.` : " It changed how many posts each creator gets.";
      return { name, text: `${this.saw(agent, plan)} That moved ${money(moved)}.${swap}` };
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
    if (o.blocked) return capital(o.blocked) + ".";
    const cost = o.price / (o.perPost.mid / 1000), ours = plan.spend / (plan.total.mid / 1000);
    if (o.price > b.budget * b.maxShare) return `One post costs ${money(o.price)}, more than the ${percent(b.maxShare)} of budget I allow any one creator.`;
    if (cost > ours * 1.1) return `${rupees(cost)} per thousand ${what(b)}, against ${rupees(ours)} for this plan.`;
    if (o.fit < .5) return `Good numbers, but only some of their posts suit ${b.product || "the brief"}.`;
    return "Close, but the places went to creators who fit the remaining budget better.";
  }

  /** What would make me wrong, and what to watch. */
  couldBeWrong(plan: Plan): string[] {
    const b = plan.brief, out: string[] = [];
    if (!plan.picks.length) return out;
    const top = plan.picks[0];
    const wide = [...plan.picks].sort((p, q) => q.perPost.high / q.perPost.low - p.perPost.high / p.perPost.low)[0];
    if (top.spend / plan.spend > .22) out.push(`${percent(top.spend / plan.spend)} of the money rides on ${top.c.id}. If their first post gets under ${count(top.perPost.low)} ${what(b)}, ${top.posts > 1 ? "hold the rest and move the money." : "expect the total near the low end."}`);
    if (wide !== top) out.push(`${wide.c.id} is my least certain forecast: ${count(wide.perPost.low)} to ${count(wide.perPost.high)} ${what(b)} a post.`);
    const thin = plan.picks.filter((p) => (p.c.topics[p.topic]?.[1] ?? 0) < 12 && p !== wide);
    if (thin.length) out.push(`${list(thin.slice(0, 3).map((p) => p.c.id))} ${thin.length > 1 ? "have" : "has"} posted little on this topic, so I am leaning on their other work.`);
    const fading = [...new Set(plan.picks.map((p) => p.topic))].filter((t) => this.trend(t).low < -.12);
    if (fading.length) out.push(`Interest could shift: ${list(fading.slice(0, 2).map(this.topic))} could lose ${percent(this.trend(fading[0]).low)} of its share in six weeks if things go badly.`);
    out.push("Creator prices here are simulated. A real quote could change who is worth backing.");
    return out.slice(0, 4);
  }

  opening(plan: Plan): string {
    const b = plan.brief;
    if (!plan.picks.length) return `I can't build a plan from ${money(b.budget)} with these limits. Raise the budget, or allow more topics.`;
    const posts = plan.picks.reduce((s, p) => s + p.posts, 0);
    return `Back ${plural(plan.picks.length, "creator")} for ${plural(posts, "post")}. Expect around ${count(plan.total.mid)} ${what(b)}, and plan for anything from ${count(plan.total.low)} to ${count(plan.total.high)}.`;
  }

  /** What a change did to the plan. */
  changed(was: Plan, now: Plan): string {
    const a = new Map(was.picks.map((p) => [p.c.id, p])), z = new Map(now.picks.map((p) => [p.c.id, p]));
    const left = [...a.keys()].filter((k) => !z.has(k)), came = [...z.keys()].filter((k) => !a.has(k));
    const moved = [...z.keys()].filter((k) => a.has(k) && a.get(k)!.posts !== z.get(k)!.posts);
    if (!left.length && !came.length && !moved.length) return "That doesn't change who I'd back. The plan stands.";
    const s: string[] = [];
    if (left.length) s.push(`${list(left)} ${left.length > 1 ? "come" : "comes"} off`);
    if (came.length) s.push(`${list(came)} ${came.length > 1 ? "come" : "comes"} in`);
    if (moved.length) s.push(`${list(moved.map((k) => `${k} goes to ${plural(z.get(k)!.posts, "post")}`))}`);
    const same = was.brief.goal === now.brief.goal;
    const d = now.total.mid / was.total.mid - 1;
    return `${capital(s.join("; "))}. ${same ? `Expected ${what(now.brief)} ${Math.abs(d) < .01 ? "stay about the same" : d > 0 ? `rise ${percent(d)}` : `fall ${percent(d)}`}, to around ${count(now.total.mid)}.` : `I now expect around ${count(now.total.mid)} ${what(now.brief)}.`}`;
  }

  /** "Why not this creator?" answered by actually trying it. */
  whyNot(plan: Plan, id: string): { text: string; tried: Plan | null } {
    const c = this.pl.byId.get(id);
    if (!c) return { text: `I don't have a creator called ${id}.`, tried: null };
    if (plan.picks.some((p) => p.c.id === id)) return { text: `${id} is already in the plan.`, tried: null };
    const b: Brief = { ...plan.brief, keep: [...plan.brief.keep, id], out: plan.brief.out.filter((x) => x !== id) };
    const o = this.pl.option(c, b)!;
    const mostly = o.fit < .3 ? ` They mostly post about ${this.topic(c.home)}.` : "";
    const tried = this.pl.plan(b);
    if (!tried.picks.some((p) => p.c.id === id)) return { text: `One post from ${id} costs ${rupees(o.price)}, which doesn't fit in ${money(b.budget)}.${mostly}`, tried: null };
    const lost = plan.picks.filter((p) => !tried.picks.some((q) => q.c.id === p.c.id)).map((p) => p.c.id);
    const d = tried.worth / plan.worth - 1;
    const block = this.pl.option(c, plan.brief)?.blocked ?? (this.pl.option(c, plan.brief) ? null : "they rarely post on these topics");
    const views = tried.total.mid / plan.total.mid - 1;
    return {
      tried,
      text: `I tried it. ${lost.length ? `${list(lost)} would make way` : "Nobody has to leave"}, and suitable ${what(b)} would ${Math.abs(d) < .005 ? "barely move" : `${d < 0 ? "fall" : "rise"} ${percent(d)}`}`
        + ` (all ${what(b)} ${views < 0 ? "down" : "up"} ${percent(views)}).${block ? ` I left them out because ${block}.` : ` ${this.shortfall(o, plan)}`}${mostly}${c.audit.status !== "clear" && this.doubt(c, b) ? " " + this.auditLine(c) : ""}`,
    };
  }

  /** The one unanswered question that would move the most money, or null when none would move much. */
  question(plan: Plan, known: Set<string>): { key: string; ask: string; moves: number; answers: { say: string; ops: Op[] }[] } | null {
    const b = plan.brief;
    const tries: { key: string; ask: string; alt: Partial<Brief>; yes: string; no: string; ops: Op[] }[] = [
      { key: "goal", ask: "Do you want people to see it, or to react to it?", alt: { goal: "engagement" }, yes: "React to it", no: "See it", ops: [{ op: "goal", value: "engagement" }] },
      { key: "india", ask: "Should I favour creators who post about India?", alt: { india: true }, yes: "Yes, favour them", no: "No, anywhere", ops: [{ op: "india", value: true }] },
      { key: "risk", ask: "Would a weak result be a real problem for you?", alt: { risk: "safe" }, yes: "Yes, play it safe", no: "No, go for the most", ops: [{ op: "risk", value: "safe" }] },
      { key: "size", ask: "Is it fine to back creators nobody in the office has heard of?", alt: { size: "large" }, yes: "No, bigger names only", no: "Yes, that's fine", ops: [{ op: "size", value: "large" }] },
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
