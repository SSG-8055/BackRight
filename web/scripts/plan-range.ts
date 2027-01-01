/**
 * How far do whole plans land from their forecast? Measured on plans dated May and June 2019,
 * before TODAY, and stored with the model so the app can give honest totals.
 *
 *   npm run plan-range -- <folders made by export.py for those dates>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { reveal } from "../src/engine/reveal.ts";
import { BRIEFS, briefFor, BUDGETS, everyFolder, load } from "./briefs.ts";

const scores = await everyFolder((dir) => {
  const scores: number[] = [];
  const { pl, later } = load(dir);
  delete pl.intel.file.planRange;
  for (const text of BRIEFS) for (const budget of BUDGETS) {
    const p = pl.plan(briefFor(pl, text, budget)), r = reveal(p, later, pl);
    if (p.picks.length < 2 || r.unposted || !r.got) continue;
    scores.push(Math.log(r.got / p.total.mid) / (Math.log(p.total.high / p.total.low) / 2));
  }
  return scores;
});
scores.sort((a, b) => a - b);
const at = (q: number) => +scores[Math.floor(q * scores.length)].toFixed(3);
const range = { low: at(0.1), mid: at(0.5), high: at(0.9) };
const file = new URL("../../model/influencer_intel.json", import.meta.url);
writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), planRange: range }));
console.log(scores.length, "plans", range);
