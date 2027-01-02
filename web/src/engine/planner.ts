import type { Intel } from "./model.ts";
import type { Agent, Brief, Creator, Option, Pick, Plan, Range } from "./types.ts";

const STEP = 500; // rupees; every price is a multiple of this

/** The largest budget a target search will consider: past this a plan is limited by its rules, not its money. */
export const MOST_BUDGET = 10_000_000;

/** Expected views decide by default. A careful manager plans nearer the low end, a bold one nearer the high end. */
const value = (r: Range, risk: Brief["risk"]) =>
  risk === "safe" ? r.mid - 0.6 * (r.mid - r.low) : risk === "bold" ? r.mean + 0.35 * (r.high - r.mid) : r.mean;

export const defaults: Omit<Brief, "text" | "product"> = {
  budget: 1_000_000, topics: {}, avoid: [], goal: "views", risk: "balanced", size: "any", india: false, format: null,
  maxCreators: 8, maxShare: 0.3, out: [], keep: [], trusted: [], prices: {}, views: {},
};

const flat = (v: number): Range => ({ low: v, mid: v, high: v, mean: v });
const times = (r: Range, k: number): Range => ({ low: r.low * k, mid: r.mid * k, high: r.high * k, mean: r.mean * k });

export class Planner {
  readonly intel: Intel;
  readonly creators: Creator[];
  readonly byId: Map<string, Creator>;
  readonly topicIndex: Record<string, number>;
  readonly formatIndex: Record<string, number>;

  constructor(intel: Intel, creators: Creator[]) {
    this.intel = intel;
    this.creators = creators;
    this.byId = new Map(creators.map((c) => [c.id, c]));
    this.topicIndex = Object.fromEntries(intel.meta.topics.map((t, i) => [t.id, i]));
    this.formatIndex = Object.fromEntries(intel.meta.formats.map((f, i) => [f.id, i]));
  }

  /** Best use of one creator for this brief, or null when they have never posted about it. */
  option(c: Creator, b: Brief, without?: Agent): Option | null {
    const kept = b.keep.includes(c.id), off = (a: Agent) => without === a || !!b.off?.includes(a);
    let best: Option | null = null;
    const total = Object.values(c.topics).reduce((s, [, n]) => s + n, 0) || 1;
    // creators with one suitable topic and some history in it; a creator the manager insists on is always considered
    const subjects = Object.entries(b.topics).filter(([id]) => (c.topics[this.topicIndex[id]]?.[1] ?? 0) >= 5);
    if (!subjects.length) {
      if (!kept) return null;
      subjects.push([this.intel.meta.topics[c.home].id, 0.2]);
    }
    let formats = Object.entries(c.formats).filter(([, [, n]]) => n >= 5).map(([k]) => +k);
    if (b.format && (c.formats[this.formatIndex[b.format]]?.[1] ?? 0) >= 3) formats = [this.formatIndex[b.format]];
    formats = formats.filter((f) => this.intel.meta.formats[f].id !== "live");
    if (!formats.length) formats = [this.formatIndex.plain];

    // share of this creator's posts that suit the brief at all
    const relevant = Object.entries(b.topics).reduce((s, [id, w]) => s + w * (c.topics[this.topicIndex[id]]?.[1] ?? 0), 0) / total;
    for (const [id, weight] of subjects) {
      const topic = this.topicIndex[id];
      const fit = Math.min(1, weight * (0.4 + 0.6 * Math.min(1, relevant / 0.6)) * (b.india ? 0.35 + 0.65 * Math.min(1, c.india / 0.3) : 1));
      for (const format of formats) {
        let r = off("intel") ? flat(this.intel.average(c))
          : this.intel.views(c, topic, format, off("trend"));
        if (b.goal === "engagement") r = times(r, c.engage ?? 0.01);
        if (b.views[c.id]) r = times(r, b.views[c.id]);
        // a post on a growing topic is worth more, by the growth Trend Scout forecasts
        const worth = this.worth(c, r, fit, b) * (off("trend") ? 1 : 1 + this.intel.meta.trends[topic].growth);
        if (!best || worth > best.worth)
          best = { c, topic, format, fit, perPost: r, price: b.prices[c.id] ?? c.price, worth, maxPosts: this.maxPosts(c, b), blocked: this.block(c, b) };
      }
    }
    return best;
  }

  /** Unverified numbers are planned from the low end of the forecast. */
  private worth(c: Creator, r: Range, fit: number, b: Brief) {
    return value(r, this.limited(c, b) ? "safe" : b.risk) * fit;
  }

  /** The audit puts a limit on this creator: not clear, not vouched for, and the auditor is on. */
  limited(c: Creator, b: Brief) { return c.audit.status !== "clear" && !b.trusted.includes(c.id) && !b.off?.includes("audit"); }

  private maxPosts(c: Creator, b: Brief) {
    return this.limited(c, b) ? 1 : 3;
  }

  block(c: Creator, b: Brief): string | null {
    if (b.out.includes(c.id)) return "you ruled them out";
    if (b.keep.includes(c.id)) return null;
    if (c.audit.status === "hold" && this.limited(c, b)) return "their numbers need checking first";
    const flag = b.avoid.find((a) => (c.flags[a] ?? 0) >= 0.08);
    if (flag) return `they post about ${flag}`;
    if (b.avoid.includes(this.intel.meta.topics[c.home].id)) return `they mostly post about ${this.intel.meta.topics[c.home].label.toLowerCase()}`;
    if (b.size === "small" && c.subs > 250_000) return "you asked for smaller creators";
    if (b.size === "large" && c.subs < 250_000) return "you asked for bigger creators";
    return null;
  }

  options(b: Brief, without?: Agent): Option[] {
    return this.creators.map((c) => this.option(c, b, without)).filter((o): o is Option => o !== null);
  }

  /**
   * Exact answer to "which creators, and how many posts each, give the most suitable views
   * for this money?" A grouped knapsack over rupees and number of creators.
   */
  plan(b: Brief, options = this.options(b)): Plan {
    const kept = options.filter((o) => b.keep.includes(o.c.id));
    let budget = b.budget;
    const picks: Pick[] = [];
    const cap = Math.max(b.budget * b.maxShare, 0);
    for (const o of kept) {
      const posts = Math.max(1, Math.min(o.maxPosts, Math.floor(cap / o.price)));
      if (o.price * posts > budget) continue;
      budget -= o.price * posts;
      picks.push(this.pick(o, posts));
    }
    const pool = options
      .filter((o) => !o.blocked && !b.keep.includes(o.c.id) && o.price <= Math.min(budget, cap))
      .sort((p, q) => q.worth / q.price - p.worth / p.price)
      .slice(0, 140);
    const slots = Math.max(0, b.maxCreators - picks.length);
    const w = Math.floor(budget / STEP);
    if (pool.length && slots && w > 0) {
      const width = w + 1;
      const best = new Float64Array((slots + 1) * width);
      const choice = new Uint8Array(pool.length * (slots + 1) * width);
      pool.forEach((o, i) => {
        const cost = Math.ceil(o.price / STEP);
        const most = Math.min(o.maxPosts, Math.floor(cap / o.price));
        for (let k = slots; k >= 1; k--) {
          for (let m = w; m >= cost; m--) {
            const at = k * width + m;
            for (let n = 1; n <= most && n * cost <= m; n++) {
              // a second and third post to the same followers add a little less
              const v = best[(k - 1) * width + m - n * cost] + o.worth * REPEAT[n];
              if (v > best[at] + 1e-9) { best[at] = v; choice[i * (slots + 1) * width + at] = n; }
            }
          }
        }
      });
      let k = slots, m = w;
      for (let i = pool.length - 1; i >= 0 && k > 0; i--) {
        const n = choice[i * (slots + 1) * width + k * width + m];
        if (n) { picks.push(this.pick(pool[i], n)); m -= n * Math.ceil(pool[i].price / STEP); k--; }
      }
    }
    picks.sort((p, q) => q.spend - p.spend);
    return {
      brief: b, picks, options, spend: picks.reduce((s, p) => s + p.spend, 0),
      worth: picks.reduce((s, p) => s + p.worth * REPEAT[p.posts], 0),
      total: this.realistic(this.total(picks)),
    };
  }

  /**
   * The creators who look best are partly the ones the model overrates. How much, and how wide a
   * plan's range must be to hold 80% of results, was measured on plans dated May and June 2019.
   */
  private realistic(r: Range): Range {
    const s = this.intel.file.planRange;
    if (!s || !r.low) return r;
    const half = Math.log(r.high / r.low) / 2, at = (k: number) => r.mid * Math.exp(k * half);
    return { low: at(s.low), mid: at(s.mid), high: at(s.high), mean: at(s.mid) };
  }

  /**
   * Works back from a result: about the smallest budget whose plan scores at least `goal`.
   * A generator, one plan per step, so a page can stay responsive between steps.
   */
  *budgetFor(b: Brief, goal: number, score: (r: Range) => number = (r) => r.mid, options = this.options(b)): Generator<void, Needed> {
    const at = (budget: number) => this.plan({ ...b, budget }, options), meets = (p: Plan) => p.picks.length > 0 && score(p.total) >= goal;
    const round = (x: number) => Math.round(x / 5000) * 5000;
    let lo = 5000, hi = Math.min(MOST_BUDGET, Math.max(10_000, round(b.budget))), best = at(hi), closest = best;
    yield;
    while (!meets(best)) {
      if (hi >= MOST_BUDGET) return { met: false, plan: closest };
      lo = hi; hi = Math.min(MOST_BUDGET, hi * 2); best = at(hi);
      if (score(best.total) > score(closest.total)) closest = best;
      yield;
    }
    while (hi / lo > 1.02 && hi - lo > 5000) {
      const m = round(Math.sqrt(lo * hi));
      if (m <= lo || m >= hi) break;
      const p = at(m);
      if (meets(p)) { hi = m; best = p; } else lo = m;
      yield;
    }
    return { met: true, plan: best };
  }

  /**
   * If this creator says no: the best use of the money they free up, leaving everyone else as agreed.
   * `all` is how far the plan's likely total moves (-0.1 = 10% lower). `suitable` counts views by how well they fit
   * the brief, which is what the planner maximises: a stand-in can bring more views and still be a worse choice.
   */
  standIn(plan: Plan, id: string): StandIn {
    const b = plan.brief, rest = plan.picks.filter((p) => p.c.id !== id), inn = new Set(plan.picks.map((p) => p.c.id));
    const left = b.budget - rest.reduce((s, p) => s + p.spend, 0);
    // the share limit still refers to the whole budget
    const gap: Brief = { ...b, budget: left, maxShare: (b.budget * b.maxShare) / Math.max(left, 1), maxCreators: Math.max(0, b.maxCreators - rest.length), keep: [] };
    const { picks } = this.plan(gap, plan.options.filter((o) => !inn.has(o.c.id)));
    const now = [...rest, ...picks], worth = now.reduce((s, p) => s + p.worth * REPEAT[p.posts], 0);
    return { id, picks, suitable: worth / plan.worth - 1, all: this.realistic(this.total(now)).mid / plan.total.mid - 1 };
  }

  /** Four things that go wrong. Money shocks are planned again; a creator letting you down is simply lost. One result per step. */
  *stress(plan: Plan): Generator<void, Knock[]> {
    const b = plan.brief, top = plan.picks[0], rest = plan.picks.slice(1), out: Knock[] = [];
    const stay = (p: Plan) => plan.picks.filter((x) => p.picks.some((y) => y.c.id === x.c.id)).length;
    const dearer = this.plan(b, plan.options.map((o) => ({ ...o, price: Math.ceil((o.price * 1.2) / STEP) * STEP })));
    out.push({ kind: "prices", id: "", total: dearer.total, stay: stay(dearer) });
    yield;
    const less = this.plan({ ...b, budget: Math.round((b.budget * 0.75) / STEP) * STEP }, plan.options);
    out.push({ kind: "budget", id: "", total: less.total, stay: stay(less) });
    yield;
    out.push({ kind: "silent", id: top.c.id, total: this.realistic(this.total(rest)), stay: null });
    const k = top.total.low / top.total.mid, weak: Pick = { ...top, perPost: times(top.perPost, k) };
    out.push({ kind: "low", id: top.c.id, total: this.realistic(this.total([weak, ...rest])), stay: null });
    return out;
  }

  /** The most one post from this creator could cost before the plan would drop them, or null if the manager insists on them. */
  *ceiling(plan: Plan, id: string): Generator<void, number | null> {
    const b = plan.brief, now = plan.picks.find((p) => p.c.id === id);
    if (!now || b.keep.includes(id)) return null;
    const inPlan = (price: number) => this.plan(b, plan.options.map((o) => (o.c.id === id ? { ...o, price } : o))).picks.some((p) => p.c.id === id);
    let lo = Math.floor(now.price / STEP), hi = Math.floor((b.budget * b.maxShare) / STEP) + 1; // in steps: lo is in, hi is over the share limit
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (inPlan(m * STEP)) lo = m; else hi = m; yield; }
    return lo * STEP;
  }

  private pick(o: Option, posts: number): Pick {
    return { ...o, posts, spend: o.price * posts, total: this.total([{ ...o, posts } as Pick]) };
  }

  /** Range of a sum of posts. Posts by one creator tend to miss together, by the amount measured in testing. */
  total(picks: Pick[]): Range {
    if (picks.length === 1 && picks[0].posts === 1) return picks[0].perPost;
    if (!picks.length) return flat(0);
    const rho = this.intel.file.sharedLuck, a = Math.sqrt(rho), e = Math.sqrt(1 - rho);
    const next = gaussian(11), sums = new Float64Array(3000);
    const logs = picks.map((p) => [Math.log(p.perPost.mid), Math.log(p.perPost.mid / p.perPost.low) / 1.2816, Math.log(p.perPost.high / p.perPost.mid) / 1.2816]);
    for (let s = 0; s < sums.length; s++) {
      let sum = 0;
      picks.forEach((p, i) => {
        const shared = next() * a;
        for (let n = 0; n < p.posts; n++) {
          const z = Math.max(-2.5, Math.min(2.5, shared + e * next()));
          sum += Math.exp(logs[i][0] + z * (z < 0 ? logs[i][1] : logs[i][2]));
        }
      });
      sums[s] = sum;
    }
    sums.sort();
    return { low: sums[300], mid: sums[1500], high: sums[2700], mean: sums.reduce((s, v) => s + v, 0) / sums.length };
  }

  /** The usual way: go down the list of most-followed creators on these topics until the money runs out. */
  mostFollowed(b: Brief, options = this.options(b)): Plan {
    return this.fill(b, options.filter((o) => !b.out.includes(o.c.id)).sort((p, q) => q.c.subs - p.c.subs));
  }

  /**
   * The plan as it would be with one agent switched off. Without Influencer Intel the planner
   * trusts each creator's recent average; without the Auditor it trusts everyone.
   */
  without(agent: Agent, b: Brief): Plan {
    const free = agent === "audit" ? { ...b, trusted: this.creators.map((c) => c.id) } : b;
    return this.plan(free, this.options(free, agent));
  }

  private fill(b: Brief, ranked: Option[]): Plan {
    let left = b.budget;
    const picks: Pick[] = [];
    for (const o of ranked) {
      if (picks.length >= b.maxCreators) break;
      if (o.price > left) continue;
      picks.push(this.pick(o, 1));
      left -= o.price;
    }
    return { brief: b, picks, options: ranked, spend: b.budget - left, worth: picks.reduce((s, p) => s + p.worth, 0), total: this.total(picks) };
  }

  /** How far the forecast for one pick could fall before the plan would drop them (0.3 = 30% lower). */
  slack(plan: Plan, id: string): number {
    if (plan.brief.keep.includes(id)) return 1;
    const inPlan = (k: number) => {
      const options = plan.options.map((o) => (o.c.id === id ? { ...o, worth: o.worth * k } : o));
      return this.plan(plan.brief, options).picks.some((p) => p.c.id === id);
    };
    let lo = 0.1, hi = 1;
    if (inPlan(lo)) return 0.9;
    for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (inPlan(m)) hi = m; else lo = m; }
    return 1 - hi;
  }
}

/** The smallest budget found to reach a target, with its plan. `met` is false when even the best plan tried falls short. */
export type Needed = { met: boolean; plan: Plan };
/** Who would step in for one creator, with the rest of the plan untouched. */
export type StandIn = { id: string; picks: Pick[]; suitable: number; all: number };

/** Runs a search one step at a time, letting the page draw in between. Gives null if it was called off. */
export async function unhurried<T>(steps: Generator<void, T>, stopped = () => false): Promise<T | null> {
  for (;;) {
    await new Promise((r) => setTimeout(r));
    if (stopped()) return null;
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** One thing going wrong. `stay` counts creators still in the plan, or is null when nobody gets to plan again. */
export type Knock = { kind: "prices" | "budget" | "silent" | "low"; id: string; total: Range; stay: number | null };

export const REPEAT = [0, 1, 1.92, 2.76];

function gaussian(seed: number) {
  let s = seed >>> 0, spare: number | null = null;
  const u = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    const r = Math.sqrt(-2 * Math.log(1 - u())), a = 2 * Math.PI * u();
    spare = r * Math.sin(a);
    return r * Math.cos(a);
  };
}
