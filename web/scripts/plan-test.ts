/**
 * Check 4: do BackRight's plans beat the usual way of buying, on what really happened?
 * This runs the same planner the app uses, on several start dates, creator pools, products and budgets.
 *
 *   npm run plan-test -- <folders made by export.py>
 */
import { writeFileSync } from "node:fs";
import { reveal, type Result } from "../src/engine/reveal.ts";
import { BRIEFS, briefFor, BUDGETS, everyFolder, load } from "./briefs.ts";

if (!process.env.ONE && process.argv.length < 3) throw new Error("Give the folders made by export.py, for example: npm run plan-test -- ../data/work/*/app7");
const RIVALS = ["famous", "average", "median"] as const;
type Row = { date: string; brief: string; budget: number; inside: boolean | null; posts: [number, number] } & Record<(typeof RIVALS)[number], [number, number]>;
// real views per rupee actually spent; "fit" counts each view by how well its creator suits the product
const rate = (r: Result, fit: boolean) => r.landed.reduce((s, l) => s + l.got * (fit ? l.pick.fit : 1), 0) / Math.max(r.spent, 1);

const all = await everyFolder((dir) => {
  const rows: (Row | null)[] = [];
  const { pl, later } = load(dir);
  for (const text of BRIEFS) for (const budget of BUDGETS) {
    const b = briefFor(pl, text, budget), options = pl.options(b), ours = pl.plan(b, options), r = reveal(ours, later, pl);
    const rival = {
      famous: reveal(pl.mostFollowed(b, options), later, pl),
      average: reveal(pl.without("intel", b), later, pl), // same planner, recent average instead of the model
      median: reveal(pl.plan(b, options.map((o) => ({ ...o, worth: o.fit * pl.intel.usual(o.c) }))), later, pl),
    };
    if (ours.picks.length < 2 || !r.got || RIVALS.some((k) => !rival[k].got)) { rows.push(null); continue; }
    const against = (x: Result): [number, number] => [rate(r, false) / rate(x, false), rate(r, true) / rate(x, true)];
    rows.push({
      date: pl.intel.meta.today, brief: text, budget, posts: [r.inside, r.counted],
      famous: against(rival.famous), average: against(rival.average), median: against(rival.median),
      inside: r.unposted ? null : r.got >= ours.total.low && r.got <= ours.total.high,
    });
  }
  return rows;
});
const rows = all.filter((r): r is Row => r !== null), skipped = all.length - rows.length;

let s = 7;
const random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const typical = (v: number[]) => Math.exp(v.reduce((a, x) => a + Math.log(x), 0) / v.length);
/** Typical ratio with a 95% interval that resamples whole products, since plans for one product overlap. */
function sum(k: (typeof RIVALS)[number], fit: 0 | 1, of = rows) {
  const v = of.map((r) => r[k][fit]).sort((a, b) => a - b), by = BRIEFS.map((b) => of.filter((r) => r.brief === b).map((r) => r[k][fit])).filter((x) => x.length);
  const boot = Array.from({ length: 1000 }, () => typical(by.flatMap(() => by[Math.floor(random() * by.length)]))).sort((a, b) => a - b);
  return { median: v[v.length >> 1], typical: typical(v), low: boot[25], high: boot[975], won: v.filter((x) => x > 1).length / v.length };
}
const dates = [...new Set(rows.map((r) => r.date))].sort(), checked = rows.filter((r) => r.inside !== null);
const out = {
  n: rows.length, skipped, briefs: BRIEFS.length, dates, budgets: BUDGETS, pools: process.argv.length - 2,
  views: Object.fromEntries(RIVALS.map((k) => [k, sum(k, 0)])), suitable: Object.fromEntries(RIVALS.map((k) => [k, sum(k, 1)])),
  by_date: Object.fromEntries(dates.map((d) => [d, Object.fromEntries(RIVALS.map((k) => [k, sum(k, 0, rows.filter((r) => r.date === d)).typical]))])),
  total_inside: checked.filter((r) => r.inside).length / checked.length, totals_checked: checked.length,
  post_inside: rows.reduce((a, r) => a + r.posts[0], 0) / rows.reduce((a, r) => a + r.posts[1], 0),
  worst: [...rows].sort((a, b) => a.famous[0] - b.famous[0]).slice(0, 6).map((r) => ({ date: r.date, brief: r.brief, budget: r.budget, ratio: +r.famous[0].toFixed(2) })),
};
writeFileSync(new URL("../../reports/plan.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
