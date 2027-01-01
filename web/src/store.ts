/** What the app remembers, on this device only, and the link that carries a plan to another one. */
import { defaults, type Planner } from "./engine/planner.ts";
import type { Brief } from "./engine/types.ts";

export function recall<T>(key: string, otherwise: T): T {
  try { return JSON.parse(localStorage.getItem("backright-" + key)!) ?? otherwise; } catch { return otherwise; }
}
export function remember(key: string, value: unknown) {
  try { localStorage.setItem("backright-" + key, JSON.stringify(value)); } catch { /* private window: nothing is kept */ }
}

export type Saved = { at: number; name: string; brief: Brief };

export function linkTo(b: Brief) {
  const bytes = new TextEncoder().encode(JSON.stringify(b));
  return `${location.origin}/#plan=${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Links and saved plans are outside input: keep only values the planner understands. */
export function trusted(x: any, pl: Planner): Brief | null {
  if (!x || typeof x !== "object") return null;
  const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === "number" && v >= lo && v <= hi ? v : or);
  const one = <T extends string>(v: unknown, of: T[], or: T) => (of.includes(v as T) ? (v as T) : or);
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((id) => pl.byId.has(id)) : []);
  const map = (v: any, ok: (k: string) => boolean, lo: number, hi: number) => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter(([k, n]) => ok(k) && typeof n === "number" && n >= lo && n <= hi)) as Record<string, number>;
  const topics = map(x.topics, (k) => k in pl.topicIndex, 0.01, 1);
  if (!Object.keys(topics).length) return null;
  return {
    text: String(x.text ?? "").slice(0, 600), product: String(x.product ?? "").slice(0, 80), topics,
    budget: Math.round(num(x.budget, 5000, 1e8, defaults.budget)), avoid: Array.isArray(x.avoid) ? x.avoid.filter((a: unknown) => typeof a === "string" && a.length < 40) : [],
    goal: one(x.goal, ["views", "engagement"], "views"), risk: one(x.risk, ["safe", "balanced", "bold"], "balanced"), size: one(x.size, ["any", "small", "large"], "any"),
    india: x.india === true, format: x.format in pl.formatIndex ? x.format : null, maxCreators: Math.round(num(x.maxCreators, 1, 20, 8)), maxShare: num(x.maxShare, 0.05, 1, 0.3),
    out: ids(x.out), keep: ids(x.keep), trusted: ids(x.trusted), prices: map(x.prices, (k) => pl.byId.has(k), 1, 1e9), views: map(x.views, (k) => pl.byId.has(k), 0.05, 5),
    off: (["trend", "intel", "audit"] as const).filter((a) => Array.isArray(x.off) && x.off.includes(a)),
  };
}

export function fromLink(pl: Planner): Brief | null {
  const m = location.hash.match(/^#plan=([\w-]+)$/);
  if (!m) return null;
  try {
    const raw = atob(m[1].replace(/-/g, "+").replace(/_/g, "/"));
    return trusted(JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)))), pl);
  } catch { return null; }
}
