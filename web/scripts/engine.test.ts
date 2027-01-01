import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Colleague } from "../src/engine/colleague.ts";
import { defaults } from "../src/engine/planner.ts";
import { amounts, apply, read, valid } from "../src/engine/reader.ts";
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
