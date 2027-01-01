export type Audit = { status: "clear" | "check" | "hold"; unusual: number; reasons: [string, number][] };

export type Creator = {
  id: string;
  home: number;
  focus: number;
  subs: number;
  price: number;
  x: Record<string, number | null>;
  dur: number; tl: number; tc: number; gap: number;
  /** earlier posts of each kind: how far they beat the usual (log10), how many, and how the latest ones did */
  topics: Record<string, [number, number, number]>;
  formats: Record<string, [number, number, number]>;
  views: number[];
  viewTopics: number[];
  subsLine: number[];
  india: number; unsafe: number; sponsored: number;
  flags: Record<string, number>;
  engage: number | null;
  audit: Audit;
};

export type Trend = { id: string; growth: number; low: number; high: number; lift: number; log_growth: number; share: number[] };
export type Named = { id: string; label: string; words: string[] };

export type Meta = {
  today: string; testTo: string; ageDays: number;
  topics: Named[]; formats: Named[];
  trendWeeks: string[]; trends: Trend[];
  reports: { model: any; trend: any; audit: any; plan?: any; llm?: any };
  posts: number; creatorsStudied: number;
};

/** What is known when a forecast is made: nothing but the kind of post, or its title as well. */
export type Moment = "plan" | "title" | "full";
/** Hashed title words and openings (first two words) -> how this creator's earlier posts using them did. */
export type Titles = { w: Record<string, [number, number]>; o: Record<string, [number, number, number]> };
export type Trees = { f: number[]; t: number[]; l: number[]; r: number[]; v: number[]; roots: number[] };
export type ModelFile = { features: string[]; bands: number[]; widen: Record<Moment, number[]>; sharedLuck: number; planRange?: { low: number; mid: number; high: number }; models: Record<"low" | "mid" | "high", Trees> };

/** What the manager wants, as understood so far. Every change to a plan is a change to this. */
export type Brief = {
  text: string;
  product: string;
  budget: number;
  /** topic id -> how closely it suits the product, 0 to 1 */
  topics: Record<string, number>;
  avoid: string[];
  goal: "views" | "engagement";
  risk: "safe" | "balanced" | "bold";
  size: "any" | "small" | "large";
  india: boolean;
  format: string | null;
  maxCreators: number;
  maxShare: number;
  out: string[];
  keep: string[];
  /** manager says the numbers are fine; the auditor's limit is lifted */
  trusted: string[];
  prices: Record<string, number>;
  /** manager thinks the forecast is off by this factor */
  views: Record<string, number>;
  /** agents the manager switched off */
  off?: Agent[];
};

/** 80% range, the typical result, and the average result with occasional hits counted in */
export type Range = { low: number; mid: number; high: number; mean: number };

/** One creator, with the best way to use them for this brief. */
export type Option = {
  c: Creator;
  topic: number;
  format: number;
  fit: number;
  perPost: Range;
  price: number;
  /** what the optimiser maximises, per post */
  worth: number;
  maxPosts: number;
  blocked: string | null;
};

export type Pick = Option & { posts: number; spend: number; total: Range };

export type Plan = {
  brief: Brief;
  picks: Pick[];
  spend: number;
  total: Range;
  worth: number;
  options: Option[];
};

export type Agent = "trend" | "intel" | "audit";
