import { useEffect, useRef } from "react";
import { rightToLeft } from "./engine/i18n.ts";

/**
 * The page is printed on a living banknote. The rosette has one petal for each creator in the plan:
 * its width is their share of the money and its colour is their topic, so no two plans print the same note.
 */
const MOST = 16, { min, max, floor } = Math;
type Petal = { share: number; hue: string };
const BLANK: Petal[] = [0, 1, 2, 0, 1, 3, 0, 2].map((h) => ({ share: 1, hue: `var(--h${h + 1})` }));
const press = { petals: BLANK, desk: false, hits: [] as { x: number; y: number; at: number; by: number }[] };

const hit = (x: number, y: number, by: number) => { press.hits = [...press.hits, { x, y, at: performance.now(), by }].slice(-4); };
/** Redraw the note for a plan, or for no plan. A wave runs across the page when it changes. */
export function engrave(petals: Petal[] | null) {
  press.petals = petals?.length ? petals.slice(0, MOST) : BLANK; press.desk = !!petals;
  hit(innerWidth * (rightToLeft() ? 0.16 : 0.84), 190, 1);
}
/** The plan is approved: strike the plate. */
export const strike = () => { hit(innerWidth / 2, innerHeight, 1.8); setTimeout(() => hit(innerWidth / 2, innerHeight, 1.3), 260); };

const VERTEX = `#version 300 es
in vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size, mouse, heart; uniform float scale, t, desk, torch, across, roll, drawn;
uniform float share[${MOST}]; uniform vec3 hue[${MOST}], ink; uniform vec4 hits[4];
out vec4 o;

// one engraved line wherever v crosses a whole number, about "wide" pixels thick
float line(float v, float wide) {
  float e = max(fwidth(v), 1e-5), d = abs(fract(v - .5) - .5) / e;
  return mix(1. - smoothstep(wide * .5 - .5, wide * .5 + .5, d * 1. / scale), min(1., wide * e * scale), smoothstep(.25, .6, e * 1.));
}
// a pulse of light running along line number n, where "along" goes from 0 to 1
float spark(float n, float along, float speed) {
  float h = fract(sin(n * 12.9898) * 43758.5453), x = fract(along * (h > .5 ? 1. : -1.) + h * 7. - t * speed * (.6 + h));
  return step(.45, fract(h * 17.)) * smoothstep(.72, .995, x) * (1. - smoothstep(.995, 1., x));
}
// how far out the flower reaches at this angle, and whose petal it is
float petal(float a, out vec3 c) {
  a = fract(a); float from = 0., bulge = 0.; c = hue[0];
  for (int i = 0; i < ${MOST}; i++) {
    float w = share[i];
    if (w > .0005 && a >= from && a < from + w) { float k = sin(3.14159 * (a - from) / w); bulge = pow(k, .62) * min(1., .55 + w * 2.6); c = hue[i]; }
    from += w;
  }
  return .42 + .58 * bulge;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * scale - gl_FragCoord.y) / scale, at = p;
  float glow = 0.;
  for (int i = 0; i < 4; i++) {
    float age = hits[i].z; if (age > 3. || hits[i].w == 0.) continue;
    vec2 d = at - hits[i].xy; float far = length(d), ring = (far - age * 620.) / 85., e = exp(-ring * ring) * hits[i].w * (1. - age / 3.);
    p -= d / max(far, 1.) * sin(ring * 3.) * e * 20.; glow += e;
  }
  vec2 m = at - mouse; float near = exp(-dot(m, m) / 26000.) * torch;
  p -= m * near * .42; // the glass you would hold over a real note

  // the ground: two waves of lines whose crossings drift
  float relief = sin(p.x * .0042 + t * .21) * sin(p.y * .0061 - t * .17) + .5 * sin((p.x + p.y) * .0035 - t * .26);
  float bend = 30. * sin(p.x * .0058 + t * .36 + 1.4 * sin(p.y * .0036 + t * .11)) + 15. * sin(p.x * .0131 - t * .47 + p.y * .008);
  float y1 = (p.y + bend + roll * .25) / 12., lit = spark(floor(y1 + .5), p.x / size.x * .5, .05);
  float g1 = line(y1, .95 + .5 * relief + lit), g2 = line((p.y * .93 - p.x * .11 - bend * .8 + roll * .12) / 13., .8 - .35 * relief);
  float s = fract(p.x / size.x * .8 + p.y / size.y * .35 + t * .012) * 3.;
  vec3 foil = s < 1. ? mix(hue[0], hue[1], smoothstep(0., 1., s)) : s < 2. ? mix(hue[1], hue[2], smoothstep(1., 2., s)) : mix(hue[2], hue[0], smoothstep(2., 3., s));
  float sweep = pow(.5 + .5 * sin((p.x * .7 + p.y) * .0026 - t * .5), 7.);
  float ground = mix(.2 + .22 * sweep, .1 + .13 * sweep, desk) + near * mix(.34, .2, desk) + min(glow, 1.) * .34;
  float ag = (g1 * (.62 + lit * mix(2.6, 1.2, desk)) + g2 * .48) * ground * (.72 + .4 * relief);

  // the rosette, drawn twice with opposite twists
  vec2 q = (p - heart) / across; float r = length(q), a = atan(q.y, q.x) / 6.28318 + .25;
  float ar = 0.; vec3 cr = vec3(0.);
  if (r < 1.25) {
    for (int k = 0; k < 2; k++) {
      float w = k == 0 ? 1. : -1.; vec3 c;
      float edge = petal(a + t * .006 + w * .05 * sin(r * 5. - t * .45), c) * (1. + .03 * sin(t * .7 + w));
      float v = r / edge, n = v * 21. - t * .42, run = spark(floor(n + .5) + w * 50., a, .09), l = line(n, 1.05 + .35 * sin(v * 9. - t * 1.1) + run * 1.5) * (1. - smoothstep(.985, 1., v)) * smoothstep(.05, .12, v) * step(v, 1.35 * drawn);
      l *= .62 + .2 * (1. - v) + run * .8; ar += l; cr += c * l;
    }
    cr /= max(1e-4, ar);
  }
  float strong = mix(.92, .62, desk) + near * .15;
  ar = min(1., ar * strong);
  float calm = desk * smoothstep(0., 520., roll); ar *= 1. - calm;
  vec3 base = mix(mix(ink, foil, .78), foil, max(max(near, lit), min(glow, 1.)));
  float al = ar + ag * (1. - ar);
  vec3 tint = ar > 0. ? cr : base;
  o = vec4((tint * ar + base * ag * (1. - ar)), al);
}`;

export function Backdrop({ moving, theme }: { moving: boolean; theme: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), clock = useRef({ t: 8, born: performance.now() });
  useEffect(() => {
    const el = canvas.current!, gl = el.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!gl) return; // plain paper is fine
    const make = (kind: number, text: string) => { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!; gl.attachShader(prog, make(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); return; }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(["size", "mouse", "heart", "scale", "t", "desk", "torch", "across", "roll", "drawn", "share", "hue", "ink", "hits"].map((n) => [n, gl.getUniformLocation(prog, n)]));
    const css = getComputedStyle(document.documentElement);
    const rgb = (v: string) => { const x = css.getPropertyValue(v.replace(/^var\((.*)\)$/, "$1")).trim().slice(1); return [0, 2, 4].map((k) => parseInt(x.slice(k, k + 2), 16) / 255); };
    const share = new Float32Array(MOST), hue = new Float32Array(MOST * 3), ink = rgb("--ink"), hits = new Float32Array(16);
    const mouse = { x: innerWidth * 0.6, y: innerHeight * 0.4, tx: 0, ty: 0, on: 0, want: 0 };
    let raf = 0, rest = 0, last = 0, desk = +press.desk, sharp = min(2, devicePixelRatio || 1), slow = 0, first = true, heart = [0, 0, 0];

    clock.current.born = performance.now();
    const draw = (now: number) => {
      const gap = last ? now - last : 16, dt = min(0.05, gap / 1000), soft = (k: number) => (first || !moving ? 1 : 1 - Math.exp(-dt * k)); last = now;
      // a slower computer gets a coarser plate, not a slower page
      if (moving && !first) { slow = slow * 0.94 + gap * 0.06; if (slow > 27 && sharp > 0.75) { sharp = max(0.75, sharp * 0.8); slow = 16; } }
      if (moving) clock.current.t += dt;
      const W = innerWidth, H = innerHeight, w = floor(W * sharp), h = floor(H * sharp), rtl = rightToLeft(), phone = W < 820;
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; gl.viewport(0, 0, w, h); }
      const sum = press.petals.reduce((s, p) => s + p.share, 0) || 1, k = soft(3.2);
      for (let i = 0; i < MOST; i++) {
        const p = press.petals[i]; share[i] += ((p ? p.share / sum : 0) - share[i]) * k;
        if (p) rgb(p.hue).forEach((v, j) => { hue[i * 3 + j] += (v - hue[i * 3 + j]) * k; });
      }
      const all = share.reduce((s, v) => s + v, 0); for (let i = 0; i < MOST; i++) share[i] /= all;
      desk += (+press.desk - desk) * k;
      mouse.x += (mouse.tx - mouse.x) * soft(9); mouse.y += (mouse.ty - mouse.y) * soft(9); mouse.on += (mouse.want - mouse.on) * soft(4);
      const lean = mouse.on * 14, x = press.desk ? (phone ? 0.86 : 0.87) : phone ? 0.84 : 0.78, big = press.desk ? (phone ? 150 : min(250, W * 0.19)) : phone ? W * 0.5 : min(W * 0.33, H * 0.62);
      const aim = [rtl ? W * (1 - x) : W * x, press.desk ? (phone ? 110 : 185) : phone ? H * 0.2 : H * 0.47, big];
      heart = heart.map((v, i) => v + (aim[i] - v) * k);
      press.hits.forEach((s, i) => hits.set([s.x, s.y, moving ? (now - s.at) / 1000 : 9, s.by], i * 4));
      gl.uniform2f(u.size, W, H); gl.uniform1f(u.scale, sharp); gl.uniform1f(u.t, clock.current.t); gl.uniform1f(u.desk, desk); gl.uniform1f(u.roll, scrollY);
      gl.uniform2f(u.mouse, mouse.x, mouse.y); gl.uniform1f(u.torch, mouse.on); gl.uniform1f(u.across, heart[2]);
      gl.uniform2f(u.heart, heart[0] + (mouse.x / W - 0.5) * lean, heart[1] + (mouse.y / H - 0.5) * lean - scrollY * 0.55);
      gl.uniform1f(u.drawn, moving ? min(1, (now - clock.current.born) / 1600) : 1);
      gl.uniform1fv(u.share, share); gl.uniform3fv(u.hue, hue); gl.uniform3fv(u.ink, ink); gl.uniform4fv(u.hits, hits);
      gl.drawArrays(gl.TRIANGLES, 0, 3); first = false;
      if (moving) { if (sharp <= 0.75 && slow > 90) rest = window.setTimeout(() => { raf = requestAnimationFrame(draw); }, 240); else raf = requestAnimationFrame(draw); }
    };
    const again = () => { if (!moving) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); } };
    const move = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; mouse.tx = e.clientX; mouse.ty = e.clientY; mouse.want = 1; };
    const leave = () => { mouse.want = 0; }, down = (e: PointerEvent) => hit(e.clientX, e.clientY, 0.55);
    const wake = () => { last = 0; cancelAnimationFrame(raf); clearTimeout(rest); if (!document.hidden) raf = requestAnimationFrame(draw); };
    if (moving) { addEventListener("pointermove", move); addEventListener("pointerdown", down); document.documentElement.addEventListener("pointerleave", leave); }
    addEventListener("resize", again); addEventListener("scroll", again, { passive: true }); document.addEventListener("visibilitychange", wake);
    const still = moving ? 0 : setInterval(again, 700); // a still page only needs to notice a new plan
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf); clearTimeout(rest); clearInterval(still); removeEventListener("pointermove", move); removeEventListener("pointerdown", down); document.documentElement.removeEventListener("pointerleave", leave);
      removeEventListener("resize", again); removeEventListener("scroll", again); document.removeEventListener("visibilitychange", wake);
    };
  }, [moving, theme]);
  return <canvas ref={canvas} className="backdrop" aria-hidden="true" />;
}
