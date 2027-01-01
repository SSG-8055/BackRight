import type { Creator, Titles } from "./types.ts";

/** 32-bit FNV-1a over UTF-8, as in pipeline/export.py. Title words are shipped only as these numbers. */
export function code(word: string): number {
  let h = 2166136261;
  for (const b of new TextEncoder().encode(word)) h = Math.imul(h ^ b, 16777619) >>> 0;
  return h;
}

export const wordsOf = (title: string) => title.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];

/** The same title facts the model was trained on (pipeline/features.py, word_inputs and shared_inputs). */
export function titleInputs(title: string, c: Creator, own: Titles, everyone: Record<string, number>): Record<string, number | null> {
  const all = wordsOf(title), words = [...new Set(all)].slice(0, 12), codes = words.map(code);
  const seen = codes.map((k) => own.w[k] ?? [0, 0]), lifts = seen.map((w) => w[0]);
  const shared = codes.map((k) => everyone[k]).filter((v) => v !== undefined);
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  const rare = seen.map(([, n]) => (n > 0 ? 1 / Math.log(n + 2) : 0)), weight = rare.reduce((a, b) => a + b, 0);
  const uses = seen.reduce((a, [, n]) => a + n, 0), [ol, on, oe] = own.o[code(all.slice(0, 2).join(" "))] ?? [0, 0, null];
  const length = [...title].length, caps = (title.match(/[A-Z]/g)?.length ?? 0) / ((title.match(/[A-Za-z]/g)?.length ?? 0) + 1);
  return {
    title_len: length, title_len_d: length - c.tl, title_caps: caps, title_caps_d: caps - c.tc, title_marks: title.match(/[!?]/g)?.length ?? 0,
    word_mean: mean(lifts), word_max: lifts.length ? Math.max(...lifts) : null, word_min: lifts.length ? Math.min(...lifts) : null,
    // lifts are shrunk as if each word had 3 extra average uses
    word_lift: words.length ? seen.reduce((a, [l, n]) => a + l * (n ? n + 3 : 0), 0) / (uses + 5) : null,
    word_rare: words.length ? (weight ? lifts.reduce((a, l, i) => a + l * rare[i], 0) / weight : 0) : null,
    word_new: words.length ? seen.filter(([, n]) => !n).length / words.length : null,
    all_mean: mean(shared), all_max: shared.length ? Math.max(...shared) : null, all_min: shared.length ? Math.min(...shared) : null,
    series_lift: ol, series_n: on, series_ew: oe,
  };
}

/** Words in the title that have done clearly better or worse than usual for this creator. */
export function tellingWords(title: string, own: Titles): { word: string; lift: number; n: number }[] {
  return [...new Set(wordsOf(title))].map((word) => ({ word, e: own.w[code(word)] })).filter((x) => x.e && Math.abs(x.e[0]) >= 0.06)
    .map(({ word, e }) => ({ word, lift: 10 ** e[0] - 1, n: e[1] })).sort((a, b) => Math.abs(b.lift) - Math.abs(a.lift)).slice(0, 3);
}
