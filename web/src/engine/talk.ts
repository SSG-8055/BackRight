import type { Meta, Plan } from "./types.ts";
import { read, valid, type Op } from "./reader.ts";
import { inEnglish } from "./words.ts";

/** Every figure in a reply must appear, digit for digit, in the facts it was given. */
export function honest(reply: string, facts: string): boolean {
  const figures = (s: string) => (s.match(/[₹C]?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|lakh|crore))?/g) ?? []).map((x) => x.replace(/\s/g, "").replace(/,+$/, ""));
  const known = new Set(figures(facts));
  const spelled = /\b(two|three|four|five|six|seven|eight|nine|ten|dozen|hundred|thousand|million|double|twice|triple|half|third|quarter)\b/gi;
  const factWords = new Set((facts.match(spelled) ?? []).map((w) => w.toLowerCase()));
  return figures(reply).every((f) => known.has(f)) && (reply.match(spelled) ?? []).every((w) => factWords.has(w.toLowerCase()));
}

async function ask(task: "read" | "say", said: string, context: string): Promise<any> {
  const r = await fetch("/api/talk", {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ task, said, context }),
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

let offUntil = 0; // after a failure, stop trying for a minute so nobody waits on a dead service
export const modelReachable = () => Date.now() > offUntil;

export async function understand(original: string, meta: Meta, plan: Plan | null, looking: string | null): Promise<{ ops: Op[]; by: "model" | "rules" }> {
  const said = inEnglish(original); // for our own reader; the model gets the original words
  const own = read(said, meta, plan, looking);
  if (modelReachable()) {
    try {
      const context = JSON.stringify({
        topics: Object.fromEntries(meta.topics.map((t) => [t.id, t.label])), formats: meta.formats.map((f) => f.id),
        ...(plan ? { current_brief: { ...plan.brief, text: undefined }, creator_being_viewed: looking,
          in_plan: plan.picks.map((p) => ({ id: p.c.id, price: p.price, posts: p.posts, followers: p.c.subs })) } : { new_brief: true }),
      });
      const ids = new Set(plan?.options.map((o) => o.c.id));
      for (const m of said.toUpperCase().matchAll(/\bC\s?-?(\d{3,5})\b/g)) ids.add("C" + m[1]);
      const ops = valid((await ask("read", original, context)).ops, meta, ids, said);
      // a stated budget is never lost, even if the model misses it
      const cash = own.find((o) => o.op === "budget");
      if (cash && !plan && !ops.some((o) => o.op === "budget")) ops.push(cash);
      // nor is a target
      const reach = own.find((o) => o.op === "reach");
      if (reach && !ops.some((o) => o.op === "reach" || o.op === "budget")) ops.push(reach);
      if (ops.length || plan) return { ops: ops.length ? ops : own, by: "model" };
    } catch { offUntil = Date.now() + 60_000; }
  }
  return { ops: own, by: "rules" };
}

/** Let the language model phrase the answer, or keep ours if it is slow or uses a figure we didn't give it. */
export async function phrase(said: string, draft: string, facts: string[]): Promise<{ text: string; by: "model" | "rules" }> {
  if (modelReachable()) {
    try {
      const all = [`Answer worked out by the planner: ${draft}`, ...facts].join("\n");
      const { text } = await ask("say", said, all);
      if (text && text.length < 700 && honest(text, all)) return { text, by: "model" };
    } catch { offUntil = Date.now() + 60_000; }
  }
  return { text: draft, by: "rules" };
}
