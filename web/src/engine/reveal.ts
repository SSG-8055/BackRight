import type { Planner } from "./planner.ts";
import type { Pick, Plan } from "./types.ts";

/** creator id -> later posts as [days after TODAY, topic, format, views, likes] */
export type Outcomes = Record<string, [number, number, number, number, number | null][]>;

export type Landed = { pick: Pick; posts: { day: number; got: number; inside: boolean; onTopic: boolean }[]; got: number; inside: boolean | null };
export type Result = { landed: Landed[]; got: number; spent: number; unposted: number; inside: number; counted: number };

/**
 * What really happened. Each planned post is matched to that creator's next real post on the
 * planned topic, or their next post of any kind. If they never posted, the money is unspent.
 */
export function reveal(plan: Plan, later: Outcomes, planner: Planner): Result {
  const engagement = plan.brief.goal === "engagement";
  const landed = plan.picks.map((pick): Landed => {
    const all = (later[pick.c.id] ?? []).filter((p) => planner.intel.meta.formats[p[2]].id !== "live");
    const chosen = [...all.filter((p) => p[1] === pick.topic), ...all.filter((p) => p[1] !== pick.topic)].slice(0, pick.posts);
    const posts = chosen.map((p) => {
      const got = engagement ? p[4] ?? 0 : p[3];
      return { day: p[0], got, inside: got >= pick.perPost.low && got <= pick.perPost.high, onTopic: p[1] === pick.topic };
    });
    const got = posts.reduce((s, p) => s + p.got, 0);
    return { pick, posts, got, inside: posts.length === pick.posts ? got >= pick.total.low && got <= pick.total.high : null };
  });
  const posts = landed.flatMap((l) => l.posts);
  return {
    landed, got: landed.reduce((s, l) => s + l.got, 0),
    spent: landed.reduce((s, l) => s + l.posts.length * l.pick.price, 0),
    unposted: landed.reduce((s, l) => s + l.pick.posts - l.posts.length, 0),
    inside: posts.filter((p) => p.inside).length, counted: posts.length,
  };
}
