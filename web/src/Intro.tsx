import { useEffect, useRef, useState } from "react";
import { t } from "./engine/i18n.ts";

const N = 108, P = 72, HOLD = 5200, MORPH = 1500, { PI, sin, cos, sqrt, min, max, floor } = Math;
type Point = [x: number, y: number];
const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const smooth = (x: number) => x * x * (3 - 2 * x);

/** Shares of the money each of six creators gets, before and after the manager pushes back. */
const SPLIT = [[28, 24, 22, 16, 11, 7], [12, 34, 9, 27, 18, 8]];
const lane = (i: number, split: number[]) => { let k = 0, from = 0; while (i >= from + split[k]) from += split[k++]; return { k, in: split[k] < 2 ? 0 : (i - from) / (split[k] - 1) - 0.5, size: split[k] }; };
const river = (i: number, u: number, split: number[]): Point => {
  const l = lane(i, split), y0 = (i / (N - 1) - 0.5) * 0.95, y1 = (l.k - 2.5) * 0.31 + l.in * l.size * 0.0085;
  return [-1 + 2 * u, y0 + (y1 - y0) * smooth(u)];
};
const lens = (i: number, u: number, wide = 1): Point => {
  const k = i % 6, j = floor(i / 6) / (N / 6 - 1) - 0.5, w = (0.34 + 0.11 * ((k * 7) % 5)) * wide, m = -0.35 + 0.16 * ((k * 3) % 5);
  return [m + w * (2 * u - 1), (k - 2.5) * 0.31 + j * 0.21 * sin(PI * u)];
};
/** Each scene places the same 108 lines somewhere new: line i, point u along it, seconds s. */
const SCENES: ((i: number, u: number, s: number) => Point)[] = [
  (i, u, s) => { const a = 2 * PI * u, r = 0.56 + 0.3 * sin(6 * a + i * 0.058 + s * 0.16) * cos(i * 0.015) + i * 0.0013; return [r * cos(a + s * 0.02) * 1.06, r * sin(a + s * 0.02)]; },
  (i, u, s) => { const a = i * 2.39996 + s * 0.03, r = 0.95 * sqrt((i + 0.5) / N), z = 0.016 + 0.034 * (((i * 37) % 11) / 11) ** 2; return [r * cos(a) * 1.12 + z * cos(2 * PI * u), r * sin(a) + z * sin(2 * PI * u)]; },
  (i, u, s) => {
    const g = i % 3, j = floor(i / 3) / 35 - 0.5;
    if (g === 0) return [-1.02 + 0.56 * u, 0.3 - 0.62 * u ** 1.6 + j * (0.08 + 0.3 * u) + 0.035 * sin(9 * u + s * 1.1)];
    if (g === 1) return [-0.29 + 0.58 * u, j * 0.66 * sin(PI * u ** (1 + 0.25 * sin(s * 0.7)))];
    const a = 2 * PI * u, odd = max(0, cos(a - 5.4)) ** 60 * 0.3 * (0.6 + 0.4 * sin(s * 2)), r = 0.06 + 0.2 * (j + 0.5) + odd;
    return [0.75 + r * cos(a), r * sin(a) * 1.04];
  },
  (i, u) => river(i, u, SPLIT[0]),
  (i, u, s) => { const k = smooth(min(1, max(0, sin(s * 1.15 - 0.6) * 1.6 + 0.5))), a = river(i, u, SPLIT[0]), b = river(i, u, SPLIT[1]); return [a[0], a[1] + (b[1] - a[1]) * k]; },
  (i, u) => lens(i, u),
];
/** Which of the theme's inks each line takes in each scene. */
const INK: ((i: number) => number)[] = [() => 0, (i) => (i % 9 === 0 ? 0 : 5), (i) => i % 3, (i) => [0, 1, 1, 2, 3, 4][lane(i, SPLIT[0]).k], (i) => [0, 1, 1, 2, 3, 4][lane(i, SPLIT[0]).k], (i) => [0, 1, 1, 2, 3, 4][i % 6]];
const LANDS = [0.1, -0.22, 0.3, 0.02, -0.46, -0.22];

/** The product in six drawings made of the same lines: the money, the crowd, the evidence, the plan, the pushback, the result. */
export function Intro({ onDone }: { onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), at = useRef({ scene: 0, from: 0, since: 0 });
  const [scene, setScene] = useState(0), [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const words: [string, string][] = [
    [t("You have money to spend on creators."), t("Spend it on the wrong ones and it is gone. Nobody tells you why.")],
    [t("Hundreds of them look right."), t("The most famous are easy to defend, and often the worst value.")],
    [t("Three agents read the evidence."), t("Trend Scout follows topics. Influencer Intel forecasts views. Campaign Auditor questions odd numbers.")],
    [t("You get one plan."), t("Who to back, how much each one gets, what to expect, and why.")],
    [t("Push back, and it plans again."), t("Cut the budget, doubt a forecast, or ask for a famous name. It shows what that would cost.")],
    [t("Then hold it to what really happened."), t("It plans as if it were July 2019, so you can see what those creators' next posts really got.")],
  ];
  const last = scene === words.length - 1;
  const go = (n: number) => { at.current = { scene: n, from: at.current.scene, since: performance.now() }; setScene(n); };

  useEffect(() => { if (!playing || last) return; const id = setTimeout(() => go(scene + 1), HOLD); return () => clearTimeout(id); }, [scene, playing]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>(".main")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { setPlaying(false); go(max(0, min(words.length - 1, at.current.scene + (e.key === "ArrowRight" ? 1 : -1)))); }
      else if (e.key === "Tab") {
        const f = [...box.current!.querySelectorAll<HTMLElement>("button")], i = f.indexOf(document.activeElement as HTMLElement);
        e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    };
    addEventListener("keydown", key); document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", key); document.body.style.overflow = ""; before?.focus(); };
  }, []);

  useEffect(() => {
    const el = canvas.current!, g = el.getContext("2d")!, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const css = getComputedStyle(document.documentElement);
    const inks = ["--h1", "--h2", "--h3", "--h4", "--h5", "--soft"].map((v) => { const x = css.getPropertyValue(v).trim().slice(1); return [0, 2, 4].map((k) => parseInt(x.slice(k, k + 2), 16)); });
    const ink = css.getPropertyValue("--ink").trim(), paper = css.getPropertyValue("--paper").trim(), born = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const dpr = min(2, devicePixelRatio || 1), W = el.clientWidth, H = el.clientHeight;
      if (el.width !== floor(W * dpr)) { el.width = floor(W * dpr); el.height = floor(H * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const tall = W < 820, R = tall ? min(W * 0.43, H * 0.25) : min(W * 0.245, H * 0.42), cx = tall ? W / 2 : W * 0.71, cy = tall ? H * 0.31 : H * 0.5;
      const flip = document.documentElement.dir === "rtl" && !tall ? W - cx : cx;
      const { scene: to, from, since } = at.current, s = still ? 1 : (now - born) / 1000, A = SCENES[from], B = SCENES[to];
      g.lineWidth = tall ? 0.8 : 1; g.lineJoin = "round";
      for (let i = 0; i < N; i++) {
        const k = still || from === to ? 1 : ease(min(1, max(0, (now - since - i * 5) / MORPH))), a = inks[INK[from](i)], b = inks[INK[to](i)];
        const shown = still ? 1 : min(1, max(0, (now - born - i * 9) / 900)); // drawn in, line by line, the first time
        g.strokeStyle = `rgba(${a.map((v, j) => (v + (b[j] - v) * k) | 0).join()},.72)`;
        g.beginPath();
        for (let p = 0; p <= P * shown; p++) {
          const u = p / P, x = A(i, u, s), y = k ? B(i, u, s) : x;
          g[p ? "lineTo" : "moveTo"](flip + R * (x[0] + (y[0] - x[0]) * k), cy + R * (x[1] + (y[1] - x[1]) * k));
        }
        g.stroke();
      }
      if (to === 5) LANDS.forEach((x, k) => {
        const e = still ? 1 : min(1, max(0, (now - since - 1500 - k * 260) / 420));
        if (!e) return;
        g.beginPath(); g.arc(flip + R * x, cy + R * ((k - 2.5) * 0.31) - (1 - e) ** 2 * 60, tall ? 5 : 8, 0, 2 * PI);
        g.globalAlpha = e; g.fillStyle = ink; g.strokeStyle = paper; g.lineWidth = 3; g.stroke(); g.fill(); g.globalAlpha = 1; g.lineWidth = 1;
      });
      if (!still || now - born < 500) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [playing ? 0 : scene]);

  return (
    <div className="intro" role="dialog" aria-modal="true" aria-label={t("What BackRight does")} ref={box}>
      <canvas ref={canvas} aria-hidden="true" />
      <p className="brand"><img src="/icon.svg" alt="" width="28" height="28" />BackRight</p>
      <div className="scene" key={scene} aria-live="polite"><h1>{words[scene][0]}</h1><p>{words[scene][1]}</p></div>
      <div className="steer">
        <button className="main" onClick={onDone}>{last ? t("Plan my budget") : t("Skip to the app")}</button>
        {!last && <button className="plain" onClick={() => setPlaying(!playing)}>{playing ? t("Pause") : t("Play")}</button>}
        <div className="ticks">{words.map(([w], i) => <button key={i} aria-label={w} aria-current={i === scene} className={i < scene ? "done" : ""} onClick={() => { setPlaying(false); go(i); }}>
          <i key={`${scene}${playing}`} style={i === scene && playing && !last ? { animationDuration: `${HOLD}ms` } : { animation: "none" }} /></button>)}</div>
      </div>
    </div>
  );
}
