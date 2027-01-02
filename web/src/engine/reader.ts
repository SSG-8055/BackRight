/**
 * Turns what the manager typed into changes to the brief. The language model produces the
 * same list of changes; this reader checks its output, and stands in when it is unreachable.
 */
import type { Agent, Brief, Meta, Plan } from "./types.ts";

export type Op =
  | { op: "budget"; value: number }
  | { op: "product"; value: string }
  | { op: "topics"; set: Record<string, number> }
  | { op: "add_topic" | "drop_topic" | "avoid"; id: string }
  | { op: "goal"; value: Brief["goal"] }
  | { op: "risk"; value: Brief["risk"] }
  | { op: "size"; value: Brief["size"] }
  | { op: "india"; value: boolean }
  | { op: "format"; id: string | null }
  | { op: "creators"; value: number }
  | { op: "share"; value: number }
  | { op: "out" | "keep" | "trust" | "why" | "why_not"; id: string }
  | { op: "price"; id: string; value: number }
  | { op: "views"; id: string; factor: number }
  | { op: "reach"; value: number; goal: Brief["goal"] }
  | { op: "agent"; id: Agent; on: boolean }
  | { op: "why_not_famous" | "compare" | "approve" | "undo" | "doubt" };

/** product or audience word -> topics that reach those people, and how closely (a judgement, not data) */
const HINTS: [RegExp, Record<string, number>][] = [
  [/sunscreen|sun ?block|\bspf\b/, { skincare: 1, makeup: .6, travel: .35, vlog: .3 }],
  [/skin ?care|moisturi[sz]er|face ?wash|serum|cleanser|toner|acne/, { skincare: 1, makeup: .7, hair: .3 }],
  [/make ?up|lipstick|kajal|mascara|foundation|cosmetic|beauty/, { makeup: 1, skincare: .8, fashion: .5, hair: .4 }],
  [/shampoo|hair/, { hair: 1, makeup: .4, skincare: .4 }],
  [/perfume|deodorant|fragrance|cloth|apparel|fashion|t-?shirt|sneaker|shoe|jean|saree|kurta|jewel|watch(?:es)?\b/, { fashion: 1, makeup: .5, vlog: .4 }],
  [/protein|whey|gym|fitness|sportswear|activewear|dumbbell|workout/, { fitness: 1, nutrition: .8, sports: .4 }],
  [/health|vitamin|supplement|organic|vegan|oats|muesli|green tea|juice/, { nutrition: 1, fitness: .7, cooking: .6, wellbeing: .4 }],
  [/snack|chips|chocolate|biscuit|noodle|sauce|masala|spice|ketchup|ice cream|coffee|tea\b|drink|beverage|cola/, { cooking: .9, eating: 1, vlog: .4, comedy: .3 }],
  [/cookware|kitchen|mixer|air ?fryer|oven|utensil/, { cooking: 1, home: .6, nutrition: .4 }],
  [/restaurant|food delivery|cafe|cloud kitchen/, { eating: 1, cooking: .6, vlog: .5, travel: .3 }],
  [/phone|smartphone|mobile\b/, { phones: 1, gadgets: .8, gaming: .3 }],
  [/ear ?buds|headphone|laptop|gadget|camera|speaker|smart ?watch|charger|power ?bank|keyboard|monitor/, { gadgets: 1, phones: .8, gaming: .4, music: .3 }],
  [/ed-?tech|course|coaching|exam|notebook|stationery|tuition|learning app|test prep/, { study: 1, coding: .5, wellbeing: .3, science: .4 }],
  [/coding|developer|saas|software|hosting|bootcamp/, { coding: 1, business: .6, study: .4, gadgets: .4 }],
  [/invest|mutual fund|stock|bank|credit card|insurance|fintech|upi|loan|trading/, { finance: 1, business: .7, study: .2 }],
  [/travel|hotel|flight|luggage|backpack|trip|resort|hostel/, { travel: 1, vlog: .5, fashion: .2 }],
  [/furniture|decor|mattress|bedsheet|cleaning|detergent|home\b/, { home: 1, diy: .5, parenting: .3 }],
  [/plant|garden|seeds/, { gardening: 1, home: .5, diy: .3, sustain: .5 }],
  [/baby|diaper|toddler|maternity|parent/, { parenting: 1, kids: .3, home: .4 }],
  [/toy|kids|children/, { kids: 1, parenting: .7, diy: .3 }],
  [/pet|dog|cat food|puppy/, { pets: 1, vlog: .2 }],
  [/\bcar\b|\bcars\b|\bsuv\b|electric vehicle|\bev\b|tyre/, { cars: 1, gadgets: .3, travel: .2 }],
  [/bike|scooter|motorcycle|helmet|cycle/, { bikes: 1, cars: .4, travel: .4 }],
  [/cricket/, { cricket: 1, sports: .5, fitness: .3 }],
  [/football|jersey/, { football: 1, sports: .5 }],
  [/video ?game|gaming|esport|console/, { gaming: 1, battle: .8, sandbox: .6, gadgets: .3 }],
  [/guitar|music|instrument|concert/, { music: 1, dance: .3 }],
  [/movie|web series|ott|streaming/, { film: 1, comedy: .4 }],
  [/book|novel|reading/, { books: 1, study: .5, wellbeing: .3 }],
  [/art supplies|paint|sketch|craft/, { art: 1, diy: .8 }],
  [/therapy|meditation|mental|sleep|wellness/, { wellbeing: 1, fitness: .4, nutrition: .4 }],
  [/sustainab|eco|bamboo|reusable/, { sustain: 1, home: .5, wellbeing: .2 }],
];
const AUDIENCE: [RegExp, Record<string, number>][] = [
  [/college|student|campus|hostel|gen ?z|teen/, { study: .4, vlog: .4, fashion: .3 }],
  [/working women|professionals|office/, { business: .3, fashion: .3 }],
  [/mothers|moms|mums|new parents/, { parenting: .6, home: .3 }],
  [/gamers/, { gaming: .6, battle: .5 }],
  [/men\b|bachelor/, { fitness: .3, gadgets: .2 }],
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (t: string, words: string[]) => new RegExp(`(?:^|[^a-z0-9])(?:${words.map(esc).join("|")})(?:$|[^a-z0-9])`).test(t);

/** "₹6,00,000", "6 lakh", "6L", "1.2 cr", "50k" -> rupees */
export function amounts(text: string): number[] {
  const out: number[] = [];
  const re = /(₹|rs\.?|inr|rupees)?\s*(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|l|thousand|hazaa?r|k)?(?![a-z0-9%])/gi;
  for (const [, sign, digits, unit = ""] of text.matchAll(re)) {
    const u = unit.toLowerCase();
    const n = parseFloat(digits.replace(/,/g, "")) * (u.startsWith("cr") ? 1e7 : u.startsWith("l") ? 1e5 : u ? 1e3 : 1);
    if (sign || u || n >= 5000) out.push(n);
  }
  return out;
}

const TARGET = /(₹|rs\.?|inr|rupees)?\s*(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|l|million|mn|m|thousand|hazaa?r|k)?\+?\s+(views|likes)\b/gi;

/** "50 lakh views", "2 million likes" -> the result they want. An amount with a rupee sign is money, not a target. */
export function target(text: string): { value: number; goal: Brief["goal"] } | null {
  for (const [, sign, digits, unit = "", kind] of text.matchAll(TARGET)) {
    if (sign) continue;
    const u = unit.toLowerCase(), value = parseFloat(digits.replace(/,/g, "")) * (u.startsWith("cr") ? 1e7 : u.startsWith("l") ? 1e5 : u.startsWith("m") ? 1e6 : u ? 1e3 : 1);
    if (value >= 1000) return { value, goal: kind.toLowerCase() === "likes" ? "engagement" : "views" };
  }
  return null;
}

/** Amounts of money only: "50 lakh views" is not a budget. */
export const cashIn = (text: string) => amounts(text.replace(TARGET, (all, sign) => (sign ? all : " ")));

export function read(raw: string, meta: Meta, plan: Plan | null, looking: string | null): Op[] {
  const t = " " + raw.toLowerCase().replace(/[’‘]/g, "'") + " ";
  const ops: Op[] = [];
  const known = plan ? new Set(plan.options.map((o) => o.c.id)) : new Set<string>();
  let ids = [...raw.toUpperCase().matchAll(/\bC\s?-?(\d{3,5})\b/g)].map((m) => "C" + m[1]);
  if (!ids.length && plan) {
    const by = (f: (p: Plan["picks"][number]) => number) => [...plan.picks].sort((a, b) => f(b) - f(a))[0]?.c.id;
    const who = /(most expensive|priciest|biggest (?:spend|cost))/.test(t) ? by((p) => p.price)
      : /cheapest/.test(t) ? by((p) => -p.price)
      : /(least sure|riskiest)/.test(t) ? by((p) => p.perPost.high / p.perPost.low)
      : /\b(this|that) (creator|one|person)\b|\b(them|her|him)\b/.test(t) ? looking : null;
    if (who) ids = [who];
  }
  const id = ids[0];

  if (/\b(undo|go back|revert)\b/.test(t)) return [{ op: "undo" }];
  if (/\b(approve|looks good|go ahead|lock it|sign off|let's do it|do it)\b/.test(t) && plan && !/don't|not yet/.test(t)) return [{ op: "approve" }];
  if (plan && /why (?:not|didn't|aren't|isn't|did you (?:skip|leave|drop|reject))/.test(t)) {
    if (id) return [{ op: "why_not", id }];
    if (/famous|follow|big|popular|well.known|top creators?|celebrit/.test(t)) return [{ op: "why_not_famous" }];
  }
  if (plan && /most.followed|usual way|compare|versus|\bvs\b/.test(t)) return [{ op: "compare" }];
  if (plan && /how sure|wrong|confident|risk(?:s)? here|trust you/.test(t) && !id) return [{ op: "doubt" }];
  if (plan && id && /\bwhy\b|explain|tell me about/.test(t)) return [{ op: "why", id }];

  const agent = plan && t.match(/\b(?:switch|turn)\s+(on|off)\b.*?\b(trend|intel|audit)/) || plan && t.match(/\b(?:switch|turn)\b.*?\b(trend|intel|audit)\w*(?: scout)?\s+(on|off)\b/);
  if (agent) { const on = agent.includes("on"); return [{ op: "agent", id: agent.find((x) => /^(trend|intel|audit)$/.test(x)) as Agent, on }]; }

  const cash = cashIn(raw), goal = target(raw);
  // a target and no money: they are asking what it would cost
  if (goal && !id && !cash.length) { if (plan) return [{ op: "reach", ...goal }]; ops.push({ op: "reach", ...goal }); }
  if (id) {
    const per = raw.match(/(\d+)\s*%/);
    if (cash.length && /price|quot|charg|cost|ask|wants|fee|rate/.test(t)) ops.push({ op: "price", id, value: cash[0] });
    else if (per && /too high|optimistic|lower|less|overestimat/.test(t)) ops.push({ op: "views", id, factor: Math.max(.1, 1 - +per[1] / 100) });
    else if (per && /too low|more|higher|underestimat/.test(t)) ops.push({ op: "views", id, factor: 1 + +per[1] / 100 });
    else if (/trust|numbers are fine|verified|i know (?:them|her|him)|vouch/.test(t)) ops.push({ op: "trust", id });
    else if (/drop|remove|without|exclude|don't (?:want|like)|not (?:them|her|him)|swap|replace|no\b/.test(t)) ids.forEach((x) => ops.push({ op: "out", id: x }));
    else if (/keep|add|include|want|must|use|back/.test(t)) ids.forEach((x) => ops.push({ op: "keep", id: x }));
    else if (known.has(id)) ops.push({ op: plan!.picks.some((p) => p.c.id === id) ? "why" : "why_not", id });
    return ops;
  }

  if (cash.length && Math.max(...cash) >= 5000) ops.push({ op: "budget", value: Math.max(...cash) });
  else if (plan && /half the budget|halve/.test(t)) ops.push({ op: "budget", value: plan.brief.budget / 2 });
  else if (plan && /double/.test(t)) ops.push({ op: "budget", value: plan.brief.budget * 2 });

  if (/engagement|likes\b|interact|conversation|community/.test(t)) ops.push({ op: "goal", value: "engagement" });
  else if (/\breach\b|views|awareness|eyeballs|visibility/.test(t)) ops.push({ op: "goal", value: "views" });
  if (/play (?:it )?safe|safer|no risk|low risk|can't afford|careful|cautious|conservative|sure thing/.test(t)) ops.push({ op: "risk", value: "safe" });
  else if (/bold|big swing|take (?:a )?risk|riskier|go big|aggressive|viral/.test(t)) ops.push({ op: "risk", value: "bold" });
  if (/small(?:er)? creators?|micro|nano|rising|upcoming|up-and-coming|lesser.known|new faces/.test(t)) ops.push({ op: "size", value: "small" });
  else if (/big(?:ger)? (?:creators?|names?)|celebrit|large(?:r)? creators?|famous/.test(t)) ops.push({ op: "size", value: "large" });
  else if (/any size/.test(t)) ops.push({ op: "size", value: "any" });
  if (/\bindia|indian|desi|bharat|hindi/.test(t)) ops.push({ op: "india", value: !/not (?:only |just )?india|outside india|global/.test(t) });

  const few = t.match(/(?:only|max(?:imum)?|at most|no more than|up to|just|spread (?:it )?(?:over|across))\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:creators?|people|influencers?)/);
  if (few) ops.push({ op: "creators", value: +few[1] || ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"].indexOf(few[1]) + 1 });
  else if (plan && /fewer (?:creators|people)/.test(t)) ops.push({ op: "creators", value: Math.max(1, plan.picks.length - 2) });
  else if (plan && /more (?:creators|people)|spread (?:it )?(?:out|wider)|too concentrated/.test(t)) ops.push({ op: "share", value: .15 }, { op: "creators", value: 14 });

  const no = t.match(/(?:\bno|avoid|without|skip|stay away from|nothing (?:to do )?with|don't want(?: any)?|drop|less)\s+(.{2,60})/)?.[1];
  const barred = new Set<string>();
  if (no) {
    for (const [flag, words] of [["gambling", ["gambl", "betting", "casino"]], ["alcohol and smoking", ["alcohol", "smok", "drink", "vap"]],
      ["violence", ["violen", "gore", "gun"]], ["strong language", ["swear", "language", "abus", "cuss"]],
      ["sexual content", ["sexual", "adult", "vulgar"]], ["divisive politics", ["politic"]]] as [string, string[]][])
      if (words.some((w) => no.includes(w))) ops.push({ op: "avoid", id: flag });
    for (const x of meta.topics) if (x.words.length && has(` ${no} `, [x.label.toLowerCase(), x.id, ...x.words.slice(0, 4)])) { barred.add(x.id); ops.push({ op: plan ? "drop_topic" : "avoid", id: x.id }); }
  }
  for (const f of meta.formats) if (f.words.length && has(t, [f.id, f.id + "s", f.label]) && /\b(only|prefer|want|use|make|do)\b/.test(t) && !barred.size) { ops.push({ op: "format", id: f.id }); break; }

  if (!plan) {
    const topics: Record<string, number> = {};
    const add = (m: Record<string, number>, k = 1) => { for (const [x, w] of Object.entries(m)) if (!barred.has(x)) topics[x] = Math.max(topics[x] ?? 0, w * k); };
    for (const [re, m] of HINTS) if (re.test(t)) add(m);
    if (!Object.keys(topics).length) for (const x of meta.topics) if (x.words.length && has(t, [x.id, x.label.toLowerCase(), ...x.words])) add({ [x.id]: 1 });
    if (Object.keys(topics).length) for (const [re, m] of AUDIENCE) if (re.test(t)) add(m);
    if (Object.keys(topics).length) ops.push({ op: "topics", set: topics });
    const p = raw.match(/(?:launching|launch|promot\w*|selling|sell|for|about|pushing|(?:have|got|made)(?=\s+(?:an?|our)\s+(?!budget)))\s+(?:an?|our|my|the|new)?\s*(?:new\s+)?([a-z][a-z\s-]{2,40}?)(?=\s+(?:for|to|and|with|in|on|we|brand|at|aimed)\b|[.,!?]|$)/i);
    if (p) ops.push({ op: "product", value: p[1].trim() });
  } else if (/\b(?:add|also|include|more|focus|try|want)\b/.test(t) && !barred.size) {
    for (const x of meta.topics) if (x.words.length && has(t, [x.id, x.label.toLowerCase(), ...x.words.slice(0, 3)])) ops.push({ op: "add_topic", id: x.id });
  }
  return ops;
}

/** Keep only changes that make sense. Applied to the language model's output as well as our own. */
export function valid(ops: unknown, meta: Meta, ids: Set<string>, said: string): Op[] {
  if (!Array.isArray(ops)) return [];
  const topics = new Set(meta.topics.map((t) => t.id)), formats = new Set(meta.formats.map((f) => f.id));
  const flags = new Set(["gambling", "alcohol and smoking", "violence", "strong language", "sexual content", "divisive politics"]);
  const spoken = cashIn(said), goal = target(said), digits = [...said.matchAll(/\d+(?:\.\d+)?/g)].map((m) => +m[0]);
  return ops.filter((o: any): o is Op => {
    switch (o?.op) {
      // rupee figures must be ones the manager actually said
      case "budget": return typeof o.value === "number" && o.value >= 5000 && o.value <= 1e9 && (spoken.includes(o.value) || /half|halve|double|twice|triple/i.test(said));
      case "price": return ids.has(o.id) && typeof o.value === "number" && o.value > 0 && (spoken.includes(o.value) || digits.includes(o.value));
      case "views": return ids.has(o.id) && o.factor > .05 && o.factor < 5 && digits.some((d) => Math.abs(Math.abs(o.factor - 1) * 100 - d) < 1);
      case "reach": return !!goal && goal.value === o.value && goal.goal === o.goal;
      case "product": return typeof o.value === "string" && o.value.length < 80;
      case "topics": return o.set && typeof o.set === "object" && Object.entries(o.set).length > 0 && Object.entries(o.set).every(([k, v]) => topics.has(k) && typeof v === "number" && v > 0 && v <= 1);
      case "add_topic": case "drop_topic": return topics.has(o.id);
      case "avoid": return topics.has(o.id) || flags.has(o.id);
      case "goal": return ["views", "engagement"].includes(o.value);
      case "risk": return ["safe", "balanced", "bold"].includes(o.value);
      case "size": return ["any", "small", "large"].includes(o.value);
      case "india": return typeof o.value === "boolean";
      case "format": return o.id === null || formats.has(o.id);
      case "creators": return Number.isInteger(o.value) && o.value >= 1 && o.value <= 20;
      case "share": return o.value >= .05 && o.value <= 1;
      case "out": case "keep": case "trust": case "why": case "why_not": return ids.has(o.id);
      case "why_not_famous": case "compare": case "approve": case "undo": case "doubt": return true;
      default: return false;
    }
  });
}

export function apply(b: Brief, ops: Op[]): Brief {
  const n: Brief = structuredClone(b);
  const without = (xs: string[], id: string) => xs.filter((x) => x !== id);
  for (const o of ops) {
    if (o.op === "budget") n.budget = Math.round(o.value);
    else if (o.op === "product") n.product = o.value;
    else if (o.op === "topics") n.topics = o.set;
    else if (o.op === "add_topic") { n.topics[o.id] = Math.max(n.topics[o.id] ?? 0, .9); n.avoid = without(n.avoid, o.id); }
    else if (o.op === "drop_topic") { delete n.topics[o.id]; n.avoid = [...without(n.avoid, o.id), o.id]; }
    else if (o.op === "avoid") { delete n.topics[o.id]; n.avoid = [...without(n.avoid, o.id), o.id]; }
    else if (o.op === "agent") n.off = [...(n.off ?? []).filter((a) => a !== o.id), ...(o.on ? [] : [o.id])];
    else if (o.op === "goal") n.goal = o.value;
    else if (o.op === "risk") n.risk = o.value;
    else if (o.op === "size") n.size = o.value;
    else if (o.op === "india") n.india = o.value;
    else if (o.op === "format") n.format = o.id;
    else if (o.op === "creators") { n.maxCreators = o.value; n.maxShare = Math.max(n.maxShare, 1.15 / o.value); }
    else if (o.op === "share") n.maxShare = o.value;
    else if (o.op === "out") { n.out = [...without(n.out, o.id), o.id]; n.keep = without(n.keep, o.id); }
    else if (o.op === "keep") { n.keep = [...without(n.keep, o.id), o.id]; n.out = without(n.out, o.id); }
    else if (o.op === "trust") n.trusted = [...without(n.trusted, o.id), o.id];
    else if (o.op === "price") n.prices[o.id] = Math.max(500, Math.round(o.value / 500) * 500);
    else if (o.op === "views") n.views[o.id] = o.factor;
  }
  return n;
}
