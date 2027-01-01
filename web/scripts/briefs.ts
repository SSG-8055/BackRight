import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { Intel } from "../src/engine/model.ts";
import { defaults, Planner } from "../src/engine/planner.ts";
import { apply, read } from "../src/engine/reader.ts";
import type { Outcomes } from "../src/engine/reveal.ts";
import type { Brief } from "../src/engine/types.ts";

/** Invented launches, written before any result was seen. */
export const BRIEFS = [
  "sunscreen for college students", "lipstick for working women", "shampoo", "running shoes", "protein bars for gym beginners", "vitamin gummies",
  "instant noodles for students", "air fryer", "a budget smartphone", "wireless earbuds", "an online exam prep course", "a coding bootcamp",
  "a mutual fund app", "backpacks for travel", "a mattress", "gardening kits", "diapers", "building toys for kids", "dog food", "car accessories",
  "motorcycle helmets", "a football jersey", "a gaming mouse for gamers", "a beginner guitar", "a book subscription", "art supplies", "a meditation app", "bamboo toothbrushes, eco friendly",
];
export const BUDGETS = [600_000, 1_000_000, 2_500_000];

export const load = (dir: string) => {
  const at = (n: string) => JSON.parse(readFileSync(`${dir.replace(/\/?$/, "/")}${n}.json`, "utf8"));
  return { pl: new Planner(new Intel(at("model"), at("meta")), at("creators")), later: at("outcomes") as Outcomes };
};

export const briefFor = (pl: Planner, text: string, budget: number): Brief =>
  ({ ...apply({ ...structuredClone(defaults), text, product: "" }, read(`We are launching ${text}`, pl.intel.meta, null, null)), budget });

/** Work through the folders four at a time, each in its own process. `one` handles a single folder. */
export async function everyFolder<T>(one: (dir: string) => T[]): Promise<T[]> {
  const [script, ...args] = process.argv.slice(1);
  if (process.env.ONE) { process.stdout.write(JSON.stringify(one(process.env.ONE))); process.exit(0); }
  const out: T[][] = [], queue = args.map((dir, i) => [dir, i] as const);
  await Promise.all(Array.from({ length: +(process.env.JOBS ?? 4) }, async () => {
    for (let job; (job = queue.shift());) {
      const [dir, i] = job;
      out[i] = JSON.parse(await new Promise<string>((ok, no) => execFile(process.execPath, [...process.execArgv, script], { env: { ...process.env, ONE: dir }, maxBuffer: 1e8 }, (e, text) => (e ? no(e) : ok(text)))));
    }
  }));
  return out.flat();
}
