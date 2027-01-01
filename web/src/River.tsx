import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Colleague } from "./engine/colleague.ts";
import { what } from "./engine/colleague.ts";
import { count, money } from "./engine/format.ts";
import { t as say } from "./engine/i18n.ts";
import type { Result } from "./engine/reveal.ts";
import type { Plan } from "./engine/types.ts";

/** Budget on the left, creators in the middle, what each should return on the right. Width is always rupees. */
export function River({ plan, colleague, colour, chosen, onChoose, result }: {
  plan: Plan; colleague: Colleague; colour: (topic: number) => string; chosen: string | null; onChoose: (id: string | null) => void; result: Result | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(1100);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setWide(e.contentRect.width));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);

  const narrow = wide < 720;
  const rows = plan.picks;
  const rowH = narrow ? 96 : Math.max(66, Math.min(92, 520 / Math.max(rows.length, 1)));
  const top = 34, height = top + rowH * rows.length + 40;
  const scaleMoney = Math.min((rowH * 0.62) / Math.max(...rows.map((p) => p.spend), 1), (height - top - 60) / Math.max(plan.brief.budget, 1));
  const stemX = narrow ? 14 : 26, nodeX = narrow ? wide * 0.2 : wide * 0.34;
  const x0 = narrow ? nodeX + 18 : wide * 0.58, x1 = wide - (narrow ? 14 : 26);
  const top10 = Math.max(...rows.map((p) => p.total.high), ...(result?.landed.map((l) => l.got) ?? []), 1);
  const ceiling = nice(top10);
  const X = (v: number) => x0 + (x1 - x0) * Math.sqrt(Math.min(v, ceiling) / ceiling);

  const target = useMemo(() => {
    const m: Record<string, number[]> = {};
    const total = rows.reduce((s, p) => s + p.spend, 0) * scaleMoney;
    let y = top + (rowH * rows.length - total) / 2;
    rows.forEach((p, i) => {
      const h = p.spend * scaleMoney;
      m[p.c.id] = [y + h / 2, h, top + rowH * (i + 0.5) + (narrow ? 12 : 0)];
      y += h;
    });
    return m;
  }, [rows, scaleMoney, rowH, narrow]);
  const now = useGlide(target);

  const ticks = narrow ? [0.25, 1] : [0.04, 0.25, 0.5, 1];
  return (
    <div className="river" ref={box}>
      <svg width={wide} height={height} role="group" aria-label={say("Back {n:creator:creators} for {m:post:posts}.", { n: rows.length, m: rows.reduce((s, p) => s + p.posts, 0) })}>
        {!narrow && <text x={stemX - 14} y={16} className="axis">{say("{a} of {b}", { a: money(plan.spend), b: money(plan.brief.budget) })}</text>}
        <text x={x0} y={16} className="axis">{result ? say("Forecast range, and what really happened") : say("Forecast {w}, low to high", { w: what(plan.brief) })}</text>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={X(ceiling * t)} x2={X(ceiling * t)} y1={26} y2={height - 26} className="grid" />
            <text x={X(ceiling * t)} y={height - 8} className="axis" textAnchor={t === 1 ? "end" : "middle"}>{count(ceiling * t)}</text>
          </g>
        ))}
        {rows.map((p, i) => {
          const g = now[p.c.id];
          if (!g) return null;
          const [sy, , ny] = g, h = Math.max(0, g[1]), id = p.c.id, col = colour(p.topic), dim = chosen && chosen !== id;
          const land = result?.landed.find((l) => l.pick.c.id === id);
          const said = land && land.posts.length ? ` ${say("Real result")}: ${count(land.got)}.` : "";
          return (
            <g key={id} className={"row" + (dim ? " dim" : "") + (chosen === id ? " on" : "")} style={{ color: col }}
              role="button" tabIndex={0} aria-pressed={chosen === id}
              aria-label={`${id}, ${colleague.kind(p)}, ${say("{n:post:posts}", { n: p.posts })}, ${money(p.spend)}, ${count(p.total.low)} – ${count(p.total.high)}.${said}`}
              onClick={() => onChoose(chosen === id ? null : id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onChoose(chosen === id ? null : id); } }}>
              <rect x={nodeX} y={top + rowH * i} width={wide - nodeX} height={rowH} fill="transparent" />
              <Engraved x0={stemX} x1={nodeX} sy={sy} ny={ny} h={h} seed={i} />
              <rect x={nodeX} y={ny - h / 2} width={5} height={Math.max(h, 2)} fill="currentColor" />
              {narrow
                ? <text x={x0} y={ny - 34} className="who"><tspan className="id">{id}</tspan><tspan dx="7">{money(p.spend)}</tspan><tspan dx="7" className="soft">{say("{n:post:posts}", { n: p.posts })}</tspan></text>
                : <>
                    <text x={nodeX + 18} y={ny - 4} className="who"><tspan className="id">{id}</tspan><tspan dx="9">{money(p.spend)}</tspan></text>
                    <text x={nodeX + 18} y={ny + 15} className="soft">{say("{n:post:posts}", { n: p.posts })}, {colleague.kind(p)}</text>
                  </>}
              <Beam a={X(p.total.low)} m={X(p.total.mid)} b={X(p.total.high)} y={ny} h={Math.min(rowH * 0.42, 34)} />
              {!land && <text x={X(p.total.mid)} y={ny + 32} className="mid" textAnchor="middle">{count(p.total.mid)}</text>}
              {land && land.posts.length > 0 && (
                <g className="landed" style={{ animationDelay: `${i * 240 + 200}ms` }}>
                  <circle cx={X(land.got)} cy={ny} r={8} className={land.inside === false ? "out" : "in"} />
                  <text x={X(land.got)} y={ny + 32} className="mid" textAnchor={X(land.got) > x1 - 40 ? "end" : "middle"}>{count(land.got)}</text>
                </g>
              )}
              {land && !land.posts.length && <text x={X(p.total.mid)} y={ny + 32} className="soft" textAnchor="middle">{say("never posted, money unspent")}</text>}
            </g>
          );
        })}
        <rect x={stemX - 12} y={Math.min(...rows.map((p) => (now[p.c.id]?.[0] ?? 0) - (now[p.c.id]?.[1] ?? 0) / 2))}
          width={10} height={Math.max(0, rows.reduce((s, p) => s + (now[p.c.id]?.[1] ?? 0), 0))} className="stem" />
      </svg>
    </div>
  );
}

/** A stream of fine lines, the way a banknote is engraved. */
function Engraved({ x0, x1, sy, ny, h, seed }: { x0: number; x1: number; sy: number; ny: number; h: number; seed: number }) {
  const n = Math.max(2, Math.round(h / 3.4)), xs = Array.from({ length: 49 }, (_, k) => k / 48);
  const lines = Array.from({ length: n }, (_, k) => {
    const off = n === 1 ? 0 : (k / (n - 1) - 0.5) * (h - 1.5);
    return "M" + xs.map((t) => {
      const ease = t * t * (3 - 2 * t);
      // the lines pinch and cross inside the stream, never leaving its true width
      const twist = Math.sin(Math.PI * t) ** 2 * Math.cos(t * Math.PI * 1.5 + seed * 1.3) ** 2;
      const y = sy + (ny - sy) * ease + off * (1 - 0.6 * twist) + Math.sin(t * 9 + k * 0.5 + seed) * Math.sin(Math.PI * t) * Math.min(2.2, h * 0.05);
      return `${(x0 + (x1 - x0) * t).toFixed(1)},${y.toFixed(2)}`;
    }).join("L");
  });
  const c = (x0 + x1) / 2;
  return (
    <g>
      <path d={`M${x0},${sy}C${c},${sy} ${c},${ny} ${x1},${ny}`} fill="none" stroke="transparent" strokeWidth={Math.max(h, 14)} />
      <path d={lines.join("")} className="engraved" />
    </g>
  );
}

/** Forecast as a lens: thickest at the likeliest result, closing to a point at each end of the 80% range. */
function Beam({ a, m, b, y, h }: { a: number; m: number; b: number; y: number; h: number }) {
  const n = 6;
  const d = Array.from({ length: n * 2 + 1 }, (_, i) => {
    const k = ((i - n) / n) * (h / 2);
    return `M${a},${y}Q${(a + m) / 2},${y + k} ${m},${y + k}Q${(m + b) / 2},${y + k} ${b},${y}`;
  }).join("");
  return (
    <g>
      <path d={`M${a},${y}Q${(a + m) / 2},${y - h / 2} ${m},${y - h / 2}Q${(m + b) / 2},${y - h / 2} ${b},${y}Q${(m + b) / 2},${y + h / 2} ${m},${y + h / 2}Q${(a + m) / 2},${y + h / 2} ${a},${y}`} className="lens" />
      <path d={d} className="engraved" />
      <line x1={m} x2={m} y1={y - h / 2 - 3} y2={y + h / 2 + 3} className="likely" />
    </g>
  );
}

const nice = (v: number) => {
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((k) => k >= v) ?? v;
};

/** Move every number from where it was to where it should be. */
function useGlide(target: Record<string, number[]>) {
  const at = useRef<Record<string, number[]>>({});
  const [, draw] = useState(0);
  useEffect(() => {
    const from = at.current, t0 = performance.now(), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const step = (t: number) => {
      const k = still ? 1 : Math.min(1, (t - t0) / 800), e = 1 - (1 - k) ** 3;
      at.current = Object.fromEntries(Object.entries(target).map(([id, v]) => {
        const s = from[id] ?? [v[0], 0, v[2]];
        return [id, v.map((x, i) => s[i] + (x - s[i]) * e)];
      }));
      draw((n) => n + 1);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return at.current;
}
