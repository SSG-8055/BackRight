import { titleInputs } from "./titles.ts";
import type { Creator, Meta, ModelFile, Moment, Range, Titles, Trees } from "./types.ts";

const MISSING = -999; // same stand-in the training code uses

type Packed = { f: Uint8Array; t: Float64Array; l: Int32Array; r: Int32Array; v: Float64Array; roots: Int32Array };
const pack = (m: Trees): Packed => ({ f: Uint8Array.from(m.f), t: Float64Array.from(m.t), l: Int32Array.from(m.l), r: Int32Array.from(m.r), v: Float64Array.from(m.v), roots: Int32Array.from(m.roots) });

function run({ f, t, l, r, v, roots }: Packed, x: Float64Array): number {
  let sum = 0;
  for (let node of roots) {
    while (node >= 0) node = x[f[node]] <= t[node] ? l[node] : r[node];
    sum += v[-node - 1];
  }
  return sum;
}

/** Influencer Intel, running here: the same trained trees the Python code tested. */
export class Intel {
  readonly file: ModelFile;
  readonly meta: Meta;
  private at: Record<string, number>;
  private trees: Record<"low" | "mid" | "high", Packed>;
  private cache = new Map<string, Range>();

  constructor(file: ModelFile, meta: Meta) {
    this.file = file;
    this.meta = meta;
    this.trees = { low: pack(file.models.low), mid: pack(file.models.mid), high: pack(file.models.high) };
    this.at = Object.fromEntries(file.features.map((f, i) => [f, i]));
  }

  /** log10 change against the creator's usual post: [low, middle, high], before range correction */
  raw(x: Float64Array): [number, number, number] {
    const m = this.trees;
    return [run(m.low, x), run(m.mid, x), run(m.high, x)].sort((a, b) => a - b) as [number, number, number];
  }

  inputs(c: Creator, topic: number, format: number, noTrend = false): Float64Array {
    const x = new Float64Array(this.file.features.length).fill(MISSING);
    const set = (k: string, v: number | null | undefined) => { x[this.at[k]] = v ?? MISSING; };
    for (const k in c.x) set(k, c.x[k]);
    const [tl, tn, te] = c.topics[topic] ?? [0, 0, null];
    const [fl, fn, fe] = c.formats[format] ?? [0, 0, null];
    const tr = this.meta.trends[topic];
    set("gap_days", c.gap); set("topic_code", topic); set("format_code", format);
    set("duration", c.dur); set("duration_d", 0);
    set("sponsor", 1); set("promo_code", 0); set("dow", 4);
    set("topic_lift", tl); set("topic_n", tn); set("topic_ew", te); set("format_lift", fl); set("format_n", fn); set("format_ew", fe);
    set("trend_growth", noTrend ? 0 : tr?.log_growth ?? 0); set("trend_lift", noTrend ? 0 : tr?.lift ?? 0);
    set("age_days", this.meta.ageDays);
    return x;
  }

  private range(c: Creator, x: Float64Array, moment: Moment): Range {
    const usual = c.x.med10 ?? 0, [a, b, d] = this.raw(x);
    const w = this.file.widen[moment][this.file.bands.filter((s) => (c.x.subs ?? 0) >= s).length];
const low = 10 ** (usual + Math.min(a - w, b)), mid = 10 ** (usual + b), high = 10 ** (usual + Math.max(d + w, b));
    return { low, mid, high, mean: 0.3 * low + 0.4 * mid + 0.3 * high }; // Swanson's rule for an average from a low, middle and high
  }

  /** Views one post is likely to get, with an 80% range. Made before the post has a title. */
  views(c: Creator, topic: number, format: number, noTrend = false): Range {
    const key = `${c.id}/${topic}/${format}/${noTrend}`;
    let out = this.cache.get(key);
    if (!out) this.cache.set(key, out = this.range(c, this.inputs(c, topic, format, noTrend), "plan"));
    return out;
  }

  /** The same forecast once the post has a title. */
  titled(c: Creator, topic: number, format: number, title: string, own: Titles, everyone: Record<string, number>): Range {
    const x = this.inputs(c, topic, format);
    for (const [k, v] of Object.entries(titleInputs(title, c, own, everyone))) x[this.at[k]] = v ?? MISSING;
    return this.range(c, x, "title");
  }

  usual(c: Creator): number {
    return 10 ** (c.x.med10 ?? 0);
  }

  /** Plain average of the last ten posts, the number most managers would use. */
  average(c: Creator): number {
    return 10 ** ((c.x.med10 ?? 0) + (c.x.avg10_d ?? 0));
  }

  /** How much each kind of evidence moves this forecast, found by neutralising it and asking the model again. */
  drivers(c: Creator, topic: number, format: number): { what: "topic" | "format" | "trend" | "form" | "followers"; change: number }[] {
    const full = this.raw(this.inputs(c, topic, format))[1];
    const groups = {
      topic: { topic_lift: 0, topic_ew: 0 }, format: { format_lift: 0, format_ew: 0 }, trend: { trend_growth: 0, trend_lift: 0 },
      form: { last1_d: 0, last2_d: 0, last3_d: 0, med5_d: 0, ew2_d: 0, ew6_d: 0, ew25_d: 0, geo10_d: 0, med30_d: 0, med100_d: 0 },
      followers: { subs_g4: 0, subs_g12: 0, views_momentum: 0 },
    } as const;
    return (Object.keys(groups) as (keyof typeof groups)[]).map((what) => {
      const x = this.inputs(c, topic, format);
      for (const [k, v] of Object.entries(groups[what])) x[this.at[k]] = v;
      return { what, change: 10 ** (full - this.raw(x)[1]) - 1 };
    }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  }
}
