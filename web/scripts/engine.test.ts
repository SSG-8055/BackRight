import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ics, later, schedule } from "../src/engine/calendar.ts";
import { Colleague } from "../src/engine/colleague.ts";
import { defaults } from "../src/engine/planner.ts";
import { amounts, apply, read, target, valid } from "../src/engine/reader.ts";
import { honest } from "../src/engine/talk.ts";
import { titleInputs } from "../src/engine/titles.ts";
import { check, intel, planner } from "./load.ts";

const start = (t: string) => apply({ ...structuredClone(defaults), text: t, product: "" }, read(t, intel.meta, null, null));
const brief = start("We are launching a sunscreen for college students and we have ₹10 lakh.");
const plan = planner.plan(brief);

test("the web engine gives the same predictions as the Python model", () => {
  check.x.forEach((x: number[], i: number) => {
    const want = [check.y.low[i], check.y.mid[i], check.y.high[i]].sort((a, b) => a - b);
    intel.raw(Float64Array.from(x)).forEach((v, k) => assert.ok(Math.abs(v - want[k]) < 1e-3, `row ${i}`));
  });
});

test("a typed title is read exactly as in training", () => {
  const load = (n: string) => JSON.parse(readFileSync(new URL(`../public/data/titles/${n}.json`, import.meta.url), "utf8"));
  const everyone = load("everyone");
  for (const [id, want] of Object.entries(check.titled as Record<string, Record<string, number | null>>)) {
    const got = titleInputs(check.title, planner.byId.get(id)!, load(id), everyone);
    for (const k in want) assert.ok(got[k] === want[k] || Math.abs((got[k] ?? NaN) - (want[k] ?? NaN)) < 3e-3, `${id} ${k}: ${got[k]} against ${want[k]}`);
  }
});

test("rupee amounts are read the way people write them", () => {
  assert.deepEqual(amounts("₹6,00,000"), [600000]);
  assert.deepEqual(amounts("10 lakh"), [1000000]);
  assert.deepEqual(amounts("1.2 cr"), [12000000]);
  assert.deepEqual(amounts("we have 50k"), [50000]);
  assert.deepEqual(amounts("3 creators in 2 weeks"), []);
});

test("a plan never overspends, repeats a creator or breaks its limits", () => {
  for (const budget of [40_000, 600_000, 1_000_000, 5_000_000]) {
    const p = planner.plan({ ...brief, budget });
    assert.ok(p.spend <= budget);
    assert.equal(new Set(p.picks.map((x) => x.c.id)).size, p.picks.length);
    assert.ok(p.picks.length <= brief.maxCreators);
    for (const x of p.picks) assert.ok(x.spend <= budget * brief.maxShare + 1);
  }
});

test("the plan changes when a prediction changes", () => {
  const id = plan.picks[0].c.id;
  const lower = planner.plan({ ...brief, views: { [id]: 0.05 } });
  assert.ok(!lower.picks.some((p) => p.c.id === id));
});

test("no plan the optimiser rejected is better than the one it chose", () => {
  // swapping any pick for any affordable outsider must not help
  const inn = new Set(plan.picks.map((p) => p.c.id));
  for (const p of plan.picks) for (const o of plan.options)
    if (!inn.has(o.c.id) && !o.blocked && o.price <= plan.brief.budget - plan.spend + p.spend && o.price <= plan.brief.budget * plan.brief.maxShare)
      assert.ok(o.worth <= p.worth * [0, 1, 1.92, 2.76][p.posts] + 1e-6);
});

test("held-back creators stay out until the manager vouches for them", () => {
  const held = planner.options(brief).find((o) => o.c.audit.status === "hold");
  if (!held) return;
  assert.ok(!plan.picks.some((p) => p.c.id === held.c.id));
  assert.equal(planner.block(held.c, { ...brief, trusted: [held.c.id] }), null);
});

test("invented figures from a language model are thrown away", () => {
  const facts = "Budget ₹10,00,000. Expected 31.5 lakh views. C134: 2 posts.";
  assert.ok(honest("I'd back C134, for 31.5 lakh views.", facts));
  assert.ok(!honest("Expect 40 lakh views.", facts));
  assert.ok(!honest("It should double your reach.", facts));
  assert.ok(!honest("Back C135.", facts));
  assert.deepEqual(valid([{ op: "budget", value: 900000 }], intel.meta, new Set(), "cut it to 6 lakh"), []);
});

test("pushback in plain words becomes the right change", () => {
  const ops = (t: string) => read(t, intel.meta, plan, null);
  const id = plan.picks[0].c.id;
  assert.deepEqual(ops("Cut the budget to ₹6,00,000"), [{ op: "budget", value: 600000 }]);
  assert.deepEqual(ops(`why not ${id}?`), [{ op: "why_not", id }]);
  assert.deepEqual(ops(`drop ${id}`), [{ op: "out", id }]);
  assert.deepEqual(ops(`${id} quoted ₹90,000`), [{ op: "price", id, value: 90000 }]);
  assert.deepEqual(ops("play it safe"), [{ op: "risk", value: "safe" }]);
});

test("asking about a creator really tries them", () => {
  const out = plan.options.find((o) => !plan.picks.some((p) => p.c.id === o.c.id) && o.price < 200_000)!;
  const w = new Colleague(planner).whyNot(plan, out.c.id);
  assert.ok(w.tried!.picks.some((p) => p.c.id === out.c.id));
  assert.ok(w.tried!.spend <= brief.budget);
});

test("a number of views is a target, never a budget", () => {
  assert.deepEqual(read("I need 50 lakh views", intel.meta, plan, null), [{ op: "reach", value: 5000000, goal: "views" }]);
  assert.deepEqual(read("can we get 20,000 likes?", intel.meta, plan, null), [{ op: "reach", value: 20000, goal: "engagement" }]);
  assert.deepEqual(read("make it 6 lakh, views matter", intel.meta, plan, null).find((o) => o.op === "budget"), { op: "budget", value: 600000 });
  assert.equal(target("₹10 lakh views"), null);
  const fresh = read("Launching a sunscreen with ₹10 lakh, I want 50 lakh views", intel.meta, null, null);
  assert.deepEqual(fresh.find((o) => o.op === "budget"), { op: "budget", value: 1000000 });
  assert.ok(!start("Launching a sunscreen, I want 50 lakh views").text.includes("₹") && start("Launching a sunscreen, I want 50 lakh views").budget === defaults.budget);
  // a language model that mistakes the target for money, or changes it, is ignored
  assert.deepEqual(valid([{ op: "budget", value: 5000000 }, { op: "reach", value: 6000000, goal: "views" }], intel.meta, new Set(), "I need 50 lakh views"), []);
});

const finish = <T>(g: Generator<void, T>) => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
test("working back from a target finds a budget that reaches it, and not much more", () => {
  for (const k of [0.5, 1.6]) {
    const goal = plan.total.mid * k, n = finish(planner.budgetFor(brief, goal)), { budget } = n.plan.brief;
    assert.ok(n.met && n.plan.total.mid >= goal && n.plan.spend <= budget);
    assert.ok(k < 1 ? budget < brief.budget : budget > brief.budget);
    assert.ok(planner.plan({ ...brief, budget: budget * 0.9 }).total.mid < goal);
  }
  const far = finish(planner.budgetFor(brief, 1e12));
  assert.ok(!far.met && far.plan.picks.length);
});

test("a stand-in uses only the money freed up and disturbs nobody else", () => {
  for (const p of plan.picks) {
    const s = planner.standIn(plan, p.c.id), rest = plan.picks.filter((x) => x !== p);
    assert.ok(rest.reduce((n, x) => n + x.spend, 0) + s.picks.reduce((n, x) => n + x.spend, 0) <= brief.budget);
    assert.ok(rest.length + s.picks.length <= brief.maxCreators);
    assert.ok(s.suitable <= 1e-9, `${p.c.id}: losing a pick cannot improve an optimal plan`);
    for (const x of s.picks) assert.ok(!x.blocked && !plan.picks.some((y) => y.c.id === x.c.id) && x.spend <= brief.budget * brief.maxShare + 1);
  }
  const asked = { ...brief, keep: [plan.picks[0].c.id] }, kept = planner.plan(asked);
  assert.ok(!planner.standIn(kept, asked.keep[0]).picks.some((x) => x.c.id === asked.keep[0]));
});

test("a creator stays at their highest price and goes just above it", () => {
  for (const { c } of plan.picks.slice(0, 3)) {
    const top = finish(planner.ceiling(plan, c.id))!, has = (price: number) => planner.plan({ ...brief, prices: { [c.id]: price } }).picks.some((p) => p.c.id === c.id);
    assert.ok(has(top), `${c.id} at ${top}`);
    assert.ok(!has(top + 500), `${c.id} above ${top}`);
  }
  const asked = { ...brief, keep: [plan.picks[0].c.id] };
  assert.equal(finish(planner.ceiling(planner.plan(asked), asked.keep[0])), null);
});

test("a first message with a target and no money asks what the target costs", () => {
  const ops = read("We are launching a shampoo. I need 50 lakh views. What would it cost?", intel.meta, null, null);
  assert.ok(ops.some((o) => o.op === "reach" && o.value === 5000000) && !ops.some((o) => o.op === "budget"));
  assert.ok(!read("Launching a shampoo, 10 lakh, I want 50 lakh views", intel.meta, null, null).some((o) => o.op === "reach"));
});

test("stress results are never better than the plan where that is impossible", () => {
  const rows = finish(planner.stress(plan)), of = (k: string) => rows.find((r) => r.kind === k)!;
  assert.equal(rows.length, 4);
  assert.ok(of("silent").total.mid < of("low").total.mid && of("low").total.mid < plan.total.mid);
  for (const k of ["prices", "budget"]) assert.ok(of(k).stay! >= 0 && of(k).stay! <= plan.picks.length);
  const one = planner.plan({ ...brief, maxCreators: 1 });
  assert.equal(finish(planner.stress(one)).find((r) => r.kind === "silent")!.total.mid, 0);
});

test("the calendar holds every post, and stops to look before the second round", () => {
  const { slots, checkpoint } = schedule(plan, "2028-02-25");
  assert.equal(slots.length, plan.picks.reduce((s, p) => s + p.posts, 0));
  assert.equal(slots.reduce((s, x) => s + x.spend, 0), plan.spend);
  for (const s of slots) {
    if (s.n === 1) assert.ok(s.date >= "2028-02-25" && s.date <= "2028-03-02" && s.date < checkpoint!.date);
    else { const before = slots.find((x) => x.id === s.id && x.n === s.n - 1)!; assert.ok(s.date >= later(before.date, 14) && s.date > checkpoint!.date); }
  }
  assert.equal(later("2028-02-28", 2), "2028-03-01");
  const file = ics([{ date: "2028-12-31", title: "C1, a; b " + "\u0938".repeat(60) }], new Date(0)), lines = file.split("\r\n");
  assert.ok(file.includes("SUMMARY:C1\\, a\\; b") && file.includes("DTEND;VALUE=DATE:20290101") && lines.every((l) => Buffer.byteLength(l) <= 75));
});
