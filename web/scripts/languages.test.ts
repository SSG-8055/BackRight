import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { LANGUAGES, setLanguage } from "../src/engine/i18n.ts";
import { PHRASES } from "../src/engine/phrases.ts";
import { defaults } from "../src/engine/planner.ts";
import { apply, read, target } from "../src/engine/reader.ts";
import { inEnglish } from "../src/engine/words.ts";
import { intel, planner } from "./load.ts";

const file = (c: string) => readFileSync(new URL(`../public/lang/${c}.txt`, import.meta.url), "utf8");
const names = (s: string) => [...new Set([...s.matchAll(/\{(\w+)/g)].map((m) => m[1]))].sort().join();
const others = LANGUAGES.map(([c]) => c).filter((c) => c !== "en");

test("every language has every sentence, with the same values in it", () => {
  for (const c of others) {
    const lines = file(c).trimEnd().split("\n");
    assert.equal(lines.length, PHRASES.length, c);
    lines.forEach((l, i) => assert.equal(names(l), names(PHRASES[i]), `${c} line ${i + 1}`));
  }
});

test("every sentence in the code is in the list", () => {
  const src = new URL("../src/", import.meta.url), known = new Set(PHRASES);
  for (const d of ["", "engine/"]) for (const f of readdirSync(new URL(d, src))) if (/\.tsx?$/.test(f) && !/phrases|i18n/.test(f))
    for (const [, s] of readFileSync(new URL(d + f, src), "utf8").matchAll(/(?<![\w.])(?:t|say)\(\s*"((?:[^"\\]|\\.)*)"/g)) assert.ok(known.has(JSON.parse(`"${s}"`)), `${f}: ${s}`);
});

const brief = (s: string) => apply({ ...structuredClone(defaults), text: s, product: "" }, read(s, intel.meta, null, null));
const examples = PHRASES.filter((p) => /^(We are (launching|promoting) an? |We are (launching|promoting) (travel|dog)|Protein bars for|New budget earbuds)/.test(p));
test("every example brief is understood when typed in any language", () => {
  assert.equal(examples.length, 9);
  const wrong: string[] = [];
  for (const c of others) {
    const lines = file(c).split("\n");
    setLanguage(c, file(c));
    examples.forEach((e, k) => {
      const want = brief(e), said = lines[PHRASES.indexOf(e)], got = brief(inEnglish(said));
      const top = Object.keys(want.topics)[0];
      if (got.budget !== want.budget || !got.topics[top] || got.risk !== want.risk || got.size !== want.size || (k > 2 && got.goal !== want.goal) || got.india !== want.india || (k === 2 && !got.avoid.includes("gambling"))) wrong.push(`${c}${k}: ${inEnglish(said)}`);
      if (target(e) && target(inEnglish(said))?.value !== target(e)!.value) wrong.push(`${c}${k} target: ${inEnglish(said)}`);
    });
  }
  setLanguage("en", null);
  assert.deepEqual(wrong, []);
});

test("common requests are understood in other languages", () => {
  const plan = planner.plan(brief(examples[0])), a = plan.picks[0].c.id;
  const said: [string, string, string, unknown][] = [
    ["hi", `${a} को हटा दो`, "out", a], ["hi", "बजट ६ लाख कर दो", "budget", 600000], ["ta", `ஏன் ${a}?`, "why", a], ["te", "బడ్జెట్ 8 లక్షలు", "budget", 800000],
    ["es", `quita a ${a}`, "out", a], ["fr", "compare avec les plus suivis", "compare", undefined], ["de", `warum nicht ${a}`, "why_not", a], ["ja", "予算は60万", "budget", 600000],
    ["ar", `أزل ${a}`, "out", a], ["zh", "撤销", "undo", undefined], ["ur", "چھوٹے کری ایٹر چاہییں", "size", "small"], ["bn", "বাজেট ৫ লাখ", "budget", 500000], ["es", "drop them and use the smaller creators", "size", "small"],
  ];
  const wrong = said.filter(([c, s, op, v]) => { setLanguage(c, file(c)); return !read(inEnglish(s), intel.meta, plan, null).some((o: any) => o.op === op && (v === undefined || o.value === v || o.id === v)); });
  const shown = wrong.map(([c, s]) => { setLanguage(c, file(c)); return `${s} -> ${inEnglish(s)}`; });
  setLanguage("en", null);
  assert.deepEqual(shown, []);
});
